"use client";

import { useRef, useState } from "react";
import { ACTIVITIES, ACTIVITY_LABEL, ACTIVITY_MAX } from "@/core/activities";
import { PRACTICE_MAX, practiceLabel } from "@/core/practices";
import type { Activity } from "@/core/types";
import { IconCheck, IconArrowUpRight } from "../icons";
import { Arrive, Raised } from "../kit";
import { Head, PanelHead } from "../kit/tool";
import { PracticeAdd } from "../practice-add";
import { Button, Field, Pill, TextArea, TextInput, cx } from "../ui";
import { Segmented, Toggle } from "../ui-client";
import { STUDENT } from "../home/sample";
import { demoHref } from "./links";
import { TextLink, type Act } from "./parts";
import { OPEN_TO, setOpenTo, setPublished, updateFit, type DemoState, type OpenTo } from "./state";
import type { DemoPerson } from "./graph";
import { StudentBuild } from "./student-build";
import { MAYA_ITEMS, applyMayaDraft, type MayaDraft } from "./student-rehearsal";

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
  return <ChoiceFields state={state} person={person}
    onRole={(value) => act((s) => setOpenTo(s, person, value))}
    onActivities={(activities) => act((s) => updateFit(s, { activities }))} />;
}

function ChoiceFields({ state, person, onRole, onActivities }: {
  state: DemoState; person: DemoPerson; onRole: (value: OpenTo) => void; onActivities: (value: Activity[]) => void;
}) {
  return (
    <div className="space-y-5">
      <div>
        <p className="mb-2 text-small font-semibold text-ink">Open to</p>
        <Segmented label="Open to" value={state.openTo[person]} onChange={onRole} options={OPEN_TO.map((value) => ({ value, label: value }))} />
      </div>
      {person === "maya" && <WorkChoices value={state.fit.activities} onChange={onActivities} />}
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

/** Setup is a private rehearsal until Publish. Leaving the tab discards the draft. */
export function StudentSetup({ state, act }: Props) {
  const [draft, setDraft] = useState<MayaDraft>({ sources: {}, work: {} });
  const [step, setStep] = useState<"details" | "build" | number>("details");
  const top = useRef<HTMLDivElement>(null);
  const preview = applyMayaDraft(state, draft);
  const total = MAYA_ITEMS.length;
  const next = typeof step === "number" ? MAYA_ITEMS[step] : undefined;
  const added = MAYA_ITEMS.slice(0, typeof step === "number" ? step : 0);
  const permissions = [...new Set(added.map((item) => item.source))];
  const allowed = MAYA_ITEMS.filter(({ source }) => !preview.off.maya.includes(source.id));
  const go = (to: typeof step) => {
    setStep(to);
    if (top.current && top.current.getBoundingClientRect().top < 0) top.current.scrollIntoView({ block: "start" });
    top.current?.focus({ preventScroll: true });
  };
  const changeSource = (id: string, on: boolean) => setDraft((d) => ({ ...d, sources: { ...d.sources, [id]: on } }));
  return (
    <div ref={top} tabIndex={-1} className="scroll-mt-20 outline-none">
      {step === "build" ? (
        <StudentBuild
          state={preview}
          back={() => go(total)}
          changeSource={changeSource}
          changeWork={(id, on) => setDraft((d) => ({ ...d, work: { ...d.work, [id]: on } }))}
          publish={() => act((saved) => setPublished(applyMayaDraft(saved, draft), "maya", true))}
        />
      ) : (
        <>
          <Head title={step === "details" ? "Create your profile" : "Link your work"} tag={<Pill>Sample setup</Pill>}
            line="Try this as Maya. If you leave setup before you publish, you’ll lose your private draft."
            aside={<TextLink href={demoHref("student", "work", "maya")}>View sample profile <IconArrowUpRight className="inline size-4" /></TextLink>}
          />
          <Arrive i={1}>
            <Raised className="grid gap-5 p-4 sm:p-6 lg:grid-cols-2 lg:gap-8">
              {step === "details" ? (
                <>
                  <section className="min-w-0">
                    <PanelHead title="Your details" hint="Startups only see your name and email after you approve an intro." />
                    <div className="my-4 grid gap-3 min-[360px]:grid-cols-[6rem_minmax(0,1fr)] sm:grid-cols-2">
                      <Field label="Full name" className="min-[360px]:col-span-2"><TextInput readOnly value={STUDENT.name} /></Field>
                      <Field label="Yale email" className="min-[360px]:col-span-2"><TextInput type="email" readOnly value={STUDENT.email} /></Field>
                      <Field label="Class year"><TextInput readOnly value={STUDENT.classYear} /></Field>
                      <Field label="Major"><TextInput readOnly value={STUDENT.major} /></Field>
                    </div>
                    <Button variant="primary" className="min-h-11" onClick={() => go(0)}>Continue to linking your work</Button>
                  </section>
                  <section className="min-w-0 border-t border-hairline pt-5 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
                    <PanelHead title="What do you want next?" />
                    <div className="my-4">
                      <ChoiceFields state={preview} person="maya"
                        onRole={(openTo) => setDraft({ ...draft, openTo })}
                        onActivities={(activities) => setDraft({ ...draft, activities })} />
                    </div>
                    <TextLink href={demoHref("student", "preferences", "maya")}>Edit private preferences on the saved profile</TextLink>
                  </section>
                </>
              ) : (
                <>
                  <section className="min-w-0">
                    <div aria-live="polite">
                      {next ? (
                        <>
                          <p className="mb-1 text-small text-ink-3">Source {step + 1} of {total}</p>
                          <PanelHead title={next.label} />
                          <Field label={next.kind} className="mt-4">
                            {next.source.kind === "text" ? <TextArea readOnly rows={4} value={next.value} /> : <TextInput readOnly value={next.value} />}
                          </Field>
                          {preview.off.maya.includes(next.source.id) && <p className="mt-2 text-small text-ink-2">You turned this source off. You can turn it back on before Patron reads your work.</p>}
                        </>
                      ) : (
                        <PanelHead title="What can Patron read?" hint={allowed.length
                          ? "Patron will build your profile from the items you leave on. You can check each quote before you publish."
                          : "Turn on at least one source to build your profile."} />
                      )}
                    </div>
                    <div className="mt-5 flex flex-wrap items-center gap-2">
                      <Button onClick={() => go(step === 0 ? "details" : step - 1)} className="min-h-11">Back</Button>
                      {next ? (
                        <Button variant="primary" onClick={() => go(step + 1)} className="min-h-11">Add</Button>
                      ) : (
                        <Button variant="primary" disabled={!allowed.length} onClick={() => go("build")} className="min-h-11">Read my work</Button>
                      )}
                    </div>
                  </section>
                  <section className="min-w-0 border-t border-hairline pt-5 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
                    <PanelHead title={`${step} ${step === 1 ? "item" : "items"} added`} hint={
                      !step ? "Add your first item to choose what Patron can read."
                        : added.length > permissions.length ? `You have ${permissions.length} switches because the write-up and study share a switch for Maya’s site.`
                        : "Turn off anything you want Patron to skip."
                    } />
                    {step > 0 && (
                      <ul aria-label="Source permissions" className="mt-3 divide-y divide-hairline">
                        {permissions.map((source) => {
                          const items = added.filter((item) => item.source === source);
                          const label = items.map((item) => item.label).join(" and ");
                          return (
                            <li key={source.id} className="flex items-center justify-between gap-3 py-2.5">
                              <div className="min-w-0">
                                {items.map((item) => <p key={item.id} className="break-words text-body font-medium text-ink">{item.label}</p>)}
                                <p className="text-label text-ink-3">{source.kind === "url" ? source.label : items[0].kind}</p>
                              </div>
                              <Toggle label={`Allow Patron to read ${label}`} on={!preview.off.maya.includes(source.id)} onChange={(on) => changeSource(source.id, on)} />
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>
                </>
              )}
            </Raised>
          </Arrive>
        </>
      )}
    </div>
  );
}
