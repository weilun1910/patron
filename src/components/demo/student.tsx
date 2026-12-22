"use client";

/**
 * The student side of the public demo. Maya is the student a founder can reach, so her switches, her preference
 * and her answer are what the startup side reacts to. Omar is here to explore a second profile, and nothing he
 * changes leaves his own pages.
 */
import { useMemo, useState } from "react";
import type { EvidencePreview, Trust } from "@/core/types";
import { IconCheck } from "../icons";
import { InfoTip } from "../kit/info-tip";
import { Raised } from "../kit";
import { Head, Panel, Stats } from "../kit/tool";
import { Button, EmptyState, LinkButton, Pill, roleTypeWord, stageWord } from "../ui";
import { StudentChoices, PrivateChoices } from "./choices";
import { companyNote, peopleWord, roleSummary, siteName } from "./company";
import { pinnedLines } from "./fit";
import { activityList, activityOverlap } from "@/core/activities";
import { PRACTICE_SHORT, topicOf } from "@/core/practices";
import { companyCard } from "@/core/company-card";
import { PracticeList } from "../practice-list";
import { Schedule } from "./schedule";
import { EvidenceDrawer } from "../student/evidence-drawer";
import { PreviewCard, type PreviewLink } from "../student/preview-card";
import type { FlowTarget } from "../student/profile-flow";
import { ProfileExplorer } from "../student/profile-explorer";
import type { FlowModel } from "../student/profile-model";
import { ROLE, STUDENT } from "../home/sample";
import { demoGraph, type DemoPerson } from "./graph";
import { demoHref } from "./links";
import { TextLink, type Act } from "./parts";
import { MAYA_CARD, type MayaVisible } from "./reveal";
import { answerIntro, introRoles, isSampleRole, reachLine, updateFit, setPublished, toggleSource, toggleWork, waitingOnMaya, type DemoState, type IntroMove, type PostedRole, type Reach } from "./state";

/** Made-up addresses for the two sample students. */
const EMAIL: Record<DemoPerson, string> = { maya: STUDENT.email, omar: "omar.haddad@yale.edu" };

const publishLabel = (published: boolean) => (published ? "Unpublish" : "Publish to startups");

function useGraph(state: DemoState, person: DemoPerson) {
  const off = state.off[person];
  const excluded = state.excluded[person];
  return useMemo(() => demoGraph(person, new Set(off), new Set(excluded)), [person, off, excluded]);
}

/* ---------- your work ---------- */

export function StudentWork({ state, person, reach, act }: { state: DemoState; person: DemoPerson; reach: Reach[]; act: Act }) {
  const { model, hidden } = useGraph(state, person);
  const [target, setTarget] = useState<FlowTarget | null>(null);
  const published = state.published[person];
  const onList = reach.some((r) => r.on);
  const unavailable = new Set(model.work.filter((work) => !model.workSources.get(work.id)?.size).map((work) => work.id));
  const pinned = new Set(state.fit.pins.filter((id) => !hidden.has(id)));
  return (
    <>
      <Head title="What your work shows" aside={person === "maya" ? (
        <div className="flex max-w-[calc(100vw-3rem)] flex-wrap items-center gap-x-3 gap-y-2 text-small">
          <LinkButton href={demoHref("startup", "role", person)} variant="primary" className="min-h-11">See the startup’s shortlist</LinkButton>
          <TextLink href={demoHref("student", "setup", person)}>Try sample setup</TextLink>
        </div>
      ) : null}>
        <div className="flex flex-wrap items-center gap-x-2">
          <Pill tone={published ? "moss" : "neutral"} dot>
            {published ? "Matching anonymously" : "Not matching yet"}
          </Pill>
          <Button variant="quiet" onClick={() => act((s) => setPublished(s, person, !published))}>
            {publishLabel(published)}
          </Button>
        </div>
      </Head>
      <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-x-6 gap-y-4 border-y border-hairline py-4 md:grid-cols-[minmax(0,1fr)_auto]">
        {person === "maya" ? (
          <div>
            <div className="flex items-center gap-1.5">
              <p role="status" className={published && onList ? "break-words text-moss-ink" : "break-words text-ink-2"}>{reachLine(published, reach)}</p>
              <InfoTip label="About where this puts you">Switch a source or a piece of work off and Patron searches again without it. This line and the founder&apos;s shortlist change at once.</InfoTip>
            </div>
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-small">
              <TextLink href={demoHref("student", "preview", person)}>Preview your anonymous card</TextLink>
              <TextLink href={demoHref("student", "preferences", person)}>Edit your preferences</TextLink>
            </p>
          </div>
        ) : (
          <p className="text-small text-ink-2">
            These switches change Omar&apos;s own profile. Founders in this demo can only reach Maya, so <TextLink href={demoHref("student", "work", "maya")}>open Maya&apos;s work</TextLink> to follow an intro.
          </p>
        )}
        <Stats
          stats={[
            { value: model.sources.filter((s) => s.readAllowed).length, label: "sources read" },
            { value: model.work.length - hidden.size, label: "pieces of work" },
            { value: model.evidenceCount, label: "quotes", accent: true },
          ]}
        />
      </div>
      <ProfileExplorer
        model={model}
        hidden={hidden}
        unavailableWork={unavailable}
        pinned={person === "maya" ? pinned : undefined}
        onPinWork={person === "maya" ? (id, on) => act((s) => updateFit(s, { pins: on ? [...s.fit.pins, id] : s.fit.pins.filter((pin) => pin !== id) })) : undefined}
        onOpen={setTarget}
        onToggleWork={(id, visible) => act((s) => toggleWork(s, person, id, visible))}
        onToggleSource={(id, allowed) => act((s) => toggleSource(s, person, id, allowed))}
      />
      <EvidenceDrawer readOnly target={target} model={model} hidden={hidden} onClose={() => setTarget(null)} />
    </>
  );
}

