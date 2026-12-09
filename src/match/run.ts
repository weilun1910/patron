/**
 * Match run bookkeeping: creates the run row, runs the pipeline in the background, persists candidates,
 * view logs and stats, and writes run events. Works from a Next.js route handler / server action and from scripts.
 */
import { and, desc, eq, sql } from "drizzle-orm";
import type { Ai } from "../ai/gemini";
import { id as newId } from "../core/ids";
import type { MatchRun, Requirement, RoleSpec } from "../core/types";
import { db, ready } from "../db/client";
import { candidates, matchRuns, roles, startups, viewLogs } from "../db/schema/matching";
import { searchInputs } from "../learning/notes";
import { strictMatchEmitter } from "./events";
import { runPipeline, type MatchOutcome } from "./pipeline";
import { runIsStalled } from "./activity";
import type { Shortfall } from "./score";
import { loadPool } from "./store";
import { keepAlive } from "../core/keep-alive";
import { leased, leaseHeld, openLease } from "../server/run-lease";

type Jobs = Map<string, Promise<MatchRunRecord>>;
const g = globalThis as unknown as { __patronMatchJobs?: Jobs };
const jobs: Jobs = (g.__patronMatchJobs ??= new Map());

export interface RunDeps {
  ai?: Ai;
  emit?: (runId: string, type: string, data: Record<string, unknown>) => Promise<void>;
  flush?: (runId: string) => Promise<void>;
  trackCost?: <T>(fn: () => Promise<T>) => Promise<{ result: T; costUsd: number }>;
  judgeTier?: "fast" | "smart";
}

async function defaultDeps(d: RunDeps) {
  const gem = d.ai && d.trackCost ? null : await import("../ai/gemini");
  const ev = d.emit && d.flush ? null : await import("../server/events");
  return {
    ai: d.ai ?? gem!.ai,
    emit: d.emit ?? ev!.emit,
    flush: d.flush ?? ev!.flushEvents,
    trackCost: d.trackCost ?? (gem ? gem.trackCost : async <T,>(fn: () => Promise<T>) => ({ result: await fn(), costUsd: 0 })),
    judgeTier: d.judgeTier ?? ((process.env.PATRON_JUDGE_TIER as "fast" | "smart" | undefined) || "smart"),
  };
}

export type MatchRunRecord = MatchRun & {
  note: string | null;
  /** The requirements this run judged, as they were when it started (null for runs from before 9 Dec 2026). */
  requirements: Requirement[] | null;
  /** Why a finished shortlist is short, as data; ids refer to `requirements`. null when full, running or failed. */
  shortfall: Shortfall | null;
  /** The shortlist size the founder asked for when this run started (null for runs from before it was saved). */
  shortlistSize: number | null;
  /** The ids of the founder notes this run read (src/learning/notes.ts). Empty for runs from before notes. */
  noteIds: string[];
};

export function toMatchRun(r: typeof matchRuns.$inferSelect): MatchRunRecord {
  const stats = (r.stats ?? {}) as { requirements?: unknown; shortfall?: unknown; shortlistSize?: unknown; notes?: { ids?: unknown } };
  const noteIds = Array.isArray(stats.notes?.ids) ? (stats.notes.ids as unknown[]).filter((x): x is string => typeof x === "string") : [];
  const snap = stats.requirements;
  const sf = stats.shortfall as Shortfall | null | undefined;
  return {
    id: r.id,
    roleId: r.roleId,
    status: r.status as MatchRun["status"],
    pool: r.pool,
    eligible: r.eligible,
    judged: r.judged,
    shortlisted: r.shortlisted,
    filteredBy: r.filteredBy ?? {},
    costUsd: Math.round(r.costUsd * 10000) / 10000,
    startedAt: r.startedAt.toISOString(),
    finishedAt: r.finishedAt ? r.finishedAt.toISOString() : null,
    note: r.note ?? null,
    requirements: Array.isArray(snap) ? (snap as Requirement[]) : null,
    shortfall: r.status === "done" && sf && typeof sf === "object" && typeof sf.read === "number" ? sf : null,
    shortlistSize: typeof stats.shortlistSize === "number" ? stats.shortlistSize : null,
    noteIds,
  };
}

