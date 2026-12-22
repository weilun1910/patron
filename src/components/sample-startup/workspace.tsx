"use client";

import { useRef, useState } from "react";
import { decisionKey, SAMPLE_TEXT_MAX, SAMPLE_TITLE_MAX, type SampleRoleState, type SampleState } from "@/core/patron-sample";
import { Panel } from "@/components/kit/tool";
import Link from "next/link";
import { IconArrowRight } from "@/components/icons";
import { Button, LEVEL_WORD, LevelBar, TextArea, TextInput, TrustChip } from "@/components/ui";
import type { FitLevel } from "@/core/types";
import { Requirements, type SaveSample } from "./role-qualities";
import { changeSample } from "../sample/store";
import {
  anonymous, candidateLink, founderSees, giveVerdict, introOf, isSampleRole, JANE, proposeTime, requestIntro, roleDescription, saveRoleDescription, searchOf,
} from "../sample/workflow";
import { InterviewTime, ProposalForm } from "../scheduling/proposal-form";

interface WorkspaceProps {
  state: SampleState;
  role?: SampleRoleState;
  candidateId?: string;
  save?: SaveSample;
}

/** A proposal stays available from Intros even if a later edit changes the shortlist. */
export function SampleSchedule({ state, role, candidateId, save = changeSample }: Required<Pick<WorkspaceProps, "state" | "role" | "candidateId">> & { save?: SaveSample }) {
  if (founderSees(state, role.id, candidateId) !== "revealed") return null;
  const schedule = state.decisions[decisionKey(role.id, candidateId)]?.schedule;
  return <>
    {schedule && <p role="status" className="mt-3 text-small">Interview {schedule.status === "accepted" ? "confirmed" : "proposed"} for <InterviewTime proposal={schedule} />.</p>}
    {schedule?.status === "proposed" && <p className="mt-1 text-small text-ink-2">Waiting for the student to confirm. A new time replaces this one.</p>}
    {schedule?.status !== "accepted" && <ProposalForm role={role.title} onPropose={(proposal) => save((s) => proposeTime(s, role.id, candidateId, proposal))} />}
  </>;
}

