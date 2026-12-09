import { StartupSubNav } from "@/components/startup/home-subnav";
import { OwnerLink } from "@/components/owner-link";
import { getIntrosForStartup } from "@/server/startups";
import { startupView } from "@/server/ownership";

export default async function StartupLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  // With the owner check on (src/server/ownership.ts), the page sends anyone who isn't the owner back to the list.
  // A sample, or someone else's copy of one, opens the visitor's own copy (src/core/sample-copies.ts).
  const { access, owner } = await startupView(id);
  if (access !== "edit") return <div className="mx-auto w-full max-w-[1200px] px-6 pt-3 pb-24">{children}</div>;
  // Introduced people the founder has not said anything about yet.
  let waiting = 0;
  try {
    waiting = (await getIntrosForStartup(id)).filter((i) => i.status === "approved" && !i.checkIns.startup).length;
  } catch {}
  return (
    <div className="mx-auto w-full max-w-[1200px] px-6 pt-3">
      {owner ? <OwnerLink subjectId={id} what="startup" /> : null}
      <StartupSubNav startupId={id} waiting={waiting} />
      <div className="pb-24 pt-9">{children}</div>
    </div>
  );
}