/** What a run that went silent is marked with when a new search replaces it. */
export const ABANDONED_NOTE = "This search stopped before it finished, so Patron started a new one.";
export const SUPERSEDED_NOTE = "The requirements changed during this search, so Patron started a new one on the new list.";

/** The requirement list a run judges, compared by what matters to the judge. */
export function requirementsKey(reqs: Requirement[]): string {
  return JSON.stringify(reqs.map((q) => [q.id, q.text.trim(), q.kind, q.weight]));
}

/**
 * Creates the run row and returns its id. The caller decides whether to await the work. With `founder` set (a
 * founder pressed search): the startup must be verified, and a run still alive for this role (an event in the last
 * STALL_MS, the same rule the poll route uses) is returned instead of a second one. A running run that went silent
 * is marked failed first, then replaced. A per-role advisory lock makes two clicks race-free.
 */
async function createRun(
  roleId: string,
  opts: { founder?: boolean } = {},
): Promise<{ runId: string; role: typeof roles.$inferSelect; startup: typeof startups.$inferSelect; existing: boolean }> {
  await ready();
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"match:" + roleId}))`);
    const [role] = await tx.select().from(roles).where(eq(roles.id, roleId));
    if (!role) throw new Error("Role not found");
    if (role.status !== "open" && role.status !== "matched") throw new Error("Open the role before matching");
    const [startup] = await tx.select().from(startups).where(eq(startups.id, role.startupId));
    if (!startup) throw new Error("Startup not found");
    if (startup.removedAt) throw new Error("This startup was removed from Patron, so its roles can't be searched.");
    if (opts.founder) {
      if (!startup.verified) throw new Error("Verify your work email before searching.");
      const running = await tx.select().from(matchRuns).where(and(eq(matchRuns.roleId, roleId), eq(matchRuns.status, "running"))).orderBy(desc(matchRuns.startedAt));
      const current = requirementsKey((role.spec as RoleSpec).requirements);
      for (const r of running) {
        // Runs from before the snapshot existed carry no list; they count as the same search.
        const snap = ((r.stats ?? {}) as { requirements?: Requirement[] }).requirements;
        const sameList = !Array.isArray(snap) || requirementsKey(snap) === current;
        const stalled = await runIsStalled(r, tx);
        if (!stalled && sameList) return { runId: r.id, role, startup, existing: true };
        // A silent run, or one judging a list the founder has since changed, is closed; its worker stops at its next write.
        await tx
          .update(matchRuns)
          .set(
            stalled
              ? { status: "failed", error: "stalled: no activity for 5 minutes", note: ABANDONED_NOTE, finishedAt: new Date() }
              : { status: "failed", error: "superseded: requirements changed", note: SUPERSEDED_NOTE, finishedAt: new Date() },
          )
          .where(and(eq(matchRuns.id, r.id), eq(matchRuns.status, "running")));
      }
    }
    const runId = newId("run");
    // Snapshot the requirements judged by this run, so later edits never relabel its levels and notes.
    await tx.insert(matchRuns).values({ id: runId, roleId, status: "running", stats: { requirements: (role.spec as RoleSpec).requirements, shortlistSize: role.shortlistSize } });
    return { runId, role, startup, existing: false };
  });
}

async function execute(runId: string, role: typeof roles.$inferSelect, startup: typeof startups.$inferSelect, d: RunDeps): Promise<MatchRunRecord> {
  const deps = await defaultDeps(d);
  const emit = strictMatchEmitter(runId, deps.emit);
  const t0 = Date.now();
  try {
    // The founder's feedback for this role and the company's notes (src/learning/notes.ts). Never another company's.
    const inputs = await searchInputs({ id: role.id, startupId: startup.id, spec: role.spec as RoleSpec });
    const pool = await loadPool(role.id);
    const { result, costUsd } = await deps.trackCost(() =>
      runPipeline(
        {
          runId,
          role: { id: role.id, title: role.title, type: role.type as "internship" | "full_time", spec: role.spec as RoleSpec, shortlistSize: role.shortlistSize },
          startup: { id: startup.id, name: startup.name, domain: startup.domain, website: startup.website, stage: startup.stage as never, industry: startup.industry, oneLiner: startup.oneLiner },
          pool,
          feedback: inputs.feedback,
          companyNotes: inputs.companyNotes,
        },
        { ai: deps.ai, emit, judgeTier: deps.judgeTier, judgeConcurrency: Number(process.env.PATRON_JUDGE_CONCURRENCY || 6) },
      ),
    );
    const saved = await persist(runId, role, startup.id, result, costUsd, Date.now() - t0, inputs.noteIds);
    if (saved) await emit("run.finished", { shortlisted: result.shortlisted, judged: result.judged, costUsd: Math.round(costUsd * 10000) / 10000, ms: Date.now() - t0 });
    else console.warn(`[match] run ${runId} was closed while it worked (replaced or superseded); its results were not saved`);
    await deps.flush(runId);
    const [row] = await db.select().from(matchRuns).where(eq(matchRuns.id, runId));
    return toMatchRun(row);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error(`[match] run ${runId} failed:`, message);
    // The person-readable reason goes in note, so a reload still says why; the raw error stays in error.
    const failed = await db
      .update(matchRuns)
      .set({ status: "failed", error: message.slice(0, 2000), note: publicMessage(message), finishedAt: new Date() })
      .where(and(eq(matchRuns.id, runId), eq(matchRuns.status, "running"), leaseHeld(runId)))
      .returning({ id: matchRuns.id });
    if (failed.length) await emit("run.failed", { message: publicMessage(message) });
    await deps.flush(runId);
    const [row] = await db.select().from(matchRuns).where(eq(matchRuns.id, runId));
    return toMatchRun(row);
  }
}

function publicMessage(m: string): string {
  if (/spend cap/i.test(m)) return "Matching stopped: the AI budget for tonight is used up.";
  if (/out of quota/i.test(m)) return "Matching paused: Patron's AI quota for today is used up. It resets at midnight Pacific time (3 AM Eastern).";
  if (/timeout|timed out|503|overload|high demand/i.test(m)) return "Matching failed: the AI model was overloaded. Try again in a minute.";
  return "Matching failed. Try again.";
}

/**
 * Saves a finished run in one transaction, only while the run is still "running". A worker that went silent and
 * was replaced (or whose list was superseded) finds its run closed and writes nothing. Returns false then. So does a
 * pass whose run a newer pass took over (src/server/run-lease.ts).
 */
async function persist(runId: string, role: typeof roles.$inferSelect, startupId: string, r: MatchOutcome, costUsd: number, ms: number, noteIds: string[] = []): Promise<boolean> {
  return db.transaction(async (db) => {
    const [live] = await db.select({ status: matchRuns.status }).from(matchRuns).where(and(eq(matchRuns.id, runId), leaseHeld(runId))).for("update");
    if (live?.status !== "running") return false;
    if (r.candidates.length) {
      await db.insert(candidates).values(
        r.candidates.map((c) => ({
          id: c.id,
          matchRunId: runId,
          roleId: role.id,
          studentId: c.studentId,
          alias: c.alias,
          rank: c.rank,
          score: c.score,
          workFit: c.workFit,
          mutualFit: c.mutualFit,
          verdict: c.verdict,
          filterReason: c.filterReason,
          headline: c.headline,
          why: c.why,
          gaps: c.gaps,
          requirementResults: c.requirementResults,
          previews: c.previews,
          debug: (c.debug ?? null) as Record<string, unknown> | null,
        })),
      );
    }
    const shortlisted = r.candidates.filter((c) => c.verdict === "shortlisted");
    if (shortlisted.length) {
      await db.insert(viewLogs).values(
        shortlisted.map((c) => ({ id: newId("view"), studentId: c.studentId, startupId, roleId: role.id, what: "anonymized_summary" })),
      );
    }
    const ex = r.explain;
    const sum = (k: keyof (typeof ex)[number]) => ex.reduce((n, x) => n + (typeof x[k] === "number" ? (x[k] as number) : 0), 0);
    await db
      .update(matchRuns)
      .set({
        status: "done",
        pool: r.pool,
        eligible: r.eligible,
        judged: r.judged,
        shortlisted: r.shortlisted,
        filteredBy: r.filteredBy,
        costUsd,
        note: r.note,
        finishedAt: new Date(),
        stats: {
          requirements: (role.spec as RoleSpec).requirements,
          shortlistSize: role.shortlistSize,
          shortfall: r.shortfall,
          ms,
          explained: ex.length,
          linesProposed: sum("proposed"),
          linesPassedFirst: sum("passedFirst"),
          linesFixed: sum("fixed"),
          linesDropped: sum("dropped"),
          idFails: sum("idFails"),
          lintFails: sum("lintFails"),
          numberFails: sum("numberFails"),
          supportFails: sum("supportFails"),
          echoFails: sum("echoFails"),
          headlineFallbacks: ex.filter((x) => x.headlineFallback).length,
          secondLooks: r.secondLook.ran,
          secondLookFailures: r.secondLook.failed,
          secondLookLifts: r.secondLook.lifted,
          secondLookQualified: r.secondLook.qualified,
          // The notes from founder feedback this search read (src/learning/notes.ts).
          notes: { ids: noteIds },
        },
      })
      .where(and(eq(matchRuns.id, runId), eq(matchRuns.status, "running")));
    if (role.status === "open") await db.update(roles).set({ status: "matched" }).where(eq(roles.id, role.id));
    return true;
  });
}

/** Runs a match and waits for it (scripts, eval). */
export async function runMatch(roleId: string, d: RunDeps = {}): Promise<MatchRunRecord> {
  const { runId, role, startup } = await createRun(roleId);
  const p = execute(runId, role, startup, d);
  jobs.set(runId, p);
  try {
    return await p;
  } finally {
    jobs.delete(runId);
  }
}

/**
 * Starts a match and returns at once. The work continues in the background: the promise is held on globalThis
 * (so it is not collected and survives hot reloads), and when called inside a Next.js request it is also
 * registered with `after()`, so the platform keeps the function alive until it finishes.
 */
export async function startMatch(roleId: string, d: RunDeps = {}): Promise<{ runId: string }> {
  const { runId, role, startup, existing } = await createRun(roleId, { founder: true });
  if (existing) return { runId };
  // The lease lets the page following this search start it again if the host cuts it off (src/server/resume.ts).
  const worker = await openLease(runId);
  const p: Promise<MatchRunRecord> = leased(runId, worker, () => execute(runId, role, startup, d)).finally(() => {
    if (jobs.get(runId) === p) jobs.delete(runId);
  });
  jobs.set(runId, p);
  p.catch(() => {});
  try {
    const { after } = await import("next/server");
    after(() => p.then(() => undefined));
  } catch {
    // Not inside a request scope (scripts, tests): the held promise keeps the process busy until it finishes.
  }
  return { runId };
}

/**
 * Starts a search again under the same run id, after the pass before it was cut off. The caller has taken over the
 * run's lease as `worker` and checked that the run is still running on the same requirements (src/server/resume.ts).
 * Returns once the job is registered. The new pass starts from the beginning and replays cached model answers.
 */
export async function resumeMatch(runId: string, worker: string, d: RunDeps = {}): Promise<void> {
  const p: Promise<MatchRunRecord> = leased(runId, worker, async () => {
    const [run] = await db.select().from(matchRuns).where(eq(matchRuns.id, runId));
    const [role] = run ? await db.select().from(roles).where(eq(roles.id, run.roleId)) : [];
    const [startup] = role ? await db.select().from(startups).where(eq(startups.id, role.startupId)) : [];
    if (!run || !role || !startup) throw new Error(`Search ${runId} can't be resumed: its role or startup is gone`);
    return execute(runId, role, startup, d);
  }).finally(() => {
    if (jobs.get(runId) === p) jobs.delete(runId);
  });
  jobs.set(runId, p);
  p.catch((e) => console.error(`[match] resumed run ${runId} failed:`, e instanceof Error ? e.message : e));
  await keepAlive(p);
}

/** Waits for a background run started in this process (scripts and tests). */
export async function waitForRun(runId: string): Promise<MatchRunRecord | null> {
  const p = jobs.get(runId);
  if (p) return p;
  const [row] = await db.select().from(matchRuns).where(eq(matchRuns.id, runId));
  return row ? toMatchRun(row) : null;
}

export async function latestRun(roleId: string, status?: "done"): Promise<typeof matchRuns.$inferSelect | null> {
  const rows = await db
    .select()
    .from(matchRuns)
    .where(status ? and(eq(matchRuns.roleId, roleId), eq(matchRuns.status, status)) : eq(matchRuns.roleId, roleId))
    .orderBy(desc(matchRuns.startedAt))
    .limit(1);
  return rows[0] ?? null;
}
