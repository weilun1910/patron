"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { STARTUP } from "../home/sample";
import { Head, Panel } from "../kit/tool";
import { useReduce } from "../live/use-reduce";
import { RunPlayer } from "../live/run-player";
import { SearchGraph } from "../live/search-graph";
import { paceSearchGraph, searchGraphStage } from "../live/search-graph-layout";
import { Button, SampleTag } from "../ui";
import { demoSearchRecording } from "./search-replay";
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
    if (step === previous.current) return;
    previous.current = step;
    const heading = title.current;
    heading?.focus({ preventScroll: true });
    // The replay sizes itself after the first layout. Keep the tabs fully visible if the step fits.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        const main = heading?.closest("main");
        if (main && main.getBoundingClientRect().bottom + window.scrollY <= window.innerHeight) {
          window.scrollTo({ top: 0, behavior: "instant" });
        } else {
          heading?.scrollIntoView?.({ block: "start", behavior: "instant" });
        }
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [step]);
  const heading = (
    <span ref={title} tabIndex={-1} className="inline-block scroll-mt-20">
      {step === "posting" ? "Set up your search" : step === "review" ? "Check the requirements" : "Matching the work"}
    </span>
  );

  function findPeople() {
    act((current) => applyDraft(current, draft));
    if (reduce) router.push(href);
    else setStep("search");
  }

  if (step === "search") return <SearchReplay heading={heading} role={role} search={search} href={href} />;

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

/** Play the same graph as the presentation, using this search instead of the saved example. */
function SearchReplay({ heading, role, search, href }: { heading: React.ReactNode; role: PostedRole; search: DemoSearch; href: string }) {
  const router = useRouter();
  const reduce = useReduce();
  const recording = useMemo(() => demoSearchRecording(role, search), [role, search]);
  const stage = useMemo(() => searchGraphStage(recording), [recording]);
  const leaving = useRef(false);
  const finish = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    router.push(href);
  }, [router, href]);

  useEffect(() => {
    if (reduce) finish();
  }, [reduce, finish]);

  return (
    <>
      <Head title={heading} tag={<SampleTag />} aside={<Button className="max-sm:min-h-11" onClick={finish}>Skip to shortlist</Button>} />
      <div className="night min-w-0 rounded-card bg-night p-4 sm:p-6">
        <RunPlayer recording={recording} compact eager hideNames searchView={SearchGraph} searchStage={stage} searchPace={paceSearchGraph} onFinish={finish} />
        {!search.shortlist.length && <p role="status" className="mt-3 text-small text-ink-2">{search.shortfall}</p>}
      </div>
    </>
  );
}
