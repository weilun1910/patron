/**
 * Picks up a job that was cut off. GET /api/runs/[runId] calls this when a running run's poll brings nothing new. If
 * the run's lease has gone quiet (src/server/run-lease.ts), the poll takes it over and starts the same job again under
 * the same run id, in the background of that poll. A run that has used up its passes is marked failed instead.
 */
import { and, eq } from "drizzle-orm";
import type { Requirement, RoleSpec } from "../core/types";
import { db } from "../db/client";
import { matchRuns, roles } from "../db/schema/matching";
import { profileRuns } from "../db/schema/profile";
import { emit } from "./events";
import { releaseLease, takeOverLease } from "./run-lease";

/** What a run that kept getting cut off is marked with, and what the page following it says. */
export const CUT_OFF_MESSAGE = "This kept getting cut off before it could finish. Nothing was lost, so you can start it again.";

export type FollowedRun = { runId: string; kind: "profile" | "recheck" | "match"; owner: string };

/**
 * Starts the run again if its job went quiet, or ends it if it has had all its passes. Returns true when it did either,
 * so an event is on its way and the caller should not call the run stalled. Never throws.
 */
export async function resumeIfAbandoned(run: FollowedRun): Promise<boolean> {
  try {
    const t = await takeOverLease(run.runId);
    if (t === "none" || t === "alive") return false;
    if (t === "spent") return await giveUp(run);
    if (!(await stillWanted(run))) {
      // Finished in the meantime, or a search whose requirements changed: leave it to the rules that already cover it.
      await releaseLease(run.runId, t.worker);
      return false;
    }
    await emit(run.runId, "run.resumed", { attempt: t.attempt });
    // Loaded only here, so the poll route doesn't load the pipelines to answer an ordinary poll.
    if (run.kind === "match") await (await import("../match/run")).resumeMatch(run.runId, t.worker);
    else await (await import("../profile/service")).resumeProfileRun(run.owner, run.runId, run.kind, t.worker);
    console.warn(`[resume] ${run.runId} went quiet, so pass ${t.attempt} started it again`);
    return true;
  } catch (e) {
    console.warn(`[resume] could not pick up ${run.runId}: ${e instanceof Error ? e.message : e}`);
    return false;
  }
}

/** The run is still "running", and a search still judges the role's current requirements. */
async function stillWanted(run: FollowedRun): Promise<boolean> {
  if (run.kind !== "match") {
    const [row] = await db.select({ status: profileRuns.status }).from(profileRuns).where(eq(profileRuns.id, run.runId));
    return row?.status === "running";
  }
  const [row] = await db.select({ status: matchRuns.status, roleId: matchRuns.roleId, stats: matchRuns.stats }).from(matchRuns).where(eq(matchRuns.id, run.runId));
  if (row?.status !== "running") return false;
  const [role] = await db.select({ spec: roles.spec }).from(roles).where(eq(roles.id, row.roleId));
  if (!role) return false;
  // Runs from before the snapshot existed carry no list and count as the same search, as in createRun.
  const { requirementsKey } = await import("../match/run");
  const snap = ((row.stats ?? {}) as { requirements?: Requirement[] }).requirements;
  return !Array.isArray(snap) || requirementsKey(snap) === requirementsKey((role.spec as RoleSpec).requirements);
}

/** Out of passes: the lease goes first, so a pass that wakes up later can't write, then the run is marked failed. */
async function giveUp(run: FollowedRun): Promise<boolean> {
  await releaseLease(run.runId, null);
  const at = new Date();
  const ended =
    run.kind === "match"
      ? await db
          .update(matchRuns)
          .set({ status: "failed", error: "cut off: out of passes", note: CUT_OFF_MESSAGE, finishedAt: at })
          .where(and(eq(matchRuns.id, run.runId), eq(matchRuns.status, "running")))
          .returning({ id: matchRuns.id })
      : await db
          .update(profileRuns)
          .set({ status: "failed", error: CUT_OFF_MESSAGE, finishedAt: at })
          .where(and(eq(profileRuns.id, run.runId), eq(profileRuns.status, "running")))
          .returning({ id: profileRuns.id });
  if (!ended.length) return false;
  await emit(run.runId, "run.failed", { message: CUT_OFF_MESSAGE });
  console.warn(`[resume] ${run.runId} was cut off on every pass, so it is marked failed`);
  return true;
}
