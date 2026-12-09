/**
 * The only door to Gemini. Every call:
 *  - is answered from llm_cache when the same (purpose, system, prompt, schema, temperature) was asked before,
 *    whichever model answered it, so seeded flows replay with zero API calls,
 *  - stops with BudgetExceededError once total spend in llm_calls reaches GEMINI_SPEND_CAP_USD,
 *  - takes a request slot from a per-model limiter shared by every process through Postgres (requests per minute
 *    and requests per Pacific day), and never fires a call the limiter knows would fail,
 *  - asks for structured JSON (responseJsonSchema from the zod schema), validates with zod and repairs once,
 *  - reads 429s: per-minute -> wait RetryInfo.retryDelay and retry the same model; per-day or limit 0 -> mark the
 *    model exhausted until the next midnight Pacific (every process skips it); 5xx / timeouts -> one retry, then
 *    the next model in the tier's chain,
 *  - writes tokens and cost to llm_calls.
 *
 * Free tier (9 Dec 2026): the project has no billing, so nothing is actually charged. The ledger's dollars are what
 * the same calls WOULD cost at paid-tier prices. Limits are per project and shared by all processes.
 *
 * Options on json():
 *  - interactive: true  when a person watches a spinner: the whole call (limiter waits, retries, fallbacks) gets
 *    ~45 s, then throws ModelBusyError with BUSY_MESSAGE. Batch calls wait as long as the limiter says.
 *  - scarce: "avoid" | "allow"  whether models with a daily cap under 100 (gemini-4-hydrogen, 3.x Flash) may be used.
 *    Default: "allow" for interactive calls, "avoid" for batch calls, so bulk seeding never spends them.
 */
import "../core/env";
import crypto from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { z } from "zod";
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { db, ready } from "../db/client";
import { llmCache, llmCalls, llmModelState, llmSlots } from "../db/schema";
import { id } from "../core/ids";

export type Tier = "fast" | "smart";
export type ScarceMode = "avoid" | "allow";

export interface JsonRequest<T> {
  purpose: string;
  tier: Tier;
  system?: string;
  prompt: string;
  schema: z.ZodType<T>;
  temperature?: number;
  /** A person is waiting on this call: ~45 s total across limiter waits, retries and fallbacks, then ModelBusyError. */
  interactive?: boolean;
  /** May models with a daily cap under 100 answer? Default "allow" when interactive, else "avoid". */
  scarce?: ScarceMode;
  /** Earlier versions of `system` whose cached answers are still good (a wording tweak that code also enforces).
   * They are looked up after the exact key, never written. */
  acceptCachedFrom?: string[];
  /** The schema whose JSON form names the cache entry, when `schema` (what is sent and parsed) is a relaxed version
   * of it. Lets a request drop limits the model rejects without re-asking every cached answer. */
  cacheSchema?: z.ZodType<unknown>;
  /** A private repo's source id. Its cached answer is tagged with it, so removing the source deletes the answer too. */
  cacheOwner?: string;
}

export interface Ai {
  json<T>(o: JsonRequest<T>): Promise<T>;
  embed(texts: string[], opts?: { interactive?: boolean }): Promise<number[][]>; // 768-d, unit length, batched
}

export class BudgetExceededError extends Error {
  constructor(public spent: number, public cap: number) {
    super(`Gemini spend cap reached: $${spent.toFixed(4)} of $${cap.toFixed(2)}. No more model calls.`);
    this.name = "BudgetExceededError";
  }
}

/** The exact message shown when an interactive call runs out of time. */
export const BUSY_MESSAGE = "Patron's model is busy right now. Give it a minute and try again.";
export class ModelBusyError extends Error {
  constructor() {
    super(BUSY_MESSAGE);
    this.name = "ModelBusyError";
  }
}

/* ---------------- models, limits and prices ---------------- */

function envList(name: string): string[] {
  return (process.env[name] ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}
function envMap(name: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const pair of envList(name)) {
    const [k, v] = pair.split("=").map((s) => s.trim());
    if (k && Number.isFinite(Number(v))) m.set(k, Number(v));
  }
  return m;
}
function envStrMap(name: string): Map<string, string> {
  const m = new Map<string, string>();
  for (const pair of envList(name)) {
    const [k, v] = pair.split("=").map((x) => x.trim());
    if (k && v) m.set(k, v);
  }
  return m;
}
function uniq<T>(a: T[]): T[] {
  return [...new Set(a)];
}

