"use client";

/** The demo has its own sample state and never calls a signed-in workspace action. */
import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import { BackLink, Opening } from "../kit";
import { Panel, Tile } from "../kit/tool";
import { Button, Pill, SampleTag, cx } from "../ui";
import { EvidenceDrawer } from "../student/evidence-drawer";
import { ProfileFlow, type FlowTarget } from "../student/profile-flow";
import { PreviewCard } from "../student/preview-card";
import { StartupHome } from "../startup/startup-home";
import type { Role, Startup } from "@/core/types";
import { Avatar, StartupLogo } from "../faces";
import { photoOf } from "@/core/photos";
import { Funnel, Split } from "../ocs/parts";
import { CANDIDATES, OUTCOMES, ROLE, STARTUP, WEIGHT_WORD, REQUIREMENTS } from "../home/sample";
import { applyEdits, runSample, type Edits } from "../home/walkthrough";
import { DEMO_PEOPLE, demoGraph, type DemoPerson } from "./graph";

export type DemoRole = "student" | "startup" | "ocs";
type DemoState = {
  off: Record<string, string[]>;
  excluded: Record<string, string[]>;
  published: Record<string, boolean>;
  intro: "requested" | "approved" | "declined";
  edits: Edits;
  noteOn: boolean;
  openTo: string;
  postedRoles: Array<{ id: string; title: string; text: string }>;
};
const INITIAL: DemoState = { off: {}, excluded: {}, published: {}, intro: "requested", edits: {}, noteOn: true, openTo: "Either", postedRoles: [] };
const KEY = "patron-independent-demo-v1";
const EVENT = "patron-independent-demo-change";
const initial = JSON.stringify(INITIAL);
const EMPTY: string[] = [];
let fallback = initial;
function snapshot() {
  try { return window.localStorage.getItem(KEY) ?? fallback; } catch { return fallback; }
}
function subscribe(fn: () => void) {
  window.addEventListener("storage", fn);
  window.addEventListener(EVENT, fn);
  return () => { window.removeEventListener("storage", fn); window.removeEventListener(EVENT, fn); };
}
function save(state: DemoState) {
  fallback = JSON.stringify(state);
  try { window.localStorage.setItem(KEY, fallback); } catch { /* Keep this demo in memory. */ }
  window.dispatchEvent(new Event(EVENT));
}
function useDemoState() {
  const stored = useSyncExternalStore(subscribe, snapshot, () => initial);
  let state = INITIAL;
  try { state = { ...INITIAL, ...JSON.parse(stored) }; } catch { /* Use the sample defaults. */ }
  return [state, save] as const;
}
const tabs: Record<DemoRole, Array<[string, string]>> = {
  student: [["work", "Your work"], ["preview", "What startups see"], ["intros", "Intros"], ["preferences", "Preferences"]],
  startup: [["roles", "Roles"], ["role", "Product Engineer"], ["intros", "Intros"], ["learned", "What Patron learned"]],
  ocs: [["overview", "Overview"], ["activity", "Activity"]],
};
function href(role: DemoRole, tab: string, person: DemoPerson) {
  return `/demo/${role}?tab=${tab}&person=${person}`;
}
function flip(list: string[], id: string, on: boolean) {
  return on ? list.filter((x) => x !== id) : [...new Set([...list, id])];
}

