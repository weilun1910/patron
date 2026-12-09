import { StartupSubNav } from "@/components/startup/home-subnav";
import { getIntrosForStartup } from "@/server/startups";

export default async function StartupLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Introduced people the founder has not said anything about yet.
  let waiting = 0;
  try {
    waiting = (await getIntrosForStartup(id)).filter((i) => i.status === "approved" && !i.checkIns.startup).length;
  } catch {}
  return (
    <div className="mx-auto w-full max-w-[1200px] px-6 pt-3">
      <StartupSubNav startupId={id} waiting={waiting} />
      <div className="pb-24 pt-9">{children}</div>
    </div>
  );
}