const DEFAULT_CHAINS: Record<Tier, string[]> = {
  fast: ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemma-4-31b-it"],
  smart: ["gemini-4-hydrogen", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemma-4-31b-it"],
};

/** Models tried in order per tier: GEMINI_FAST_MODELS / GEMINI_SMART_MODELS, else the old single-model vars, else defaults. */
function chainFor(tier: Tier): string[] {
  const list = envList(tier === "fast" ? "GEMINI_FAST_MODELS" : "GEMINI_SMART_MODELS");
  if (list.length) return uniq(list);
  const single = (tier === "fast" ? process.env.GEMINI_FAST_MODEL : process.env.GEMINI_SMART_MODEL)?.trim();
  return uniq([...(single ? [single] : []), ...DEFAULT_CHAINS[tier]]);
}
export const CHAINS: Record<Tier, string[]> = { fast: chainFor("fast"), smart: chainFor("smart") };

export const MODELS = {
  fast: CHAINS.fast[0],
  smart: CHAINS.smart[0],
  embed: (process.env.GEMINI_EMBED_MODEL || "gemini-embedding-2").trim(),
};
export const EMBED_DIM = 768;

/** Models that share one quota bucket with another model (measured on this key, 9 Dec 2026). */
const BUCKET: Record<string, string> = { "gemini-3.5-flash": "gemini-3.6-flash", "gemini-3.7-flash": "gemini-3.8-flash" };
export function bucketOf(model: string): string {
  return BUCKET[model] ?? model;
}

/**
 * Free-tier limits read from Google AI Studio for this project (9 Dec 2026), kept one under per minute and with a
 * small reserve per day. Override with GEMINI_RPM / GEMINI_RPD ("model=n,model2=m"). Unknown models: 4/min, 18/day.
 */
const DEFAULT_RPM: Record<string, number> = {
  "gemini-3.5-flash-lite": 14,
  "gemini-3.1-flash-lite": 14,
  "gemini-3.6-flash": 4,
  "gemini-3.8-flash": 4,
  "gemini-4-hydrogen": 4,
  "gemma-4-31b-it": 2, // 30/min, but only 16K tokens a minute
  "gemini-embedding-2": 3, // 100/min, but 30K tokens a minute; batches are capped near 8K tokens
};
const DEFAULT_RPD: Record<string, number> = {
  "gemini-3.5-flash-lite": 480,
  "gemini-3.1-flash-lite": 480,
  "gemini-3.6-flash": 18,
  "gemini-3.8-flash": 18,
  "gemini-4-hydrogen": 18,
  "gemma-4-31b-it": 14_000,
  "gemini-embedding-2": 950,
};
export function rpmFor(model: string): number {
  const b = bucketOf(model);
  return envMap("GEMINI_RPM").get(b) ?? envMap("GEMINI_RPM").get(model) ?? DEFAULT_RPM[b] ?? 4;
}
export function rpdFor(model: string): number {
  const b = bucketOf(model);
  return envMap("GEMINI_RPD").get(b) ?? envMap("GEMINI_RPD").get(model) ?? DEFAULT_RPD[b] ?? 18;
}
/**
 * Tokens a minute per bucket (input + output + thinking), kept a little under the free-tier limits. A call waits
 * when the bucket's last minute of recorded usage plus its own estimate would pass this. GEMINI_TPM overrides.
 */
const DEFAULT_TPM: Record<string, number> = {
  "gemini-3.5-flash-lite": 240_000,
  "gemini-3.1-flash-lite": 240_000,
  "gemini-3.6-flash": 240_000,
  "gemini-3.8-flash": 240_000,
  "gemini-4-hydrogen": 240_000,
  "gemma-4-31b-it": 15_000,
  "gemini-embedding-2": 28_000,
};
export function tpmFor(model: string): number {
  const b = bucketOf(model);
  return envMap("GEMINI_TPM").get(b) ?? envMap("GEMINI_TPM").get(model) ?? DEFAULT_TPM[b] ?? 240_000;
}

/**
 * Thinking per model and tier. HIGH on a flash-lite model can think for 60K tokens and 100+ seconds on a tiny
 * prompt, so the lite models stay LOW even for smart-tier calls; only the big models think HIGH.
 * GEMINI_THINKING overrides: "model=low" (both tiers), "model:smart=medium", a number for a token budget
 * ("model=2000"), or "off" to send no thinking config. Levels: minimal, low, medium, high.
 */
const DEFAULT_THINKING: Record<string, { fast: string; smart: string }> = {
  "gemini-3.5-flash-lite": { fast: "low", smart: "low" },
  "gemini-3.1-flash-lite": { fast: "low", smart: "low" },
  "gemini-3.6-flash": { fast: "low", smart: "medium" },
  "gemini-3.5-flash": { fast: "low", smart: "medium" },
  "gemini-3.8-flash": { fast: "low", smart: "high" },
  "gemini-3.7-flash": { fast: "low", smart: "high" },
  "gemini-4-hydrogen": { fast: "low", smart: "high" },
  "gemini-4-neon": { fast: "low", smart: "high" },
  "gemini-4-carbon": { fast: "low", smart: "high" },
};
const LEVELS: Record<string, ThinkingLevel> = { minimal: ThinkingLevel.MINIMAL, low: ThinkingLevel.LOW, medium: ThinkingLevel.MEDIUM, high: ThinkingLevel.HIGH };
export function thinkingFor(model: string, tier: Tier): { thinkingLevel: ThinkingLevel } | { thinkingBudget: number } | null {
  const env = envStrMap("GEMINI_THINKING");
  const raw = env.get(`${model}:${tier}`) ?? env.get(model) ?? DEFAULT_THINKING[model]?.[tier] ?? (tier === "smart" ? "medium" : "low");
  const v = String(raw).trim().toLowerCase();
  if (v === "off" || v === "none") return null;
  if (/^\d+$/.test(v)) return { thinkingBudget: Number(v) };
  return { thinkingLevel: LEVELS[v] ?? ThinkingLevel.LOW };
}

/** A model with fewer than 100 requests a day is scarce: kept for the few calls where quality shows most. */
export function isScarce(model: string): boolean {
  return rpdFor(model) < 100;
}
/** Models that only take plain text: no system instruction, no JSON mode, no thinking config, small prompts. */
function isGemma(model: string): boolean {
  return /^gemma/i.test(model);
}
const GEMMA_MAX_PROMPT_CHARS = 18_000; // ~6K tokens with the reply, under gemma's 16K tokens a minute

/** Models whose order is balanced by remaining day budget (the two workhorse lite models by default). */
const BALANCE = new Set(envList("GEMINI_BALANCE").length ? envList("GEMINI_BALANCE") : ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"]);

/**
 * USD per 1M tokens, Standard paid tier, from https://ai.google.dev/gemini-api/docs/pricing (read 9 Dec 2026).
 * Output includes thinking tokens. 3.8/3.6 Flash prices are the rates "through December 31, 2026".
 * ESTIMATES (no official price found quickly; deliberately high): marked estimate: true.
 */
export const PRICES: Record<string, { input: number; output: number; estimate?: boolean }> = {
  "gemini-3.8-flash": { input: 0.75, output: 3.75 },
  "gemini-3.7-flash": { input: 0.75, output: 3.75, estimate: true },
  "gemini-3.6-flash": { input: 0.75, output: 3.75 },
  "gemini-3.5-flash": { input: 0.75, output: 3.75, estimate: true },
  "gemini-3.5-flash-lite": { input: 0.3, output: 2.5 },
  "gemini-3.1-flash-lite": { input: 0.3, output: 2.5, estimate: true },
  "gemini-4-hydrogen": { input: 1.5, output: 7.5 },
  "gemini-4-neon": { input: 3.0, output: 15.0 }, // paid tier only
  "gemini-4-carbon": { input: 4.0, output: 20.0 }, // paid tier only
  "gemma-4-31b-it": { input: 0.3, output: 2.5, estimate: true },
  "gemini-3.1-pro-preview": { input: 2.0, output: 12.0 },
  "gemini-embedding-2": { input: 0.2, output: 0 },
  "gemini-embedding-001": { input: 0.15, output: 0 },
};
const UNKNOWN_PRICE = { input: 2.0, output: 12.0 }; // conservative

export function costFor(model: string, inputTokens: number, outputTokens: number): number {
  const p = PRICES[model] ?? UNKNOWN_PRICE;
  return (inputTokens * p.input + outputTokens * p.output) / 1_000_000;
}

const CACHE_VERSION = "v2";
const TIMEOUT_MS: Record<Tier, number> = { fast: 100_000, smart: 150_000 };
const MAX_CONCURRENT = Number(process.env.GEMINI_MAX_CONCURRENT || 8);
const INTERACTIVE_DEADLINE_MS = Number(process.env.GEMINI_INTERACTIVE_DEADLINE_MS || 45_000);
const EMBED_BATCH_CHARS = 30_000; // ~8K tokens per request

/* ---------------- small utilities ---------------- */

function sha(s: string): string {
  return crypto.createHash("sha256").update(s).digest("hex");
}
function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, Math.max(0, ms)));
}
function cap(): number {
  return Number(process.env.GEMINI_SPEND_CAP_USD || 45);
}
function jitter(ms = 1000) {
  return Math.random() * ms;
}

