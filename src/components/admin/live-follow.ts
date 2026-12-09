/**
 * The Live room's choices that don't need React, kept here so they can be tested: when a player starts fresh, and
 * which run to open after a poll of the run list. src/components/admin/live-room.tsx uses both.
 */
import type { Recording } from "@/core/recording";
import type { RunListItem } from "@/server/recorder";

/**
 * The key that mounts a fresh player. A new run, a replay asked for again, or a run that just finished each get a new
 * one. The last matters because a player decides from its first recording whether it is following a live run
 * (natural pace, waiting at the newest step) or replaying a finished one (paced to 40 to 60 seconds from the start),
 * and a search's levels and cited evidence only arrive when it finishes.
 */
export function playerKey(rec: Pick<Recording, "runId" | "status">, playKey: number): string {
  return `${rec.runId}:${playKey}:${rec.status === "running" ? "live" : "replay"}`;
}

/**
 * Which run the room should open after a poll of the run list, or null to stay on what it is playing. Nothing moves
 * while the admin has picked a run by hand. A run going now is opened at once. Otherwise a run that finished since
 * the last poll (new to the list, or going then and done now) is opened, the newest first, unless the room is
 * following a run that is still going: a search that takes a second can start and finish between two polls.
 */
export function runToOpen(prev: RunListItem[], next: RunListItem[], current: { runId: string; running: boolean } | null, pinned: boolean): string | null {
  if (pinned) return null;
  const running = next.find((r) => r.status === "running");
  if (running) return running.runId === current?.runId ? null : running.runId;
  if (current?.running) return null;
  const before = new Map(prev.map((r) => [r.runId, r.status]));
  const fresh = next.filter((r) => r.status === "done" && (!before.has(r.runId) || before.get(r.runId) === "running")).sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
  return fresh && fresh.runId !== current?.runId ? fresh.runId : null;
}
