import { StartupSubNav } from "@/components/startup/home-subnav";
import { Opening } from "@/components/kit";
import { SampleTag } from "@/components/ui";
import { StartupLogo } from "@/components/faces";
import { getIntrosForStartup, getStartup } from "@/server/startups";
import { startupView } from "@/server/ownership";

export default async function StartupLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  // With the owner check on (src/server/ownership.ts), the page sends anyone who isn't the owner back to the list.
  // A sample, or someone else's copy of one, opens the visitor's own copy (src/core/sample-copies.ts).
  const { access } = await startupView(id);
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
  const startup = await getStartup(id).catch(() => null);
  return (
    <>
      {/*
        Whose pages these are, on the night ground: the logo and the name, and the tabs under them on the sheet's edge.
        Each page starts its board with its own header row. There is no link back to a list of startups, because in the
        pilot /startup only sends a founder to this workspace. The tabs and the top bar's Dashboard and Sign out are the
        way around.
      */}
      <Opening
        part="section"
        compact
        navAt="foot"
        nav={<StartupSubNav startupId={id} waiting={waiting} />}
        mark={startup ? <StartupLogo name={startup.name} logo={startup.logo} size={40} /> : undefined}
        title={startup?.name}
        tag={startup && (startup.isSample || startup.sampleOf) ? <SampleTag /> : undefined}
      />
      <div data-sheet className="mx-auto w-full max-w-[1200px] px-4 pb-24 pt-1 sm:px-6 sm:pt-6">
        {children}
      </div>
    </>
  );
}
