/**
 * One rule for "is this run still alive?", shared by the poll route and startMatch: a running run is stalled when
 * nothing has been heard from it (no new event, or no start if it never emitted one) for STALL_MS.
 */
import { desc, eq } from "drizzle-orm";
import { db } from "../db/client";
import { runEvents } from "../db/schema/core";

/** A run with no new event for this long is treated as stopped (the process running it has gone). */
export const STALL_MS = 5 * 60_000;

type Reader = Pick<typeof db, "select">;

/** The run's last sign of life: its newest event, or when it started. */
export async function lastActivityAt(runId: string, startedAt: Date, q: Reader = db): Promise<Date> {
  const [last] = await q.select({ at: runEvents.at }).from(runEvents).where(eq(runEvents.runId, runId)).orderBy(desc(runEvents.seq)).limit(1);
  return last?.at && last.at > startedAt ? last.at : startedAt;
}

export function isStalled(lastActivity: Date, now: number = Date.now()): boolean {
  return now - lastActivity.getTime() > STALL_MS;
}

/** True when a run is "running" but has been silent for longer than STALL_MS. */
export async function runIsStalled(run: { id: string; status: string; startedAt: Date }, q: Reader = db, now: number = Date.now()): Promise<boolean> {
  if (run.status !== "running") return false;
  return isStalled(await lastActivityAt(run.id, run.startedAt, q), now);
}
