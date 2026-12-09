import { notFound } from "next/navigation";
import { StudentWorkspace } from "@/components/student/workspace";
import { getLatestProfileRun, getProfile, getStrengtheningTips, listSuggestions } from "@/server/students";
import { studentPage } from "@/server/ownership";
import { sharedGraph } from "@/core/shared-profile";
import { privateRepoStatus } from "@/server/private-repos";

// How long the actions on this page may keep running on a host (seconds). A profile build runs in the background of the
// click that starts it. 300 is the most Vercel's free Hobby plan allows. A build still going at 300 seconds gets cut
// off, and the page following it starts it again under the same run (src/server/resume.ts). On Pro this can go up to
// 800 (docs/running.md, "Putting it online").
export const maxDuration = 300;

/**
 * A build still going from an earlier visit, so the page can follow it (and pick it back up if it was cut off) even in
 * a new tab. Older than 45 minutes is a job that died for good: six passes of five minutes is the most one gets.
 */
function stillRunning(latest: { runId: string; kind: string; status: string; startedAt: string } | null): { id: string; kind: "build" | "recheck" } | null {
  if (!latest || latest.status !== "running") return null;
  if (Date.now() - new Date(latest.startedAt).getTime() > 45 * 60_000) return null;
  return { id: latest.runId, kind: latest.kind === "recheck" ? "recheck" : "build" };
}

export default async function StudentHome({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const access = await studentPage(id);
  const whole = await getProfile(id).catch(() => null);
  if (!whole) notFound();
  // Someone else's real profile: only what its owner left visible (src/core/shared-profile.ts), and none of their to-dos.
  const shown = access === "shown";
  const graph = shown ? sharedGraph(whole) : whole;
  const readOnly = access !== "edit";
  const [suggestions, tips, latest, privateRepos] = await Promise.all([
    shown ? [] : listSuggestions(id).catch(() => []),
    shown ? [] : getStrengtheningTips(id).catch(() => []),
    shown ? null : getLatestProfileRun(id).catch(() => null),
    // Off unless the GitHub App is set up here (src/ingest/github-app.ts, privateReposState). GitHub is asked at most
    // every 10 minutes whether the install and its repos are still there.
    readOnly ? null : privateRepoStatus(id).catch(() => null),
  ]);
  const running = readOnly ? null : stillRunning(latest);
  // Back from GitHub: ?github=connected, or what went wrong (src/server/github.ts).
  const q = await searchParams;
  const code = typeof q.github === "string" && /^[a-z_]{1,20}$/.test(q.github) ? q.github : null;
  const githubNotice = code ? { code, installation: typeof q.installation === "string" ? q.installation : null } : null;
  return (
    <StudentWorkspace
      graph={graph}
      suggestions={suggestions.filter((s) => s.status === "open")}
      tips={tips}
      readOnly={readOnly}
      theirs={shown}
      running={running}
      privateRepos={privateRepos}
      githubNotice={githubNotice}
    />
  );
}