/* ---------- what startups see ---------- */

const KIND_PHRASE: Record<string, string> = {
  built: "Something they built",
  shipped: "Something they shipped",
  measured_result: "A result they measured",
  designed: "Something they designed",
  wrote: "Writing they published",
  researched: "Research they did",
  led: "Work where they led other people",
  customer_work: "Time with the people using their work",
  coursework: "Coursework",
};
const BACKING: Record<Trust, string> = { verified: "read by Patron at the source", document: "from an uploaded document", self_reported: "described in their own words" };
const SOURCE_TYPE: Record<string, string> = { repo: "GitHub repo", page: "Web page", document: "Document", writing: "Writing" };
const PREVIEW_MAX = 8;

/**
 * Omar's card before a yes. His recorded claims name his projects, so a founder never reads them here. Each piece
 * is described from what kind of work it is and how far Patron could check it, with no name and no number.
 */
function plainPreview(model: FlowModel, hidden: Set<string>): { evidence: EvidencePreview[]; links: PreviewLink[] } {
  const seen = new Set<string>();
  const evidence: EvidencePreview[] = [];
  const links: PreviewLink[] = [];
  for (const work of model.work) {
    if (hidden.has(work.id)) continue;
    for (const edge of model.outOf.get(work.id) ?? []) {
      for (const id of edge.evidenceIds) {
        const item = model.evidence.get(id);
        if (!item || seen.has(id) || evidence.length >= PREVIEW_MAX) continue;
        seen.add(id);
        const artifact = model.artifacts.get(item.artifactId);
        evidence.push({
          evidenceId: `demo-${evidence.length}`,
          kind: item.kind,
          trust: item.trust,
          description: `${KIND_PHRASE[item.kind] ?? "Work"}, ${BACKING[item.trust]}.`,
          sourceType: item.trust === "self_reported" ? "Self-described" : (SOURCE_TYPE[artifact?.kind ?? ""] ?? "Linked work"),
          revealed: null,
        });
        links.push(artifact?.title ? { title: artifact.title, url: null } : null);
      }
    }
  }
  return { evidence, links };
}

const MAYA_KINDS = ["shipped", "customer_work", "measured_result"] as const;

/**
 * Maya's card is the one a founder gets as Candidate A, so her preview is built from the same reasons. The words are
 * the anonymous card's, which is what a founder reads before her yes. The titles stay locked until she switches to after.
 */
function mayaPreview(visible: MayaVisible): { evidence: EvidencePreview[]; links: PreviewLink[] } {
  const evidence: EvidencePreview[] = [];
  const links: PreviewLink[] = [];
  const safe = visible.anonymous?.why ?? [];
  visible.reasons.forEach((line, i) => {
    const at = MAYA_CARD.why.findIndex((w) => w.text === line.text);
    line.evidence.forEach((e, j) => {
      const shown = safe[i]?.evidence[j];
      if (!shown) return;
      evidence.push({ evidenceId: `demo-${evidence.length}`, kind: MAYA_KINDS[at] ?? "built", trust: shown.trust, description: shown.description, sourceType: shown.sourceType, revealed: null });
      links.push({ title: e.title, url: null });
    });
  });
  return { evidence, links };
}

