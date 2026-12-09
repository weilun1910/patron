import { desc, eq } from "drizzle-orm";
import { db, ready } from "@/db/client";
import { runEvents } from "@/db/schema/core";
import { matchRuns } from "@/db/schema/matching";
import { profileRuns } from "@/db/schema/profile";
import { eventsSince } from "@/server/events";
import { canFollowRun } from "@/server/ownership";

/** A run with no new event for this long is treated as stopped (the process running it has gone). */
const STALL_MS = 5 * 60 * 1000;

/**
 * The UI polls this while a profile build or a match is running, and animates from what comes back.
 *
 * `owner` is the student (profile runs) or the role (match runs) the caller is looking at. A run that
 * belongs to someone else is reported as missing, so a run id on its own opens nothing. With the owner check on
 * (src/server/ownership.ts), knowing the owner's id isn't enough either.
 */
export async function GET(request: Request, { params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params;
  const url = new URL(request.url);
  const after = Number(url.searchParams.get("after") ?? "0") || 0;
  const owner = url.searchParams.get("owner");
  const headers = { "Cache-Control": "no-store" };
  await ready();

  const [profile] = await db.select({ owner: profileRuns.studentId, status: profileRuns.status, startedAt: profileRuns.startedAt }).from(profileRuns).where(eq(profileRuns.id, runId));
  const [match] = profile ? [] : await db.select({ owner: matchRuns.roleId, status: matchRuns.status, startedAt: matchRuns.startedAt }).from(matchRuns).where(eq(matchRuns.id, runId));
  const run = profile ?? match;
  const missing = () => Response.json({ events: [], status: "missing", stalled: false }, { status: 404, headers });
  if (!run || !owner || run.owner !== owner) return missing();
  // With the owner check on, the run must also be one the visitor may watch: their own profile's, a sample's, or a
  // search on a startup they may use. Anything else looks the same as a run that doesn't exist.
  if (!(await canFollowRun(profile ? { studentId: run.owner } : { roleId: run.owner }))) return missing();

  const events = await eventsSince(runId, after);
  let stalled = false;
  if (run.status === "running" && !events.length) {
    const [last] = await db.select({ at: runEvents.at }).from(runEvents).where(eq(runEvents.runId, runId)).orderBy(desc(runEvents.seq)).limit(1);
    const lastAt = (last?.at ?? run.startedAt)?.getTime() ?? Date.now();
    stalled = Date.now() - lastAt > STALL_MS;
  }
  return Response.json({ events, status: run.status, stalled }, { headers });
}
