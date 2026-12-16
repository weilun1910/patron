"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import type { PilotRole } from "@/core/pilot-auth";
import { INITIAL_SAMPLE, SAMPLE_EMAILS, SAMPLE_TABS, parseSampleState, type SampleState } from "@/core/patron-sample";
import { Board, Panel, Strip, Tile } from "@/components/kit/tool";
import { Answer, Funnel, Split, StartupTable } from "@/components/ocs/parts";
import { PreviewCard } from "@/components/student/preview-card";
import { SampleProfileExplorer } from "@/components/home/sample-profile-explorer";
import { Button, TextInput } from "@/components/ui";
import { CANDIDATES, STARTUP } from "@/components/home/sample";
import { sampleHidden, sampleProfile } from "@/components/home/sample-profile-model";
import { ORIGINAL } from "@/components/home/walkthrough";

const STORAGE_KEY = "patron-fictional-sample-v2";
const CHANGE_EVENT = "patron-sample-change";
const initial = JSON.stringify(INITIAL_SAMPLE);
let fallback = initial;

function snapshot() {
  try { return window.localStorage.getItem(STORAGE_KEY) ?? fallback; }
  catch { return fallback; }
}
function subscribe(notify: () => void) {
  window.addEventListener("storage", notify);
  window.addEventListener(CHANGE_EVENT, notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(CHANGE_EVENT, notify);
  };
}
function readState(): SampleState {
  try { return parseSampleState(snapshot()); }
  catch { return INITIAL_SAMPLE; }
}
function save(patch: Partial<SampleState>, reset = false) {
  fallback = JSON.stringify(reset ? INITIAL_SAMPLE : { ...readState(), ...patch });
  try { window.localStorage.setItem(STORAGE_KEY, fallback); } catch { /* Keep the sample in memory. */ }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

const roleNames = { students: "Students", startups: "Startups", ocs: "OCS" };
const tabNames: Record<string, string> = {
  work: "Your work", preview: "What startups see", intros: "Intros", preferences: "Preferences",
  roles: "Roles", learned: "What Patron learned", overview: "Overview", activity: "Activity",
};

function JaneCard({ state, anonymousOnly = false }: { state: SampleState; anonymousOnly?: boolean }) {
  const candidate = CANDIDATES[0];
  const off = new Set(state.excludedSources);
  const hidden = sampleHidden(off, new Set(state.excludedWork));
  const model = sampleProfile(off, hidden);
  const visibleEvidence = new Set(model.edges.filter((edge) => !hidden.has(edge.from)).flatMap((edge) => edge.evidenceIds));
  const quotes = new Set([...visibleEvidence].map((id) => model.evidence.get(id)?.quote).filter(Boolean));
  const reasons = candidate.why.map((line) => ({ ...line, evidence: line.evidence.filter((item) => item.quote && quotes.has(item.quote)) }))
    .filter((line) => line.evidence.length > 0);
  return <PreviewCard
    name="Jane Doe"
    email={SAMPLE_EMAILS.students}
    headline={reasons.length === candidate.why.length ? candidate.headline : reasons[0]?.text ?? "No work is included in matching."}
    bullets={reasons.map((line) => line.text)}
    evidence={reasons.flatMap((line, i) => line.evidence.map((e, j) => ({
      evidenceId: `sample-${i}-${j}`,
      kind: (["shipped", "customer_work", "measured_result"] as const)[i] ?? "built",
      trust: e.trust,
      description: e.description,
      sourceType: e.sourceType,
      revealed: { title: e.title, url: null, locator: "", quote: e.quote ?? "", claim: line.text },
    })))}
    links={[]}
    work={model.work.filter((node) => !hidden.has(node.id))
      .map((node) => ({ id: node.id, type: node.type, label: node.label, url: null }))}
    anonymousOnly={anonymousOnly}
  />;
}

export function SampleDashboard({ role, tab }: { role: PilotRole; tab: string }) {
  const stored = useSyncExternalStore(subscribe, snapshot, () => initial);
  let state = INITIAL_SAMPLE;
  try { state = parseSampleState(stored); } catch { /* Use defaults. */ }
  const nav = <nav aria-label="Sample dashboard tabs" className="flex gap-1 overflow-x-auto">
    {SAMPLE_TABS[role].map((item) => <Link key={item} href={`/sample/${role}?tab=${item}`} aria-current={item === tab ? "page" : undefined}
      className={`shrink-0 border-b-2 px-3 py-3 text-small font-medium ${item === tab ? "border-copper text-copper" : "border-transparent text-ink-3 hover:text-ink"}`}>
      {tabNames[item]}
    </Link>)}
  </nav>;
  return <main>
    <Strip title={role === "students" ? "Jane Doe" : role === "startups" ? STARTUP.name : "Yale OCS"}
      line={`Fictional sample - ${SAMPLE_EMAILS[role]}. Changes stay in this browser.`} nav={nav} />
    <Board>
      {role === "students" && tab === "work" && <>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-serif text-title text-ink">What your work shows</h2>
            <p className="mt-1 text-body text-ink-2">Choose which work to include in matching.</p>
          </div>
          <Button onClick={() => save({ published: !state.published })}>{state.published ? "Unpublish" : "Publish"}</Button>
        </div>
        <SampleProfileExplorer excludedSources={state.excludedSources} excludedWork={state.excludedWork}
          sourceLabels={state.sources} onExcludedSources={(excludedSources) => save({ excludedSources })}
          onExcludedWork={(excludedWork) => save({ excludedWork })}
          sourcesFooter={<form className="mt-3 space-y-2" onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const label = String(new FormData(form).get("source") ?? "").trim().slice(0, 100);
            if (label) { save({ sources: [...state.sources, label] }); form.reset(); }
          }}>
            <TextInput name="source" placeholder="Sample source name" required maxLength={100} />
            <Button type="submit" variant="primary">Add sample source</Button>
          </form>} />
      </>}
      {role === "students" && tab === "preview" && (state.published ? <JaneCard state={state} /> : <p className="text-body text-ink-2">Your profile is not published.</p>)}
      {role === "students" && tab === "intros" && <Panel title="Introduction requests" hint="Jane can choose whether to share her identity.">
        <p className="text-body">{STARTUP.name} - {state.roleTitle}</p>
        <p className="mt-2 text-small text-ink-2">Status: {state.intro}</p>
        {state.intro === "requested" && <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="approve" onClick={() => save({ intro: "approved" })}>Approve intro</Button>
          <Button onClick={() => save({ intro: "declined" })}>Decline</Button>
        </div>}
      </Panel>}
      {role === "students" && tab === "preferences" && <Panel title="What you want next">
        <label className="flex flex-col gap-2 text-small font-medium">Open to
          <select className="rounded-control border border-ink-4/80 bg-raised px-3 py-2" value={state.openTo} onChange={(e) => save({ openTo: e.target.value })}>
            <option>Internship</option><option>Full-time role</option><option>Either</option>
          </select>
        </label>
      </Panel>}
      {role === "startups" && tab === "roles" && <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={state.roleTitle} hint="Sample role and requirements.">
          <form key={state.roleTitle + state.requirement} className="space-y-3" onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const roleTitle = String(data.get("title") ?? "").trim().slice(0, 100);
            const requirement = String(data.get("requirement") ?? "").trim().slice(0, 200);
            if (roleTitle && requirement) save({ roleTitle, requirement });
          }}>
            <label className="block text-small">Role title<TextInput name="title" defaultValue={state.roleTitle} required maxLength={100} /></label>
            <label className="block text-small">Requirement<TextInput name="requirement" defaultValue={state.requirement} required maxLength={200} /></label>
            <Button type="submit" variant="primary">Save role</Button>
          </form>
        </Panel>
        <Panel title="Sample shortlist" hint="From the original walkthrough requirements.">
          <ul className="space-y-3">{ORIGINAL.shortlist.map((alias) => {
            const candidate = CANDIDATES.find((c) => c.alias === alias);
            return candidate ? <li key={alias} className="border-b border-hairline pb-3">
              <p className="text-body font-medium">{alias}</p>
              <p className="text-small text-ink-2">{candidate.headline}</p>
            </li> : null;
          })}</ul>
          <div className="mt-4"><Button variant="primary" disabled={!state.published || state.intro !== "declined"} onClick={() => save({ intro: "requested" })}>Request intro again</Button></div>
          <p className="mt-3 text-small text-ink-3">Intro status: {state.intro}</p>
        </Panel>
      </div>}
      {role === "startups" && tab === "intros" && <Panel title="Introduction requests" hint="The student's name appears after approval.">
        <p className="mb-4 text-body">{state.roleTitle} - {state.intro}</p>
        {state.intro === "approved" ? <JaneCard state={state} /> : <JaneCard state={state} anonymousOnly />}
        {state.intro === "declined" && state.published && <div className="mt-4"><Button onClick={() => save({ intro: "requested" })}>Request another sample intro</Button></div>}
      </Panel>}
      {role === "startups" && tab === "learned" && <Panel title="What Patron learned" hint="Sample feedback applies to this startup's searches.">
        <p className="text-body">A shipped project has people using it outside a course.</p>
        <div className="mt-4"><Button onClick={() => save({ noteOn: !state.noteOn })}>{state.noteOn ? "Switch note off" : "Switch note on"}</Button></div>
      </Panel>}
      {role === "ocs" && tab === "overview" && <>
        <div className="grid gap-4 md:grid-cols-3">
          <Tile title="Students" stats={[{ label: "Signed up", value: 1 }, { label: "Published", value: Number(state.published) }]} />
          <Tile title="Startups" stats={[{ label: "Active", value: 1 }, { label: "Roles", value: 1 }]} />
          <Tile title="Intros" stats={[{ label: "Requested", value: 1, accent: true }, { label: "Approved", value: Number(state.intro === "approved") }]} />
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <Panel title="From shortlist to hire"><Funnel steps={[
            { label: "Shortlisted", value: 1 }, { label: "Intros requested", value: 1 },
            { label: "Approved by the student", value: Number(state.intro === "approved"), tone: "yes" },
            { label: "Interviews", value: 0 }, { label: "Hires", value: 0, tone: "hire" },
          ]} /></Panel>
          <Panel title="Worth continuing"><dl className="flex gap-8"><Answer tone="yes" value={0} label="Yes" /><Answer tone="no" value={0} label="No" /></dl><Split yes={0} no={0} className="mt-3" /></Panel>
        </div>
      </>}
      {role === "ocs" && tab === "activity" && <div className="space-y-4">
        <Panel title="By startup" flush><StartupTable rows={[{ startupId: "sample", name: STARTUP.name, roles: 1, intros: 1, interviews: 0, hires: 0, sample: true }]} /></Panel>
        <Panel title="Recent activity"><p className="text-small">{state.intro === "approved" ? `A student approved an intro with ${STARTUP.name}` : state.intro === "declined" ? `A student declined an intro with ${STARTUP.name}` : `${STARTUP.name} requested an intro`}</p></Panel>
      </div>}
      <footer className="mt-8 flex flex-wrap items-center gap-4 border-t border-hairline pt-5 text-small">
        <span className="text-ink-3">Sample views</span>
        {(Object.keys(roleNames) as PilotRole[]).map((r) => <Link key={r} href={`/sample/${r}`} className="font-medium text-ember underline hover:text-ember-ink">{roleNames[r]}</Link>)}
        <Button variant="quiet" onClick={() => save({}, true)}>Reset sample</Button>
        <Link href="/" className="text-ember underline hover:text-ember-ink">Home</Link>
      </footer>
    </Board>
  </main>;
}
