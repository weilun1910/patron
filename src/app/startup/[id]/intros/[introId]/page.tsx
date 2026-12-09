import Link from "next/link";
import { IconArrowLeft, IconArrowUpRight, IconCheck, IconLock, IconMail } from "@/components/icons";
import type { ProfileGraph } from "@/core/types";
import type { FounderIntro } from "@/match/views";
import { Card, EmptyState, Heading, LinkButton, Pill, Title, TrustChip, buttonClass } from "@/components/ui";
import { RevealedProfile } from "@/components/startup/revealed-profile";
import { Avatar } from "@/components/faces";
import { getIntrosForStartup, getRevealedProfile } from "@/server/startups";
import { startupPage } from "@/server/ownership";
import { PRIVATE_NO_LINK, PRIVATE_TRUST_NOTE } from "@/core/private-copy";

export default async function RevealedProfilePage({ params }: { params: Promise<{ id: string; introId: string }> }) {
  const { id, introId } = await params;
  await startupPage(id);

  // The intro has to belong to this startup and be approved before the profile is opened (and the view logged).
  let intro: FounderIntro | undefined;
  let graph: ProfileGraph | null = null;
  try {
    intro = (await getIntrosForStartup(id)).find((i) => i.id === introId);
    if (intro?.canViewProfile) graph = await getRevealedProfile(introId);
  } catch {
    graph = null;
  }

  const back = (
    <Link href={`/startup/${id}/intros`} className="inline-flex items-center gap-1 text-small text-ink-3 hover:text-ink">
      <IconArrowLeft className="size-3.5" />
      Intros
    </Link>
  );

  if (!intro || !graph) {
    const ended = intro?.status === "closed";
    return (
      <div>
        {back}
        <EmptyState
          className="mt-6"
          icon={intro?.unavailable || ended ? undefined : <IconLock className="size-5" />}
          title={intro?.unavailable ? "This profile is no longer open to you" : ended ? "This intro has ended" : "This profile opens when they approve the intro"}
          action={<LinkButton href={`/startup/${id}/intros`}>Back to intros</LinkButton>}
        >
          {intro?.unavailable
            ? intro.unavailable
            : ended
            ? "A full profile stays open while an intro is active. Their email is still on your intros page."
            : "Until then you see what Patron sent you, which is the reasons and what kind of work backs each one."}
        </EmptyState>
      </div>
    );
  }

  const s = graph.student;
  const firstName = s.name.split(/\s+/)[0];
  const why = intro.candidate.why;

  return (
    <div>
      {back}
      <div className="mt-3 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="flex min-w-0 items-start gap-5">
          <span className="mt-1 hidden sm:block">
            <Avatar name={s.name} photo={intro.revealed?.photo} size={64} />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <span className="sm:hidden">
                <Avatar name={s.name} photo={intro.revealed?.photo} size={40} />
              </span>
              <Title>{s.name}</Title>
            </div>
            <p className="mt-1 text-ink-2">
              <a href={`mailto:${s.email}`} className="underline decoration-line underline-offset-2 hover:text-ink">
                {s.email}
              </a>
            </p>
            <p className="mt-0.5 text-small text-ink-3">
              Class of {s.classYear}, {s.major}. You asked to meet them for {intro.role.title}.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Pill tone="moss">
            <IconCheck className="-ml-0.5 size-3.5" />
            Said yes
          </Pill>
          <a href={`mailto:${s.email}`} className={buttonClass("primary")}>
            <IconMail className="size-3.5" />
            Email {firstName}
          </a>
        </div>
      </div>

      {why.length ? (
        <section className="mt-10">
          <Heading>Why Patron sent them</Heading>
          <p className="text-small text-ink-3">The same reasons you saw on the shortlist, with the work behind each one now open.</p>
          {why.some((l) => l.evidence.some((e) => e.privateSource)) ? <p className="mt-1 max-w-[720px] text-small text-ink-3">{PRIVATE_TRUST_NOTE}</p> : null}
          {intro.sourceNote ? <p className="mt-3 max-w-[720px] rounded-control bg-sunken px-3.5 py-2.5 text-small text-ink-2">{intro.sourceNote}</p> : null}
          <Card className="mt-3 divide-y divide-hairline">
            {why.map((line, n) => (
              <div key={n} className="px-4 py-3.5">
                <p className="text-small font-medium text-ink">{line.text}</p>
                <ul className="mt-2 space-y-1.5">
                  {line.evidence.map((ev) => (
                    <li key={ev.evidenceId} className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-small">
                      <TrustChip trust={ev.trust} short />
                      {ev.privateSource ? (
                        // A private repo stays closed after an intro: the label, no link, and what Patron checked.
                        <>
                          <span className="inline-flex items-center gap-1 text-ink-3">
                            <IconLock className="size-3" />
                            {PRIVATE_NO_LINK}
                          </span>
                          <span className="basis-full text-ink-2">{ev.description}</span>
                        </>
                      ) : ev.revealed ? (
                        <>
                          <span className="text-ink">{ev.revealed.title}</span>
                          {ev.revealed.url ? (
                            <a href={ev.revealed.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-ink-3 underline decoration-line underline-offset-2 hover:text-ink">
                              Open
                              <IconArrowUpRight className="size-3" />
                            </a>
                          ) : null}
                          {ev.revealed.quote ? <span className="basis-full border-l-2 border-ember pl-3 text-ink-2">{ev.revealed.quote}</span> : null}
                        </>
                      ) : (
                        <span className="text-ink-2">{ev.description}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </Card>
        </section>
      ) : null}

      <section className="mt-12">
        <Heading>Their work</Heading>
        <p className="mb-6 text-small text-ink-3">Everything they chose to share. Click anything to read the exact quotes Patron found.</p>
        <RevealedProfile graph={{ sources: graph.sources, nodes: graph.nodes, edges: graph.edges, evidence: graph.evidence, artifacts: graph.artifacts }} />
      </section>
    </div>
  );
}