export function StudentPreview({ state, person, name, visible, act }: { state: DemoState; person: DemoPerson; name: string; visible: MayaVisible; act: Act }) {
  const { model, hidden } = useGraph(state, person);
  const published = state.published[person];
  const pins = person === "maya" ? pinnedLines(state.fit.pins, visible, false) : [];
  const card = useMemo(() => (person === "maya" ? mayaPreview(visible) : plainPreview(model, hidden)), [person, visible, model, hidden]);
  return (
    <>
      <Head title="What startups see" line="Your name, email and links stay locked until you say yes."
        aside={person === "maya" ? (
          <div className="flex max-w-[calc(100vw-3rem)] flex-wrap items-center gap-x-4 gap-y-2 text-small">
            <LinkButton href="/demo/startup?tab=setup" variant="primary" className="min-h-11">Try startup setup</LinkButton>
            <TextLink href={demoHref("startup", "role", person)}>See the startup’s shortlist</TextLink>
            <TextLink href={demoHref("student", "setup", person)}>Replay student setup</TextLink>
          </div>
        ) : null} />
      {published ? (
        <PreviewCard
          name={name}
          email={EMAIL[person]}
          headline={person === "maya" ? (visible.anonymous?.headline ?? visible.headline) : "Work and skills backed by evidence from linked sources."}
          bullets={person === "maya" ? [...pins.map((p) => p.text), ...(visible.anonymous?.why.map((line) => line.text) ?? [])] : model.signals.filter((s) => (model.into.get(s.id) ?? []).some((edge) => !hidden.has(edge.from))).map((s) => s.label)}
          evidence={card.evidence}
          links={card.links}
          work={model.work.filter((w) => !hidden.has(w.id)).sort((a, b) => person === "maya" ? Number(state.fit.pins.includes(b.id)) - Number(state.fit.pins.includes(a.id)) : 0).map((w) => ({ id: w.id, type: w.type, label: w.label, url: null }))}
        />
      ) : (
        <EmptyState
          title="No startup can see you right now"
          action={
            <Button variant="secondary" onClick={() => act((s) => setPublished(s, person, true))}>
              Publish to startups
            </Button>
          }
        >
          Your profile is not published, so Patron leaves you out of every search. Publish it and this card comes back.
        </EmptyState>
      )}
    </>
  );
}

/* ---------- intros ---------- */

