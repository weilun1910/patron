import type { LogoRef, OcsStats, Startup } from "@/core/types";
import { type IconComponent, IconBriefcase, IconBuilding, IconPeople } from "@/components/icons";
import { Card, EmptyState, Heading, Page, SampleTag, Stat, Title, cx, plural, timeAgo } from "@/components/ui";
import { FunnelBars, SplitBar } from "@/components/ocs/bars";
import { StartupLogo } from "@/components/faces";
import { getOcsStats } from "@/server/ocs";
import { listStartups } from "@/server/startups";
import { introSeer } from "@/server/ownership";

// Reads live data on every request. Without this the production build freezes the page at build time.
export const dynamic = "force-dynamic";

export default async function OcsDashboard() {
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
    <Page>
      <Title>How Patron is working for Yale students</Title>
      <p className="mt-1.5 max-w-[680px] text-ink-2">Students link their work once. Startups post roles and get a few people back, each with reasons tied to real work. A student&apos;s name reaches a startup only after they say yes, and never appears on this page.</p>

      {stats ? <Dashboard stats={stats} samples={samples} logos={logos} /> : (
        <EmptyState className="mt-8" title="Patron couldn't load the numbers">
          Reload the page in a moment.
        </EmptyState>
      )}

      <p className="mt-12 text-small text-ink-3">Students use Patron free. Startups post roles free and pay $1,000 only when they hire. Yale&apos;s license is $5,000 a year.</p>
    </Page>
  );
}

