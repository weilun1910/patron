"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import type { PilotRole } from "@/core/pilot-auth";
import { INITIAL_SAMPLE, SAMPLE_EMAIL, SAMPLE_TABS, type SampleState } from "@/core/patron-sample";
import { Board, Panel, Strip, Tile } from "@/components/kit/tool";
import { Answer, Funnel, Split, StartupTable } from "@/components/ocs/parts";
import { PreviewCard } from "@/components/student/preview-card";
import { Button, TextInput } from "@/components/ui";

const STORAGE_KEY = "patron-fictional-sample-v1";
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
  try { return { ...INITIAL_SAMPLE, ...JSON.parse(snapshot()) } as SampleState; }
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

function JaneCard({ anonymousOnly = false }: { anonymousOnly?: boolean }) {
  return <PreviewCard
    name="Jane Doe"
    email={SAMPLE_EMAIL}
    headline="Yale junior who built a scheduling tool used by a clinic."
    bullets={["Built a scheduling interface for clinic staff.", "Tested accessibility with five participants."]}
    evidence={[{ evidenceId: "sample-evidence", kind: "built", trust: "self_reported", description: "Built a scheduling interface for clinic staff.", sourceType: "Self-described", revealed: null }]}
    links={[]}
    work={[{ id: "sample-work", type: "project", label: "Clinic scheduling app", url: null }]}
    anonymousOnly={anonymousOnly}
  />;
}

export function SampleDashboard({ role, tab }: { role: PilotRole; tab: string }) {
  const stored = useSyncExternalStore(subscribe, snapshot, () => initial);
  let state = INITIAL_SAMPLE;
  try { state = { ...INITIAL_SAMPLE, ...JSON.parse(stored) } as SampleState; } catch { /* Use defaults. */ }
  const nav = <nav aria-label="Sample dashboard tabs" className="flex gap-1 overflow-x-auto">
    {SAMPLE_TABS[role].map((item) => <Link key={item} href={`/sample/${role}?tab=${item}`} aria-current={item === tab ? "page" : undefined}
      className={`shrink-0 border-b-2 px-3 py-3 text-small font-medium ${item === tab ? "border-ink text-ink" : "border-transparent text-ink-3 hover:text-ink"}`}>
      {tabNames[item]}
    </Link>)}
  </nav>;
  return <main>
    <Strip title={role === "students" ? "Jane Doe" : role === "startups" ? "Jane's Studio" : "Yale OCS"}
      line={`Fictional sample - ${SAMPLE_EMAIL}. Changes stay in this browser.`} nav={nav} />
    <Board>
      {role === "students" && tab === "work" && <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Your work" hint="Sample sources linked to Jane's profile.">
          <ul className="space-y-3">{state.sources.map((source, i) => <li key={i} className="flex items-center justify-between gap-3 border-b border-hairline pb-2 text-body">
            {source}<Button size="sm" variant="quiet" onClick={() => save({ sources: state.sources.filter((_, index) => index !== i) })}>Remove</Button>
          </li>)}</ul>
          <form className="mt-4 flex flex-wrap gap-2" onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const label = String(new FormData(form).get("source") ?? "").trim().slice(0, 100);
            if (label) { save({ sources: [...state.sources, label] }); form.reset(); }
          }}>
            <TextInput name="source" placeholder="Sample source name" required maxLength={100} />
            <Button type="submit" variant="primary">Add sample source</Button>
          </form>
        </Panel>
        <Panel title="Profile visibility" hint="Control whether the sample profile is published.">
          <p className="text-body">{state.published ? "Published" : "Not published"}</p>
          <div className="mt-3"><Button onClick={() => save({ published: !state.published })}>{state.published ? "Unpublish" : "Publish"}</Button></div>
        </Panel>
      </div>}
      {role === "students" && tab === "preview" && <JaneCard />}
      {role === "students" && tab === "intros" && <Panel title="Introduction requests" hint="Jane can choose whether to share her identity.">
        <p className="text-body">Jane&apos;s Studio - {state.roleTitle}</p>
        <p className="mt-2 text-small text-ink-2">Status: {state.intro}</p>
        {state.intro === "requested" && <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="approve" onClick={() => save({ intro: "approved" })}>Approve intro</Button>
          <Button onClick={() => save({ intro: "declined" })}>Decline</Button>
        </div>}
      </Panel>}
      {role === "students" && tab === "preferences" && <Panel title="What you want next">
        <label className="flex flex-col gap-2 text-small font-medium">Open to
          <select className="rounded-control border border-line bg-raised px-3 py-2" value={state.openTo} onChange={(e) => save({ openTo: e.target.value })}>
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
        <Panel title="Sample shortlist" hint="A fictional candidate for this role.">
          <p className="text-body">Candidate A - {state.requirement}</p>
          <p className="mt-2 text-small text-ink-2">Built a scheduling interface for clinic staff.</p>
          <div className="mt-4"><Button variant="primary" disabled={!state.published || state.intro !== "declined"} onClick={() => save({ intro: "requested" })}>Request intro again</Button></div>
          <p className="mt-3 text-small text-ink-3">Intro status: {state.intro}</p>
        </Panel>
      </div>}
      {role === "startups" && tab === "intros" && <Panel title="Introduction requests" hint="The student's name appears after approval.">
        <p className="mb-4 text-body">{state.roleTitle} - {state.intro}</p>
        {state.intro === "approved" ? <JaneCard /> : <JaneCard anonymousOnly />}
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
          <Tile title="Intros" stats={[{ label: "Requested", value: 1 }, { label: "Approved", value: Number(state.intro === "approved") }]} />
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
        <Panel title="By startup" flush><StartupTable rows={[{ startupId: "sample", name: "Jane's Studio", roles: 1, intros: 1, interviews: 0, hires: 0, sample: true }]} /></Panel>
        <Panel title="Recent activity"><p className="text-small">{state.intro === "approved" ? "A student approved an intro with Jane's Studio" : state.intro === "declined" ? "A student declined an intro with Jane's Studio" : "Jane's Studio requested an intro"}</p></Panel>
      </div>}
      <footer className="mt-8 flex flex-wrap items-center gap-4 border-t border-hairline pt-5 text-small">
        <span className="text-ink-3">Sample views</span>
        {(Object.keys(roleNames) as PilotRole[]).map((r) => <Link key={r} href={`/sample/${r}`} className="font-medium text-ink underline">{roleNames[r]}</Link>)}
        <Button variant="quiet" onClick={() => save({}, true)}>Reset sample</Button>
        <Link href="/" className="text-ink-2 underline">Home</Link>
      </footer>
    </Board>
  </main>;
}
