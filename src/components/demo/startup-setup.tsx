"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { STARTUP, WEIGHT_WORD } from "../home/sample";
import { Head, Panel } from "../kit/tool";
import { useReduce } from "../live/use-reduce";
import { Button, LEVEL_WORD, LevelBar, Pill, SampleTag } from "../ui";
import { founderCard } from "./anonymous";
import { LeftOut, RequirementList, RoleKind, SamplePosting } from "./founder";
import type { DemoPerson } from "./graph";
import { demoHref } from "./links";
import { TextLink, type Act, type DemoSearch } from "./parts";
import { SAMPLE_ROLE_ID, roleOf, type DemoState, type PostedRole } from "./state";

type Props = { state: DemoState; person: DemoPerson; act: Act; search: DemoSearch };

type Draft = Partial<Pick<PostedRole, "roleType" | "edits">>;

function applyDraft(state: DemoState, draft: Draft): DemoState {
  if (!Object.keys(draft).length) return state;
  return { ...state, roles: state.roles.map((r) => r.id === SAMPLE_ROLE_ID ? { ...r, ...draft } : r) };
}

/** Stage the same edits as the shortlist, without changing the shortcut or creating a second role. */
export function StartupSetup({ state, person, act, search }: Props) {
  const [step, setStep] = useState<"posting" | "review" | "search">("posting");
  const [draft, setDraft] = useState<Draft>({});
  const pending = applyDraft(state, draft);
  const role = roleOf(pending, SAMPLE_ROLE_ID)!;
  const stage: Act = (change) => {
    const next = change(pending);
    const edited = roleOf(next, SAMPLE_ROLE_ID)!;
    setDraft({
      ...draft,
      ...(edited.roleType !== role.roleType && { roleType: edited.roleType }),
      ...(edited.edits !== role.edits && { edits: edited.edits }),
    });
    return next;
  };
  const href = demoHref("startup", "role", person) + "#shortlist";
  const router = useRouter();
  const reduce = useReduce();

  const title = useRef<HTMLSpanElement>(null);
  const previous = useRef(step);
  useEffect(() => {
    if (step !== previous.current) {
      title.current?.focus({ preventScroll: true });
      title.current?.scrollIntoView?.({ block: "start" });
      previous.current = step;
    }
  }, [step]);
  const heading = (
    <span ref={title} tabIndex={-1} className="inline-block scroll-mt-24">
      {step === "posting" ? "Set up your search" : step === "review" ? "Check the requirements" : "Matching the work"}
    </span>
  );

  function findPeople() {
    act((current) => applyDraft(current, draft));
    if (reduce) router.push(href);
    else setStep("search");
  }

  if (step === "search") return <SearchReplay heading={heading} search={search} href={href} />;

  if (step === "review") {
    return (
      <>
        <Head
          title={heading}
          tag={<SampleTag />}
          aside={
            <div className="flex items-center gap-2">
              <Button className="max-sm:min-h-11" variant="quiet" onClick={() => setStep("posting")}>Back</Button>
              <Button className="max-sm:min-h-11" variant="primary" onClick={findPeople}>Find people</Button>
            </div>
          }
        />
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
          <Panel title={role.title} hint="Students need at least Solid on every must have. Your changes apply when you click Find people.">
            <RequirementList role={role} act={stage} showSource />
            <div className="mt-4 border-t border-hairline pt-4">
              <Button className="max-sm:min-h-11" variant="primary" onClick={findPeople}>Find people</Button>
            </div>
          </Panel>
          <Panel title="Left out of matching" className="order-first lg:order-none">
            <LeftOut />
          </Panel>
        </div>
      </>
    );
  }

  return (
    <>
      <Head title={heading} tag={<SampleTag />} aside={<Button className="max-sm:min-h-11" variant="primary" onClick={() => setStep("review")}>Read the posting</Button>} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start">
        <Panel title="Your startup" hint="You’re hiring for a fictional healthcare software company.">
          <p className="font-semibold text-ink">{STARTUP.name}</p>
          <p className="mt-1 text-small text-ink-2">{STARTUP.oneLiner}</p>
          <p className="mt-1 text-small text-ink-3">{STARTUP.stage}, {STARTUP.people}</p>
          <div className="mt-4 border-t border-hairline pt-4">
            <RoleKind role={role} act={stage} />
            <p className="mt-4 text-small"><TextLink href={href}>Open sample shortlist</TextLink></p>
          </div>
        </Panel>
        <Panel i={1} title="The job post">
          <SamplePosting />
          <p className="mt-4 border-t border-hairline pt-3 text-small text-ink-3">
            This demo uses a saved reading of the post. You can also <TextLink href={demoHref("startup", "post", person)}>write your own post</TextLink> and set its requirements yourself.
          </p>
          <div className="mt-4 lg:hidden">
            <Button className="max-sm:min-h-11" variant="primary" onClick={() => setStep("review")}>Read the posting</Button>
          </div>
        </Panel>
      </div>
    </>
  );
}

/** Compare the actual shortlist one requirement at a time, even if an earlier intro has opened a full card. */
function SearchReplay({ heading, search, href }: { heading: React.ReactNode; search: DemoSearch; href: string }) {
  const [step, setStep] = useState(0);
  const [skip, setSkip] = useState(false);
  const [paused, setPaused] = useState(false);
  const router = useRouter();
  const reduce = useReduce();
  const { shortlist, requirements, shortfall } = search;
  const last = !shortlist.length || step >= requirements.length - 1;
  const requirement = requirements[step];

  useEffect(() => {
    if (reduce || skip) {
      router.push(href);
      return;
    }
    if (paused) return;
    const timer = window.setTimeout(() => {
      if (last) router.push(href);
      else setStep(step + 1);
    }, 3200);
    return () => window.clearTimeout(timer);
  }, [step, last, router, href, reduce, skip, paused]);

  return (
    <>
      <Head
        title={heading}
        tag={<SampleTag />}
        aside={
          <div className="flex items-center gap-2">
            <Button className="max-sm:min-h-11" variant="quiet" onClick={() => setPaused(!paused)}>{paused ? "Resume" : "Pause"}</Button>
            <Button className="max-sm:min-h-11" onClick={() => setSkip(true)}>Skip to shortlist</Button>
          </div>
        }
      />
      <div role="status" aria-atomic="true">
        {shortlist.length ? (
          <Panel key={requirement.id} title={requirement.text} hint={`Requirement ${step + 1} of ${requirements.length}`}>
            <div className="flex flex-wrap gap-2">
              <Pill>{requirement.kind === "must" ? "Must have" : "Nice to have"}</Pill>
              <Pill>{WEIGHT_WORD[requirement.weight]}</Pill>
            </div>
            <ul className="mt-4 divide-y divide-hairline border-t border-hairline">
              {shortlist.map(founderCard).map((card) => {
                const result = card.levels.find((level) => level.requirementId === requirement.id);
                return result && (
                  <li key={card.id} className="grid gap-1 py-3 sm:grid-cols-[9rem_10rem_minmax(0,1fr)]">
                    <span className="font-medium text-ink">{card.alias}</span>
                    <span className="flex items-center gap-2 text-small text-ink"><LevelBar level={result.level} />{LEVEL_WORD[result.level]}</span>
                    <p className="text-small text-ink-2">{result.note}</p>
                  </li>
                );
              })}
            </ul>
          </Panel>
        ) : (
          <Panel title="No matches">
            <p className="text-small text-ink-2">{shortfall}</p>
          </Panel>
        )}
      </div>
    </>
  );
}
