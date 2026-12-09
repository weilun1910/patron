import { notFound } from "next/navigation";
import { RoleWorkspace } from "@/components/startup/role-workspace";
import { getRoleNotes, getRoleSuggestions, getShortlist, getStartup } from "@/server/startups";
import { startupPage } from "@/server/ownership";

// How long the actions on this page may keep running on a host (seconds). A search runs in the background of the
// click that starts it. 300 is the most Vercel's free Hobby plan allows. A search still going at 300 seconds gets cut
// off, and the page following it starts it again under the same run (src/server/resume.ts). On Pro this can go up to
// 800 (docs/running.md, "Putting it online").
export const maxDuration = 300;

export default async function RolePage({ params, searchParams }: { params: Promise<{ id: string; roleId: string }>; searchParams: Promise<{ edit?: string }> }) {
  const { id, roleId } = await params;
  await startupPage(id, roleId);
  // ?edit=1 opens the page on the role's requirements instead of its latest search.
  const { edit } = await searchParams;
  const startup = await getStartup(id).catch(() => null);
  const role = startup?.roles.find((r) => r.id === roleId);
  if (!startup || !role) notFound();
  const [{ run: latest, shortlistRun, candidates }, notes, suggestions] = await Promise.all([getShortlist(roleId), getRoleNotes(roleId).catch(() => []), getRoleSuggestions(roleId).catch(() => [])]);
  // The two are read one after the other, so a search that finishes in between can come back as "running" in
  // one and finished in the other. When they are the same search, the finished row is the true one.
  const run = latest && shortlistRun && latest.id === shortlistRun.id ? shortlistRun : latest;
  return <RoleWorkspace startup={{ id: startup.id, name: startup.name, verified: startup.verified, isSample: startup.isSample, logo: startup.logo ?? null }} role={role} run={run} finished={shortlistRun} judged={shortlistRun?.requirements ?? null} startEditing={edit === "1"} candidates={candidates} notes={notes} suggestions={suggestions} />;
}
