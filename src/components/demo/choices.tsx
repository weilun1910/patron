"use client";

import { ACTIVITIES, ACTIVITY_LABEL, ACTIVITY_MAX } from "@/core/activities";
import { PRACTICE_MAX, practiceLabel } from "@/core/practices";
import type { Activity } from "@/core/types";
import { IconCheck, IconArrowUpRight } from "../icons";
import { Arrive, Raised } from "../kit";
import { Head, PanelHead } from "../kit/tool";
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
      <legend className="text-small font-semibold text-ink">
        {founder ? "What will the hire spend most of their time on?" : "What do you want to do more of?"}
        <span className="ml-2 inline-block text-label font-normal text-ink-3">Pick up to three</span>
      </legend>
      <div className="mt-1 grid grid-cols-2 gap-x-3 sm:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))]">
        {ACTIVITIES.map((id) => {
          const on = value.includes(id);
          return (
            <button
              key={id}
              type="button"
              aria-pressed={on}
              disabled={!on && value.length >= ACTIVITY_MAX}
              onClick={() => onChange(on ? value.filter((a) => a !== id) : [...value, id])}
              className={cx("group flex min-h-11 min-w-0 items-center gap-2 rounded-sm py-1 text-left text-small disabled:opacity-50",
                on ? "font-medium text-ink" : "text-ink-2 hover:text-ink")}
            >
              <span aria-hidden className={cx("grid size-4 shrink-0 place-items-center rounded-[4px] border",
                on ? "border-ember bg-ember text-white" : "border-ink-4 group-enabled:group-hover:border-ember")}>
                {on && <IconCheck className="size-3" strokeWidth={2.5} />}
              </span>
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
        <p className="mb-2 text-small font-semibold text-ink">Open to</p>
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
                  className="mb-2 inline-flex min-h-11 items-center gap-2 rounded-control border border-line px-3 py-2 text-left text-small font-medium hover:border-ink"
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
      <Head
        title="Sample setup"
        line="You can change Maya’s choices. Her sample work stays in this browser."
        aside={<LinkButton className="min-h-11" variant="primary" href={demoHref("student", "work", "maya")}>View sample profile <IconArrowUpRight className="size-4" /></LinkButton>}
      />
      <Arrive i={1}>
        <Raised className="grid gap-5 p-4 sm:p-6 lg:grid-cols-2 lg:gap-8">
          <section className="min-w-0">
            <PanelHead title="Which sources can Patron read?" hint="Turn off a source to leave its quotes out of Maya’s profile." />
            <ul className="mt-3 divide-y divide-hairline">
              {SOURCES.map((source, index) => (
                <li key={source.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="break-words text-body font-medium text-ink">{source.label}</p>
                    <p className="text-label text-ink-3">{["Project README", "Project write-up and seminar study", "Experience and coursework", "In Maya’s words"][index]}</p>
                  </div>
                  <Toggle label={`Allow Patron to read ${source.label}`} on={!state.off.maya.includes(source.id)} onChange={(on) => act((s) => toggleSource(s, "maya", source.id, on))} />
                </li>
              ))}
            </ul>
          </section>
          <section className="min-w-0 border-t border-hairline pt-5 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
            <PanelHead title="What do you want next?" />
            <div className="mt-4">
              <StudentChoices state={state} act={act} person="maya" />
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-small">
              <span className="lg:hidden"><TextLink href={demoHref("student", "work", "maya")}>Continue to profile</TextLink></span>
              <TextLink href={demoHref("student", "preferences", "maya")}>Add private preferences</TextLink>
            </div>
          </section>
        </Raised>
      </Arrive>
    </>
  );
}
