"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Requirement, RunEvent } from "@/core/types";
import type { FounderCandidate } from "@/match/views";
import { CandidateShortlist } from "../startup/candidate-shortlist";
import { type FunnelState, MATCH_PACE, MatchFunnel, reduceMatch } from "../startup/match-funnel";
import { BlockerPanel } from "../startup/role-workspace";
import { Button, Heading, Hint, SampleTag, Title } from "../ui";
import { Segmented } from "../ui-client";

type Script = "three" | "nobody" | "failed";

const REQUIREMENTS: Requirement[] = [
  { id: "r1", text: "Has built and shipped a product real people used", kind: "must", weight: 3, evidenceHint: "a live app, user counts, or feedback from users" },
  { id: "r2", text: "Has built interfaces in TypeScript and React", kind: "must", weight: 3, evidenceHint: "repos or live projects" },
  { id: "r3", text: "Has worked directly with users or customers", kind: "must", weight: 2, evidenceHint: "case studies, interview notes or changelogs" },
  { id: "r4", text: "Has built something with language models beyond a demo", kind: "nice", weight: 2, evidenceHint: "repos, live tools or evaluation results" },
  { id: "r5", text: "Has worked with hardware or embedded systems", kind: "nice", weight: 1, evidenceHint: "firmware projects or lab repos" },
];

const ALIASES = ["Candidate A", "Candidate B", "Candidate C", "Candidate D", "Candidate E", "Candidate F"];
const FITS = [88, 81, 74, 58, 41, 33];

function script(kind: Script): Array<{ type: string; data: Record<string, unknown> }> {
  const out: Array<{ type: string; data: Record<string, unknown> }> = [
    { type: "run.started", data: { kind: "match", roleId: "role_dev", pool: 48 } },
    { type: "filter.applied", data: { eligible: 31, filteredBy: { not_open_to_type: 9, stage_preference: 4, domain_preference: 2, at_intro_cap: 1, blocked_company: 1 } } },
  ];
  if (kind === "failed") {
    out.push({ type: "run.failed", data: { message: "Patron's model is busy right now. Give it a minute and try again." } });
    return out;
  }
  out.push({ type: "retrieval.done", data: { considered: 31, kept: 6 } });
  ALIASES.forEach((alias, i) => {
    out.push({ type: "candidate.judging", data: { alias } });
    out.push({ type: "candidate.judged", data: { alias, workFit: kind === "nobody" ? Math.min(FITS[i], 52) - i * 3 : FITS[i], mutualFit: null, score: FITS[i] } });
  });
  const sent = kind === "nobody" ? [] : ALIASES.slice(0, 3);
  sent.forEach((alias) => out.push({ type: "explain.writing", data: { alias } }));
  out.push({ type: "shortlist.ready", data: { candidateIds: sent.map((_, i) => `cand_dev${i}`), shortlisted: sent.length } });
  out.push({ type: "run.finished", data: { shortlisted: sent.length, judged: 6, costUsd: 0, ms: 9000 } });
  return out;
}

const preview = (id: string, kind: FounderCandidate["why"][number]["evidence"][number]["kind"], trust: "verified" | "document" | "self_reported", description: string, sourceType: string, revealed: FounderCandidate["why"][number]["evidence"][number]["revealed"]) => ({ evidenceId: id, kind, trust, description, sourceType, revealed });

