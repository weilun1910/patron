"use client";

/**
 * Step 5. The search itself, drawn by the same funnel the founder watches in the app and fed the same kind of
 * events a real search sends. Beside it, the judge settles a level for one person against each requirement.
 */
import { useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import type { RunEvent } from "@/core/types";
import { IconCheck } from "../icons";
import { MatchFunnel, reduceMatch } from "../startup/match-funnel";
import { LevelBar, LEVEL_WORD } from "../ui";
import { arrive } from "../ui-client";
import { useCalm, useSeen, useSequence } from "./motion";
import { Chapter, FillLevel, Panel, PlayAgain } from "./parts";
import { CANDIDATES, REQUIREMENTS, searchScript } from "./sample";

const SCRIPT = searchScript();
const EVENTS: RunEvent[] = SCRIPT.map((s, i) => ({ runId: "sample-search", seq: i + 1, at: "2026-11-30T15:00:00.000Z", type: s.type, data: s.data }));
const WAITS = SCRIPT.map((s) => s.wait);
/** The event after which the judge starts on the first person, and the one where it has finished with them. */
const JUDGING_A = SCRIPT.findIndex((s) => s.type === "candidate.judging") + 1;
const JUDGED_A = SCRIPT.findIndex((s) => s.type === "candidate.judged") + 1;
const ROWS = [350, 480, 480, 480] as const;
const FIRST = CANDIDATES[0];

export function StepSearch() {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useSeen(ref);
  const calm = useCalm();
  const [run, setRun] = useState(0);
  const step = useSequence(seen, WAITS, calm, run);
  const rows = useSequence(step >= JUDGING_A, ROWS, calm, run);
  const state = useMemo(() => reduceMatch(EVENTS.slice(0, step)), [step]);
  const judged = step >= JUDGED_A;

  return (
    <Chapter
      n={5}
      who="patron"
      title="Patron searches, and a judge reads the evidence."
      lead="Preferences are checked on both sides before anyone's work is read. Then a judge reads each remaining person's evidence against each requirement and gives it a level in words. A person is sent only if every must have comes out Solid or Strong."
    >
      <div ref={ref}>
        <Panel caption="Fernway's search" action={step >= WAITS.length ? <PlayAgain onClick={() => setRun((r) => r + 1)} /> : null}>
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-8 gap-y-6 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
            <MatchFunnel key={run} id={`hv2-search-${run}`} state={state} requirements={REQUIREMENTS.length} />

            <div className="rounded-card border border-hairline bg-surface p-4">
              <div className="flex items-center gap-2.5">
                <span className="grid size-6 place-items-center rounded-full bg-ink text-[11px] font-semibold text-paper">A</span>
                <p className="text-small font-semibold text-ink">The judge, on Candidate A</p>
              </div>
              <p className="mt-1 text-label text-ink-3">Each requirement gets a level from the evidence. The level is a judgment, so it&apos;s a word and never a percentage.</p>
              <ul className="mt-3 divide-y divide-hairline border-y border-hairline">
                {FIRST.levels.map((l, i) => {
                  const r = REQUIREMENTS.find((q) => q.id === l.requirementId)!;
                  const on = rows >= i + 1;
                  return (
                    <li key={l.requirementId} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 py-2.5">
                      <div>
                        <p className="text-small font-medium leading-snug text-ink">
                          {r.text}
                          {r.kind === "must" ? <span className="ml-1.5 whitespace-nowrap text-label font-medium text-ink-3">Must have</span> : null}
                        </p>
                        <motion.p initial={false} animate={{ opacity: on ? 1 : 0 }} transition={{ duration: 0.25, delay: on && !calm ? 0.3 : 0 }} className="mt-0.5 text-label text-ink-3">
                          {l.note}
                        </motion.p>
                      </div>
                      <div className="flex w-[92px] flex-col items-end gap-1 pt-1">
                        <FillLevel level={l.level} shown={on} />
                        <motion.span initial={false} animate={{ opacity: on ? 1 : 0 }} transition={{ duration: 0.2, delay: on && !calm ? 0.35 : 0 }} className={l.level >= 2 ? "text-label font-medium text-moss-ink" : "text-label font-medium text-ink-3"}>
                          {LEVEL_WORD[l.level]}
                        </motion.span>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <motion.p initial={false} animate={judged ? { opacity: 1, y: 0 } : { opacity: 0, y: 6 }} transition={arrive} className="mt-3 flex gap-2 text-small text-ink">
                <span className="mt-[3px] grid size-4 shrink-0 place-items-center rounded-full bg-moss-soft text-moss-ink">
                  <IconCheck className="size-2.5" strokeWidth={2.6} />
                </span>
                Both must haves came out Solid or Strong, so Candidate A clears the bar.
              </motion.p>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-x-8 gap-y-3 border-t border-hairline pt-4 sm:grid-cols-2 xl:grid-cols-4">
            <Level level={0} line="Nothing in the work Patron read." />
            <Level level={1} line="The most that work a person only describes can reach." />
            <Level level={2} line="The person did it, and work Patron read shows it. Every must have needs at least this." />
            <Level level={3} line="Solid, plus a result someone observed, like real users or a number." />
          </div>
        </Panel>
      </div>
    </Chapter>
  );
}

function Level({ level, line }: { level: 0 | 1 | 2 | 3; line: string }) {
  return (
    <div>
      <p className="flex items-center gap-2 text-small font-medium text-ink">
        <LevelBar level={level} />
        {LEVEL_WORD[level]}
      </p>
      <p className="mt-0.5 text-label text-ink-3">{line}</p>
    </div>
  );
}
