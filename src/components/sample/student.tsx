"use client";

/**
 * Jane's tabs in the sample: her work with its switches and the prepared resume to add, what a founder sees, her
 * intro requests, and what she's open to. Everything a founder could learn about her follows from these switches
 * through ./workflow.ts, so a change here shows up on the startup's shortlist at once.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { SAMPLE_OPEN_TO, openToCovers, type SampleOpenTo, type SampleRoleState, type SampleState } from "@/core/patron-sample";
import type { EvidencePreview } from "@/core/types";
import { IconCheck, IconDocument } from "../icons";
import { Raised } from "../kit";
import { InfoTip } from "../kit/info-tip";
import { Panel } from "../kit/tool";
import { SampleProfileExplorer } from "../home/sample-profile-explorer";
import { PreviewCard } from "../student/preview-card";
import { Button, EmptyState, LEVEL_WORD, Pill, TrustChip, roleTypeWord } from "../ui";
import { Segmented, rise } from "../ui-client";
import { STARTUP } from "../home/sample";
import { changeSample, onSampleReset, sampleResets } from "./store";
import {
  JANE, JANE_CARD, RESUME_LINES, SOURCE_LABELS, addResume, anonymous, answerIntro, canApprove, introRoles, janeCard, janeStanding, janeWork, notLinked, resumeImpact,
  setExcludedSources, setExcludedWork, setOpenTo, setPublished, type ResumeImpact,
} from "./workflow";

const COUNT_WORD = ["no", "one", "two", "three", "four", "five"];
const KINDS = ["shipped", "customer_work", "measured_result"] as const;
/** Each reason keeps the kind of its place on Jane's full card, so switching one off never shifts the others. */
const evidenceKind = (text: string) => KINDS[JANE_CARD.why.findIndex((line) => line.text === text)] ?? "built";
const kindOf = (role: SampleRoleState) => (role.roleType === "internship" ? "an internship" : "a full-time role");

function PublishButton({ state }: { state: SampleState }) {
  return (
    <Button variant={state.published ? "secondary" : "primary"} onClick={() => changeSample((s) => setPublished(s, !s.published))}>
      {state.published ? "Unpublish" : "Publish to startups"}
    </Button>
  );
}

/* ---------- your work ---------- */

type Reading = "idle" | "reading" | "done";

export function StudentWork({ state }: { state: SampleState }) {
  const [reading, setReading] = useState<Reading>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const reduce = useReducedMotion();
  useEffect(() => () => clearTimeout(timer.current), []);
  // A reset here or in another tab stops a resume that is still being read, so it never lands after the reset.
  useEffect(() => onSampleReset(() => {
    clearTimeout(timer.current);
    setReading((now) => (now === "reading" ? "idle" : now));
  }), []);
  const unlinked = useMemo(() => notLinked(state), [state]);

  const add = () => {
    const since = sampleResets();
    const finish = () => {
      if (sampleResets() !== since) return setReading("idle");
      changeSample(addResume);
      setReading("done");
    };
    if (reduce) return finish();
    setReading("reading");
    timer.current = setTimeout(finish, 1400);
  };

  const footer = !state.resumeAdded ? (
    <Raised className="p-3.5">
      <p className="flex items-center gap-2 font-medium text-ink">
        <IconDocument className="size-4 shrink-0 text-ink-3" />
        Resume.pdf
      </p>
      {reading === "reading" ? (
        <p className="reading mt-1 rounded-control text-small text-ink-2" role="status">Reading Resume.pdf now.</p>
      ) : (
        <>
          <p className="mt-1 text-small text-ink-2">A sample resume is ready to add. Patron read it ahead of time, so you&apos;ll see the same lines every time.</p>
          <div className="mt-3">
            <Button variant="primary" size="sm" onClick={add}>Add Resume.pdf</Button>
          </div>
        </>
      )}
    </Raised>
  ) : null;

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-serif text-title text-ink">What your work shows</h2>
          <p className="mt-1 max-w-[72ch] text-body text-ink-2">
            {state.published
              ? "Your profile is published, so startups can find you in a search. Switch off anything you'd rather leave out of matching."
              : "Your profile isn't published, so no startup can find you right now."}
          </p>
        </div>
        <PublishButton state={state} />
      </div>
      {reading === "done" && state.resumeAdded ? <ResumeRead impact={resumeImpact(state)} onDone={() => setReading("idle")} /> : null}
      <SampleProfileExplorer
        excludedSources={state.excludedSources}
        excludedWork={state.excludedWork}
        sourceLabels={SOURCE_LABELS}
        notLinked={unlinked}
        onExcludedSources={(ids) => changeSample((s) => setExcludedSources(s, ids))}
        onExcludedWork={(ids) => changeSample((s) => setExcludedWork(s, ids))}
        sourcesFooter={footer}
      />
    </>
  );
}

