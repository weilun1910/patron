"use client";

import { useState } from "react";
import type { SampleState } from "@/core/patron-sample";
import { CANDIDATES, WEIGHT_WORD } from "@/components/home/sample";
import { Panel } from "@/components/kit/tool";
import { Button, LEVEL_WORD, LevelBar, TextArea, TextInput } from "@/components/ui";
import type { FitLevel } from "@/core/types";
import { INITIAL_DESCRIPTION, INITIAL_QUALITIES, qualitiesFromDescription, scoringRequirements, startupShortlist, type Priority, type StartupEdits } from "./model";

export type DashboardState = SampleState & { startupEdits?: StartupEdits };

export function startupEdits(state: DashboardState): StartupEdits {
  if (state.startupEdits) return {
    ...state.startupEdits,
    decisions: { ...state.startupEdits.decisions, c1: { ...state.startupEdits.decisions.c1, intro: state.intro } },
  };
  const qualities = INITIAL_QUALITIES.map((q) => q.id === "r1" && state.requirement !== INITIAL_QUALITIES[0].text
    ? { ...q, id: "legacy-r1", text: state.requirement } : q);
  const description = state.requirement === INITIAL_QUALITIES[0].text ? INITIAL_DESCRIPTION : [state.requirement, ...INITIAL_DESCRIPTION.split("\n").slice(1)].join("\n");
  return { description, qualities, decisions: { c1: { intro: state.intro } } };
}

