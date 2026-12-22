"use client";

/** The questions behind "What it's like here". A founder's own form and the public demo's setup both ask these. */
import { useState } from "react";
import { EXAMPLE_MAX, NOT_FOR_MAX, NOT_FOR_OPTIONS, PRACTICE_MAX, PRACTICE_SHORT, TOPICS, topicOf } from "@/core/practices";
import type { Practice, WorkStyle } from "@/core/types";
import { Field, TextArea, cx, inputClass } from "../ui";
import { SelectOrOther } from "../select-or-other";

type Answer = WorkStyle["practices"][number];

export function WorkStyleFields({ value, onChange }: { value: WorkStyle; onChange: (value: WorkStyle) => void }) {
  const picks = value.practices;
  const full = picks.length >= PRACTICE_MAX;
  const setPicks = (practices: Answer[]) => onChange({ ...value, practices });
  const change = (id: Practice, patch: Partial<Answer>) => setPicks(picks.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  /** Sets a topic's answer, or clears it. */
  const answer = (topic: (typeof TOPICS)[number], id: Practice | "") => {
    const rest = picks.filter((p) => topicOf(p.id) !== topic);
    setPicks(id ? [...rest, { id, status: "now", example: "" }] : rest);
  };

  return (
    <>
    <div>
      <p className="text-small font-medium text-ink">What is true of working with you?</p>
      <p className="mt-0.5 text-label text-ink-3">Pick up to three. Indicate goals if not true yet.</p>
      <div className="mt-2 divide-y divide-hairline">
        {TOPICS.map((t) => {
          const pick = picks.find((p) => t.options.includes(p.id));
          return (
            <div key={t.id} role="group" aria-label={t.label} className="py-3">
              {t.id === "place" ? (
                <>
                  <p className="text-small text-ink">{t.question}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {t.options.map((id) => (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={pick?.id === id}
                        disabled={!pick && full}
                        onClick={() => answer(t, pick?.id === id ? "" : id)}
                        className={cx("h-8 max-sm:h-11 rounded-full border px-3.5 text-small font-medium transition-colors disabled:opacity-40", pick?.id === id ? "border-ink bg-ink text-on-ink" : "border-line bg-raised text-ink hover:border-ink-3")}
                      >
                        {PRACTICE_SHORT[id]}
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <label className="block text-small text-ink">
                  {t.question}
                  <select className={cx(inputClass, "mt-1.5 disabled:opacity-40")} value={pick?.id ?? ""} disabled={!pick && full} onChange={(event) => answer(t, event.target.value as Practice | "")}>
                    <option value="">Choose one</option>
                    {t.options.map((id) => <option key={id} value={id}>{PRACTICE_SHORT[id]}</option>)}
                  </select>
                </label>
              )}
              {pick ? <PickDetails key={pick.id} pick={pick} onChange={(patch) => change(pick.id, patch)} /> : null}
            </div>
          );
        })}
      </div>
    </div>
    <div>
      <label htmlFor="not-for" className="text-small font-medium text-ink">What isn’t for everyone?</label>
      <div className="mt-1.5">
        <SelectOrOther id="not-for" options={NOT_FOR_OPTIONS} empty="Choose one" value={value.notFor} onChange={(notFor) => onChange({ ...value, notFor })} maxLength={NOT_FOR_MAX} placeholder="Describe the work, not who should apply." />
      </div>
    </div>
    </>
  );
}

/** Under a picked answer: whether it's only intended, and a follow-up question that opens a box when it's pressed. */
function PickDetails({ pick, onChange }: { pick: Answer; onChange: (patch: Partial<Answer>) => void }) {
  const [asked, setOpen] = useState(!!pick.example);
  const open = asked || !!pick.example;
  const now = pick.status === "now";
  return (
    <div className="mt-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-label text-ink-2">
        <label className="inline-flex items-center gap-1.5 max-sm:min-h-11">
          <input type="checkbox" checked={!now} onChange={(event) => onChange({ status: event.target.checked ? "intended" : "now" })} />
          Intended
        </label>
        {now && !open ? (
          <button type="button" className="text-left underline decoration-line underline-offset-2 hover:text-ink max-sm:min-h-11" onClick={() => setOpen(true)}>
            {topicOf(pick.id).ask}
          </button>
        ) : null}
      </div>
      {now && open ? (
        <div className="mt-2">
          <Field label={topicOf(pick.id).ask}>
            <TextArea autoFocus={!pick.example} value={pick.example} maxLength={EXAMPLE_MAX} onChange={(event) => onChange({ example: event.target.value })} />
          </Field>
        </div>
      ) : null}
    </div>
  );
}
