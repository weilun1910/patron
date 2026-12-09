/**
 * Run events: long jobs write them as they go, the UI polls eventsSince(runId, lastSeq) and animates.
 * seq is 1, 2, 3 ... per run. Emits for one run are serialized in-process; across processes a unique
 * (run_id, seq) key plus retry keeps the sequence gap-free.
 */
import { and, asc, eq, gt, sql } from "drizzle-orm";
import { db, ready } from "../db/client";
import { runEvents } from "../db/schema";
import type { RunEvent } from "../core/types";

const chains = new Map<string, Promise<void>>();

export function emit(runId: string, type: string, data: Record<string, unknown>): Promise<void> {
  const prev = chains.get(runId) ?? Promise.resolve();
  const next = prev.then(() => insertEvent(runId, type, data)).catch((e) => {
    console.error(`[events] emit ${type} failed for ${runId}:`, e instanceof Error ? e.message : e);
  });
  chains.set(runId, next);
  void next.then(() => {
    if (chains.get(runId) === next) chains.delete(runId);
  });
  return next;
}

async function insertEvent(runId: string, type: string, data: Record<string, unknown>) {
  await ready();
  const payload = JSON.parse(JSON.stringify(data ?? {})) as Record<string, unknown>;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await db.execute(sql`
        insert into run_events (run_id, seq, at, type, data)
        select ${runId}, coalesce(max(seq), 0) + 1, now(), ${type}, ${JSON.stringify(payload)}::jsonb
        from run_events where run_id = ${runId}`);
      return;
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code !== "23505") throw e; // unique violation: another process took this seq, try again
    }
  }
  throw new Error("could not allocate event seq");
}

export async function eventsSince(runId: string, afterSeq: number): Promise<RunEvent[]> {
  await ready();
  const rows = await db
    .select()
    .from(runEvents)
    .where(and(eq(runEvents.runId, runId), gt(runEvents.seq, afterSeq)))
    .orderBy(asc(runEvents.seq));
  return rows.map((r) => ({ runId: r.runId, seq: r.seq, at: r.at.toISOString(), type: r.type, data: r.data ?? {} }));
}

/** Waits until every queued emit for this run has been written (call before reporting a run finished). */
export async function flushEvents(runId: string): Promise<void> {
  await (chains.get(runId) ?? Promise.resolve());
}
