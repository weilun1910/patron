import type { LogoRef, OcsStats, Startup } from "@/core/types";
import { IconBriefcase, IconBuilding, IconCoin, IconLock, IconPeople } from "@/components/icons";
import { Board, Panel, Strip, Tile } from "@/components/kit/tool";
import { Answer, Feed, Funnel, Split, StartupTable } from "@/components/ocs/parts";
import { Card, EmptyState, cx } from "@/components/ui";
import { getOcsStats } from "@/server/ocs";
import { listStartups } from "@/server/startups";
import { introSeer } from "@/server/ownership";
import { pageRole } from "@/server/pilot-auth";

// Reads live data on every request. Without this the production build freezes the page at build time.
export const dynamic = "force-dynamic";

export default async function OcsDashboard() {
  await pageRole("ocs");
  let stats: OcsStats | null = null;
  let samples = new Set<string>();
  let logos = new Map<string, LogoRef | null>();
  try {
    // A visitor's own copies of sample startups show here, and nobody else's (src/server/ocs.ts).
    const [s, startups] = await Promise.all([introSeer().then(getOcsStats), listStartups().catch((): Startup[] => [])]);
    stats = s;
    samples = new Set(startups.filter((x) => x.isSample || x.sampleOf).map((x) => x.id));
    logos = new Map(startups.map((x) => [x.id, x.logo ?? null]));
  } catch {
    stats = null;
  }

  return (
    <main>
      <Strip
        title="How Patron is working for Yale students"
        line="Students link their work once. Startups post roles and get a few people back, each with reasons tied to real work."
        aside={
          <p className="flex max-w-[40ch] items-start gap-2.5 text-small text-ink-3">
            <IconLock className="mt-[3px] size-3.5 shrink-0" />
            A student&apos;s name reaches a startup only after they say yes, and never appears on this page.
          </p>
        }
      />
      <Board>
        {stats ? (
          <Dashboard stats={stats} samples={samples} logos={logos} />
        ) : (
          <>
            <EmptyState title="Patron couldn't load the numbers">Reload the page in a moment.</EmptyState>
            <Pricing className="mt-4" />
          </>
        )}
      </Board>
    </main>
  );
}

