import { About, Board } from "@/components/kit/tool";
import { LiveRoom } from "@/components/admin/live-room";
import { adminPage } from "@/server/admin-access";
import { recentRuns, recordRun, resolveRun } from "@/server/recorder";

export const dynamic = "force-dynamic";

/**
 * Live: the run going now, drawn as it happens, or a replay of the latest one. Admin only. Recordings hold evidence for
 * people who never made a shortlist, so they never leave the admin side.
 */
export default async function AdminLive({ searchParams }: { searchParams: Promise<{ run?: string }> }) {
  await adminPage();
  const q = await searchParams;
  const runs = await recentRuns(24);
  // ?run= opens one run (a run id, a student's latest build or a role's latest search); otherwise the one going now.
  const asked = /^[\w-]{1,80}$/.test(q.run ?? "") ? await resolveRun(q.run!) : null;
  const first = asked ?? (runs.find((r) => r.status === "running") ?? runs.find((r) => r.status === "done") ?? runs[0])?.runId;
  const recording = first ? await recordRun(first) : null;
  return (
    <Board>
      <About title="Live">Patron reading a student&apos;s work or running a search, step by step, with the real quotes and evidence. When nothing is going on, it replays the latest run.</About>
      <LiveRoom initialRuns={runs} initialRecording={recording} pinned={!!asked} />
    </Board>
  );
}
