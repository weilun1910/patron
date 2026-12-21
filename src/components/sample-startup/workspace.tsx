"use client";

import { useState } from "react";
import type { SampleState } from "@/core/patron-sample";
import { CANDIDATES } from "@/components/home/sample";
import { Panel } from "@/components/kit/tool";
import Link from "next/link";
import { IconArrowRight } from "@/components/icons";
import { Button, LEVEL_WORD, LevelBar, TextArea, TextInput } from "@/components/ui";
import type { FitLevel } from "@/core/types";
import { QualityControls } from "./quality-controls";
import { ProposalForm } from "../scheduling/proposal-form";
import { proposalLabel } from "../scheduling/proposal";
import { INITIAL_DESCRIPTION, INITIAL_QUALITIES, qualitiesFromDescription, restoreRecordedQualities, scoringRequirements, startupShortlist, type StartupEdits } from "./model";

export type DashboardState = SampleState & { startupEdits?: StartupEdits };

export function startupEdits(state: DashboardState): StartupEdits {
  if (state.startupEdits) return {
    ...state.startupEdits,
    qualities: restoreRecordedQualities(state.startupEdits.qualities),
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
  const activeSelection = selected && shortlist.includes(selected) ? selected : null;
  const candidate = CANDIDATES.find((c) => c.alias === (activeSelection ?? shortlist[0]));
  const persist = (next: StartupEdits, patch: Partial<DashboardState> = {}) => save({ ...patch, startupEdits: next });
  const decide = (id: string, patch: StartupEdits["decisions"][string]) => {
    const decisions = { ...edits.decisions, [id]: { ...edits.decisions[id], ...patch } };
    persist({ ...edits, decisions }, id === "c1" && patch.intro ? { intro: patch.intro } : {});
  };

  return <div className="space-y-5">
    <Panel title={`${state.roleTitle} shortlist`} hint="Review a candidate’s work and choose your next step.">
      <p role="status" className="mb-3 text-small text-ink-3">{shortlist.length} {shortlist.length === 1 ? "candidate matches" : "candidates match"} the current priorities.</p>
      {!shortlist.length && <p className="text-ink-2">No one cleared the bar with these priorities. Adjust the qualities below to update the shortlist.</p>}
      {candidate && shortlist.length > 0 && (
        <div className="grid min-w-0 gap-4 sm:grid-cols-[minmax(160px,0.8fr)_minmax(0,2fr)] sm:items-start">
          <ul aria-label="Candidates" className={`min-w-0 space-y-2 ${activeSelection ? "hidden sm:block" : ""}`}>
            {shortlist.map((alias) => {
              const person = CANDIDATES.find((c) => c.alias === alias);
              if (!person) return null;
              const decision = edits.decisions[person.id];
              const active = candidate.id === person.id;
              const status = decision?.intro ? `Intro: ${decision.intro}` : decision?.verdict === "interview" ? "Would interview" : decision?.verdict === "pass" ? "Passed" : "View profile";
              return <li key={person.id}>
                <button type="button" onClick={() => select(alias)} aria-pressed={active}
                  className={`group w-full rounded-card border p-4 text-left transition-colors ${active ? "border-ink-3 bg-sunken" : "border-line bg-raised hover:border-ink-3"}`}>
                  <span className="flex items-center justify-between gap-2 font-semibold text-ink">
                    {alias}<IconArrowRight className={`size-4 shrink-0 ${active ? "text-ink" : "text-ink-4"}`} />
                  </span>
                  <span className="mt-1.5 block text-small text-ink-2">{person.headline}</span>
                  <span className="mt-2 block text-label text-ink-3">{status}</span>
                </button>
              </li>;
            })}
          </ul>
          <section key={candidate.id} aria-label={`${candidate.alias} profile`}
            className={`min-w-0 rounded-card border border-line bg-raised p-5 sm:p-6 ${activeSelection ? "" : "hidden sm:block"}`}>
            <div className="mb-4 sm:hidden">
              <Button variant="quiet" size="sm" onClick={() => select(null)}>Back to shortlist</Button>
            </div>
        <h2 className="font-serif text-title text-ink">{candidate.id === "c1" && state.intro === "approved" ? "Jane Doe" : candidate.alias}</h2>
        {candidate.id === "c1" && state.intro === "approved" && <p className="mt-1 text-small text-ink-2">jane.doe@yale.edu</p>}
        <p className="mt-2 text-body">{candidate.headline}</p>
        <div className="mt-6 flex flex-wrap gap-2">
          {!edits.decisions[candidate.id]?.verdict && <Button onClick={() => decide(candidate.id, { verdict: "interview" })}>Approve for interview</Button>}
          {!edits.decisions[candidate.id]?.intro && <Button onClick={() => decide(candidate.id, { verdict: "pass" })}>Pass</Button>}
          {(!edits.decisions[candidate.id]?.intro || edits.decisions[candidate.id]?.intro === "declined") &&
            <Button variant="primary" disabled={candidate.id === "c1" && !state.published}
              onClick={() => decide(candidate.id, { verdict: "interview", intro: "requested" })}>Request intro</Button>}
          {edits.decisions[candidate.id]?.intro && <p role="status" className="text-small">Intro: {edits.decisions[candidate.id].intro}</p>}
        </div>
        {edits.decisions[candidate.id]?.verdict === "interview" && !edits.decisions[candidate.id]?.intro && <p className="mt-2 text-small text-ink-2">This is private feedback. Request an intro to notify the candidate.</p>}
        {edits.decisions[candidate.id]?.intro && <Link className="mt-3 inline-block text-small font-medium text-ink underline" href={`/sample/students?tab=intros&candidate=${candidate.id}`}>Preview candidate view</Link>}
        {edits.decisions[candidate.id]?.intro === "approved" && <>
          {edits.decisions[candidate.id]?.schedule && <p role="status" className="mt-3 text-small">Interview {edits.decisions[candidate.id].schedule!.status} for {proposalLabel(edits.decisions[candidate.id].schedule!)}.</p>}
          <ProposalForm role={state.roleTitle} onPropose={(schedule) => decide(candidate.id, { schedule })} />
        </>}
        {edits.decisions[candidate.id]?.verdict && <p role="status" className="mt-2 text-small text-ink-2">Your decision: {edits.decisions[candidate.id].verdict === "interview" ? "Would interview" : "Passed"}</p>}
        <h3 className="mt-6 border-t border-hairline pt-5 font-semibold text-ink">Why Patron sent them</h3>
        {candidate.why.map((line) => <div key={line.text} className="mt-3 border-b border-hairline pb-3">
          <p>{line.text}</p>
          {line.evidence.map((ev, i) => <p key={i} className="mt-1 text-small text-ink-2">{ev.sourceType} - {ev.description}</p>)}
        </div>)}
        <details className="mt-6 border-t border-hairline pt-5">
          <summary className="cursor-pointer font-semibold text-ink">Against your qualities</summary>
        {requirements.map((r) => {
          const level = (candidate.levels.find((l) => l.requirementId === r.id)?.level ?? 0) as FitLevel;
          return <div key={r.id} className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div><p className="text-small font-medium">{r.text}</p><p className="text-label text-ink-3">{candidate.levels.find((l) => l.requirementId === r.id)?.note ?? "No evidence in the sample."}</p></div>
            <span className="flex items-center gap-2"><LevelBar level={level} /><span className="text-label">{LEVEL_WORD[level]}</span></span>
          </div>;
        })}
        </details>
        <details className="mt-5 border-t border-hairline pt-5">
          <summary className="cursor-pointer font-semibold text-ink">Worth asking about</summary>
          <ul className="mt-2 list-disc pl-5 text-small text-ink-2">{candidate.gaps.map((gap) => <li key={gap}>{gap}</li>)}</ul>
        </details>

          </section>
        </div>
      )}
    </Panel>
    <details className="rounded-card border border-line bg-raised px-5 py-4 sm:px-6">
      <summary className="cursor-pointer font-semibold text-ink">Adjust requirements</summary>
      <p className="my-3 text-small text-ink-2">Changes update the shortlist immediately. Required qualities need some sign. Must haves need solid evidence.</p>
      <QualityControls qualities={edits.qualities} onChange={(qualities) => persist({ ...edits, qualities })} />
      {edits.qualities.some((q) => q.id.startsWith("custom-")) && <p className="mt-3 text-small text-ink-2">New wording has no recorded evidence in this sample. Use a recorded quality or adjust its priority.</p>}
    </details>
    <Panel title="Role description" hint="Patron turns the description into qualities you can review in What Patron learned.">
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        const nextDescription = description.trim();
        if (!title.trim() || !nextDescription) return;
        const changed = nextDescription !== edits.description;
        persist({ ...edits, description: nextDescription, qualities: changed ? qualitiesFromDescription(nextDescription, edits.qualities) : edits.qualities },
          { roleTitle: title.trim() });
        setNotice(changed ? "Qualities and shortlist updated. Review priorities in Adjust requirements." : "Role saved.");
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
    <Link href="/sample/startups?tab=learned" className="inline-flex items-center gap-1.5 rounded-full border border-line bg-raised px-4 py-2 text-small font-medium text-ink hover:border-ink-3">Adjust priorities <IconArrowRight className="size-4" /></Link>

  </div>;
}
