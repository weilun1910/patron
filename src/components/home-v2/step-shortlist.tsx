"use client";

/**
 * Step 6. What the founder gets: up to three people with no names on them, each reason tied to evidence Patron
 * read, a level for each requirement, and a plain list of what Patron could not confirm.
 */
import { useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { FitLevel } from "@/core/types";
import { IconCheck, IconDashedCircle } from "../icons";
import { cx, LevelBar, LEVEL_WORD, Pill, Redacted, TrustChip } from "../ui";
import { arrive, rise, stagger } from "../ui-client";
import { useSeen } from "./motion";
import { Chapter, Panel } from "./parts";
import { CANDIDATES, REQUIREMENTS, type SampleCandidate } from "./sample";

const letter = (alias: string) => alias.replace(/^Candidate\s+/, "");

export function StepShortlist() {
  const [selected, setSelected] = useState(CANDIDATES[0].id);
  const candidate = CANDIDATES.find((c) => c.id === selected) ?? CANDIDATES[0];
  const ref = useRef<HTMLDivElement>(null);
  const seen = useSeen(ref);

  return (
    <Chapter
      n={6}
      who="founder"
      title="Up to three people, each reason tied to evidence."
      lead="The founder sees anonymous candidates. Every reason is tied to evidence, and each piece of evidence is marked by how far Patron could check it. What Patron couldn't confirm is listed too, as questions for a first conversation."
    >
      <div ref={ref}>
        <Panel caption="Fernway's shortlist">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
            <p className="text-heading font-semibold text-ink">Three people worth meeting</p>
            <p className="text-small text-ink-3">Names stay hidden until each person approves your intro.</p>
          </div>
          <div className="mt-4 grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
            <div className="min-w-0">
              <motion.div variants={stagger} initial="hidden" animate={seen ? "show" : "hidden"} className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 py-1 sm:-mx-6 sm:px-6 lg:mx-0 lg:block lg:space-y-2 lg:overflow-visible lg:p-0" role="tablist" aria-label="Candidates">
              {CANDIDATES.map((c) => {
                const active = c.id === selected;
                return (
                  <motion.button
                    key={c.id}
                    variants={rise}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelected(c.id)}
                    className={cx("w-[240px] shrink-0 rounded-card border bg-surface p-3.5 text-left transition-colors duration-150 lg:w-full", active ? "border-ink" : "border-hairline hover:border-line")}
                  >
                    <span className="flex items-center gap-2.5">
                      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-ember text-[11px] font-semibold text-white">{letter(c.alias)}</span>
                      <span className="text-small font-semibold text-ink">{c.alias}</span>
                      <span className="flex-1" />
                      <MiniBars levels={c.levels.map((l) => l.level)} />
                    </span>
                    <span className="mt-2 line-clamp-2 block text-small text-ink-2">{c.headline}</span>
                  </motion.button>
                );
              })}
              </motion.div>
              <p className="mt-2 text-label text-ink-3">Closest match first. Everyone here cleared your must haves.</p>
            </div>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={candidate.id} role="tabpanel" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18, ease: "easeOut" }} className="rounded-card border border-hairline bg-surface p-4 sm:p-5">
                <Detail candidate={candidate} />
              </motion.div>
            </AnimatePresence>
          </div>
        </Panel>
      </div>

      <Shorter />
    </Chapter>
  );
}

function MiniBars({ levels }: { levels: FitLevel[] }) {
  return (
    <span className="inline-flex h-4 items-end gap-[3px]" role="img" aria-label={`Against ${levels.length} requirements: ${levels.map((l) => LEVEL_WORD[l]).join(", ")}`}>
      {levels.map((l, i) => (
        <span key={i} className={cx("w-[7px] rounded-[2px]", l === 3 ? "h-4 bg-moss" : l === 2 ? "h-3 bg-moss/70" : l === 1 ? "h-2 bg-ink-4" : "h-1 bg-line")} />
      ))}
    </span>
  );
}

