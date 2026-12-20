"use client";

/**
 * "What it's like here": up to three practices from the shared list, each true now or intended, with the last time it
 * happened, and one line on what isn't for everyone. Students read it when this startup asks to meet them.
 */
import { useState } from "react";
import { updateWorkStyleAction } from "@/app/actions";
import { EXAMPLE_MAX, NOT_FOR_MAX, NOT_FOR_OPTIONS, PRACTICE_MAX, PRACTICE_SHORT, TOPICS, topicOf } from "@/core/practices";
import type { Practice, WorkStyle } from "@/core/types";
import { Button, Field, TextArea, cx, inputClass } from "../ui";
import { Drawer, ErrorNote, useAct } from "../ui-client";
import { Panel } from "../kit/tool";
import { PracticeList } from "../practice-list";
import { SelectOrOther } from "../select-or-other";

export function WorkStylePanel({ startupId, saved, canEdit }: { startupId: string; saved: WorkStyle | null; canEdit: boolean }) {
  const [editing, setEditing] = useState(false);
  return (
    <Panel
      i={3}
      title="What it's like here"
      hint="Students see this when you request an intro."
      aside={canEdit ? <Button size="sm" variant="secondary" aria-haspopup="dialog" onClick={() => setEditing(true)}>{saved ? "Edit" : "Add"}</Button> : undefined}
    >
      {saved ? (
        <>
          <PracticeList practices={saved.practices} />
          {saved.notFor ? (
            <div className={saved.practices.length ? "mt-4 border-t border-hairline pt-3" : undefined}>
              <p className="text-label text-ink-3">What isn&apos;t for everyone</p>
              <p className="mt-1 text-small text-ink">{saved.notFor}</p>
            </div>
          ) : null}
        </>
      ) : (
        <p className="text-small text-ink-2">You haven&apos;t added this yet. It takes about a minute.</p>
      )}
      <Drawer open={editing} onClose={() => setEditing(false)} title="What it's like here">
        {editing ? <WorkStyleForm startupId={startupId} saved={saved} onDone={() => setEditing(false)} /> : null}
      </Drawer>
    </Panel>
  );
}

function WorkStyleForm({ startupId, saved, onDone }: { startupId: string; saved: WorkStyle | null; onDone: () => void }) {
  const [act, busy, error] = useAct();
  const [picks, setPicks] = useState<WorkStyle["practices"]>(saved?.practices ?? []);
  const [notFor, setNotFor] = useState(saved?.notFor ?? "");
  const full = picks.length >= PRACTICE_MAX;
  const change = (id: Practice, patch: Partial<WorkStyle["practices"][number]>) => setPicks((all) => all.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  /** Sets a topic's answer, or clears it. */
  const answer = (topic: (typeof TOPICS)[number], id: Practice | "") =>
    setPicks((all) => {
      const rest = all.filter((p) => topicOf(p.id) !== topic);
      return id ? [...rest, { id, status: "now", example: "" }] : rest;
    });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        act(() => updateWorkStyleAction(startupId, { practices: picks, notFor }), onDone);
      }}
    >
      <fieldset disabled={busy} className="min-w-0 space-y-6">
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
                            className={cx("h-8 rounded-full border px-3.5 text-small font-medium transition-colors disabled:opacity-40", pick?.id === id ? "border-ink bg-ink text-on-ink" : "border-line bg-raised text-ink hover:border-ink-3")}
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
          <label htmlFor="not-for" className="text-small font-medium text-ink">What isn&apos;t for everyone?</label>
          <div className="mt-1.5">
            <SelectOrOther id="not-for" options={NOT_FOR_OPTIONS} empty="Choose one" value={notFor} onChange={setNotFor} maxLength={NOT_FOR_MAX} placeholder="Describe the work, not who should apply." />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm" variant="primary">{busy ? "Saving" : "Save"}</Button>
          <Button size="sm" variant="quiet" onClick={onDone}>Cancel</Button>
        </div>
      </fieldset>
      <div aria-live="polite"><ErrorNote>{error}</ErrorNote></div>
    </form>
  );
}

/** Under a picked answer: whether it's only intended, and a follow-up question that opens a box when it's pressed. */
function PickDetails({ pick, onChange }: { pick: WorkStyle["practices"][number]; onChange: (patch: Partial<WorkStyle["practices"][number]>) => void }) {
  const [open, setOpen] = useState(!!pick.example);
  const now = pick.status === "now";
  return (
    <div className="mt-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-label text-ink-2">
        <label className="inline-flex items-center gap-1.5">
          <input type="checkbox" checked={!now} onChange={(event) => onChange({ status: event.target.checked ? "intended" : "now" })} />
          Intended
        </label>
        {now && !open ? (
          <button type="button" className="text-left underline decoration-line underline-offset-2 hover:text-ink" onClick={() => setOpen(true)}>
            {topicOf(pick.id).ask}
          </button>
        ) : null}
      </div>
      {now && open ? (
        <div className="mt-2">
          <Field label={topicOf(pick.id).ask}>
            <TextArea value={pick.example} maxLength={EXAMPLE_MAX} onChange={(event) => onChange({ example: event.target.value })} />
          </Field>
        </div>
      ) : null}
    </div>
  );
}
