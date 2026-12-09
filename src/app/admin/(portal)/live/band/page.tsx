import { Title } from "@/components/ui";
import { RunPlayer } from "@/components/live/run-player";
import { adminPage } from "@/server/admin-access";
import { recentRuns, recordRun } from "@/server/recorder";

export const dynamic = "force-dynamic";

/**
 * A check page for the band the homepage will use: RunPlayer in compact mode, looping, with names shown, playing the
 * latest finished profile build of a sample student, or the run in ?run=. Admin only, because a run can be a real
 * student's.
 */
export default async function AdminLiveBand({ searchParams }: { searchParams: Promise<{ run?: string }> }) {
  await adminPage();
  const q = await searchParams;
  const runId = /^[\w-]{1,80}$/.test(q.run ?? "") ? q.run! : (await recentRuns(60)).find((r) => r.kind === "profile" && r.status === "done" && r.student?.isSample)?.runId;
  const recording = runId ? await recordRun(runId) : null;
  return (
    <>
      <Title>The band</Title>
      <p className="mt-1.5 max-w-[680px] text-ink-2">How a saved run looks as a full-width band on the homepage. It starts when it scrolls into view and plays again after a pause.</p>
      <div className="mt-8">{recording ? <RunPlayer recording={recording} hideNames={false} autoplay loop compact /> : <p className="text-ink-3">There&apos;s no finished sample profile build to play.</p>}</div>
    </>
  );
}