export function SampleStartupWorkspace({ state, save, candidateId }: { state: DashboardState; save: (patch: Partial<DashboardState>) => void; candidateId?: string }) {
  const edits = startupEdits(state);
  const [selected, select] = useState<string | null>(() => CANDIDATES.find((c) => c.id === candidateId)?.alias ?? null);
  const [title, setTitle] = useState(state.roleTitle);
  const [description, setDescription] = useState(edits.description);
  const [notice, setNotice] = useState("");
  const requirements = scoringRequirements(edits.qualities);
  const shortlist = startupShortlist(edits.qualities);
  const candidate = CANDIDATES.find((c) => c.alias === selected);
  const persist = (next: StartupEdits, patch: Partial<DashboardState> = {}) => save({ ...patch, startupEdits: next });
  const decide = (id: string, patch: StartupEdits["decisions"][string]) => {
    const decisions = { ...edits.decisions, [id]: { ...edits.decisions[id], ...patch } };
    persist({ ...edits, decisions }, id === "c1" && patch.intro ? { intro: patch.intro } : {});
  };

  return <div className="space-y-5">
    <Panel title={`${state.roleTitle} shortlist`} hint="Open a candidate to review their work and request an introduction.">
      {!shortlist.length && <p className="text-ink-2">No one cleared the bar with these priorities.</p>}
      <div className="grid gap-3">{shortlist.map((alias) => {
        const person = CANDIDATES.find((c) => c.alias === alias);
        if (!person) return null;
        const decision = edits.decisions[person.id];
        return <button key={person.id} type="button" onClick={() => select(alias)}
          className="rounded-card border border-line bg-raised p-4 text-left hover:border-ink-3">
          <span className="block font-semibold text-ink">{alias}</span>
          <span className="mt-1 block text-small text-ink-2">{person.headline}</span>
          <span className="mt-2 block text-label text-ink-3">{decision?.intro ? `Intro: ${decision.intro}` : decision?.verdict === "interview" ? "Would interview" : decision?.verdict === "pass" ? "Passed" : "View profile"}</span>
        </button>;
      })}</div>
    </Panel>
    <Panel title="Role description" hint="Patron turns the description into qualities you can review below.">
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        const nextDescription = description.trim();
        if (!title.trim() || !nextDescription) return;
        const changed = nextDescription !== edits.description;
        persist({ ...edits, description: nextDescription, qualities: changed ? qualitiesFromDescription(nextDescription, edits.qualities) : edits.qualities },
          { roleTitle: title.trim() });
        setNotice(changed ? "Qualities updated. Review their priorities below." : "Role saved.");
        setDescription(nextDescription);
      }}>
        <label className="block text-small font-medium">Role title
          <TextInput value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={100} />
        </label>
        <label className="block text-small font-medium">Role description
          <TextArea value={description} onChange={(e) => setDescription(e.target.value)} required maxLength={4000} rows={5} />
        </label>
        <p className="text-label text-ink-3">Use one quality per line, up to eight lines.</p>
        <Button type="submit" variant="primary">Save role and update qualities</Button>
        {notice && <p role="status" className="text-small text-ink-2">{notice}</p>}
      </form>
    </Panel>
    <Panel title="What Patron learned from your role" hint="Set how each quality counts in the search. Required qualities need some sign. Must haves need solid evidence.">
      <div className="space-y-3">{edits.qualities.map((q) => <div key={q.id} className="border-b border-hairline pb-3">
        <p className="mb-2 font-medium text-ink">{q.text}</p>
        <div className="flex flex-wrap gap-3">
          <label className="text-small">Priority
            <select aria-label={`Priority for ${q.text}`} className="ml-2 rounded-control border border-line bg-raised px-3 py-2"
              value={q.priority} onChange={(e) => {
                persist({ ...edits, qualities: edits.qualities.map((x) => x.id === q.id ? { ...x, priority: e.target.value as Priority } : x) });
                setNotice("");
              }}>
              <option value="not_required">Not required</option><option value="nice">Nice to have</option>
              <option value="required">Required</option><option value="must">Must have</option>
            </select>
          </label>
          <label className="text-small">Importance
            <select aria-label={`Importance for ${q.text}`} disabled={q.priority === "not_required"}
              className="ml-2 rounded-control border border-line bg-raised px-3 py-2 disabled:opacity-50" value={q.weight}
              onChange={(e) => persist({ ...edits, qualities: edits.qualities.map((x) => x.id === q.id ? { ...x, weight: Number(e.target.value) } : x) })}>
              {[1, 2, 3].map((n) => <option key={n} value={n}>{WEIGHT_WORD[n]}</option>)}
            </select>
          </label>
        </div>
      </div>)}</div>
    </Panel>
    {candidate && <dialog aria-label={`${candidate.alias} profile`}
      ref={(el) => { if (el && !el.open) el.showModal(); }}
      onClose={() => select(null)}
      className="fixed inset-0 m-auto max-h-[90vh] w-[min(94vw,720px)] overflow-y-auto rounded-card border-0 bg-paper p-0 text-ink backdrop:bg-night/70">
      <div className="mx-auto my-8 max-w-2xl rounded-card bg-paper p-6 text-ink shadow-lg">
        <Button variant="quiet" onClick={() => select(null)}>Back to shortlist</Button>
        <h2 className="mt-4 font-serif text-title">{candidate.id === "c1" && state.intro === "approved" ? "Jane Doe" : candidate.alias}</h2>
        {candidate.id === "c1" && state.intro === "approved" && <p className="mt-1 text-small text-ink-2">jane.doe@yale.edu</p>}
        <p className="mt-2 text-body">{candidate.headline}</p>
        <h3 className="mt-6 font-semibold">Why Patron sent them</h3>
        {candidate.why.map((line) => <div key={line.text} className="mt-3 border-b border-hairline pb-3">
          <p>{line.text}</p>
          {line.evidence.map((ev, i) => <p key={i} className="mt-1 text-small text-ink-2">{ev.sourceType} - {ev.description}</p>)}
        </div>)}
        <h3 className="mt-6 font-semibold">Against your qualities</h3>
        {requirements.map((r) => {
          const level = (candidate.levels.find((l) => l.requirementId === r.id)?.level ?? 0) as FitLevel;
          return <div key={r.id} className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div><p className="text-small font-medium">{r.text}</p><p className="text-label text-ink-3">{candidate.levels.find((l) => l.requirementId === r.id)?.note ?? "No evidence in the sample."}</p></div>
            <span className="flex items-center gap-2"><LevelBar level={level} /><span className="text-label">{LEVEL_WORD[level]}</span></span>
          </div>;
        })}
        <h3 className="mt-6 font-semibold">Worth asking about</h3>
        <ul className="mt-2 list-disc pl-5 text-small text-ink-2">{candidate.gaps.map((gap) => <li key={gap}>{gap}</li>)}</ul>
        <div className="mt-6 flex flex-wrap gap-2">
          {!edits.decisions[candidate.id]?.verdict && <Button onClick={() => decide(candidate.id, { verdict: "interview" })}>Approve for interview</Button>}
          {!edits.decisions[candidate.id]?.intro && <Button onClick={() => decide(candidate.id, { verdict: "pass" })}>Pass</Button>}
          {(!edits.decisions[candidate.id]?.intro || edits.decisions[candidate.id]?.intro === "declined") &&
            <Button variant="primary" disabled={candidate.id === "c1" && !state.published}
              onClick={() => decide(candidate.id, { verdict: "interview", intro: "requested" })}>Request intro</Button>}
          {edits.decisions[candidate.id]?.intro && <p role="status" className="text-small">Intro: {edits.decisions[candidate.id].intro}</p>}
        </div>
        {edits.decisions[candidate.id]?.verdict && <p role="status" className="mt-2 text-small text-ink-2">Your decision: {edits.decisions[candidate.id].verdict === "interview" ? "Would interview" : "Passed"}</p>}
      </div>
    </dialog>}
  </div>;
}
