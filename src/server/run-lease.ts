/**
 * Leases: how a profile build, re-check or search that was cut off gets picked back up.
 *
 * A host can stop a function partway through a job. On Vercel's free Hobby plan that happens at 300 seconds, and a big
 * build can need about six minutes. So a job started from the app holds a lease on its run: a row in `run_leases` that it
 * renews every BEAT_MS while it works. When the row has gone DEAD_MS without a beat, the job is gone, and the page
 * following the run starts it again under the same run id (src/server/resume.ts). The second pass replays every model
 * answer the first one finished from the cache, so it only pays for what was left. After MAX_ATTEMPTS passes in all
 * the run is marked failed instead.
 *
 * Scripts (the seeds, the eval, `runMatch`, `buildProfile` called directly) hold no lease, and a run with no lease row
 * is never picked up. That way a seed rebuilding a student can never start a second job from someone's open page.
 *
 * Every call here is best effort. If the table is missing or the database hiccups, the job runs exactly as it did
 * before leases existed, and the log says so.
 *
 * Fencing. A host may freeze a function instead of killing it, so the old pass (A) can wake up later next to the new one
 * (B). Inside `leased`, the job runs with its worker id in an AsyncLocalStorage context, so code deep in a pipeline can
 * tell which pass is writing without anything being passed down. Three writes check that the pass still holds the
 * lease, in the same SQL statement as the write: every event (`emit`), the profile run's final status (`finishRun` in
 * src/profile/build.ts), and a search's final status (`persist` and the failure update in src/match/run.ts). A pass
 * that finds the lease gone, at a write or at a renewal, is fenced: its later events are dropped in this process
 * without asking the database. Fencing is by worker id, so when A and B run in the same process, A's late renewal
 * fences only A. Nothing else is stopped: A keeps running until its pipeline ends, and its other writes land.
 *
 * What A's final status write does once B has taken over, by kind of job:
 *
 * - Profile build and re-check (`finishRun`). Before leases this write was unconditional, so a pass that woke up late
 *   could turn B's "done" into "failed" (for example when its model call errored after the freeze). Now it only lands
 *   while the pass still holds the lease. If A writes before the takeover, A is still the owner, the run ends with A's
 *   result and nothing is resumed, because a resume needs a "running" row. If A writes after the takeover, before or
 *   after B's ending, the lease is B's (or gone, once B ends and deletes it), so nothing is written. B's ending stands.
 * - Search (`execute` in src/match/run.ts). Candidates are only written by `persist`, inside a transaction that already
 *   required the run to be "running". It now also requires the lease, so after the takeover only B can save a
 *   shortlist. The failure update had the same "running" condition, so A failing late could mark the run failed while
 *   B was still working, and B's results were then thrown away. It now needs the lease too.
 * - In every kind, a write that races the takeover itself (the same instant, in another connection) can still land
 *   first: then the run ends with A's result, which is a complete answer. If the poll sees that before starting B, B
 *   never starts. If B had already started, a search's B finds the run closed and saves nothing, and a profile run's B
 *   writes its own ending over A's, built from the same cached answers. A's ending event can be dropped by then, and the
 *   screen still ends a few polls after the row stops saying "running".
 *
 * What is not fenced, on purpose: A's other writes while both passes run. For a profile build these are the same rows B
 * writes (artifacts, evidence and nodes have stable ids, and both passes replay the same cached answers), so the last
 * write wins with the same content. For a re-check, A can still add suggestions B doesn't know about, which can show up
 * twice. Searches write nothing until `persist`.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { and, eq, sql, type SQL } from "drizzle-orm";
import { id } from "../core/ids";
import { db } from "../db/client";
import { runLeases } from "../db/schema/leases";

/** How often a job renews its lease. */
export const BEAT_MS = 10_000;
/** A lease with no beat for longer than this belongs to a job that is gone. */
export const DEAD_MS = 35_000;
/** Passes a run may have in all, counting the first. */
export const MAX_ATTEMPTS = 6;

export type LeaseState = "alive" | "dead" | "spent";

/**
 * The rule, as a pure function: alive while the last beat is at most DEAD_MS old, then dead while passes remain, then
 * spent. `now` must come from the same clock as `beatAt` (the database's). The SQL in `takeOverLease` says the same.
 */
export function leaseState(row: { beatAt: Date; attempts: number }, now: Date): LeaseState {
  if (now.getTime() - row.beatAt.getTime() <= DEAD_MS) return "alive";
  return row.attempts < MAX_ATTEMPTS ? "dead" : "spent";
}

const STALE = sql.raw(`now() - interval '${DEAD_MS} milliseconds'`);

type Ctx = { runId: string; worker: string };
type G = { __patronLeaseContext?: AsyncLocalStorage<Ctx>; __patronFencedWorkers?: Set<string>; __patronLeaseWarned?: Set<string> };
const g = globalThis as unknown as G;
// On globalThis so a hot reload keeps the context and the fence that running jobs already use.
const context = (g.__patronLeaseContext ??= new AsyncLocalStorage<Ctx>());
/** Workers in this process that lost their lease. Their events are dropped. Cleared when their job ends. */
export const fencedWorkers = (g.__patronFencedWorkers ??= new Set<string>());
const warned = (g.__patronLeaseWarned ??= new Set<string>());

function newWorker(): string {
  return id("wrk");
}

/** One warning per process for a missing table (it would repeat on every poll), one per failure otherwise. */
function warn(what: string, runId: string, e: unknown) {
  const code = (e as { code?: string })?.code;
  if (code === "42P01") {
    if (warned.has("missing")) return;
    warned.add("missing");
    console.warn("[lease] the run_leases table is missing, so cut-off jobs won't be picked back up. Run `npm run db:push`.");
    return;
  }
  console.warn(`[lease] ${what} for ${runId} failed, carrying on without it: ${e instanceof Error ? e.message : e}`);
}