export function DemoWorkspace({ role, tab: requested, item, person }: { role: DemoRole; tab?: string; item?: string; person: DemoPerson }) {
  const [state, update] = useDemoState();
  const tab = role === "startup" && requested === "post" || tabs[role].some(([id]) => id === requested) ? requested! : tabs[role][0][0];
  const draft = state.postedRoles.find((r) => r.id === item);
  const who = DEMO_PEOPLE.find((p) => p.id === person)!;
  const off = state.off[person] ?? EMPTY;
  const excluded = state.excluded[person] ?? EMPTY;
  const { model, hidden } = useMemo(() => demoGraph(person, new Set(off), new Set(excluded)), [person, off, excluded]);
  const [target, setTarget] = useState<FlowTarget | null>(null);
  const published = state.published[person] ?? true;
  const requirements = applyEdits(state.edits);
  const search = runSample(requirements);
  const nav = <nav aria-label="Demo dashboard tabs" className="no-scrollbar flex items-center gap-1 overflow-x-auto">
    {tabs[role].map(([id, label]) => <Link key={id} href={href(role, id, person)} aria-current={tab === id ? "page" : undefined}
      className={cx("shrink-0 border-b-2 px-3 py-2.5 text-small font-medium", tab === id ? "border-copper text-copper" : "border-transparent text-ink-3 hover:text-ink")}>{label}</Link>)}
  </nav>;
  const title = role === "student" ? who.name : role === "startup" ? STARTUP.name : "Yale OCS";
  return <>
    <Opening part="section" compact eyebrow={<BackLink href="/demo">Demo home</BackLink>} nav={nav} navAt="foot"
      mark={role === "student" ? <Avatar name={who.name} photo={person === "omar" ? photoOf("stu_omar-haddad") : null} size={64} /> : role === "startup" ? <StartupLogo name={STARTUP.name} size={40} /> : undefined}
      title={title} tag={<SampleTag />} lead={role === "student" ? `${who.major}, class of ${who.year}` : undefined} />
    <div data-sheet className="mx-auto w-full max-w-[1200px] px-6 pb-24 pt-6">
      {role === "student" && tab === "work" && <>
        <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_auto]">
          <div>
            <h1 className="font-serif text-title text-ink">What your work shows</h1>
            <p className="mt-1.5 text-ink-2">Patron matches you on the work you leave visible.</p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Pill tone={published ? "moss" : "neutral"} dot>{published ? "Matching anonymously" : "Not matching yet"}</Pill>
              <Button variant="quiet" onClick={() => update({ ...state, published: { ...state.published, [person]: !published } })}>{published ? "Unpublish" : "Publish"}</Button>
            </div>
          </div>
          <Tile title="What Patron found" stats={[
            { value: model.sources.filter((s) => s.readAllowed).length, label: "sources read" },
            { value: model.work.length - hidden.size, label: "pieces of work" },
            { value: model.evidenceCount, label: "quotes", accent: true },
          ]} />
        </div>
        <div className="no-scrollbar -mx-6 mt-6 overflow-x-auto px-6 py-3 lg:mx-0 lg:overflow-visible lg:px-0">
          <ProfileFlow model={model} hidden={hidden} onOpen={setTarget}
            onToggleWork={(id, on) => update({ ...state, excluded: { ...state.excluded, [person]: flip(excluded, id, on) } })}
            onToggleSource={(id, on) => update({ ...state, off: { ...state.off, [person]: flip(off, id, on) } })} />
        </div>
        <EvidenceDrawer readOnly target={target} model={model} hidden={hidden} onClose={() => setTarget(null)} />
      </>}
      {role === "student" && tab === "preview" && (published ? <PreviewCard name={who.name} email={`${person}@yale.edu`}
        headline="Work and skills backed by evidence from linked sources."
        bullets={model.signals.map((s) => s.label)}
        evidence={[...model.evidence.values()].filter((e) => [...(model.workSources.entries())].some(([id]) => !hidden.has(id) && (model.outOf.get(id) ?? []).some((edge) => edge.evidenceIds.includes(e.id))))
          .map((e, i) => ({ evidenceId: `demo-${i}`, kind: e.kind, trust: e.trust, description: e.claim, sourceType: "Linked work",
            revealed: { title: model.artifacts.get(e.artifactId)?.title ?? "Work", url: null, locator: e.locator ?? "", quote: e.quote ?? "", claim: e.claim } }))}
        links={[]} work={model.work.filter((w) => !hidden.has(w.id)).map((w) => ({ id: w.id, type: w.type, label: w.label, url: null }))} /> : <p>Your profile is not published.</p>)}
      {role === "student" && tab === "intros" && <Panel title="Startups that want to meet you" hint="A founder only sees your name if you approve.">
        {person === "maya" && published ? <>
          <p className="font-semibold text-ink">{STARTUP.name} wants to meet you.</p>
          <p className="mt-1 text-small text-ink-2">{ROLE.title} - {state.intro}</p>
          {state.intro === "requested" && <div className="mt-4 flex gap-2"><Button variant="approve" onClick={() => update({ ...state, intro: "approved" })}>Approve intro</Button>
            <Button onClick={() => update({ ...state, intro: "declined" })}>Decline</Button></div>}
        </> : <p className="text-ink-2">No intros yet.</p>}
      </Panel>}
      {role === "student" && tab === "preferences" && <Panel title="What you want next" hint="Choose the opportunities you are open to.">
        <label className="flex flex-col gap-2 text-small font-medium">Open to
          <select className="max-w-sm rounded-control border border-ink-4/80 bg-raised px-3 py-2" value={state.openTo} onChange={(e) => update({ ...state, openTo: e.target.value })}>
            <option>Internship</option><option>Full-time</option><option>Either</option>
          </select>
        </label>
      </Panel>}
      {role === "startup" && tab === "roles" && <StartupHome
        startup={{
          id: "demo-startup", name: STARTUP.name, domain: "patron.com", website: null, oneLiner: STARTUP.oneLiner,
          stage: "seed", headcount: 14, industry: STARTUP.industry, verified: true, isSample: true, sourceNote: null,
          roles: [],
        } satisfies Startup & { roles: Role[] }}
        rows={[
          { role: {
            id: "demo-role", startupId: "demo-startup", title: ROLE.title, type: "full_time", location: ROLE.location,
            sourceUrl: null, rawText: ROLE.summary, spec: { summary: ROLE.summary, outcomes: [], requirements: REQUIREMENTS, greatLooksLike: [], notUsed: [] },
            shortlistSize: 3, status: "matched", createdAt: "2026-11-30T15:00:00.000Z",
          }, shortlisted: search.shortlist.length, run: null },
          ...state.postedRoles.map((r) => ({ role: {
            id: r.id, startupId: "demo-startup", title: r.title, type: "full_time" as const, location: "",
            sourceUrl: null, rawText: r.text, spec: { summary: r.text, outcomes: [], requirements: [], greatLooksLike: [], notUsed: [] },
            shortlistSize: 3, status: "draft" as const, createdAt: "",
          }, shortlisted: 0, run: null })),
        ]} mine roleHref={(id) => `${href("startup", "role", person)}&item=${id}`} postHref={href("startup", "post", person)} />}
      {role === "startup" && tab === "post" && <Panel title="Post a role" hint="Save a sample role as a draft.">
        <form className="space-y-4" onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const title = String(data.get("title") ?? "").trim().slice(0, 100);
          const text = String(data.get("text") ?? "").trim().slice(0, 4000);
          if (title && text) {
            update({ ...state, postedRoles: [...state.postedRoles, { id: `draft-${Date.now()}`, title, text }] });
            e.currentTarget.reset();
          }
        }}>
          <label className="block text-small font-medium">Role title<input name="title" required className="mt-1 block w-full rounded-control border border-ink-4/80 bg-raised px-3 py-2" /></label>
          <label className="block text-small font-medium">Job post<textarea name="text" required className="mt-1 block min-h-28 w-full rounded-control border border-ink-4/80 bg-raised px-3 py-2" /></label>
          <Button type="submit" variant="primary">Save draft</Button>
          <Link href={href("startup", "roles", person)} className="ml-4 text-small text-ember underline hover:text-ember-ink">All roles</Link>
        </form>
      </Panel>}
      {role === "startup" && tab === "role" && draft && <Panel title={draft.title} hint="Draft role"><p className="whitespace-pre-wrap text-ink-2">{draft.text}</p></Panel>}
      {role === "startup" && tab === "role" && !draft && <>
        <Panel title={ROLE.title} hint="Review the requirements and see who clears the bar.">
          <div className="space-y-3">{requirements.map((r) => <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-3">
            <p className="max-w-xl text-body text-ink">{r.text}</p>
            <select aria-label={`Priority for ${r.text}`} value={r.kind} className="rounded-control border border-ink-4/80 bg-raised px-3 py-2 text-small"
              onChange={(e) => {
                if (e.target.value === "nice" && r.kind === "must" && requirements.filter((x) => x.kind === "must").length === 1) return;
                update({ ...state, edits: { ...state.edits, [r.id]: { ...state.edits[r.id], kind: e.target.value as "must" | "nice" } } });
              }}><option value="must">Must have</option><option value="nice">Nice to have</option></select>
            <select aria-label={`Weight for ${r.text}`} value={r.weight} className="rounded-control border border-ink-4/80 bg-raised px-3 py-2 text-small"
              onChange={(e) => update({ ...state, edits: { ...state.edits, [r.id]: { ...state.edits[r.id], weight: Number(e.target.value) } } })}>
              {[1, 2, 3].map((n) => <option key={n} value={n}>{WEIGHT_WORD[n]}</option>)}
            </select>
          </div>)}</div>
          <Button variant="quiet" onClick={() => update({ ...state, edits: {} })}>Reset requirements</Button>
        </Panel>
        <div className="mt-4"><Panel title="Shortlist" hint="The sample search uses Patron's matching rules.">
          {search.shortlist.length ? search.shortlist.map((alias) => {
            const candidate = CANDIDATES.find((c) => c.alias === alias);
            return candidate && <details key={alias} className="border-b border-hairline py-3">
              <summary className="cursor-pointer font-semibold text-ink">{alias}</summary>
              <p className="mt-2 text-body text-ink-2">{candidate.headline}</p>
              <ul className="mt-2 space-y-1 text-small text-ink-2">{candidate.why.map((line) => <li key={line.text}>{line.text}</li>)}</ul>
              {alias === "Candidate A" && <Button className="mt-3" disabled={state.intro !== "declined"} onClick={() => update({ ...state, intro: "requested" })}>Request intro</Button>}
            </details>;
          }) : <p>No one cleared the bar.</p>}
        </Panel></div>
      </>}
      {role === "startup" && tab === "intros" && <Panel title="Introduction requests">
        <p className="font-medium text-ink">{ROLE.title} - {state.intro}</p>
        <p className="mt-2 text-small text-ink-2">{state.intro === "approved" ? "Maya Ferreira approved the intro." : "The student's name stays hidden until they approve."}</p>
      </Panel>}
      {role === "startup" && tab === "learned" && <Panel title="What Patron learned" hint="Feedback stays with this startup's searches.">
        <p> A shipped project has people using it outside a course.</p>
        <Button className="mt-3" onClick={() => update({ ...state, noteOn: !state.noteOn })}>{state.noteOn ? "Switch note off" : "Switch note on"}</Button>
      </Panel>}
      {role === "ocs" && tab === "overview" && <div className="space-y-4">
        <div className="grid gap-4 md:grid-cols-3">
          <Tile title="Students" stats={[{ value: 26, label: "Published" }]} />
          <Tile title="Startups" stats={[{ value: 8, label: "Active" }]} />
          <Tile title="Intros" stats={[{ value: 14, label: "Requested", accent: true }, { value: 9, label: "Approved" }]} />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="From shortlist to hire"><Funnel steps={OUTCOMES.map((step) => ({ ...step, tone: step.tone === "moss" ? "yes" : undefined }))} /></Panel>
          <Panel title="Worth continuing"><p className="text-small font-medium">Students</p><Split yes={5} no={1} /><p className="mt-3 text-small font-medium">Startups</p><Split yes={4} no={2} /></Panel>
        </div>
      </div>}
      {role === "ocs" && tab === "activity" && <Panel title="Recent activity">
        <p className="text-ink-2">{STARTUP.name} - {ROLE.title} - {state.intro}</p>
      </Panel>}
      <footer className="mt-10 border-t border-hairline pt-4">
        <Button variant="quiet" onClick={() => update(INITIAL)}>Reset demo</Button>
      </footer>
    </div>
  </>;
}