/** One board: the counts in a row of tiles, then the funnel beside the answers, then the table beside the feed. */
function Dashboard({ stats, samples, logos }: { stats: OcsStats; samples: Set<string>; logos: Map<string, LogoRef | null> }) {
  const f = stats.funnel;
  const funnel = [
    { label: "Shortlisted", value: f.shortlisted },
    { label: "Intros requested", value: f.introsRequested },
    { label: "Approved by the student", value: f.approved, tone: "yes" as const },
    { label: "First conversations", value: f.conversations },
    { label: "Interviews", value: f.interviews },
    { label: "Offers", value: f.offers },
    { label: "Hires", value: f.hires, tone: "hire" as const },
  ];
  const funnelEmpty = funnel.every((r) => r.value === 0);
  const wc = stats.worthContinuing;
  const answered = wc.yes + wc.no;
  const ended = endedLine(stats.ended);

  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 lg:grid-cols-[3fr_2fr_2fr]">
        <Tile
          i={0}
          className="sm:col-span-2 lg:col-span-1"
          title="Students"
          icon={<IconPeople className="size-4" />}
          stats={[
            { value: stats.students.signedUp, label: "signed up" },
            { value: stats.students.connectedWork, label: "linked their work" },
            { value: stats.students.published, label: "open to matching" },
          ]}
        />
        <Tile
          i={1}
          title="Startups"
          icon={<IconBuilding className="size-4" />}
          stats={[
            { value: stats.startups.active, label: "with a live role" },
            { value: stats.startups.verified, label: "verified" },
          ]}
        />
        {/* "open" is a role nobody has searched yet and "matched" is one that has been, so together they are every live role. */}
        <Tile
          i={2}
          title="Roles"
          icon={<IconBriefcase className="size-4" />}
          stats={[
            { value: stats.roles.open + stats.roles.matched, label: "open" },
            { value: stats.roles.matched, label: "searched" },
          ]}
        />
      </div>

      {/*
        Two columns from a laptop up, each as tall as what is in it: the funnel and the table on the left, the answers
        and the feed on the right. Below that the columns dissolve and the panels follow one order: funnel, answers,
        table, feed.
      */}
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-12 lg:items-start">
        <div className="contents lg:col-span-7 lg:grid lg:grid-cols-[minmax(0,1fr)] lg:gap-4">
          <Panel i={2} className="order-1" title="From shortlist to hire" hint="A founder can ask for an intro. Every step after that needs the student's yes.">
            {funnelEmpty ? <p className="rounded-control bg-sunken px-4 py-6 text-center text-small text-ink-2">No students shortlisted yet. The first shortlist a startup gets will show up here.</p> : <Funnel steps={funnel} />}
            {f.declined > 0 || ended ? (
              <div className="mt-4 space-y-1 border-t border-hairline pt-3 text-small text-ink-3">
                {f.declined > 0 ? <p>Students declined {counted(f.declined, "request")}. Patron doesn&apos;t tell the startup why.</p> : null}
                {ended ? <p>{ended}</p> : null}
              </div>
            ) : null}
          </Panel>

          <Panel i={4} flush className="order-3" title="By startup" hint="Startups that have joined Patron and what came of their roles.">
            {stats.byStartup.length ? (
              <StartupTable rows={stats.byStartup.map((s) => ({ ...s, logo: logos.get(s.startupId), sample: samples.has(s.startupId) }))} />
            ) : (
              <p className="px-5 pb-5 text-small text-ink-2 sm:px-6 sm:pb-6">No startups have joined yet.</p>
            )}
          </Panel>
        </div>

        <div className="contents lg:col-span-5 lg:grid lg:grid-cols-[minmax(0,1fr)] lg:gap-4">
          <Panel
            i={3}
            className="order-2"
            title="Worth continuing"
            hint="After a first conversation, the student and the startup each say whether it was worth continuing. These answers are how Patron checks that its matches work for both sides."
          >
            {answered ? (
              <>
                <dl className="flex gap-x-10">
                  <Answer tone="yes" value={wc.yes} label="said yes" />
                  <Answer tone="no" value={wc.no} label="said no" />
                </dl>
                <Split yes={wc.yes} no={wc.no} i={2} className="mt-3.5" />
              </>
            ) : (
              <p className="text-small text-ink-2">No one has answered yet. Answers come in after the first conversations.</p>
            )}
          </Panel>

          <Panel i={5} flush className="order-4" title="Lately">
            {stats.recent.length ? <Feed items={stats.recent} /> : <p className="px-5 pb-5 text-small text-ink-2 sm:px-6 sm:pb-6">Nothing yet. Shortlists, intros and hires will show up here as they happen.</p>}
          </Panel>

          <Pricing className="order-5" />
        </div>
      </div>
    </>
  );
}

/** "2,105 requests": a count and its noun, with the count written the way the board writes it. */
const counted = (n: number, one: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : `${one}s`}`;

/** What Patron costs each side. A note to read, so it is a flat card and not a panel. */
function Pricing({ className }: { className?: string }) {
  return (
    <Card className={cx("flex items-start gap-3 px-5 py-4 sm:px-6", className)}>
      <IconCoin className="mt-0.5 size-4 shrink-0 text-ink-3" />
      <p className="text-small text-ink-2">Students use Patron free. Startups post roles free and pay $1,000 only when they hire. Yale&apos;s license is $5,000 a year.</p>
    </Card>
  );
}

/** "3 intros ended without a hire: 1 after the first conversation and 2 after the interview." Counts only. */
function endedLine(e: OcsStats["ended"]): string | null {
  const parts = (
    [
      [e.none, "before a first conversation"],
      [e.conversation, "after the first conversation"],
      [e.interviewed, "after the interview"],
      [e.offer, "after the offer"],
    ] as const
  ).filter(([n]) => n > 0);
  const total = parts.reduce((t, [n]) => t + n, 0);
  if (!total) return null;
  const list = parts.map(([n, when]) => `${n.toLocaleString("en-US")} ${when}`);
  const joined = list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}` : list[0];
  return `${counted(total, "intro")} ended without a hire: ${joined}.`;
}
