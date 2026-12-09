import { StartupSubNav } from "@/components/startup/home-subnav";
import { OwnerLink, ViewOnlyNote } from "@/components/owner-link";
import { getIntrosForStartup } from "@/server/startups";
import { startupView } from "@/server/ownership";

export default async function StartupLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  // With the owner check on (src/server/ownership.ts), the page sends anyone who isn't the owner back to the list.
  const { access, owner, sharedSample } = await startupView(id);
  if (access !== "edit") return <div className="mx-auto w-full max-w-[1200px] px-6 pt-3 pb-24">{children}</div>;
  // Introduced people the founder has not said anything about yet.
  let waiting = 0;
  try {
    waiting = (await getIntrosForStartup(id)).filter((i) => i.status === "approved" && !i.checkIns.startup).length;
  } catch {}
  return (
    <div className="mx-auto w-full max-w-[1200px] px-6 pt-3">
      {sharedSample ? <ViewOnlyNote>This is a sample startup that everyone here shares. You can post roles and run searches, and everyone else sees what you do.</ViewOnlyNote> : null}
      {owner ? <OwnerLink subjectId={id} what="startup" /> : null}
      <StartupSubNav startupId={id} waiting={waiting} />
      <div className="pb-24 pt-9">{children}</div>
    </div>
  );
}