class Semaphore {
  private queue: Array<() => void> = [];
  private active = 0;
  constructor(private max: number) {}
  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.max) await new Promise<void>((r) => this.queue.push(r));
    this.active++;
    try {
      return await fn();
    } finally {
      this.active--;
      this.queue.shift()?.();
    }
  }
}
const gate: Semaphore = ((globalThis as unknown as { __patronGate?: Semaphore }).__patronGate ??= new Semaphore(MAX_CONCURRENT));

/** In-process breaker for repeated timeouts / 5xx (quota is handled by the shared tables instead). */
const breaker = new Map<string, number>();
function modelUsable(m: string): boolean {
  return (breaker.get(m) ?? 0) < Date.now();
}
function tripBreaker(m: string, ms = 10 * 60_000) {
  breaker.set(m, Date.now() + ms);
}

/* ---------------- time: Pacific midnight (quota reset) ---------------- */

const PT = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** Start of the current day in Pacific time (when Gemini's per-day quotas reset). */
export function pacificDayStart(now = new Date()): Date {
  const p = Object.fromEntries(PT.formatToParts(now).map((x) => [x.type, x.value]));
  const ms = ((Number(p.hour) % 24) * 3600 + Number(p.minute) * 60 + Number(p.second)) * 1000 + now.getMilliseconds();
  return new Date(now.getTime() - ms);
}
export function nextPacificMidnight(now = new Date()): Date {
  return new Date(pacificDayStart(now).getTime() + 24 * 3600 * 1000);
}

/* ---------------- shared limiter (Postgres) ---------------- */

let lastPrune = 0;

/**
 * Takes one request slot for the model's quota bucket, waiting while the per-minute limit is full.
 * Returns "day" (no slot taken) when the day's budget is spent, "deadline" when the wait would pass the deadline.
 */
async function acquireSlot(model: string, deadline: number | null, estTokens = 0, noWait = false): Promise<"ok" | "day" | "deadline" | "busy"> {
  const bucket = bucketOf(model);
  const perMin = rpmFor(model);
  const perDay = rpdFor(model);
  const tpm = tpmFor(model);
  const siblings = uniq([bucket, model, ...Object.keys(BUCKET).filter((k) => BUCKET[k] === bucket)]);
  const dayStart = pacificDayStart().toISOString();
  for (;;) {
    const res = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${bucket}))`);
      const rows = (await tx.execute(
        sql`select sum(case when at > now() - interval '60 seconds' then 1 else 0 end)::int as minute,
                   count(*)::int as day,
                   (extract(epoch from (min(case when at > now() - interval '60 seconds' then at end) + interval '60 seconds' - now())) * 1000)::float8 as wait_ms
            from llm_slots where model = ${bucket} and at >= ${dayStart}::timestamptz`,
      )) as unknown as Array<{ minute: number | null; day: number; wait_ms: number | null }>;
      const r = rows[0];
      if (Number(r?.day ?? 0) >= perDay) return { state: "day" as const, wait: 0 };
      // Tokens in the last minute (thinking included), so one runaway call can't starve every other process.
      const tok = (await tx.execute(
        sql`select coalesce(sum(input_tokens + output_tokens + thinking_tokens), 0)::int as used,
                   (extract(epoch from (min(created_at) + interval '60 seconds' - now())) * 1000)::float8 as wait_ms
            from llm_calls where cached = false and created_at > now() - interval '60 seconds' and model in (${sql.join(siblings.map((m) => sql`${m}`), sql`, `)})`,
      )) as unknown as Array<{ used: number; wait_ms: number | null }>;
      const used = Number(tok[0]?.used ?? 0);
      if (used > 0 && used + estTokens > tpm) return { state: "wait" as const, wait: Math.max(500, Math.min(60_000, Number(tok[0]?.wait_ms ?? 2000))) + 250 };
      if (Number(r?.minute ?? 0) < perMin) {
        await tx.insert(llmSlots).values({ id: id("slot"), model: bucket });
        return { state: "ok" as const, wait: 0 };
      }
      return { state: "wait" as const, wait: Math.max(250, Number(r?.wait_ms ?? 1000)) + 150 };
    });
    if (res.state === "ok") {
      if (Date.now() - lastPrune > 5 * 60_000) {
        lastPrune = Date.now();
        void db.execute(sql`delete from llm_slots where at < now() - interval '2 days'`).catch(() => {});
      }
      return "ok";
    }
    if (res.state === "day") return "day";
    if (noWait) return "busy";
    if (deadline !== null && Date.now() + res.wait > deadline) return "deadline";
    await sleep(res.wait + jitter(500));
  }
}

/** Requests left today for each model's bucket (cap minus slots taken since midnight Pacific). */
async function dayRemaining(models: string[]): Promise<Map<string, number>> {
  const buckets = uniq(models.map(bucketOf));
  const rows = buckets.length
    ? await db
        .select({ model: llmSlots.model, n: sql<number>`count(*)::int` })
        .from(llmSlots)
        .where(and(gte(llmSlots.at, pacificDayStart()), inArray(llmSlots.model, buckets)))
        .groupBy(llmSlots.model)
    : [];
  const used = new Map(rows.map((r) => [r.model, Number(r.n)]));
  return new Map(models.map((m) => [m, rpdFor(m) - (used.get(bucketOf(m)) ?? 0)]));
}

async function exhaustedUntil(model: string): Promise<Date | null> {
  const r = await db.select().from(llmModelState).where(eq(llmModelState.model, bucketOf(model))).limit(1);
  const u = r[0]?.exhaustedUntil;
  return u && u.getTime() > Date.now() ? u : null;
}

async function markExhausted(model: string, reason: string) {
  const until = new Date(nextPacificMidnight().getTime() + 60_000);
  const bucket = bucketOf(model);
  await db
    .insert(llmModelState)
    .values({ model: bucket, exhaustedUntil: until, reason: reason.slice(0, 500), updatedAt: new Date() })
    .onConflictDoUpdate({ target: llmModelState.model, set: { exhaustedUntil: until, reason: reason.slice(0, 500), updatedAt: new Date() } });
  console.warn(`[ai] ${bucket} is out of quota until ${until.toISOString()} (${reason.slice(0, 120)})`);
}

/**
 * The tier's chain for this call, in the order to try: scarce models dropped when avoided, gemma dropped for big
 * prompts, and the balanced lite models ordered by remaining day budget so neither runs dry first.
 */
async function planChain(tier: Tier, scarce: ScarceMode, promptChars: number): Promise<string[]> {
  let chain = CHAINS[tier].filter((m) => (scarce === "avoid" ? !isScarce(m) : true));
  chain = chain.filter((m) => !isGemma(m) || promptChars <= GEMMA_MAX_PROMPT_CHARS);
  if (chain.length === 0) chain = CHAINS[tier].filter((m) => !isScarce(m)).slice(0, 1);
  const balanced = chain.filter((m) => BALANCE.has(m));
  if (balanced.length > 1) {
    const left = await dayRemaining(balanced);
    const sorted = [...balanced].sort((a, b) => (left.get(b) ?? 0) - (left.get(a) ?? 0));
    let i = 0;
    chain = chain.map((m) => (BALANCE.has(m) ? sorted[i++] : m));
  }
  return chain;
}

/** Per-model status for `npm run spend`: calls in the last minute, calls today (Pacific), caps, exhausted flag. */
export async function quotaStatus(): Promise<
  Array<{ model: string; rpm: number; rpd: number; lastMinute: number; today: number; exhaustedUntil: string | null }>
> {
  await ready();
  const dayStart = pacificDayStart();
  const rows = (await db.execute(sql`
    select model,
           sum(case when at > now() - interval '60 seconds' then 1 else 0 end)::int as last_minute,
           sum(case when at >= ${dayStart.toISOString()}::timestamptz then 1 else 0 end)::int as today
    from llm_slots group by model`)) as unknown as Array<{ model: string; last_minute: number; today: number }>;
  const states = await db.select().from(llmModelState);
  const models = uniq([...CHAINS.fast, ...CHAINS.smart, MODELS.embed].map(bucketOf).concat(rows.map((r) => r.model), states.map((s) => s.model)));
  return models.map((m) => {
    const r = rows.find((x) => x.model === m);
    const s = states.find((x) => x.model === m);
    const ex = s?.exhaustedUntil && s.exhaustedUntil.getTime() > Date.now() ? s.exhaustedUntil.toISOString() : null;
    return { model: m, rpm: rpmFor(m), rpd: rpdFor(m), lastMinute: Number(r?.last_minute ?? 0), today: Number(r?.today ?? 0), exhaustedUntil: ex };
  });
}

/* ---------------- cost tracking per job ---------------- */

const costStore = new AsyncLocalStorage<{ cost: number; calls: number; cached: number }>();

/** Runs fn and returns how much Gemini spend happened inside it (only calls made in this async context). */
export async function trackCost<T>(fn: () => Promise<T>): Promise<{ result: T; costUsd: number; calls: number; cachedCalls: number }> {
  const box = { cost: 0, calls: 0, cached: 0 };
  const result = await costStore.run(box, fn);
  return { result, costUsd: box.cost, calls: box.calls, cachedCalls: box.cached };
}

/* ---------------- ledger ---------------- */

export async function spendSoFar(): Promise<number> {
  await ready();
  const rows = await db.select({ total: sql<number>`coalesce(sum(${llmCalls.costUsd}), 0)::float8` }).from(llmCalls);
  return Number(rows[0]?.total ?? 0);
}

async function assertBudget() {
  const spent = await spendSoFar();
  if (spent >= cap()) throw new BudgetExceededError(spent, cap());
}

async function record(row: {
  purpose: string;
  model: string;
  tier: string;
  inputTokens?: number;
  outputTokens?: number;
  thinkingTokens?: number;
  ms?: number;
  cached?: boolean;
  ok?: boolean;
  error?: string | null;
}) {
  const costUsd = row.cached ? 0 : costFor(row.model, row.inputTokens ?? 0, (row.outputTokens ?? 0) + (row.thinkingTokens ?? 0));
  const box = costStore.getStore();
  if (box) {
    box.cost += costUsd;
    if (row.cached) box.cached += 1;
    else box.calls += 1;
  }
  try {
    await db.insert(llmCalls).values({
      id: id("llm"),
      purpose: row.purpose,
      model: row.model,
      tier: row.tier,
      inputTokens: row.inputTokens ?? 0,
      outputTokens: row.outputTokens ?? 0,
      thinkingTokens: row.thinkingTokens ?? 0,
      costUsd,
      ms: Math.round(row.ms ?? 0),
      cached: row.cached ?? false,
      ok: row.ok ?? true,
      error: row.error ? row.error.slice(0, 2000) : null,
    });
  } catch (e) {
    console.error("[ai] failed to write llm_calls row", e);
  }
}

/* ---------------- JSON helpers ---------------- */

/** zod -> JSON Schema that Gemini's responseJsonSchema accepts. */
export function toGeminiSchema(schema: z.ZodType<unknown>): Record<string, unknown> {
  const js = z.toJSONSchema(schema, { target: "draft-2020-12", unrepresentable: "any", io: "output" }) as Record<string, unknown>;
  const clean = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(clean);
    if (v && typeof v === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
        if (k === "$schema" || k === "$id") continue;
        out[k] = clean(val);
      }
      return out;
    }
    return v;
  };
  return clean(js) as Record<string, unknown>;
}

export function parseJsonLoose(text: string): unknown {
  let t = text.trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fence) t = fence[1];
  try {
    return JSON.parse(t);
  } catch {
    const start = t.search(/[[{]/);
    const end = Math.max(t.lastIndexOf("}"), t.lastIndexOf("]"));
    if (start >= 0 && end > start) return JSON.parse(t.slice(start, end + 1));
    throw new Error("Model reply was not JSON");
  }
}

function zodErrorText(err: z.ZodError): string {
  return err.issues
    .slice(0, 12)
    .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
    .join("; ");
}

/* ---------------- errors ---------------- */

interface ErrInfo {
  status: number;
  retryable: boolean;
  message: string;
}

function fullMessage(e: unknown): string {
  const anyE = e as { message?: string };
  return String(anyE?.message ?? e);
}

export function classify(e: unknown): ErrInfo {
  const anyE = e as { status?: number; code?: number; name?: string; message?: string };
  const message = fullMessage(e).slice(0, 2000);
  let status = Number(anyE?.status ?? anyE?.code ?? 0);
  if (!status) {
    const m = message.match(/\b(4\d\d|5\d\d)\b/);
    if (m) status = Number(m[1]);
  }
  const timeout = anyE?.name === "AbortError" || anyE?.name === "TimeoutError" || /\babort|timed? ?out\b/i.test(message);
  if (timeout || status === 504) return { status: 408, retryable: true, message: "timeout: " + message };
  if (status === 429 || status >= 500 || status === 404) return { status, retryable: true, message };
  if (/fetch failed|ECONNRESET|ETIMEDOUT|socket hang up|network/i.test(message)) return { status: 0, retryable: true, message };
  return { status, retryable: false, message };
}

export interface QuotaInfo {
  kind: "minute" | "day" | "zero" | "unknown";
  retryDelayMs: number | null;
  quotaIds: string[];
}

/** Reads a 429: QuotaFailure.violations[].quotaId / quotaValue and RetryInfo.retryDelay from the error body. */
export function parseQuota(e: unknown): QuotaInfo | null {
  const info = classify(e);
  const msg = fullMessage(e);
  if (info.status !== 429 && !/RESOURCE_EXHAUSTED/.test(msg)) return null;
  const quotaIds = [...msg.matchAll(/"quotaId"\s*:\s*"([^"]+)"/g)].map((m) => m[1]);
  const values = [...msg.matchAll(/"quotaValue"\s*:\s*"?(\d+)"?/g)].map((m) => Number(m[1]));
  const delay = msg.match(/"retryDelay"\s*:\s*"([\d.]+)s"/) ?? msg.match(/retry in ([\d.]+)\s*s/i);
  const retryDelayMs = delay ? Math.ceil(Number(delay[1]) * 1000) : null;
  let kind: QuotaInfo["kind"] = "unknown";
  if (values.some((v) => v === 0) || /\blimit:\s*0\b/.test(msg)) kind = "zero";
  else if (quotaIds.some((q) => /PerDay/i.test(q))) kind = "day";
  else if (quotaIds.some((q) => /PerMinute/i.test(q))) kind = "minute";
  return { kind, retryDelayMs, quotaIds };
}

/* ---------------- the real client ---------------- */

export function createGeminiAi(): Ai {
  let client: GoogleGenAI | null = null;
  const getClient = () => {
    if (!client) {
      const key = process.env.GEMINI_API_KEY;
      if (!key) throw new Error("GEMINI_API_KEY is not set (.env.local)");
      client = new GoogleGenAI({ apiKey: key });
    }
    return client;
  };
  /** (model|purpose) pairs whose schema the API rejected: ask for plain JSON mode with the schema in the prompt. */
  const noSchema = new Set<string>();
  const noThinking = new Set<string>();
  const basePurpose = (p: string) => p.split(":")[0];

  async function generateOnce(
    model: string,
    tier: Tier,
    purpose: string,
    system: string | undefined,
    prompt: string,
    jsonSchema: Record<string, unknown>,
    temperature: number | undefined,
    timeoutMs: number,
    quiet = false,
  ): Promise<string> {
    const gemma = isGemma(model);
    const thinking = thinkingFor(model, tier);
    const schemaKey = `${model}|${basePurpose(purpose)}`;
    const useSchema = !gemma && !noSchema.has(schemaKey);
    let contents = useSchema ? prompt : `${prompt}\n\nReturn JSON only, matching this JSON Schema:\n${JSON.stringify(jsonSchema)}`;
    if (gemma && system) contents = `${system}\n\n${contents}`;
    const config: Record<string, unknown> = {
      ...(!gemma ? { responseMimeType: "application/json" } : {}),
      ...(useSchema ? { responseJsonSchema: jsonSchema } : {}),
      ...(system && !gemma ? { systemInstruction: system } : {}),
      ...(temperature !== undefined ? { temperature } : {}),
      ...(!gemma && !noThinking.has(model) && thinking ? { thinkingConfig: thinking } : {}),
      httpOptions: { timeout: timeoutMs },
    };
    let t0 = Date.now();
    try {
      const res = await gate.run(() => {
        t0 = Date.now();
        return getClient().models.generateContent({ model, contents, config: { ...config, abortSignal: AbortSignal.timeout(timeoutMs) } });
      });
      const u = res.usageMetadata ?? {};
      const text = res.text ?? "";
      await record({
        purpose,
        model,
        tier,
        inputTokens: u.promptTokenCount ?? 0,
        outputTokens: u.candidatesTokenCount ?? 0,
        thinkingTokens: u.thoughtsTokenCount ?? 0,
        ms: Date.now() - t0,
        ok: Boolean(text),
        error: text ? null : `empty reply (finishReason ${res.candidates?.[0]?.finishReason ?? "?"})`,
      });
      if (!text) throw Object.assign(new Error(`empty reply from ${model}`), { status: 503, recorded: true });
      return text;
    } catch (e) {
      const info = classify(e);
      if (!(e as { recorded?: boolean }).recorded) {
        // A call about a private repo records the status only: an error message can carry words from the request.
        await record({ purpose, model, tier, ms: Date.now() - t0, ok: false, error: quiet ? `${info.status}` : `${info.status} ${info.message}` });
      }
      // A 400 about the schema ("too many states", unsupported keyword) or the thinking config: drop it and retry now.
      if (info.status === 400 && useSchema && /schema|too many states|response_json|responseJsonSchema|\$ref|additionalProperties/i.test(info.message)) {
        noSchema.add(schemaKey);
        throw Object.assign(new Error(`schema rejected by ${model}, retrying in JSON mode`), { retryNow: true });
      }
      if (info.status === 400 && !gemma && !noThinking.has(model) && /think/i.test(info.message)) {
        noThinking.add(model);
        throw Object.assign(new Error(`thinking config rejected by ${model}, retrying without`), { retryNow: true });
      }
      throw e;
    }
  }

  /** Tries each model in the planned chain. Returns the raw text and the model that answered. */
  async function generate(
    tier: Tier,
    purpose: string,
    system: string | undefined,
    prompt: string,
    jsonSchema: Record<string, unknown>,
    temperature: number | undefined,
    deadline: number | null,
    scarce: ScarceMode,
    quiet = false,
  ): Promise<{ text: string; model: string }> {
    let lastErr: unknown = null;
    const promptChars = (system?.length ?? 0) + prompt.length + JSON.stringify(jsonSchema).length;
    const rounds = deadline === null ? 4 : 1;
    for (let round = 0; round < rounds; round++) {
      const chain = await planChain(tier, scarce, promptChars);
      let anyLive = false;
      for (const model of chain) {
        if (await exhaustedUntil(model)) continue;
        if (!modelUsable(model)) continue;
        let transient = 0;
        let perMinute = 0;
        let quick = 0;
        // A balanced lite model with no slot left this minute hands the call to the next lite model in the chain
        // instead of waiting for the minute to turn over (two lite models give 28 calls a minute, not 14).
        const altLite = BALANCE.has(model) && chain.slice(chain.indexOf(model) + 1).some((m) => BALANCE.has(m));
        let tries = 0;
        for (;;) {
          if (deadline !== null && Date.now() > deadline - 1000) break;
          await assertBudget();
          // Estimate: prompt at ~4 chars a token, plus room for the reply and its thinking.
          const slot = await acquireSlot(model, deadline, Math.ceil(promptChars / 4) + (tier === "smart" ? 6000 : 3000), altLite && tries++ === 0);
          if (slot === "day") break; // today's budget for this model is spent: never fire a call that would fail
          anyLive = true;
          if (slot === "busy") break;
          if (slot === "deadline") break;
          const timeoutMs = deadline === null ? TIMEOUT_MS[tier] : Math.max(3000, Math.min(TIMEOUT_MS[tier], deadline - Date.now()));
          try {
            const text = await generateOnce(model, tier, purpose, system, prompt, jsonSchema, temperature, timeoutMs, quiet);
            return { text, model };
          } catch (e) {
            lastErr = e;
            if (e instanceof BudgetExceededError) throw e;
            if ((e as { retryNow?: boolean }).retryNow && ++quick <= 3) continue;
            const q = parseQuota(e);
            if (q) {
              if (q.kind === "day" || q.kind === "zero") {
                await markExhausted(model, `${q.kind}: ${q.quotaIds.join(",") || classify(e).message}`);
                break;
              }
              // Per-minute (or unspecified): wait the server's delay and retry the same model.
              const wait = (q.retryDelayMs ?? 20_000) + jitter(1500);
              if (++perMinute > 6 || (deadline !== null && Date.now() + wait > deadline)) break;
              await sleep(wait);
              continue;
            }
            const info = classify(e);
            if (info.status === 404) break; // model not available on this key
            if (!info.retryable) break; // other 400s: try the next model
            // 503 / UNAVAILABLE and other transient errors: one quick retry, then the model sits out a few minutes
            // and the call moves to the next model, so one overloaded model never stalls a build.
            if (++transient > 1) {
              tripBreaker(model, info.status === 408 ? 10 * 60_000 : 3 * 60_000);
              break;
            }
            await sleep(1500 + jitter());
          }
        }
      }
      if (deadline !== null) throw new ModelBusyError();
      if (!anyLive) {
        const states = await Promise.all(chain.map(async (m) => [m, await exhaustedUntil(m)] as const));
        const left = await dayRemaining(chain);
        if (chain.every((m) => states.find(([x]) => x === m)?.[1] || (left.get(m) ?? 0) <= 0)) {
          throw new Error(`[ai] every usable ${tier} model is out of quota for today (resets ${nextPacificMidnight().toISOString()}): ${chain.join(", ")}.`);
        }
        breaker.clear(); // only breaker-tripped models left: give them another go after a pause
      }
      await sleep(20_000 + jitter(5000));
    }
    throw lastErr instanceof Error ? lastErr : new Error(String(lastErr ?? `[ai] no ${tier} model answered`));
  }

  function cacheKeys(o: JsonRequest<unknown>, jsonSchema: Record<string, unknown>): { key: string; legacy: string[] } {
    const key = sha(JSON.stringify([CACHE_VERSION, basePurpose(o.purpose), o.system ?? "", o.prompt, jsonSchema, o.temperature ?? null]));
    // Entries written before the shared cache key (v1 keys included tier and model).
    const legacyModels = uniq(["gemini-3.6-flash", "gemini-3.8-flash", ...CHAINS[o.tier]]);
    const legacy = legacyModels.map((m) => sha(JSON.stringify(["v1", o.tier, m, o.system ?? "", o.prompt, jsonSchema, o.temperature ?? null])));
    for (const sys of o.acceptCachedFrom ?? []) legacy.unshift(sha(JSON.stringify([CACHE_VERSION, basePurpose(o.purpose), sys, o.prompt, jsonSchema, o.temperature ?? null])));
    return { key, legacy };
  }

  return {
    async json<T>(o: JsonRequest<T>): Promise<T> {
      await ready();
      const deadline = o.interactive ? Date.now() + INTERACTIVE_DEADLINE_MS : null;
      const scarce: ScarceMode = o.scarce ?? (o.interactive ? "allow" : "avoid");
      const jsonSchema = toGeminiSchema(o.schema as z.ZodType<unknown>);
      const { key, legacy } = cacheKeys(o as JsonRequest<unknown>, o.cacheSchema ? toGeminiSchema(o.cacheSchema) : jsonSchema);
      // GEMINI_CACHE_READ=off re-asks the model (results are still saved): for measuring latency or a prompt change.
      const hits = process.env.GEMINI_CACHE_READ === "off" ? [] : await db.select().from(llmCache).where(inArray(llmCache.key, [key, ...legacy]));
      hits.sort((a, b) => (a.key === key ? -1 : b.key === key ? 1 : 0));
      for (const h of hits) {
        const parsed = o.schema.safeParse(h.response);
        if (parsed.success) {
          await record({ purpose: o.purpose, model: h.model, tier: o.tier, cached: true });
          if (h.key !== key || (o.cacheOwner && h.sourceId !== o.cacheOwner)) await saveCache(key, h.model, o.purpose, parsed.data, o.cacheOwner);
          return parsed.data;
        }
      }

      // cacheOwner marks a call about a private repo (D14): its llm_calls rows keep no error text.
      const quiet = !!o.cacheOwner;
      let { text, model } = await generate(o.tier, o.purpose, o.system, o.prompt, jsonSchema, o.temperature, deadline, scarce, quiet);
      let problem: string;
      try {
        const parsed = o.schema.safeParse(parseJsonLoose(text));
        if (parsed.success) {
          await saveCache(key, model, o.purpose, parsed.data, o.cacheOwner);
          return parsed.data;
        }
        problem = zodErrorText(parsed.error);
      } catch (e) {
        problem = e instanceof Error ? e.message : String(e);
      }

      // One repair attempt with the validation error appended.
      const repairPrompt = `${o.prompt}\n\n---\nYour previous reply did not match the required JSON schema.\nProblems: ${problem}\nPrevious reply (truncated):\n${text.slice(0, 6000)}\n\nReturn the corrected JSON only.`;
      ({ text, model } = await generate(o.tier, o.purpose + ":repair", o.system, repairPrompt, jsonSchema, o.temperature, deadline, scarce, quiet));
      let parsedAgain: ReturnType<typeof o.schema.safeParse>;
      try {
        parsedAgain = o.schema.safeParse(parseJsonLoose(text));
      } catch (e) {
        // A parse error quotes the reply, and a reply about a private repo can quote its code.
        throw new Error(`[ai] ${o.purpose}: model output was not JSON twice${quiet ? "" : `: ${e instanceof Error ? e.message : e}`}`);
      }
      if (!parsedAgain.success) throw new Error(`[ai] ${o.purpose}: model output failed validation twice${quiet ? "" : `: ${zodErrorText(parsedAgain.error)}`}`);
      await saveCache(key, model, o.purpose, parsedAgain.data, o.cacheOwner);
      return parsedAgain.data;
    },

    async embed(texts: string[], opts: { interactive?: boolean } = {}): Promise<number[][]> {
      await ready();
      if (texts.length === 0) return [];
      const deadline = opts.interactive ? Date.now() + INTERACTIVE_DEADLINE_MS : null;
      const model = MODELS.embed;
      const keys = texts.map((t) => sha(JSON.stringify(["v1", "embed", model, EMBED_DIM, t])));
      const out: (number[] | null)[] = texts.map(() => null);
      const uniqueKeys = uniq(keys);
      for (let i = 0; i < uniqueKeys.length; i += 500) {
        const rows = await db.select().from(llmCache).where(inArray(llmCache.key, uniqueKeys.slice(i, i + 500)));
        const byKey = new Map(rows.map((r) => [r.key, r.response as number[]]));
        keys.forEach((k, j) => {
          const v = byKey.get(k);
          if (v && Array.isArray(v) && v.length === EMBED_DIM) out[j] = v;
        });
      }
      const missingIdx = [...new Set(out.map((v, j) => (v ? -1 : j)).filter((j) => j >= 0))];
      const cachedCount = texts.length - missingIdx.length;
      if (cachedCount > 0) await record({ purpose: "embed", model, tier: "embed", cached: true });

      // Dedupe identical texts inside this call.
      const firstByKey = new Map<string, number>();
      const todo: number[] = [];
      for (const j of missingIdx) {
        if (!firstByKey.has(keys[j])) {
          firstByKey.set(keys[j], j);
          todo.push(j);
        }
      }
      // Many texts per request, capped near 8K tokens so the 30K tokens a minute limit never bites.
      const batches: number[][] = [];
      let cur: number[] = [];
      let chars = 0;
      for (const j of todo) {
        const len = Math.min(texts[j].length, 8000);
        if (cur.length && (cur.length >= 100 || chars + len > EMBED_BATCH_CHARS)) {
          batches.push(cur);
          cur = [];
          chars = 0;
        }
        cur.push(j);
        chars += len;
      }
      if (cur.length) batches.push(cur);
      for (const batch of batches) {
        const vectors = await embedBatch(model, batch.map((j) => texts[j].slice(0, 8000)), deadline);
        for (let b = 0; b < batch.length; b++) {
          const j = batch[b];
          out[j] = vectors[b];
          await saveCache(keys[j], model, "embed", vectors[b]);
        }
      }
      return out.map((v, j) => v ?? out[firstByKey.get(keys[j]) ?? j] ?? []) as number[][];
    },
  };

  async function embedBatch(model: string, batch: string[], deadline: number | null): Promise<number[][]> {
    let lastErr: unknown;
    for (let attempt = 0; attempt < 8; attempt++) {
      const ex = await exhaustedUntil(model);
      if (ex) throw new Error(`[ai] ${model} is out of quota until ${ex.toISOString()}`);
      if (deadline !== null && Date.now() > deadline) throw new ModelBusyError();
      await assertBudget();
      const slot = await acquireSlot(model, deadline, Math.ceil(batch.reduce((n, t) => n + t.length, 0) / 4));
      if (slot === "day") throw new Error(`[ai] ${model}: today's request budget is spent (resets ${nextPacificMidnight().toISOString()})`);
      if (slot === "deadline") throw new ModelBusyError();
      const t0 = Date.now();
      try {
        const res = await gate.run(() =>
          getClient().models.embedContent({
            model,
            // One Content per text; a bare string array is merged into a single embedding by gemini-embedding-2.
            contents: batch.map((text) => ({ role: "user", parts: [{ text }] })),
            config: { outputDimensionality: EMBED_DIM, abortSignal: AbortSignal.timeout(60_000) },
          }),
        );
        const vecs = (res.embeddings ?? []).map((e) => normalize(e.values ?? []));
        if (vecs.length !== batch.length) throw Object.assign(new Error(`embedding count mismatch ${vecs.length}/${batch.length}`), { status: 503 });
        // gemini-embedding-2 reports usage; otherwise estimate at 4 chars per token.
        const usage = (res as unknown as { usageMetadata?: { promptTokenCount?: number } }).usageMetadata;
        const tokens = usage?.promptTokenCount ?? Math.ceil(batch.reduce((n, t) => n + t.length, 0) / 4);
        await record({ purpose: "embed", model, tier: "embed", inputTokens: tokens, ms: Date.now() - t0 });
        return vecs;
      } catch (e) {
        lastErr = e;
        const info = classify(e);
        await record({ purpose: "embed", model, tier: "embed", ms: Date.now() - t0, ok: false, error: `${info.status} ${info.message}` });
        const q = parseQuota(e);
        if (q && (q.kind === "day" || q.kind === "zero")) {
          await markExhausted(model, `${q.kind}: ${q.quotaIds.join(",")}`);
          throw e;
        }
        if (!info.retryable) throw e;
        const wait = q ? (q.retryDelayMs ?? 20_000) + jitter(1500) : Math.min(30_000, 2000 * 2 ** attempt) + jitter();
        if (deadline !== null && Date.now() + wait > deadline) throw new ModelBusyError();
        await sleep(wait);
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
  }
}