function candidates(approved: boolean): FounderCandidate[] {
  const rev = <T,>(v: T) => (approved ? v : null);
  const base = { matchRunId: "run_dev", roleId: "role_dev", mutualFit: null, verdict: "shortlisted" as const, filterReason: null, feedback: null };
  return [
    {
      ...base,
      id: "cand_dev0",
      alias: "Candidate A",
      rank: 1,
      score: 88,
      workFit: 88,
      headline: "Junior in computer science who shipped a scheduling tool used by 300+ students",
      why: [
        {
          text: "Built and launched a course scheduling tool on their own, and kept shipping changes after students started using it.",
          evidence: [
            preview("ev1", "shipped", "verified", "A TypeScript repo with 200+ commits, nearly all by the candidate", "GitHub repo", rev({ title: "quadplan", url: "https://example.com/quadplan", locator: "README.md", quote: "QuadPlan is used by over 300 students each term to plan their schedules.", claim: "Built and launched a course scheduling tool." })),
            preview("ev2", "measured_result", "verified", "A live site that states how many people use it", "Live site", rev({ title: "quadplan.example", url: "https://example.com", locator: "Home page", quote: "312 students planned this term with QuadPlan.", claim: "The tool has 300+ users." })),
          ],
        },
        {
          text: "Sat with the people using it and changed the product from what they saw.",
          evidence: [preview("ev3", "customer_work", "document", "A written case study describing interviews with a dozen users", "Uploaded document", rev({ title: "QuadPlan case study.pdf", url: null, locator: "Page 2", quote: "After twelve interviews I cut the onboarding from five screens to one.", claim: "Interviewed users and simplified onboarding." }))],
        },
      ],
      gaps: ["No sign yet of work with hardware or embedded systems."],
      requirementResults: [
        { requirementId: "r1", level: 3, evidenceIds: ["ev1", "ev2"], note: "A launched tool with a stated user count and continued commits." },
        { requirementId: "r2", level: 3, evidenceIds: ["ev1"], note: "The repo is TypeScript and React throughout." },
        { requirementId: "r3", level: 2, evidenceIds: ["ev3"], note: "A case study describes interviews and the change that followed." },
        { requirementId: "r4", level: 1, evidenceIds: [], note: "One course project mentions a language model, with little detail." },
        { requirementId: "r5", level: 0, evidenceIds: [], note: "Nothing in the work read so far." },
      ],
      intro: approved ? { id: "intro_dev0", status: "approved", stage: "none" } : null,
      revealed: rev({ name: "Maya Ferreira", email: "maya.ferreira@example.edu", classYear: 2027, major: "Computer Science" }),
    },
    {
      ...base,
      id: "cand_dev1",
      alias: "Candidate B",
      rank: 2,
      score: 81,
      workFit: 81,
      headline: "Senior who built an evaluation harness for a language model tutor",
      why: [
        {
          text: "Built a tutoring tool on a language model and measured whether its answers were right before putting it in front of a class.",
          evidence: [preview("ev4", "built", "verified", "A Python and TypeScript repo with 100+ commits, most by the candidate", "GitHub repo", null)],
        },
      ],
      gaps: ["Little sign of direct work with users or customers."],
      requirementResults: [
        { requirementId: "r1", level: 2, evidenceIds: ["ev4"], note: "Used by one class section for a term." },
        { requirementId: "r2", level: 2, evidenceIds: ["ev4"], note: "The interface is React, the rest is Python." },
        { requirementId: "r3", level: 2, evidenceIds: ["ev4"], note: "Sat with the students in one class section as they used it, and changed the tool after." },
        { requirementId: "r4", level: 3, evidenceIds: ["ev4"], note: "An evaluation set with stated accuracy before and after changes." },
        { requirementId: "r5", level: 0, evidenceIds: [], note: "Nothing in the work read so far." },
      ],
      intro: { id: "intro_dev1", status: "requested", stage: "none" },
      revealed: null,
    },
    {
      ...base,
      id: "cand_dev2",
      alias: "Candidate C",
      rank: 3,
      score: 74,
      workFit: 74,
      headline: "Junior in electrical engineering who built the dashboard for a lab test rig",
      why: [
        {
          text: "Wrote the firmware and the web dashboard for a lab test rig that a research group still uses.",
          evidence: [preview("ev5", "built", "self_reported", "Described by the candidate, with nothing to open", "Self-described", null)],
        },
      ],
      gaps: [],
      requirementResults: [
        { requirementId: "r1", level: 2, evidenceIds: ["ev5"], note: "In use by one research group." },
        { requirementId: "r2", level: 2, evidenceIds: ["ev5"], note: "The dashboard is described as React." },
        { requirementId: "r3", level: 2, evidenceIds: ["ev5"], note: "Built with the lab members who use it." },
        { requirementId: "r4", level: 0, evidenceIds: [], note: "Nothing in the work read so far." },
        { requirementId: "r5", level: 3, evidenceIds: ["ev5"], note: "Firmware for a microcontroller and the rig around it." },
      ],
      intro: null,
      revealed: null,
    },
  ];
}

