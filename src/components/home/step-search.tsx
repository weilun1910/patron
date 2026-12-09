"use client";

/**
 * Step 5. The search itself, drawn by the same funnel the founder watches in the app and fed the same kind of
 * events a real search sends. Beside it, the level Patron settles on for one person against each requirement.
 *
 * Who clears the bar comes from Patron's own scorer run on the requirements as step 4 left them (walkthrough.ts).
 * An edit there changes the picture in place: the events keep their number and timing, only what they say changes.
 */
import { useMemo, useRef } from "react";
import { motion } from "motion/react";
import type { Requirement } from "@/core/types";
import { IconCheck, IconMinus } from "../icons";
import { MatchFunnel, reduceMatch } from "../startup/match-funnel";
import { cx, LevelBar, LEVEL_WORD } from "../ui";
import { arrive } from "../ui-client";
import { useCalm, useReplay, useSeen, useSequence, useSettled } from "./motion";
import { Chapter, FillLevel, Panel } from "./parts";
import { CANDIDATES } from "./sample";
import { type Judged, type SampleSearch, SEARCH_WAITS, searchEvents } from "./walkthrough";

/** The event after which Patron starts on the first person, and the one where it has finished with them. */
const JUDGING_A = 4;
const JUDGED_A = 5;
const ROWS = [350, 480, 480, 480] as const;
const FIRST = CANDIDATES[0];

const COUNT_WORD = ["No", "One", "Two", "Three", "Four"];

/** One sentence on whether the first person read clears the bar, and why, in words and never as a number. */
function verdict(person: Judged, requirements: Requirement[]): string {
  const musts = requirements.filter((r) => r.kind === "must").length;
  const every = musts === 1 ? "The must have" : musts === 2 ? "Both must haves" : `All ${COUNT_WORD[musts]?.toLowerCase() ?? musts} must haves`;
  const who = person.alias;
  if (person.missingMusts.length === 1) {
    const level = FIRST.levels.find((l) => l.requirementId === person.missingMusts[0])?.level ?? 0;
    return `${musts === 1 ? "The" : "A"} must have came out ${LEVEL_WORD[level]}, so ${who} doesn't clear the bar.`;
  }
  if (person.missingMusts.length > 1) return `${COUNT_WORD[person.missingMusts.length] ?? person.missingMusts.length} must haves came out below Solid, so ${who} doesn't clear the bar.`;
  if (!person.qualified) return `${every} came out Solid or Strong, but with these weights the levels average out too low, so ${who} doesn't clear the bar.`;
  return `${every} came out Solid or Strong, and the levels come out nearly Solid on average, so ${who} clears the bar.`;
}

export function StepSearch({ search, edited }: { search: SampleSearch; edited: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useSeen(ref);
  const calm = useCalm();
  const replay = useReplay();
  const { run } = replay;
  const step = useSequence(seen, SEARCH_WAITS, calm, run);
  const rows = useSequence(step >= JUDGING_A, ROWS, calm, run);
  const settled = useSettled(step >= SEARCH_WAITS.length, 700, calm, run);
  const events = useMemo(() => searchEvents(search), [search]);
  const state = useMemo(() => reduceMatch(events.slice(0, step)), [events, step]);
  const judged = step >= JUDGED_A;
  const first = search.judged.find((j) => j.alias === FIRST.alias)!;
  const clears = first.qualified;

  return (
    <Chapter
      n={5}
      who="patron"
      title="Patron searches, then checks each person's work against every requirement."
      lead="Preferences are checked on both sides before anyone's work is read. Then Patron reads each remaining person's evidence against each requirement and gives it a level in words. A person is sent only when every must have comes out Solid or Strong, and their levels, counted by how much each requirement matters, come out nearly Solid on average."
    >
      <div ref={ref}>
        <Panel caption={edited ? "Fernway's search, with your changes" : "Fernway's search"} replay={{ ...replay, done: settled }}>
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-8 gap-y-6 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
            <MatchFunnel key={run} id={`hv2-search-${run}`} state={state} requirements={search.requirements.length} />

            <div className="rounded-card border border-hairline bg-surface p-4">
              <div className="flex items-center gap-2.5">
                <span className="grid size-6 place-items-center rounded-full bg-ink text-[11px] font-semibold text-paper">A</span>
                <p className="text-small font-semibold text-ink">How Patron read {FIRST.alias}</p>
              </div>
              <p className="mt-1 text-label text-ink-3">Each requirement gets a level from the evidence. The level is a judgment, so it&apos;s a word and never a percentage.</p>
              <ul className="mt-3 divide-y divide-hairline border-y border-hairline">
                {FIRST.levels.map((l, i) => {
                  const r = search.requirements.find((q) => q.id === l.requirementId)!;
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
                <span className={cx("mt-[3px] grid size-4 shrink-0 place-items-center rounded-full", clears ? "bg-moss-soft text-moss-ink" : "bg-sunken text-ink-3")}>
                  {clears ? <IconCheck className="size-2.5" strokeWidth={2.6} /> : <IconMinus className="size-2.5" strokeWidth={2.6} />}
                </span>
                {verdict(first, search.requirements)}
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