function normalize(v: number[]): number[] {
  let n = 0;
  for (const x of v) n += x * x;
  n = Math.sqrt(n) || 1;
  return v.map((x) => x / n);
}

async function saveCache(key: string, model: string, purpose: string, response: unknown, sourceId?: string) {
  try {
    // GEMINI_CACHE_WRITE=replace pins the new answer (a re-ask on a better model) so later builds replay it;
    // by default the first answer for a prompt is kept.
    const owner = sourceId ? { sourceId } : {};
    const q = db.insert(llmCache).values({ key, model, purpose, response: response as object, ...owner });
    if (process.env.GEMINI_CACHE_WRITE === "replace") await q.onConflictDoUpdate({ target: llmCache.key, set: { model, purpose, response: response as object, ...owner } });
    else if (sourceId) await q.onConflictDoUpdate({ target: llmCache.key, set: owner });
    else await q.onConflictDoNothing();
  } catch (e) {
    // A failed write's error can carry the row it tried to write; for a private repo's answer, only its name is logged.
    if (sourceId) console.error(`[ai] cache write failed (${e instanceof Error ? e.name : "error"})`);
    else console.error("[ai] cache write failed", e);
  }
}

/** Cosine similarity for unit vectors (works for any vectors). */
export function cosine(a: number[], b: number[]): number {
  let dot = 0,
    na = 0,
    nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/** The real client, created on first use. */
export const ai: Ai = (() => {
  let inner: Ai | null = null;
  const get = () => (inner ??= createGeminiAi());
  return {
    json: (o) => get().json(o),
    embed: (t, opts) => get().embed(t, opts),
  };
})();