/** Replays a made-up search at the same pace the real page uses. */
function useReplay(kind: Script, turn: number) {
  const [events, setEvents] = useState<RunEvent[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    if (!turn) return;
    const steps = script(kind);
    let i = 0;
    const next = () => {
      const step = steps[i];
      if (!step) return;
      i += 1;
      setEvents((prev) => [...prev, { seq: i, type: step.type, data: step.data, at: new Date().toISOString() } as unknown as RunEvent]);
      timer.current = setTimeout(next, MATCH_PACE[step.type] ?? 120);
    };
    timer.current = setTimeout(() => {
      setEvents([]);
      next();
    }, 0);
    return () => clearTimeout(timer.current);
  }, [kind, turn]);
  return events;
}

export function Playground({ play }: { play?: Script }) {
  const [kind, setKind] = useState<Script>(play ?? "three");
  const [turn, setTurn] = useState(play ? 1 : 0);
  const [approved, setApproved] = useState(false);
  const events = useReplay(kind, turn);
  const state: FunnelState = useMemo(() => {
    const live = reduceMatch(events);
    if (!events.length) return { ...live, phase: "preparing" };
    return live;
  }, [events]);
  const done = state.phase === "done" && kind === "three";

  return (
    <div className="mx-auto max-w-[1200px] px-6 pb-24 pt-9">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <Title>Search playground</Title>
            <SampleTag />
          </div>
          <Hint className="mt-1.5 max-w-[60ch]">Replays a made-up search so the animation and the shortlist can be worked on without a model call. Nothing here is saved, and the buttons inside the shortlist have nothing real to act on.</Hint>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Segmented<Script>
            size="sm"
            value={kind}
            onChange={setKind}
            options={[
              { value: "three", label: "Three sent" },
              { value: "nobody", label: "Nobody clears" },
              { value: "failed", label: "Model busy" },
            ]}
          />
          <Button onClick={() => setTurn((t) => t + 1)}>{turn ? "Play again" : "Play"}</Button>
        </div>
      </div>

      <div className="mt-7">
        <MatchFunnel id={`dev-${kind}-${turn}`} state={state} requirements={REQUIREMENTS.length} />
      </div>

      {state.phase === "done" && kind === "nobody" ? (
        <div className="mt-8 max-w-[640px]">
          <h2 className="text-heading font-semibold text-ink">Nobody cleared the bar this time</h2>
          <p className="mt-1.5 text-ink-2">Patron read 6 people closely and none showed enough of what this role needs in work it could check. So Patron didn&apos;t send anyone, because it only sends people who clear the bar.</p>
          <BlockerPanel blocker={{ missed: 6, of: 6 }} text={REQUIREMENTS[REQUIREMENTS.length - 1].text} onRelax={() => setTurn((t) => t + 1)} onEdit={() => {}} />
        </div>
      ) : null}

      {done ? (
        <div className="mt-10">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <Heading>Three people worth meeting</Heading>
            <Segmented<"before" | "after">
              size="sm"
              value={approved ? "after" : "before"}
              onChange={(v) => setApproved(v === "after")}
              options={[
                { value: "before", label: "Before a yes" },
                { value: "after", label: "After Candidate A says yes" },
              ]}
            />
          </div>
          <CandidateShortlist candidates={candidates(approved)} requirements={REQUIREMENTS} startupId="su_dev" fresh />
        </div>
      ) : null}
    </div>
  );
}