export function SampleStartupWorkspace({ state, role = state.roles[0], save = changeSample, candidateId }: WorkspaceProps) {
  const [selected, select] = useState<string | null>(candidateId ?? null);
  const [notice, setNotice] = useState("");
  const profile = useRef<HTMLElement>(null);
  const lastButton = useRef<HTMLButtonElement>(null);
  const openProfile = (id: string, button: HTMLButtonElement) => {
    lastButton.current = button;
    select(id);
    // The list gives way to the selected profile on phones. Start at the back button, even from the last row.
    if (window.matchMedia("(width < 40rem)").matches) requestAnimationFrame(() => {
      profile.current?.focus({ preventScroll: true });
      profile.current?.scrollIntoView({ block: "start", behavior: "instant" });
    });
  };
  const back = () => {
    select(null);
    requestAnimationFrame(() => lastButton.current?.focus());
  };
  const result = searchOf(state, role);
  const requirements = result?.requirements ?? [];
  const shortlist = result?.shortlist.map(anonymous) ?? [];
  const activeSelection = shortlist.find((person) => person.id === selected);
  const candidate = activeSelection ?? shortlist[0];
  const decision = candidate && state.decisions[decisionKey(role.id, candidate.id)];
  const status = candidate && introOf(state, role.id, candidate.id);
  const revealed = candidate?.id === "c1" && founderSees(state, role.id) === "revealed";
  const description = roleDescription(role);

  return <div className="space-y-5">
    {result && <Panel title={`${role.title} shortlist`} hint="Names stay hidden until a student approves your request.">
      <p role="status" className="mb-3 text-small text-ink-3">{shortlist.length} {shortlist.length === 1 ? "candidate matches" : "candidates match"} the current priorities.</p>
      {result.shortfall && <p className="mb-3 text-small text-ink-2">{result.shortfall}</p>}
      {selected && !activeSelection && <p role="status" className="mb-3 text-small text-ink-2">That person is no longer on this shortlist.</p>}
      {candidate && shortlist.length > 0 && (
        <div className="grid min-w-0 gap-5 border-t border-hairline sm:grid-cols-[minmax(175px,0.8fr)_minmax(0,2fr)] sm:items-start">
          <ul aria-label="Candidates" className={`min-w-0 divide-y divide-hairline ${activeSelection ? "hidden sm:block" : ""}`}>
            {shortlist.map((person) => {
              const decision = state.decisions[decisionKey(role.id, person.id)];
              const intro = introOf(state, role.id, person.id);
              const active = candidate.id === person.id;
              const status = intro !== "idle" ? `Intro ${intro}` : decision?.verdict === "interview" ? "Would interview" : decision?.verdict === "pass" ? "Passed" : "View profile";
              return <li key={person.id}>
                <button type="button" onClick={(event) => openProfile(person.id, event.currentTarget)} aria-pressed={active}
                  className={`group w-full py-4 text-left motion-safe:transition-colors hover:bg-sunken/50 sm:border-l-2 sm:px-3 ${active ? "sm:border-copper sm:bg-copper-soft/50" : "sm:border-transparent"}`}>
                  <span className="flex items-center justify-between gap-2 font-semibold text-ink">
                    {person.alias}<IconArrowRight className={`size-4 shrink-0 ${active ? "text-ink" : "text-ink-4"}`} />
                  </span>
                  <span className="mt-1.5 block text-small text-ink-2">{person.headline}</span>
                  <span className="mt-2 block text-label text-ink-3">{status}</span>
                </button>
              </li>;
            })}
          </ul>
          <section ref={profile} tabIndex={-1} key={candidate.id} aria-label={`${candidate.alias} profile`}
            className={`min-w-0 scroll-mt-3 pt-2 sm:pt-4 ${activeSelection ? "" : "hidden sm:block"}`}>
            <div className="-ml-3 mb-2 sm:hidden">
              <Button variant="quiet" size="sm" className="min-h-11" onClick={back}>Back to shortlist</Button>
            </div>
            <h2 className="text-heading font-semibold text-ink">{revealed ? JANE.name : candidate.alias}</h2>
            {revealed && <p className="mt-1 text-small text-ink-2">{JANE.email}</p>}
            <p className="mt-2 text-body">{candidate.headline}</p>
            {status === "idle" ? <>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Button variant="primary" className="min-h-11 max-sm:w-full" onClick={() => save((s) => requestIntro(s, role.id, candidate.id))}>Request intro</Button>
                {decision?.verdict !== "interview" && <Button className="min-h-11 max-sm:flex-1" onClick={() => save((s) => giveVerdict(s, role.id, candidate.id, "interview"))}>Approve for interview</Button>}
                {decision?.verdict !== "pass" && <Button className="min-h-11 max-sm:flex-1" onClick={() => save((s) => giveVerdict(s, role.id, candidate.id, "pass"))}>Pass</Button>}
              </div>
              {decision?.verdict && <p role="status" className="mt-2 text-small text-ink-2">
                {decision.verdict === "interview" ? "You'd interview this student." : "You passed on this student."} Only your team sees that decision. Request an intro to ask the student to meet.
              </p>}
            </> : <>
              <p role="status" className="mt-3 text-small font-medium">Intro {status}</p>
              <div className="mt-2 flex flex-wrap gap-4 text-small font-medium text-ember underline underline-offset-2">
                <Link href={`/sample/students?tab=intros${candidateLink(role.id, candidate.id)}`}>Preview candidate view</Link>
                {revealed && <Link href={`/sample/startups?tab=intros${candidateLink(role.id, candidate.id)}`}>See their details</Link>}
              </div>
              <SampleSchedule state={state} role={role} candidateId={candidate.id} save={save} />
            </>}
            <h3 className="mt-6 border-t border-hairline pt-5 font-semibold text-ink">Why Patron sent them</h3>
            {candidate.why.map((line) => <div key={line.text} className="mt-3">
              <p>{line.text}</p>
              {line.evidence.map((ev, i) => <p key={i} className="mt-1 text-small text-ink-2"><TrustChip trust={ev.trust} short /> {ev.sourceType} - {ev.description}</p>)}
            </div>)}
            <details className="mt-3 border-t border-hairline">
              <summary className="min-h-11 cursor-pointer py-3 font-semibold text-ink">Against your qualities</summary>
            {requirements.map((r) => {
              const level = (candidate.levels.find((l) => l.requirementId === r.id)?.level ?? 0) as FitLevel;
              return <div key={r.id} className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div><p className="text-small font-medium [overflow-wrap:anywhere]">{r.text}</p><p className="text-label text-ink-3">{candidate.levels.find((l) => l.requirementId === r.id)?.note ?? "No evidence in the sample."}</p></div>
                <span className="flex items-center gap-2"><LevelBar level={level} /><span className="text-label">{LEVEL_WORD[level]}</span></span>
              </div>;
            })}
            </details>
            <details className="border-t border-hairline">
              <summary className="min-h-11 cursor-pointer py-3 font-semibold text-ink">Worth asking about</summary>
              <ul className="mt-2 list-disc pl-5 text-small text-ink-2">{candidate.gaps.map((gap) => <li key={gap}>{gap}</li>)}</ul>
            </details>
          </section>
        </div>
      )}
    </Panel>}
    <details className="rounded-card border border-line bg-raised px-5 py-4 sm:px-6" open={!result || undefined}>
      <summary className="cursor-pointer font-semibold text-ink">Adjust requirements</summary>
      <div className="mt-3"><Requirements role={role} save={save} /></div>
    </details>
    <Panel title="Role description" hint={
      !isSampleRole(role) && description === role.text
        ? "The sample starts with four example qualities. To replace them, edit your post below and save it. Use one quality per line, up to eight."
        : "Use one quality per line, up to eight. The sample only has evidence for the original qualities."
    }>
      <form key={JSON.stringify([role.title, description])} className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const title = String(data.get("title") ?? "").trim();
        const nextDescription = String(data.get("description") ?? "").trim();
        if (!title || !nextDescription) return setNotice("Enter a role title and a description.");
        if (nextDescription.split(/\n+|(?<=[.!?])\s+(?=[A-Z])/).length > 8) return setNotice("Keep the description to eight qualities.");
        save((s) => saveRoleDescription(s, role.id, title, nextDescription));
        setNotice(nextDescription === description ? "Role saved." : "Qualities updated. You can review them in Adjust requirements.");
      }}>
        <label className="block text-small font-medium">Role title
          <TextInput name="title" defaultValue={role.title} required maxLength={SAMPLE_TITLE_MAX} />
        </label>
        <label className="block text-small font-medium">Role description
          <TextArea name="description" defaultValue={description} required maxLength={SAMPLE_TEXT_MAX} rows={5} />
        </label>
        <Button type="submit" variant="primary">Save role and update qualities</Button>
        {notice && <p role="status" className="text-small text-ink-2">{notice}</p>}
      </form>
    </Panel>
    <Link href={`/sample/startups?tab=learned${candidateLink(role.id)}`} className="inline-flex items-center gap-1.5 rounded-control border border-line bg-raised px-4 py-2 text-small font-medium text-ink hover:border-ink-3">Adjust priorities <IconArrowRight className="size-4" /></Link>
  </div>;
}