function Dashboard({ stats, samples, logos }: { stats: OcsStats; samples: Set<string>; logos: Map<string, LogoRef | null> }) {
  const f = stats.funnel;
  const funnel = [
    { label: "Shortlisted", value: f.shortlisted },
    { label: "Intros requested", value: f.introsRequested },
    { label: "Approved by the student", value: f.approved },
    { label: "First conversations", value: f.conversations },
    { label: "Interviews", value: f.interviews },
    { label: "Offers", value: f.offers },
    { label: "Hires", value: f.hires, tone: "moss" as const },
  ];
  const funnelEmpty = funnel.every((r) => r.value === 0);
  const wc = stats.worthContinuing;
  const answered = wc.yes + wc.no;

  return (
    <>
      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[3fr_2fr_2fr]">
        <StatGroup title="Students" icon={IconPeople}>
          <Stat value={stats.students.signedUp} label="signed up" />
          <Stat value={stats.students.connectedWork} label="linked their work" />
          <Stat value={stats.students.published} label="open to matching" />
        </StatGroup>
        <StatGroup title="Startups" icon={IconBuilding}>
          <Stat value={stats.startups.active} label="with a live role" />
          <Stat value={stats.startups.verified} label="verified" />
        </StatGroup>
        <StatGroup title="Roles" icon={IconBriefcase}>
          {/* "open" is a role nobody has searched yet and "matched" is one that has been, so together they are every live role. */}
          <Stat value={stats.roles.open + stats.roles.matched} label="open" />
          <Stat value={stats.roles.matched} label="searched" />
        </StatGroup>
      </div>

      <div className="mt-3 grid grid-cols-[minmax(0,1fr)] items-start gap-3 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="grid gap-3">
          <Card as="section" className="p-5">
            <Heading>From shortlist to hire</Heading>
            <p className="text-small text-ink-3">A founder can ask for an intro. Every step after that needs the student&apos;s yes.</p>
            <div className="mt-5">
              {funnelEmpty ? (
                <p className="rounded-control bg-sunken px-4 py-6 text-center text-small text-ink-2">No students shortlisted yet. The first shortlist a startup gets will show up here.</p>
              ) : (
                <FunnelBars rows={funnel} />
              )}
            </div>
            {f.declined > 0 ? (
              <p className="mt-4 border-t border-hairline pt-3 text-small text-ink-3">
                Students declined {plural(f.declined, "request")}. Patron doesn&apos;t tell the startup why.
              </p>
            ) : null}
            {endedLine(stats.ended) ? <p className={cx("text-small text-ink-3", f.declined > 0 ? "mt-1.5" : "mt-4 border-t border-hairline pt-3")}>{endedLine(stats.ended)}</p> : null}
          </Card>

          <Card as="section" className="p-5">
            <Heading>Worth continuing</Heading>
            <p className="text-small text-ink-3">After a first conversation, the student and the startup each say whether it was worth continuing. These answers are how Patron checks that its matches work for both sides.</p>
            <div className="mt-4">
              {answered ? (
                <>
                  <SplitBar yes={wc.yes} no={wc.no} />
                  <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-small">
                    <span className="inline-flex items-center gap-1.5 text-ink">
                      <span className="size-2 rounded-full bg-moss" />
                      {wc.yes} said yes
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-ink-2">
                      <span className="size-2 rounded-full bg-ink-4" />
                      {wc.no} said no
                    </span>
                  </div>
                </>
              ) : (
                <p className="text-small text-ink-2">No one has answered yet. Answers come in after the first conversations.</p>
              )}
            </div>
          </Card>
        </div>

        <Card as="section" className="p-5">
          <Heading>Lately</Heading>
          {stats.recent.length ? (
            <ul className="mt-3 space-y-2.5">
              {stats.recent.map((r, i) => (
                <li key={i} className="flex items-baseline gap-3">
                  <span className="min-w-0 flex-1 text-small text-ink">{r.text}</span>
                  <span className="shrink-0 text-label tabular-nums text-ink-3">{timeAgo(r.at)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-small text-ink-2">Nothing yet. Shortlists, intros and hires will show up here as they happen.</p>
          )}
        </Card>
      </div>

      <Card as="section" className="mt-3 overflow-hidden">
        <div className="px-5 pb-3 pt-5">
          <Heading>By startup</Heading>
          <p className="text-small text-ink-3">Startups that have joined Patron and what came of their roles.</p>
        </div>
        {stats.byStartup.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-small">
              <thead>
                <tr className="border-y border-hairline text-left text-label text-ink-3">
                  <th className="px-5 py-2 font-medium">Startup</th>
                  <Num head>Roles</Num>
                  <Num head>Intros</Num>
                  <Num head>Interviews</Num>
                  <Num head>Hires</Num>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {stats.byStartup.map((s) => (
                  <tr key={s.startupId} className="transition-colors hover:bg-sunken/50">
                    <td className="px-5 py-2.5">
                      <span className="flex items-center gap-2">
                        <StartupLogo name={s.name} logo={logos.get(s.startupId)} size={20} className="mr-0.5" />
                        <span className="font-medium text-ink">{s.name}</span>
                        {samples.has(s.startupId) ? <SampleTag /> : null}
                      </span>
                    </td>
                    <Num>{s.roles}</Num>
                    <Num>{s.intros}</Num>
                    <Num>{s.interviews}</Num>
                    <Num moss={s.hires > 0}>{s.hires}</Num>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="px-5 pb-5 text-small text-ink-2">No startups have joined yet.</p>
        )}
      </Card>
    </>
  );
}

function StatGroup({ title, icon: Icon, children }: { title: string; icon: IconComponent; children: React.ReactNode }) {
  return (
    <Card as="section" className="p-5">
      <p className="flex items-center gap-2 text-small font-semibold text-ink">
        <Icon className="size-4 text-ink-3" />
        {title}
      </p>
      <div className="mt-3 flex flex-wrap gap-x-10 gap-y-4">{children}</div>
    </Card>
  );
}

function Num({ children, head, moss }: { children: React.ReactNode; head?: boolean; moss?: boolean }) {
  if (head) return <th className="w-[110px] px-5 py-2 text-right font-medium">{children}</th>;
  return <td className={cx("px-5 py-2.5 text-right tabular-nums", moss ? "font-semibold text-moss-ink" : children === 0 ? "text-ink-4" : "text-ink")}>{children}</td>;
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
  const list = parts.map(([n, when]) => `${n} ${when}`);
  const joined = list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}` : list[0];
  return `${plural(total, "intro")} ended without a hire: ${joined}.`;
}
