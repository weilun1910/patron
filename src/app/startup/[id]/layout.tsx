import { StartupSubNav } from "@/components/startup/home-subnav";
import { BackLink, Opening } from "@/components/kit";
import { OwnerLink } from "@/components/owner-link";
import { getIntrosForStartup } from "@/server/startups";
import { startupView } from "@/server/ownership";

export default async function StartupLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  // With the owner check on (src/server/ownership.ts), the page sends anyone who isn't the owner back to the list.
  // A sample, or someone else's copy of one, opens the visitor's own copy (src/core/sample-copies.ts).
  const { access, owner } = await startupView(id);
  if (access !== "edit") {
    return (
      <div data-sheet className="mx-auto w-full max-w-[1200px] px-6 pb-24 pt-3">
        {children}
      </div>
    );
  }
  // Introduced people the founder has not said anything about yet.
  let waiting = 0;
  try {
    waiting = (await getIntrosForStartup(id)).filter((i) => i.status === "approved" && !i.checkIns.startup).length;
  } catch {}
  return (
    <>
      {/* The startup's tabs, on the night ground right under the top bar. Each page under them brings its own opening. */}
      <Opening
        part="section"
        eyebrow={<BackLink href="/startup">All startups</BackLink>}
        navAt="foot"
        nav={<StartupSubNav startupId={id} waiting={waiting} />}
        notes={owner ? <OwnerLink subjectId={id} what="startup" /> : undefined}
      />
      <div data-sheet className="mx-auto w-full max-w-[1200px] px-6 pb-24 pt-6">
        {children}
      </div>
    </>
  );
}
