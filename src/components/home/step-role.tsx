"use client";

/**
 * Step 4. A founder pastes a job post. Each line either becomes a requirement that work can prove, or is set
 * aside with the reason. The requirement cards can be edited here the way they can in the app, and the journey
 * carries the edits into the search and the shortlist below. Playing it again keeps the edits. Putting the post
 * back is its own button, shown once something has been changed.
 */
import { useRef, useState } from "react";
import { motion } from "motion/react";
import type { Requirement } from "@/core/types";
import { IconEyeOff } from "../icons";
import { cx } from "../ui";
import { arrive, Segmented } from "../ui-client";
import { useCalm, useReplay, useSeen, useSequence, useSettled } from "./motion";
import { Chapter, Panel, Reset } from "./parts";
import { LEFT_OUT, POST_INTRO, POST_LINES, WEIGHT_WORD } from "./sample";
import { isEdited } from "./walkthrough";

const BEATS = [600, 800, 800, 800, 900, 800] as const;

export function StepRole({ requirements, onEdit, onReset }: { requirements: Requirement[]; onEdit: (id: string, patch: Partial<Pick<Requirement, "kind" | "weight">>) => void; onReset: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useSeen(ref);
  const calm = useCalm();
  const replay = useReplay();
  const step = useSequence(seen, BEATS, calm, replay.run);
  const settled = useSettled(step >= BEATS.length, 700, calm, replay.run);
  // The app won't search without a must have, so the last one can't be turned off here either.
  const [needsMust, setNeedsMust] = useState(false);
  const musts = requirements.filter((r) => r.kind === "must").length;
  const edit = (r: Requirement, patch: Partial<Pick<Requirement, "kind" | "weight">>) => {
    if (patch.kind === "nice" && r.kind === "must" && musts === 1) return setNeedsMust(true);
    setNeedsMust(false);
    onEdit(r.id, patch);
  };

  return (
    <Chapter
      n={4}
      who="founder"
      title="A founder pastes a job post."
      lead="Patron turns the post into requirements that work can prove, and the founder can edit every one. Lines about school, grades or culture fit are set aside, with the reason shown."
    >
      <div ref={ref}>
        <Panel
          caption="Fernway's new role"
          replay={{ ...replay, done: settled }}
          action={
            isEdited(requirements) ? (
              <Reset
                label="Put the post back"
                onClick={() => {
                  onReset();
                  setNeedsMust(false);
                }}
              />
            ) : null
          }
        >
          <div className="grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
            <div>
              <p className="text-small font-semibold text-ink">The job post</p>
              <p className="text-label text-ink-3">Pasted as it was written.</p>
              <div className="mt-3 rounded-card border border-hairline bg-surface px-4 py-3.5 text-small leading-relaxed text-ink-2">
                <p className="font-semibold text-ink">{POST_INTRO[0]}</p>
                <p className="mt-1">{POST_INTRO[1]}</p>
                <p className="mt-3 font-medium text-ink">What you&apos;ll do and what we look for</p>
                <ul className="mt-1.5 space-y-1.5">
                  {POST_LINES.map((line, i) => {
                    const out = "out" in line.to;
                    const on = step >= i + 1;
                    return (
                      <li key={line.text} className="flex gap-2">
                        <span aria-hidden className={cx("mt-[9px] size-1 shrink-0 rounded-full transition-colors duration-300", on && !out ? "bg-ember" : "bg-ink-4")} />
                        <span>
                          <span className={out ? "hv2-strike" : "hv2-mark"} data-on={on}>
                            {line.text}
                          </span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <motion.div
                initial={false}
                animate={step >= 5 ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}
                transition={{ ...arrive, delay: step >= 5 && !calm ? 0.3 : 0 }}
                aria-hidden={step < 5}
                className="mt-3 rounded-card border border-hairline bg-surface p-3.5"
              >
                <p className="flex items-center gap-1.5 text-small font-semibold text-ink">
                  <IconEyeOff className="size-3.5 text-ink-3" />
                  Left out of matching
                </p>
                <p className="mt-0.5 text-label text-ink-3">Patron matches on work a person has done. These lines from the posting are set aside, each with the reason.</p>
                <ul className="mt-2.5 space-y-2.5">
                  {LEFT_OUT.map((item, i) => (
                    <motion.li key={item.text} initial={false} animate={{ opacity: step >= 5 + i ? 1 : 0 }} transition={{ duration: 0.25, delay: step >= 5 + i && !calm ? 0.35 : 0 }}>
                      <p className="text-small text-ink-2 line-through decoration-line">{item.text}</p>
                      <p className="text-label text-ink-3">{item.why}</p>
                    </motion.li>
                  ))}
                </ul>
              </motion.div>
            </div>

            <div>
              <p className="text-small font-semibold text-ink">What the person should have done</p>
              <p className="text-label text-ink-3" aria-live="polite">
                {needsMust ? (
                  <span className="font-medium text-ink">Mark at least one requirement as a must have. That is what sets the bar.</span>
                ) : (
                  `${musts === 1 ? "1 must have" : `${musts} must haves`}. Change any of these and the search below uses your version.`
                )}
              </p>
              <ul className="mt-3 space-y-2">
                {requirements.map((r, i) => {
                  const on = step >= i + 1;
                  return (
                    <motion.li
                      key={r.id}
                      initial={false}
                      animate={on ? { opacity: 1, x: 0 } : { opacity: 0, x: 14 }}
                      transition={{ ...arrive, delay: on && !calm ? 0.3 : 0 }}
                      inert={!on}
                      className="rounded-card border border-hairline bg-surface p-3.5"
                    >
                      <p className="font-medium leading-snug text-ink">{r.text}</p>
                      <p className="mt-0.5 text-label text-ink-3">Shown by {r.evidenceHint}</p>
                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                        <Segmented
                          size="sm"
                          label={`Must have or nice to have: ${r.text}`}
                          value={r.kind}
                          onChange={(kind) => edit(r, { kind })}
                          options={[
                            { value: "must", label: "Must have" },
                            { value: "nice", label: "Nice to have" },
                          ]}
                        />
                        <Weight label={`How much it matters: ${r.text}`} value={r.weight} onChange={(weight) => edit(r, { weight })} />
                      </div>
                    </motion.li>
                  );
                })}
              </ul>
            </div>
          </div>
        </Panel>
      </div>
    </Chapter>
  );
}

/**
 * Three bars, shortest to tallest. Pressing one sets how much the requirement counts. It is a radio group: one tab
 * stop, and the arrow keys move between the three. Each bar sits in a 24 px square target, placed so the three
 * still read as one small chart with even gaps.
 */
function Weight({ label, value, onChange }: { label: string; value: number; onChange: (next: 1 | 2 | 3) => void }) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const onKey = (e: React.KeyboardEvent) => {
    const next = e.key === "ArrowRight" || e.key === "ArrowUp" ? Math.min(3, value + 1) : e.key === "ArrowLeft" || e.key === "ArrowDown" ? Math.max(1, value - 1) : e.key === "Home" ? 1 : e.key === "End" ? 3 : 0;
    if (!next) return;
    e.preventDefault();
    onChange(next as 1 | 2 | 3);
    refs.current[next - 1]?.focus();
  };
  return (
    <span className="inline-flex items-center gap-1.5">
      <span role="radiogroup" aria-label={label} onKeyDown={onKey} className="inline-flex items-end">
        {([1, 2, 3] as const).map((n) => (
          <button
            key={n}
            ref={(el) => {
              refs.current[n - 1] = el;
            }}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={WEIGHT_WORD[n]}
            tabIndex={value === n ? 0 : -1}
            onClick={() => onChange(n)}
            title={WEIGHT_WORD[n]}
            className={cx("group flex h-8 w-6 items-end rounded-[4px] pb-2", n === 1 ? "justify-end" : n === 2 ? "justify-start pl-2" : "justify-start")}
          >
            <span className={cx("block w-2 rounded-[2px] transition-colors duration-150", n === 1 ? "h-2" : n === 2 ? "h-3" : "h-4", n <= value ? "bg-ink" : "bg-line group-hover:bg-ink-4")} />
          </button>
        ))}
      </span>
      <span className="w-[92px] text-label text-ink-3" aria-hidden>
        {WEIGHT_WORD[value]}
      </span>
    </span>
  );
}
