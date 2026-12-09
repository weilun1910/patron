import type { LogoRef, OcsStats, Startup } from "@/core/types";
import { IconBriefcase, IconBuilding, IconLock, IconPeople } from "@/components/icons";
import { Arrive, Count, Lead, Opening, Raised, Rule, Section, SectionHeading, Smoked, Statement } from "@/components/kit";
import { Feed, Funnel, Key, Ledger, Split, StartupTable } from "@/components/ocs/parts";
import { plural } from "@/components/ui";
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
    <main>
      <Opening tall title="How Patron is working for Yale students" lead="Students link their work once. Startups post roles and get a few people back, each with reasons tied to real work.">
        <p className="flex max-w-[62ch] items-start gap-2.5 text-small text-ink-3">
          <IconLock className="mt-[3px] size-3.5 shrink-0" />
          A student&apos;s name reaches a startup only after they say yes, and never appears on this page.
        </p>
      </Opening>
      {stats ? (
        <Dashboard stats={stats} samples={samples} logos={logos} />
      ) : (
        <Section>
          <SectionHeading lead="Reload the page in a moment.">Patron couldn&apos;t load the numbers</SectionHeading>
          <Pricing />
        </Section>
      )}
    </main>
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
    // The step the rest led to. It takes the page's one accent once there is a hire to show.
    { label: "Hires", value: f.hires, accent: f.hires > 0 },
  ];
  const funnelEmpty = funnel.every((r) => r.value === 0);
  const ended = endedLine(stats.ended);
  const wc = stats.worthContinuing;
  const answered = wc.yes + wc.no;

  return (
    <>
      <Section>
        <SectionHeading lead="This is how many students, startups and roles are on Patron today.">Who is on Patron</SectionHeading>
        <Ledger
          rows={[
            {
              title: "Students",
              icon: IconPeople,
              counts: [
                { value: stats.students.signedUp, label: "Signed up" },
                { value: stats.students.connectedWork, label: "Linked their work" },
                { value: stats.students.published, label: "Open to matching" },
              ],
            },
            {
              title: "Startups",
              icon: IconBuilding,
              counts: [
                { value: stats.startups.active, label: "With a live role" },
                { value: stats.startups.verified, label: "Verified" },
              ],
            },
            {
              title: "Roles",
              icon: IconBriefcase,
              counts: [
                // "open" is a role nobody has searched yet and "matched" is one that has been, so together they are every live role.
                { value: stats.roles.open + stats.roles.matched, label: "Open" },
                { value: stats.roles.matched, label: "Searched" },
              ],
            },
          ]}
        />
      </Section>

      <Section tone="night">
        <SectionHeading lead="Every step after the shortlist needs the student's yes first.">From shortlist to hire</SectionHeading>
        {funnelEmpty ? (
          <Arrive i={2} className="mt-10">
            <Smoked className="px-6 py-7">
              <p className="text-heading font-medium text-ink">No students shortlisted yet.</p>
              <p className="mt-1 text-ink-2">The first shortlist a startup gets will show up here.</p>
            </Smoked>
          </Arrive>
        ) : (
          <Funnel steps={funnel} />
        )}
        {f.declined > 0 || ended ? (
          <Arrive i={8} className="mt-10 space-y-1.5 text-small text-ink-3 md:mt-12">
            {f.declined > 0 ? <p>Students declined {plural(f.declined, "request")}. Patron doesn&apos;t tell the startup why.</p> : null}
            {ended ? <p>{ended}</p> : null}
          </Arrive>
        ) : null}
      </Section>

      <Section>
        <SectionHeading lead="After a first conversation, the student and the startup each say whether it was worth continuing.">Worth continuing</SectionHeading>
        {/* On a phone the bar sits right under its two counts. From a laptop up it runs the full width under both columns. */}
        <div className="mt-10 grid grid-cols-[minmax(0,1fr)] items-end gap-x-16 gap-y-8 md:mt-14 lg:grid-cols-2">
          {answered ? (
            <>
              <div className="flex gap-x-12 sm:gap-x-20 lg:col-start-1 lg:row-start-1">
                <Count size="lg" i={2} value={wc.yes} label={<Key tone="yes">Said yes</Key>} />
                <Count size="lg" i={3} value={wc.no} label={<Key tone="no">Said no</Key>} />
              </div>
              <Split yes={wc.yes} no={wc.no} i={4} className="-mt-2 lg:col-span-2 lg:row-start-2 lg:mt-0" />
            </>
          ) : (
            <Arrive i={2} className="lg:col-start-1 lg:row-start-1">
              <Lead>No one has answered yet. Answers come in after the first conversations.</Lead>
            </Arrive>
          )}
          <Arrive i={4} className="lg:col-start-2 lg:row-start-1">
            <Statement className="max-w-[26ch] lg:pb-1">It&apos;s the clearest sign a match was right for both sides.</Statement>
          </Arrive>
        </div>
      </Section>

      <Section tone="floor">
        <SectionHeading lead="Startups that have joined Patron and what came of their roles.">By startup</SectionHeading>
        {stats.byStartup.length ? (
          <Arrive i={2} className="mt-8 md:mt-10">
            <Raised className="overflow-hidden">
              <StartupTable rows={stats.byStartup.map((s) => ({ ...s, logo: logos.get(s.startupId), sample: samples.has(s.startupId) }))} />
            </Raised>
          </Arrive>
        ) : (
          <Arrive i={2} className="mt-8">
            <Lead>No startups have joined yet.</Lead>
          </Arrive>
        )}
      </Section>

      <Section>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <SectionHeading className="self-start" lead={stats.recent.length ? "Shortlists, intros and hires show up here as they happen." : "Nothing yet. Shortlists, intros and hires will show up here as they happen."}>
            Lately
          </SectionHeading>
          {stats.recent.length ? <Feed items={stats.recent} /> : null}
        </div>
        <Pricing />
      </Section>
    </>
  );
}

/** What Patron costs each side. The quiet last line of the page. */
function Pricing() {
  return (
    <div className="mt-14 md:mt-20">
      <Rule />
      <p className="mt-5 text-small text-ink-3">Students use Patron free. Startups post roles free and pay $1,000 only when they hire. Yale&apos;s license is $5,000 a year.</p>
    </div>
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
  const list = parts.map(([n, when]) => `${n} ${when}`);
  const joined = list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}` : list[0];
  return `${plural(total, "intro")} ended without a hire: ${joined}.`;
}
