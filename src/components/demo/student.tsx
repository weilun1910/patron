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
import { StatusLine } from "../kit/student";
import { Head, Panel, Tile } from "../kit/tool";
import { Button, EmptyState, LinkButton, Pill, roleTypeWord } from "../ui";
import { StudentChoices, PrivateChoices } from "./choices";
import { pinnedLines, SAMPLE_STYLE } from "./fit";
import { companyCard } from "@/core/company-card";
import { PracticeList } from "../practice-list";
import { EvidenceDrawer } from "../student/evidence-drawer";
import { PreviewCard, type PreviewLink } from "../student/preview-card";
import type { FlowTarget } from "../student/profile-flow";
import { ProfileExplorer } from "../student/profile-explorer";
import type { FlowModel } from "../student/profile-model";
import { ROLE, STARTUP, STUDENT } from "../home/sample";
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
      <Head title="What your work shows" line="Patron matches you on the work you leave visible." aside={person === "maya" ? (
        <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center">
          <LinkButton href={demoHref("startup", "role", person)} variant="primary">See the startup’s shortlist</LinkButton>
          <LinkButton href={demoHref("student", "setup", person)} variant="secondary">Try sample setup</LinkButton>
        </div>
      ) : null}>
        <div className="flex flex-wrap items-center gap-3">
          <Pill tone={published ? "moss" : "neutral"} dot>
            {published ? "Matching anonymously" : "Not matching yet"}
          </Pill>
          <Button variant="quiet" onClick={() => act((s) => setPublished(s, person, !published))}>
            {publishLabel(published)}
          </Button>
        </div>
      </Head>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 md:grid-cols-[minmax(0,1fr)_auto]">
        {person === "maya" ? (
          <div>
            <div className="flex items-center gap-1.5">
              <p className="text-small font-semibold text-ink">Where this puts you</p>
              <InfoTip label="About where this puts you">Switch a source or a piece of work off and Patron searches again without it. This line and the founder&apos;s shortlist change at once.</InfoTip>
            </div>
            <StatusLine as="p" tone={published && onList ? "moss" : "plain"} className="mt-2 px-3 py-2 text-small">
              <span role="status">{reachLine(published, reach)}</span>
            </StatusLine>
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-small">
              <TextLink href={demoHref("student", "preview", person)}>Preview your anonymous card</TextLink>
              <TextLink href={demoHref("student", "preferences", person)}>Edit your preferences</TextLink>
            </p>
          </div>
        ) : (
          <StatusLine as="p" className="px-3 py-2 text-small">
            These switches change Omar&apos;s own profile. Founders in this demo can only reach Maya, so <TextLink href={demoHref("student", "work", "maya")}>open Maya&apos;s work</TextLink> to follow an intro.
          </StatusLine>
        )}
        <Tile
          title="What Patron found"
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
        aside={person === "maya" ? <LinkButton href={demoHref("startup", "role", person)} variant="primary">See the startup’s shortlist</LinkButton> : null} />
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

export function StudentIntros({ state, person, visible, act }: { state: DemoState; person: DemoPerson; visible: MayaVisible; act: Act }) {
  const waiting = waitingOnMaya(state).length;
  if (person !== "maya") {
    return (
      <Panel as="h1" title="Startups that want to meet you" hint="A founder only sees your name if you approve.">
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
      </Panel>
    );
  }
  const rows = introRoles(state);
  return (
    <Panel
      as="h1"
      title="Startups that want to meet you"
      hint="A founder only sees your name if you approve."
      aside={<InfoTip label="About intro requests">Each request is for one role. Your answer to one never answers another.</InfoTip>}
    >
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
    </Panel>
  );
}

function Request({ state, role, status, published, visible, act }: { state: DemoState; role: PostedRole; status: IntroMove; published: boolean; visible: MayaVisible; act: Act }) {
  const team = `the team at ${STARTUP.name}`;
  return (
    <article className="rounded-card border border-hairline bg-surface p-4 sm:p-5">
      <h2 className="text-heading font-semibold leading-snug text-ink">{STARTUP.message}</h2>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <Pill>{STARTUP.stage}</Pill>
        <Pill>{STARTUP.people}</Pill>
        <Pill>{STARTUP.industry}</Pill>
      </div>
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-4 sm:grid-cols-2">
        <div className="min-w-0">
          <p className="text-label font-medium text-ink-3">The role</p>
          <p className="mt-1 break-words text-small font-medium text-ink">{role.title}</p>
          <p className="text-label text-ink-3">{[roleTypeWord(role.roleType), isSampleRole(role) ? ROLE.location : null].filter(Boolean).join(", ")}</p>
          <p className="mt-1.5 line-clamp-4 whitespace-pre-line break-words text-small text-ink-2">{role.text}</p>
        </div>
        <div className="min-w-0">
          <p className="text-label font-medium text-ink-3">Why Patron matched you</p>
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
      <div className="mt-4 border-t border-hairline pt-4" role="status">
        {status === "requested" ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="approve" disabled={!published} onClick={() => act((s) => answerIntro(s, role.id, "approved"))}>
                <IconCheck className="size-3.5" strokeWidth={2} />
                Approve intro
              </Button>
              <Button variant="danger" onClick={() => act((s) => answerIntro(s, role.id, "declined"))}>
                Decline
              </Button>
              {published ? null : (
                <Button variant="secondary" onClick={() => act((s) => setPublished(s, "maya", true))}>
                  Publish to startups
                </Button>
              )}
            </div>
            <p className="mt-2.5 text-label text-ink-3">
              {published
                ? `Approving shares your name, Yale email and full profile with ${team}. Declining shares nothing, and they aren't told why.`
                : "Your profile is unpublished, so approving is paused. Publish again to say yes. Declining still works, and it shares nothing."}
            </p>
          </>
        ) : status === "approved" ? (
          <>
            <Pill tone="moss" dot>
              You&apos;re introduced
            </Pill>
            <p className="mt-2 text-small text-ink-2">
              {published ? `${team.charAt(0).toUpperCase()}${team.slice(1)} now has your name and Yale email, and can open your full profile.` : `Your profile is unpublished, so ${team} can't see your name or your work right now. Publish again and they can.`}{" "}
              <TextLink href={demoHref("startup", "intros", "maya")}>See what the founder sees</TextLink>
            </p>
          </>
        ) : (
          <>
            <Pill>You declined</Pill>
            <p className="mt-2 text-small text-ink-2">
              Nothing about you was shared with {team}, and they weren&apos;t told why. <TextLink href={demoHref("startup", "intros", "maya")}>See what the founder sees</TextLink>
            </p>
          </>
        )}
      </div>
    </article>
  );
}

function CompanyComparison({ state, role }: { state: DemoState; role: PostedRole }) {
  const card = companyCard({ preferences: state.fit, roleActivities: role.activities, workStyle: SAMPLE_STYLE, industries: [] });
  return (
    <div className="mt-4 border-t border-hairline pt-4 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold text-ink">How this fits what you want</h3>
        <span className="text-label text-ink-3">Only you see this comparison</span>
      </div>
      <ul className="mt-2 space-y-1">
        {card.interest.map((line) => <li key={line} className="text-moss-ink">{line}</li>)}
        {card.mismatches.map((line) => <li key={line} className="text-copper">{line}</li>)}
      </ul>
      <details className="mt-2">
        <summary className="cursor-pointer py-1 font-medium text-ink">What the team says about working here</summary>
        <div className="mt-2 space-y-2">
          <PracticeList practices={card.practices} />
          <p className="text-ink-2">{card.notFor}</p>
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
