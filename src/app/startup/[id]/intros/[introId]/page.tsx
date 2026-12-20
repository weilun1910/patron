import { IconArrowUpRight, IconCheck, IconLock, IconMail } from "@/components/icons";
import { BackLink, Well } from "@/components/kit";
import { Board, Panel, PanelHead, Subject } from "@/components/kit/tool";
import type { ProfileGraph } from "@/core/types";
import type { FounderIntro } from "@/match/views";
import { EmptyState, LinkButton, Pill, SampleTag, TrustChip, buttonClass } from "@/components/ui";
import { RevealedProfile } from "@/components/startup/revealed-profile";
import { ConversationGuide } from "@/components/startup/conversation-guide";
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

  const href = `/startup/${id}/intros`;
  const who = intro?.revealed;
  const ended = intro?.status === "closed";

  return (
    <main>
      <Board>
        <div className="mb-2">
          <BackLink href={href}>All intros</BackLink>
        </div>
        {intro && graph && who ? (
          <>
            <Subject
              mark={<Avatar name={who.name} photo={who.photo} size={40} />}
              name={who.name}
              tags={
                <>
                  <Pill tone="moss">
                    <IconCheck className="-ml-0.5 size-3.5" />
                    Said yes
                  </Pill>
                  {graph.student.isSample ? <SampleTag /> : null}
                </>
              }
              facts={
                <>
                  <a href={`mailto:${who.email}`} className="wrap-anywhere underline decoration-line underline-offset-2 hover:text-ink">
                    {who.email}
                  </a>
                  <span className="wrap-anywhere">
                    Class of {who.classYear}, {who.major}. You asked to meet them for {intro.role.title}.
                  </span>
                </>
              }
              actions={
                <a href={`mailto:${who.email}`} className={buttonClass("primary")}>
                  <IconMail className="size-3.5" />
                  <span className="max-w-[55vw] truncate">Email {who.name.split(/\s+/)[0]}</span>
                </a>
              }
            />
            {intro.candidate.why.length > 0 ? <Reasons intro={intro} /> : null}
            {intro.status === "approved" && intro.candidate.why.length > 0 && !graph.student.isSample ? <ConversationGuide introId={intro.id} /> : null}
            <section className="mt-6">
              <PanelHead title="Their work" hint="Everything they chose to share. Click anything to read the exact quotes Patron found." />
              <div className="mt-3">
                <RevealedProfile graph={{ sources: graph.sources, nodes: graph.nodes, edges: graph.edges, evidence: graph.evidence, artifacts: graph.artifacts }} />
              </div>
            </section>
          </>
        ) : (
          <EmptyState
            titleAs="h1"
            icon={intro?.unavailable || ended ? undefined : <IconLock className="size-5" />}
            title={intro?.unavailable ? "This profile is no longer open to you" : ended ? "This intro has ended" : "This profile opens when they approve the intro"}
            action={<LinkButton href={href}>Back to intros</LinkButton>}
          >
            {intro?.unavailable
              ? intro.unavailable
              : ended
              ? "A full profile stays open while an intro is active. Their email is still on your intros page."
              : "Until then you see what Patron sent you, which is the reasons and what kind of work backs each one."}
          </EmptyState>
        )}
      </Board>
    </main>
  );
}

function Reasons({ intro }: { intro: FounderIntro }) {
  const why = intro.candidate.why;
  return (
    <Panel
      className="mt-4"
      title="Why Patron sent them"
      hint="The same reasons you saw on the shortlist, with the work behind each one now open."
      flush
      i={1}
    >
      {why.some((line) => line.evidence.some((ev) => ev.privateSource)) ? (
        <p className="mb-3 max-w-[90ch] px-5 text-small text-ink-3 sm:px-6">{PRIVATE_TRUST_NOTE}</p>
      ) : null}
      {intro.sourceNote ? (
        <Well className="mx-5 mb-3 px-3.5 py-2.5 sm:mx-6">
          <p className="wrap-anywhere text-small text-ink-2">{intro.sourceNote}</p>
        </Well>
      ) : null}
      <ul className="divide-y divide-hairline border-t border-hairline">
        {why.map((line, n) => (
          <li key={n} className="grid gap-x-8 gap-y-2 px-5 py-3.5 wrap-anywhere sm:px-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <p className="text-small font-medium text-ink">{line.text}</p>
            <ul className="space-y-2">
              {line.evidence.map((ev) => (
                <li key={ev.evidenceId} className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-small">
                  <TrustChip trust={ev.trust} short />
                  {ev.privateSource ? (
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
          </li>
        ))}
      </ul>
    </Panel>
  );
}
