"use client";

import { ACTIVITIES, ACTIVITY_LABEL, ACTIVITY_MAX } from "@/core/activities";
import { PRACTICE_MAX, practiceLabel } from "@/core/practices";
import type { Activity } from "@/core/types";
import { IconCheck, IconPlus, IconArrowUpRight } from "../icons";
import { Head, Panel } from "../kit/tool";
import { PracticeAdd } from "../practice-add";
import { LinkButton, cx } from "../ui";
import { Segmented, Toggle } from "../ui-client";
import { SOURCES } from "../home/sample";
import { demoHref } from "./links";
import { TextLink, type Act } from "./parts";
import { OPEN_TO, setOpenTo, toggleSource, updateFit, type DemoState } from "./state";
import type { DemoPerson } from "./graph";

type Props = { state: DemoState; act: Act };

export function WorkChoices({ value, onChange, founder = false }: { value: Activity[]; onChange: (value: Activity[]) => void; founder?: boolean }) {
  return (
    <fieldset className="min-w-0">
      <legend className="text-small font-medium text-ink">
        {founder ? "What will the hire spend most of their time on?" : "What do you want to do more of?"}
        <span className="ml-2 text-label font-normal text-ink-3">Pick up to three</span>
      </legend>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {ACTIVITIES.map((id) => {
          const on = value.includes(id);
          return (
            <button
              key={id}
              type="button"
              aria-pressed={on}
              disabled={!on && value.length >= ACTIVITY_MAX}
              onClick={() => onChange(on ? value.filter((a) => a !== id) : [...value, id])}
              className={cx("inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-small font-medium transition-colors disabled:opacity-50",
                on ? "border-ink bg-raised text-ink" : "border-line text-ink-3 hover:border-ink-3 hover:text-ink-2")}
            >
              {on ? <IconCheck className="size-3.5" strokeWidth={2} /> : <IconPlus className="size-3.5" />}
              {ACTIVITY_LABEL[id]}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-label text-ink-3">
        {founder ? "Shared interests help order people who already meet the requirements." : "A startup can only see the kinds of work you picked that overlap with its role."}
      </p>
    </fieldset>
  );
}

export function StudentChoices({ state, act, person }: Props & { person: DemoPerson }) {
  return (
    <div className="space-y-5">
      <div>
        <p className="mb-2 text-small font-medium text-ink">Open to</p>
        <Segmented label="Open to" value={state.openTo[person]} onChange={(value) => act((s) => setOpenTo(s, person, value))} options={OPEN_TO.map((value) => ({ value, label: value }))} />
      </div>
      {person === "maya" && <WorkChoices value={state.fit.activities} onChange={(activities) => act((s) => updateFit(s, { activities }))} />}
    </div>
  );
}

export function PrivateChoices({ state, act }: Props) {
  return (
    <div className="mt-5 grid gap-5 border-t border-hairline pt-5 sm:grid-cols-2">
      {(["priorities", "dealbreakers"] as const).map((key) => {
        const picked = state.fit[key];
        const title = key === "priorities" ? "Your priorities" : "Dealbreakers";
        return (
          <div key={key} className="min-w-0">
            <p className="text-small font-medium text-ink">{title}</p>
            <p className="mb-2 mt-1 text-label text-ink-3">
              {key === "priorities" ? "Only you see these. Compare them with what a startup says when it asks to meet you." : "Only you see these. We’ll leave you out of searches by startups that say they do any of these now."}
            </p>
            <div className="flex flex-wrap gap-2">
              {picked.map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-label={`Remove ${practiceLabel(id)}`}
                  onClick={() => act((s) => updateFit(s, { [key]: s.fit[key].filter((p) => p !== id) }))}
                  className="mb-2 inline-flex items-center gap-2 rounded-control border border-line px-3 py-2 text-left text-small font-medium hover:border-ink"
                >
                  {practiceLabel(id)} <span aria-hidden>×</span>
                </button>
              ))}
            </div>
            <PracticeAdd label={title} full={picked.length >= PRACTICE_MAX} hide={(p) => state.fit.priorities.includes(p) || state.fit.dealbreakers.includes(p)}
              onAdd={(p) => act((s) => updateFit(s, { [key]: [...s.fit[key], p] }))} />
          </div>
        );
      })}
    </div>
  );
}

/** Everything on this short form is editable sample data. No file input or external read. */
export function StudentSetup({ state, act }: Props) {
  return (
    <>
      <Head title="Sample setup" line="Keep Maya’s choices or change a few. Her sample work stays in this browser."
        aside={<LinkButton variant="primary" href={demoHref("student", "work", "maya")}>View sample profile <IconArrowUpRight className="size-4" /></LinkButton>} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Which sources can Patron read?" hint="Maya’s sample files are ready. Turn one off to leave its quotes out of her profile.">
          <ul className="divide-y divide-hairline">
            {SOURCES.map((source, index) => (
              <li key={source.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="break-words text-small font-medium text-ink">{source.label}</p>
                  <p className="text-label text-ink-3">{["Project README", "Project write-up and seminar study", "Experience and coursework", "In Maya’s words"][index]}</p>
                </div>
                <Toggle label={`Allow Patron to read ${source.label}`} on={!state.off.maya.includes(source.id)} onChange={(on) => act((s) => toggleSource(s, "maya", source.id, on))} />
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="What do you want next?" i={1}>
          <StudentChoices state={state} act={act} person="maya" />
          <div className="mt-auto flex flex-wrap items-center gap-3 pt-5">
            <div className="lg:hidden"><LinkButton variant="secondary" href={demoHref("student", "work", "maya")}>Continue to profile</LinkButton></div>
            <TextLink href={demoHref("student", "preferences", "maya")}>Add private preferences</TextLink>
          </div>
        </Panel>
      </div>
    </>
  );
}