function Detail({ candidate }: { candidate: SampleCandidate }) {
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <p className="text-label font-medium text-ink-3">{candidate.alias}</p>
        <Pill>Name hidden</Pill>
      </div>
      <div className="mt-1 text-heading font-semibold">
        <Redacted width={150} />
      </div>
      <p className="mt-2 max-w-[62ch] font-medium text-ink">{candidate.headline}</p>

      <SectionLabel>Why Patron sent them</SectionLabel>
      <ul className="mt-2.5 space-y-3.5">
        {candidate.why.map((w) => (
          <li key={w.text}>
            <div className="flex gap-2.5">
              <span className="mt-[3px] grid size-4 shrink-0 place-items-center rounded-full bg-moss-soft text-moss-ink">
                <IconCheck className="size-2.5" strokeWidth={2.6} />
              </span>
              <p className="text-small text-ink">{w.text}</p>
            </div>
            {w.evidence.map((e) => (
              <div key={e.title} className="ml-[26px] mt-2 rounded-control bg-sunken/70 px-3 py-2">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <TrustChip trust={e.trust} short />
                  <span className="whitespace-nowrap text-label text-ink-3">{e.sourceType}</span>
                  <span className="flex-1" />
                  <span className="text-label">
                    <Redacted width={70} />
                  </span>
                </div>
                <p className="mt-1.5 text-small text-ink-2">{e.description}</p>
              </div>
            ))}
          </li>
        ))}
      </ul>

      <SectionLabel>Against what you asked for</SectionLabel>
      <ul className="mt-1 divide-y divide-hairline">
        {candidate.levels.map((l) => {
          const r = REQUIREMENTS.find((q) => q.id === l.requirementId)!;
          return (
            <li key={l.requirementId} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 py-2.5">
              <div>
                <p className="text-small font-medium leading-snug text-ink">
                  {r.text}
                  {r.kind === "must" ? <span className="ml-1.5 whitespace-nowrap text-label font-medium text-ink-3">Must have</span> : null}
                </p>
                <p className="mt-0.5 text-label text-ink-3">{l.note}</p>
              </div>
              <div className="flex w-[92px] flex-col items-end gap-1 pt-1">
                <LevelBar level={l.level} />
                <span className={cx("text-label font-medium", l.level >= 2 ? "text-moss-ink" : "text-ink-3")}>{LEVEL_WORD[l.level]}</span>
              </div>
            </li>
          );
        })}
      </ul>

      <SectionLabel>Worth asking about</SectionLabel>
      <p className="mt-1 max-w-[64ch] text-label text-ink-3">Patron couldn&apos;t confirm these from the work it read. That tells you what to ask in a first conversation, not what they can&apos;t do.</p>
      <ul className="mt-2.5 space-y-2">
        {candidate.gaps.map((g) => (
          <li key={g} className="flex gap-2.5 text-small text-ink-2">
            <IconDashedCircle className="mt-[3px] size-3.5 text-ink-3" />
            {g}
          </li>
        ))}
      </ul>

      <p className="mt-5 border-t border-hairline pt-3.5 text-label text-ink-3">The founder can ask for an intro from here. It&apos;s free to ask, and the name stays hidden unless the student says yes.</p>
    </>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="mt-5 border-t border-hairline pt-4 text-small font-semibold text-ink">{children}</p>;
}

/** Three searches that asked for up to three people. The list is only as long as the evidence allows. */
function Shorter() {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useSeen(ref);
  const outcomes = [
    { sent: 3, title: "Three people worth meeting", line: "Fernway asked for up to three, and three people cleared the bar." },
    { sent: 1, title: "One person worth meeting", line: "You asked for up to three. Patron read 6 people closely and one cleared the bar." },
    { sent: 0, title: "Nobody cleared the bar this time", line: "Patron sends no one and says so. It doesn't fill the list with the nearest misses." },
  ];
  return (
    <div ref={ref} className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-x-16 gap-y-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div>
        <h3 className="text-heading font-semibold text-ink">A shortlist is never padded.</h3>
        <p className="mt-1.5 max-w-[44ch] text-small text-ink-2">A founder picks how many people they want to meet, from one to three. The shortlist can be shorter than that, or empty, if fewer people clear the bar. Here is the same request ending three ways.</p>
      </div>
      <motion.ul variants={stagger} initial="hidden" animate={seen ? "show" : "hidden"} className="space-y-2">
        {outcomes.map((o) => (
          <motion.li key={o.title} variants={rise} transition={arrive} className="flex items-center gap-4 rounded-card border border-hairline bg-surface px-4 py-3">
            <span className="flex shrink-0 gap-1" aria-hidden>
              {[0, 1, 2].map((i) =>
                i < o.sent ? (
                  <span key={i} className="grid size-6 place-items-center rounded-full bg-ember text-[11px] font-semibold text-white">
                    {"ABC"[i]}
                  </span>
                ) : (
                  <span key={i} className="size-6 rounded-full border border-dashed border-line" />
                ),
              )}
            </span>
            <span>
              <span className="block text-small font-semibold text-ink">{o.title}</span>
              <span className="block text-label text-ink-3">{o.line}</span>
            </span>
          </motion.li>
        ))}
      </motion.ul>
    </div>
  );
}
