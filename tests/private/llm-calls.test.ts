/**
 * A call about a private repo leaves no words from the request or the reply in llm_calls rows or in the error it
 * throws, on the TEST database. Google's client is replaced by a fake that fails every request with an error quoting
 * the request, so nothing leaves this machine (the key below is a placeholder the fake never sends anywhere).
 * Skipped when no test database is reachable.
 */
import "../../src/core/env";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { testDbReachable } from "./helpers";

const ok = await testDbReachable();
if (ok) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

const fake = vi.hoisted(() => ({ requests: 0, reply: null as string | null }));
vi.mock("@google/genai", async (orig) => {
  const real = (await orig()) as Record<string, unknown>;
  class FakeGenAI {
    models = {
      generateContent: async (req: { contents: unknown }) => {
        fake.requests++;
        if (fake.reply !== null) return { text: fake.reply, usageMetadata: {} };
        throw Object.assign(new Error(`INVALID_ARGUMENT: could not read the request near ${String(req.contents).slice(0, 400)}`), { status: 400 });
      },
    };
  }
  return { ...real, GoogleGenAI: FakeGenAI };
});

const WORD = ["vel", "trane", "ssa"].join("");
const PROMPT = `// ${WORD} keeps every failed payout in a queue ${Date.now()}`;

describe.skipIf(!ok)("llm_calls rows for a private repo (test database)", () => {
  let db: typeof import("../../src/db/client")["db"];
  let core: typeof import("../../src/db/schema/core");
  let orm: typeof import("drizzle-orm");
  let gemini: typeof import("../../src/ai/gemini");

  const rows = async (purpose: string) => (await db.select().from(core.llmCalls).where(orm.eq(core.llmCalls.purpose, purpose))).map((r) => JSON.stringify(r));

  beforeAll(async () => {
    vi.stubEnv("GEMINI_API_KEY", "placeholder-for-the-fake-client");
    vi.stubEnv("GEMINI_SPEND_CAP_USD", "1000");
    // Earlier runs' slots count toward the per-minute and per-day limits: lift them, so every model gets the call.
    const high = "gemini-3.5-flash-lite=100000,gemini-3.1-flash-lite=100000,gemma-4-31b-it=100000";
    vi.stubEnv("GEMINI_RPM", high);
    vi.stubEnv("GEMINI_RPD", high);
    vi.stubEnv("GEMINI_FAST_MODELS", "gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemma-4-31b-it");
    const client = await import("../../src/db/client");
    await client.ready();
    db = client.db;
    core = await import("../../src/db/schema/core");
    orm = await import("drizzle-orm");
    gemini = await import("../../src/ai/gemini");
  });

  afterAll(async () => {
    if (db) await db.delete(core.llmCalls).where(orm.like(core.llmCalls.purpose, "tst:llm%"));
    vi.unstubAllEnvs();
  });

  it("records the status only, while an ordinary call keeps the message", async () => {
    const ai = gemini.createGeminiAi();
    const schema = z.object({ a: z.string() });
    await expect(ai.json({ purpose: "tst:llm-public", tier: "fast", prompt: PROMPT, schema, interactive: true })).rejects.toThrow();
    await expect(ai.json({ purpose: "tst:llm-private", tier: "fast", prompt: `${PROMPT} again`, schema, cacheOwner: "src_tst_llm", interactive: true })).rejects.toThrow();
    expect(fake.requests).toBeGreaterThan(1);
    const pub = await rows("tst:llm-public");
    const priv = await rows("tst:llm-private");
    expect(pub.some((r) => r.includes(WORD))).toBe(true); // the fake's error did reach the row
    expect(priv.length).toBeGreaterThan(0);
    expect(priv.filter((r) => r.includes(WORD))).toEqual([]);
  });

  it("throws without quoting a reply that isn't JSON", async () => {
    fake.reply = `not json: ${WORD} retries the payout`;
    const ai = gemini.createGeminiAi();
    const schema = z.object({ a: z.string() });
    const err = await ai.json({ purpose: "tst:llm-private-reply", tier: "fast", prompt: `${PROMPT} reply`, schema, cacheOwner: "src_tst_llm", interactive: true }).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).not.toContain(WORD);
    expect((await rows("tst:llm-private-reply")).filter((r) => r.includes(WORD))).toEqual([]);
    fake.reply = null;
  });
});