export function StudentIntros({ state, person, visible, act, focus }: { focus?: string; state: DemoState; person: DemoPerson; visible: MayaVisible; act: Act }) {
  const waiting = waitingOnMaya(state).length;
  if (person !== "maya") {
    return (
      <>
        <h1 className="sr-only">Your intros</h1>
        <EmptyState
          title="No requests for Omar"
          action={
            <LinkButton href={demoHref("student", "intros", "maya")} variant="secondary">
              {waiting ? (waiting === 1 ? "Maya has a request waiting" : `Maya has ${waiting} requests waiting`) : "Open Maya's intros"}
            </LinkButton>
          }
        >
          Founders in this demo can only reach Maya, so Omar&apos;s list stays empty.
        </EmptyState>
      </>
    );
  }
  const rows = introRoles(state, focus);
  return (
    <>
      <h1 className="sr-only">Your intros</h1>
      {rows.length ? (
        <ul className="space-y-4">
          {rows.map(({ role, status }) => (
            <li key={role.id}>
              <Request state={state} role={role} status={status} published={state.published.maya} visible={visible} act={act} />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          title="No requests yet"
          action={
            <LinkButton href={demoHref("startup", "role", "maya")} variant="secondary">
              Open the startup&apos;s role
            </LinkButton>
          }
        >
          A founder has to ask first. Switch to the startup, open a role and request an intro with Candidate A. The request then shows up here.
        </EmptyState>
      )}
    </>
  );
}

function Request({ state, role, status, published, visible, act }: { state: DemoState; role: PostedRole; status: IntroMove; published: boolean; visible: MayaVisible; act: Act }) {
  const { company } = state;
  const scheduling = status === "approved" && published && state.interviews[role.id];
  return (
    <Raised as="article" className="p-4 sm:p-6">
      <h2 className="break-words text-heading font-semibold leading-snug text-ink">{role.title} at {company.name}</h2>
      <p className="mt-1 wrap-anywhere text-small text-ink-2">{[roleTypeWord(role.roleType), isSampleRole(role) ? ROLE.location : null, stageWord(company.stage), peopleWord(company), company.industry].filter(Boolean).join(", ")}</p>
      <p className="mt-1 wrap-anywhere text-small text-ink-2">{companyNote(company)}</p>
      {company.website && (
        <p className="mt-1 wrap-anywhere text-small">
          <a href={company.website} target="_blank" rel="noreferrer" className="font-medium text-ember underline underline-offset-2 hover:text-ember-ink">{siteName(company.website)}</a>
        </p>
      )}
      {/* Schedule announces the time itself. Keep its controls outside the intro's live region. */}
      <div className="mt-4" role={scheduling ? undefined : "status"}>
        {status === "requested" ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="approve" className="min-h-11" disabled={!published} onClick={() => act((s) => answerIntro(s, role.id, "approved"))}>
                <IconCheck className="size-3.5" strokeWidth={2} />
                Approve intro
              </Button>
              <Button variant="danger" className="min-h-11" onClick={() => act((s) => answerIntro(s, role.id, "declined"))}>
                Decline
              </Button>
              {published ? null : (
                <Button variant="secondary" onClick={() => act((s) => setPublished(s, "maya", true))}>
                  Publish to startups
                </Button>
              )}
            </div>
            <p className="mt-2 text-small text-ink-2">
              {published
                ? "If you approve, the startup’s hiring team can see your name, Yale email and the work you’ve left visible."
                : "Your profile is unpublished, so approving is paused. Publish again to say yes. Declining still works, and it shares nothing."}
            </p>
          </>
        ) : status === "approved" ? (
          published ? (
            scheduling ? <Schedule state={state} role={role} side="student" act={act} /> : (
              <>
                <p className="mb-3 text-small text-moss-ink">You approved the intro. The startup’s hiring team can now see your name, Yale email and work.</p>
                <LinkButton variant="primary" className="min-h-11" href={demoHref("startup", "role", "maya", role.id)}>Propose a time as the startup</LinkButton>
              </>
            )
          ) : (
            <>
              <p className="mb-2 text-small text-ink-2">Your profile is unpublished. The team can’t see your name or schedule an interview.</p>
              <Button onClick={() => act((s) => setPublished(s, "maya", true))}>Publish to startups</Button>
            </>
          )
        ) : (
          <>
            <p className="mb-3 text-small text-ink-2">You declined. The team won’t see your name or why you declined.</p>
            <LinkButton href={demoHref("startup", "role", "maya", role.id)}>See the startup’s view</LinkButton>
          </>
        )}
      </div>
      <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-x-8 gap-y-4 border-t border-hairline pt-4 sm:grid-cols-2">
        <div className="min-w-0">
          <h3 className="text-small font-semibold text-ink">The role</h3>
          <p className="mt-1.5 line-clamp-4 whitespace-pre-line break-words text-small text-ink-2">{isSampleRole(role) ? roleSummary(company) : role.text}</p>
        </div>
        <div className="min-w-0">
          <h3 className="text-small font-semibold text-ink">Why the platform matched you</h3>
          {visible.reasons.length ? (
            <ul className="mt-1 space-y-2">
              {visible.reasons.slice(0, 2).map((line) => (
                <li key={line.text} className="flex gap-2 text-small text-ink">
                  <span className="mt-[3px] grid size-4 shrink-0 place-items-center rounded-full bg-moss-soft text-moss-ink">
                    <IconCheck className="size-2.5" strokeWidth={2.6} />
                  </span>
                  {line.text}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-small text-ink-2">The work behind this match is switched off right now.</p>
          )}
        </div>
      </div>
      {status === "requested" && <CompanyComparison state={state} role={role} />}
    </Raised>
  );
}

function CompanyComparison({ state, role }: { state: DemoState; role: PostedRole }) {
  const card = companyCard({ preferences: state.fit, roleActivities: role.activities, workStyle: state.company.workStyle, industries: [] });
  const { shared } = activityOverlap(state.fit.activities, role.activities);
  return (
    <div className="mt-4 border-t border-hairline pt-4 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold text-ink">How this fits what you want</h3>
        <span className="text-label text-ink-3">Only you see this comparison</span>
      </div>
      <dl className="mt-3 space-y-2.5">
        {shared.length ? (
          <div className="grid gap-x-3 sm:grid-cols-[9rem_1fr]">
            <dt className="text-ink-3">Shared interests</dt>
            <dd className="text-moss-ink">{activityList(shared)}</dd>
          </div>
        ) : state.fit.activities.length && role.activities.length ? (
          <div className="grid gap-x-3 sm:grid-cols-[9rem_1fr]">
            <dt className="text-ink-3">Day-to-day work</dt>
            <dd className="text-copper">
              <p>You picked {activityList(state.fit.activities).toLowerCase()}.</p>
              <p>This role focuses on {activityList(role.activities).toLowerCase()}.</p>
            </dd>
          </div>
        ) : null}
        {card.practices.map(({ id, status }) => {
          const topic = topicOf(id);
          const priorities = state.fit.priorities.filter((practice) => topicOf(practice) === topic);
          const ruledOut = state.fit.dealbreakers.includes(id);
          if (!ruledOut && !priorities.length) return null;
          const matches = priorities.includes(id);
          return (
            <div key={id} className="grid gap-x-3 sm:grid-cols-[9rem_1fr]">
              <dt className="text-ink-3">{topic.label}</dt>
              <dd className={matches && status === "now" ? "text-moss-ink" : "text-copper"}>
                {PRACTICE_SHORT[id]} {status === "now" ? "(in place now)" : "(planned)"}
                {ruledOut ? <p>You ruled this out.</p> : !matches && (
                  <p>You wanted {priorities.map((practice) => PRACTICE_SHORT[practice].toLowerCase()).join(" or ")}.</p>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
      <details className="mt-2">
        <summary className="min-h-11 cursor-pointer py-3 font-medium text-ink">What the team says about working here</summary>
        <div className="mt-2 space-y-2">
          {card.practices.length > 0 && <PracticeList practices={card.practices} />}
          {card.notFor && <p className="wrap-anywhere text-ink-2">{card.notFor}</p>}
          {card.unknown.length > 0 && <p className="text-ink-2">Ask about {card.unknown.join(", ")}.</p>}
          <TextLink href={demoHref("student", "preferences", "maya")}>Change your preferences</TextLink>
        </div>
      </details>
    </div>
  );
}

/* ---------- preferences ---------- */

export function StudentPreferences({ state, person, reach, act }: { state: DemoState; person: DemoPerson; reach: Reach[]; act: Act }) {
  const published = state.published[person];
  return (
    <Panel as="h1" title="What you want next" hint="Choose the kind of role you are open to. Patron only sends you to roles of that kind.">
      <StudentChoices state={state} act={act} person={person} />
      {person === "maya" && <PrivateChoices state={state} act={act} />}
      {person === "maya" ? (
        <>
          <div className="mt-6 flex items-center gap-1.5">
            <p className="text-small font-semibold text-ink">What this does to the startup&apos;s searches</p>
            <InfoTip label="About what this does">Patron checks your choice against each role before it reads your work. A role of a kind you aren&apos;t open to never gets your summary.</InfoTip>
          </div>
          {published ? null : <p className="mt-1 text-small text-ink-2">Your profile is unpublished, so no search includes you whatever you choose here.</p>}
          <div role="status">
            <ul className="mt-2 divide-y divide-hairline border-y border-hairline">
              {reach.map((role) => (
                <li key={role.id} className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
                  <span className="min-w-0">
                    <span className="block break-words text-small font-medium text-ink">{role.title}</span>
                    <span className="block text-label text-ink-3">{roleTypeWord(role.roleType)}</span>
                  </span>
                  {role.on ? (
                    <Pill tone="moss" dot>
                      On the shortlist
                    </Pill>
                  ) : (
                    <Pill>{role.reason ?? "Not on the shortlist"}</Pill>
                  )}
                </li>
              ))}
            </ul>
          </div>
          <div className="mt-4">
            <LinkButton href={demoHref("student", "work", person)} variant="primary">View sample profile</LinkButton>
          </div>
        </>
      ) : (
        <p className="mt-4 max-w-[68ch] text-small text-ink-2">
          This choice is saved for Omar only. It never changes what a founder sees about Maya, and founders in this demo can only reach her.
        </p>
      )}
    </Panel>
  );
}