/** Patron's fixed reading of the resume, line by line, and what adding it changed. */
function ResumeRead({ impact, onDone }: { impact: ResumeImpact; onDone: () => void }) {
  const reduce = useReducedMotion();
  const lines = impactLines(impact);
  return (
    <div className="mt-6">
      <Panel
        title="What Patron kept from Resume.pdf"
        hint={`Patron kept ${COUNT_WORD[RESUME_LINES.length] ?? RESUME_LINES.length} lines. Each one is quoted exactly as the file has it, and each points to a piece of your work.`}
        aside={<Button variant="quiet" size="sm" onClick={onDone}>Done</Button>}
      >
        <motion.ul
          className="divide-y divide-hairline"
          initial={reduce ? false : "hidden"}
          animate="show"
          variants={{ hidden: {}, show: { transition: { staggerChildren: 0.12 } } }}
        >
          {RESUME_LINES.map((line) => (
            <motion.li key={line.id} variants={rise} className="py-3 first:pt-0">
              <div className="flex flex-wrap items-center gap-2">
                <TrustChip trust={line.trust} short />
                {line.where ? <span className="text-label text-ink-3">From {line.where}</span> : null}
              </div>
              <p className="mt-1.5 border-l-2 border-copper pl-3 text-small text-ink">&quot;{line.quote}&quot;</p>
              <p className="mt-1.5 text-label text-ink-3">Linked to {line.work.map((w) => w.label).join(", ")}</p>
            </motion.li>
          ))}
        </motion.ul>
        <p className="mt-4 text-small font-semibold text-ink">What this changes</p>
        <ul className="mt-1.5 space-y-1.5">
          {lines.map((line) => (
            <li key={line} className="flex gap-2 text-small text-ink-2">
              <IconCheck className="mt-1 size-3.5 shrink-0 text-moss" />
              <span>{line}</span>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

function impactLines(impact: ResumeImpact): string[] {
  const out: string[] = [];
  for (const label of impact.workBack) out.push(`${label} is back in your profile, because the resume is one of its sources.`);
  for (const role of impact.roles) {
    if (role.joined) out.push(`You're now on the shortlist for the ${role.title} role.`);
    if (role.left) out.push(`You're no longer on the shortlist for the ${role.title} role.`);
    for (const c of role.changes) out.push(`For the ${role.title} role, "${c.requirement}" goes from ${LEVEL_WORD[c.from]} to ${LEVEL_WORD[c.to]}.`);
  }
  if (!out.length) out.push("Your matches stay the same. Resume lines are in your own words, so Patron counts them for less than work it can open.");
  out.push("A startup you say yes to can read these lines in your profile.");
  return out;
}

/* ---------- what startups see ---------- */

export function StudentPreview({ state }: { state: SampleState }) {
  if (!state.published) {
    return (
      <EmptyState title="Your profile isn't published" action={<PublishButton state={state} />}>
        <p className="text-small">No startup can find you or see your card until you publish.</p>
      </EmptyState>
    );
  }
  // The words on the card are the ones a founder reads before a yes. The titles, quotes and links behind the reveal
  // come from Jane's own card, filtered by her switches.
  const card = janeCard(state);
  const safe = card ? anonymous(card) : null;
  const searched = state.roles.filter((r) => r.searched);
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <PreviewCard
        name={JANE.name}
        email={JANE.email}
        headline={safe?.headline ?? "No work is included in matching right now."}
        bullets={safe?.why.map((line) => line.text) ?? []}
        evidence={(card?.why ?? []).flatMap((line, i) => line.evidence.flatMap((e, j): EvidencePreview[] => {
          // anonymous keeps every reason and piece of evidence in place, so the same position is the same evidence.
          const shown = safe?.why[i]?.evidence[j];
          return shown ? [{
            evidenceId: `sample-${i}-${j}`,
            kind: evidenceKind(line.text),
            trust: shown.trust,
            description: shown.description,
            sourceType: shown.sourceType,
            revealed: { title: e.title, url: null, locator: "", quote: e.quote ?? "", claim: line.text },
          }] : [];
        }))}
        links={(card?.why ?? []).flatMap((line) => line.evidence.map((e) => ({ title: e.title, url: null })))}
        work={janeWork(state).map((w) => ({ ...w, url: null }))}
      />
      <Panel
        title="The sample startup's search"
        hint="Where you stand on each role it has searched, so you can see what your switches change."
        aside={<InfoTip label="About this panel">The sample shows this so you can test your switches. The startup never sees why someone isn&apos;t on its list.</InfoTip>}
      >
        <ul className="space-y-3">
          {searched.map((role) => (
            <li key={role.id} className="text-small">
              <p className="font-medium text-ink">{STARTUP.name}, {role.title}</p>
              <p className="mt-0.5 text-ink-2">{standingLine(state, role)}</p>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

function standingLine(state: SampleState, role: SampleRoleState): string {
  switch (janeStanding(state, role)) {
    case "listed": return "You're on the shortlist, as Candidate A. Your name stays hidden until you say yes.";
    case "not_open": return `It's ${kindOf(role)}, and you're not open to that kind of role, so Patron doesn't read you for it.`;
    case "no_work": return "Nothing you include in matching shows right now, so Patron has nothing to read.";
    case "unpublished": return "Your profile isn't published, so Patron doesn't read you for it.";
    case "draft": return "The startup hasn't searched yet.";
    default: return "You're not on the shortlist right now. The people on it showed more of what the role asks for in work Patron could check.";
  }
}

/* ---------- intros ---------- */

export function StudentIntros({ state }: { state: SampleState }) {
  const list = introRoles(state);
  if (!list.length) {
    return (
      <EmptyState title="No intro requests yet">
        <p className="text-small">When a startup asks to meet you, the request shows up here. Your name stays hidden until you say yes.</p>
      </EmptyState>
    );
  }
  return (
    <ul className="space-y-3">
      {list.map(({ role, status }) => (
        <li key={role.id}>
          <Raised as="article" className="p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-heading font-semibold text-ink">{STARTUP.name}</h2>
                <p className="text-small text-ink-2">{role.title}, {roleTypeWord(role.roleType).toLowerCase()}. {STARTUP.oneLiner}</p>
              </div>
              {status === "requested" ? <Pill tone="ember" dot>Waiting for you</Pill> : status === "approved" ? <Pill tone="moss"><IconCheck className="-ml-0.5 size-3.5" />You said yes</Pill> : <Pill>You said no</Pill>}
            </div>
            {status === "requested" ? (
              <>
                <p className="mt-3 text-small text-ink-2">{STARTUP.name} read your card without your name and wants to meet. If you approve, they get your name, your email and the work you include in matching.</p>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <Button variant="approve" disabled={!canApprove(state, role.id)} onClick={() => changeSample((s) => answerIntro(s, role.id, "approved"))}>Approve intro</Button>
                  <Button onClick={() => changeSample((s) => answerIntro(s, role.id, "declined"))}>Decline</Button>
                </div>
                {!state.published ? <p className="mt-2 text-label text-ink-3">Publish your profile to approve. Approving shares it, so it has to be published.</p> : null}
              </>
            ) : status === "approved" ? (
              <p className="mt-3 text-small text-ink-2">
                {state.published
                  ? `${STARTUP.name} can see your name, your email and the work you include right now. Switch work off and it leaves their view too.`
                  : `Your profile isn't published, so ${STARTUP.name} sees nothing about you right now.`}
              </p>
            ) : (
              <p className="mt-3 text-small text-ink-2">{STARTUP.name} isn&apos;t told why, and your name stays hidden.</p>
            )}
          </Raised>
        </li>
      ))}
    </ul>
  );
}

/* ---------- preferences ---------- */

export function StudentPreferences({ state }: { state: SampleState }) {
  const searched = state.roles.filter((r) => r.searched);
  return (
    <Panel title="What you want next" hint="Patron only reads you for the kinds of role you're open to.">
      <p className="text-small font-medium text-ink">Open to</p>
      <div className="mt-1.5">
        <Segmented<SampleOpenTo>
          label="Open to"
          value={state.openTo}
          onChange={(value) => changeSample((s) => setOpenTo(s, value))}
          options={SAMPLE_OPEN_TO.map((value) => ({ value, label: value }))}
        />
      </div>
      <ul className="mt-4 space-y-1.5">
        {searched.map((role) => {
          const fits = openToCovers(state.openTo, role.roleType);
          return (
            <li key={role.id} className="text-small text-ink-2">
              {STARTUP.name}&apos;s {role.title} role is {kindOf(role)}. {fits ? "That fits what you're open to." : "You're not open to that, so Patron doesn't read you for it."}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