/** Marks a worker as having lost its run. Logs once. */
export function fence(worker: string, runId: string): void {
  if (fencedWorkers.has(worker)) return;
  fencedWorkers.add(worker);
  console.warn(`[lease] ${runId}: another pass took this run over, so ${worker} stops writing to it`);
}

/** The worker of the leased job this code runs inside, if it is working on `runId`. */
export function leaseWorker(runId: string): string | null {
  const c = context.getStore();
  return c && c.runId === runId ? c.worker : null;
}

/** SQL that holds while `worker` still holds the lease on `runId`. */
export function heldBy(runId: string, worker: string): SQL {
  return sql`exists (select 1 from run_leases where run_id = ${runId} and worker = ${worker})`;
}

/**
 * For a write that ends a run: inside a leased job, a condition that holds only while this pass still holds the lease.
 * Outside one (scripts, tests, leases unavailable) it is undefined, and `and(...)` leaves it out.
 */
export function leaseHeld(runId: string): SQL | undefined {
  const w = leaseWorker(runId);
  return w ? heldBy(runId, w) : undefined;
}

/** The first pass of a run started from the app. Returns its worker id, or null when leases are unavailable. */
export async function openLease(runId: string): Promise<string | null> {
  const worker = newWorker();
  try {
    await db
      .insert(runLeases)
      .values({ runId, worker, beatAt: sql`now()`, attempts: 1 })
      .onConflictDoUpdate({ target: runLeases.runId, set: { worker, beatAt: sql`now()` } });
    return worker;
  } catch (e) {
    warn("opening a lease", runId, e);
    return null;
  }
}

export type TakeOver = { worker: string; attempt: number } | "none" | "alive" | "spent";

/**
 * Takes a run over from a job that went quiet, in one atomic statement on the database clock. Of two callers racing,
 * exactly one wins. Returns the new worker and which pass this is, or why not: no lease row (a script's run, or one
 * from before leases), still alive, or out of passes.
 */
export async function takeOverLease(runId: string): Promise<TakeOver> {
  const worker = newWorker();
  try {
    const rows = (await db.execute(sql`
      with cur as (
        select beat_at, attempts, now() as at from run_leases where run_id = ${runId}
      ), won as (
        update run_leases set worker = ${worker}, beat_at = now(), attempts = attempts + 1
        where run_id = ${runId} and beat_at < ${STALE} and attempts < ${MAX_ATTEMPTS}
        returning attempts
      )
      select (select attempts from won) as won, cur.beat_at, cur.attempts, cur.at from cur`)) as unknown as Array<{ won: number | null; beat_at: Date | string; attempts: number; at: Date | string }>;
    const row = rows[0];
    if (!row) return "none";
    if (row.won != null) return { worker, attempt: Number(row.won) };
    // Not won: still alive, out of passes, or another caller won it a moment ago (then it is alive again).
    return leaseState({ beatAt: new Date(row.beat_at), attempts: Number(row.attempts) }, new Date(row.at)) === "spent" ? "spent" : "alive";
  } catch (e) {
    warn("taking over a lease", runId, e);
    return "none";
  }
}

/**
 * One renewal. true: renewed. false: the run belongs to another worker now, or its row is gone, so this worker is
 * fenced. null: the database didn't answer, so try again at the next beat.
 */
export async function beat(runId: string, worker: string): Promise<boolean | null> {
  try {
    const rows = await db
      .update(runLeases)
      .set({ beatAt: sql`now()` })
      .where(and(eq(runLeases.runId, runId), eq(runLeases.worker, worker)))
      .returning({ runId: runLeases.runId });
    if (rows.length) return true;
    fence(worker, runId);
    return false;
  } catch (e) {
    warn("renewing a lease", runId, e);
    return null;
  }
}

/** Deletes the lease row if `worker` still holds it (any worker when `worker` is null). */
export async function releaseLease(runId: string, worker: string | null): Promise<void> {
  try {
    await db.delete(runLeases).where(worker ? and(eq(runLeases.runId, runId), eq(runLeases.worker, worker)) : eq(runLeases.runId, runId));
  } catch (e) {
    warn("releasing a lease", runId, e);
  }
}

/**
 * Runs `job` while holding the lease: renews it every BEAT_MS, and fences this worker if a renewal finds the run taken
 * over. When the job ends, stops renewing and deletes the row if it is still this worker's. With `worker` null
 * (leases unavailable, or nothing to hold) it just runs the job.
 */
export async function leased<T>(runId: string, worker: string | null, job: () => Promise<T>): Promise<T> {
  if (!worker) return job();
  let stopped = false;
  // At most one renewal at a time, so a slow database never stacks them up.
  let renewing: Promise<void> | null = null;
  const timer = setInterval(() => {
    if (stopped || renewing) return;
    renewing = beat(runId, worker)
      .then((ok) => {
        if (ok !== false) return;
        stopped = true;
        clearInterval(timer);
      })
      .finally(() => (renewing = null));
  }, BEAT_MS);
  // A script or test that is otherwise done must not wait on the beat.
  timer.unref?.();
  try {
    return await context.run({ runId, worker }, job);
  } finally {
    stopped = true;
    clearInterval(timer);
    // A renewal still on its way would find the row gone below and fence a job that simply finished.
    await renewing;
    await releaseLease(runId, worker);
    fencedWorkers.delete(worker);
  }
}
