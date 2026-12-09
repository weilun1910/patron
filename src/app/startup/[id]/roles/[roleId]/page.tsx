import { notFound } from "next/navigation";
import { RoleWorkspace } from "@/components/startup/role-workspace";
import { getShortlist, getStartup } from "@/server/startups";
import { startupPage } from "@/server/ownership";

// How long the actions on this page may keep running on a host (seconds). A search runs in the background of the
// click that starts it and can take several minutes. 800 is the most Vercel Pro allows. On the free Hobby plan the
// most is 300, so set this to 300 there (docs/running.md, "Putting it online").
export const maxDuration = 800;

export default async function RolePage({ params, searchParams }: { params: Promise<{ id: string; roleId: string }>; searchParams: Promise<{ edit?: string }> }) {
  const { id, roleId } = await params;
  await startupPage(id);
  // ?edit=1 opens the page on the role's requirements instead of its latest search.
  const { edit } = await searchParams;
  const startup = await getStartup(id).catch(() => null);
  const role = startup?.roles.find((r) => r.id === roleId);
  if (!startup || !role) notFound();
  const { run: latest, shortlistRun, candidates } = await getShortlist(roleId);
  // The two are read one after the other, so a search that finishes in between can come back as "running" in
  // one and finished in the other. When they are the same search, the finished row is the true one.
  const run = latest && shortlistRun && latest.id === shortlistRun.id ? shortlistRun : latest;
  return <RoleWorkspace startup={{ id: startup.id, name: startup.name, verified: startup.verified, isSample: startup.isSample }} role={role} run={run} finished={shortlistRun} judged={shortlistRun?.requirements ?? null} startEditing={edit === "1"} candidates={candidates} />;
}
