"use client";

/**
 * The demo's startup setup. It asks what a founder is asked when they join, with the signed-in app's own fields: who
 * the startup is, what working there is like, then the job post and its requirements. The first two save as the
 * visitor answers, so leaving halfway keeps them and they show up wherever a student reads about the startup. The
 * role's changes wait for Find people.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { companyCard } from "@/core/company-card";
import { BLANK_STARTUP, checkStartup, type StartupForm, type StartupProblems } from "@/core/startup-form";
import { PRACTICE_MAX } from "@/core/practices";
import type { WorkStyle } from "@/core/types";
import { StartupLogo } from "../faces";
import { Head, Panel } from "../kit/tool";
import { useReduce } from "../live/use-reduce";
import { RunPlayer } from "../live/run-player";
import { SearchGraph } from "../live/search-graph";
import { paceSearchGraph, searchGraphStage } from "../live/search-graph-layout";
import { PracticeList } from "../practice-list";
import { StartupFields } from "../startup/startup-fields";
import { WorkStyleFields } from "../startup/work-style-fields";
import { Button, SampleTag, cx, plural, stageWord } from "../ui";
import { WorkChoices } from "./choices";
import { NO_STYLE, SAMPLE_COMPANY, formOf, sameStyle, siteName, withinLimits } from "./company";
import { demoSearchRecording } from "./search-replay";
import { LeftOut, RequirementList, RoleKind, SamplePosting } from "./founder";
import type { DemoPerson } from "./graph";
import { demoHref } from "./links";
import { TextLink, type Act, type DemoSearch } from "./parts";
import { SAMPLE_ROLE_ID, roleOf, setCompany, setRoleWork, type DemoState, type PostedRole } from "./state";

type Props = { state: DemoState; person: DemoPerson; act: Act; search: DemoSearch };

type Draft = Partial<Pick<PostedRole, "roleType" | "edits" | "activities">>;

const STEPS = [
  { id: "startup", label: "Your startup", short: "Startup", title: "Tell students who you are" },
  { id: "style", label: "What it’s like here", short: "Team", title: "What it’s like here" },
  { id: "posting", label: "The role", short: "Role", title: "Set up the role" },
  { id: "review", label: "Requirements", short: "Review", title: "Check the requirements" },
] as const;
type StepId = (typeof STEPS)[number]["id"];

function applyDraft(state: DemoState, draft: Draft): DemoState {
  if (!Object.keys(draft).length) return state;
  return { ...state, roles: state.roles.map((r) => r.id === SAMPLE_ROLE_ID ? { ...r, ...draft } : r) };
}

/** Stage the same edits as the shortlist, without changing the shortcut or creating a second role. */
export function StartupSetup({ state, person, act, search }: Props) {
  const [step, setStep] = useState<StepId | "search">("startup");
  const [draft, setDraft] = useState<Draft>({});
  // Only what the visitor has changed, over whatever is saved. The first paint comes before the browser's saved copy.
  const [typed, setTyped] = useState<Partial<StartupForm>>({});
  const [styled, setStyled] = useState<WorkStyle | null>(null);
  const [problems, setProblems] = useState<StartupProblems>({});
  // Swapping every answer at once starts the fields over, so none keeps an open box from the answer before.
  const [fill, setFill] = useState(0);
  const form = { ...formOf(state.company), ...typed };
  const style = styled ?? state.company.workStyle;
  const pending = applyDraft(state, draft);
  const role = roleOf(pending, SAMPLE_ROLE_ID)!;
  const stage: Act = (change) => {
    const next = change(pending);
    const edited = roleOf(next, SAMPLE_ROLE_ID)!;
    setDraft({
      ...draft,
      ...(edited.roleType !== role.roleType && { roleType: edited.roleType }),
      ...(edited.edits !== role.edits && { edits: edited.edits }),
      ...(edited.activities !== role.activities && { activities: edited.activities }),
    });
    return next;
  };
  const href = demoHref("startup", "role", person) + "#shortlist";
  const router = useRouter();
  const reduce = useReduce();

  const fields = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (Object.keys(problems).length) fields.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid]')?.focus();
  }, [problems]);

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
      {STEPS.find(({ id }) => id === step)?.title ?? "Matching the work"}
    </span>
  );

  /**
   * Saves the details once they all pass. It writes only what was changed here, so another tab's answers stay, and so do
   * the saved ones if the visitor moves on before the browser's copy has loaded.
   */
  function save(change: Partial<StartupForm> = {}): boolean {
    const changed = { ...typed, ...change };
    const { details } = checkStartup({ ...form, ...change });
    if (!details) return false;
    const patch = Object.fromEntries(Object.entries(details).filter(([key]) => key in changed));
    if (styled || Object.keys(patch).length) act((current) => setCompany(current, { ...patch, ...(styled && { workStyle: styled }) }));
    setTyped({});
    setStyled(null);
    setProblems({});
    return true;
  }
  function go(to: StepId) {
    // Only the first step can hold something that doesn't pass yet. The second saves every answer as it's given.
    if (step === "startup" && !save()) return setProblems(checkStartup(form).problems);
    setStyled(null);
    setStep(to);
  }
  function answer(workStyle: WorkStyle) {
    setStyled(workStyle);
    act((current) => setCompany(current, { workStyle }));
  }
  /** A blank form waits until it's filled in. The sample is complete, so it's saved at once. */
  function startOver(blank: boolean) {
    if (!blank) act((current) => setCompany(current, SAMPLE_COMPANY));
    setTyped(blank ? BLANK_STARTUP : {});
    setStyled(blank ? NO_STYLE : null);
    setProblems({});
    setFill((n) => n + 1);
  }

  const steps = <Steps at={step} go={go} />;

  if (step === "startup") {
    const sample = JSON.stringify(form) === JSON.stringify(formOf(SAMPLE_COMPANY));
    return (
      <>
        <Head title={heading} tag={<SampleTag />} line="Students see this when you ask to meet them, before they decide whether to say yes." aside={<TextLink href={href}>Skip to the sample shortlist</TextLink>} />
        {steps}
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
          <Panel
            title="Your startup"
            hint={sample ? "We filled this in for a made-up clinic software company that’s also called Patron. Change any of it, or press Use my startup to start blank." : "Your answers stay in this browser."}
            aside={sample
              ? <Button size="sm" className="max-sm:min-h-11" onClick={() => startOver(true)}>Use my startup</Button>
              : <Button size="sm" className="max-sm:min-h-11" onClick={() => startOver(false)}>Use the sample</Button>}
          >
            <form ref={fields} noValidate onBlur={() => { save(); }} onSubmit={(event) => { event.preventDefault(); go("style"); }}>
              <StartupFields key={fill} autoFocus={fill > 0 && !sample} value={form} problems={problems} onChange={(patch) => {
                setTyped((now) => ({ ...now, ...withinLimits(patch) }));
                // Safari doesn't focus a pressed button, so picking a stage can't wait for the form to lose focus.
                if (patch.stage) save(patch);
              }} />
              <div className="mt-5">
                <Button type="submit" className="min-h-11" variant="primary">Continue</Button>
              </div>
            </form>
          </Panel>
          <StudentsSee form={form} style={style} />
        </div>
      </>
    );
  }

  if (step === "style") {
    const empty = sameStyle(style, NO_STYLE);
    return (
      <>
        <Head title={heading} tag={<SampleTag />} />
        {steps}
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
          <Panel
            title="Your team"
            hint="Patron leaves you out when a student has ruled out something you do now."
            aside={empty
              ? <Button size="sm" className="max-sm:min-h-11" onClick={() => { answer(SAMPLE_COMPANY.workStyle); setFill((n) => n + 1); }}>Use the sample</Button>
              : <Button size="sm" className="max-sm:min-h-11" onClick={() => { answer(NO_STYLE); setFill((n) => n + 1); }}>Clear answers</Button>}
          >
            <form className="space-y-6" onSubmit={(event) => { event.preventDefault(); go("posting"); }}>
              <p role="status" className={style.practices.length === PRACTICE_MAX ? "text-small font-medium text-ink" : "sr-only"}>{style.practices.length === PRACTICE_MAX && "You’ve picked three. Clear one to answer a different question."}</p>
              <WorkStyleFields key={fill} value={style} onChange={answer} />
              <div className="flex flex-wrap gap-2">
                <Button className="min-h-11" onClick={() => go("startup")}>Back</Button>
                <Button type="submit" className="min-h-11" variant="primary">Continue</Button>
              </div>
            </form>
          </Panel>
          <StudentsSee form={form} style={style} practices />
        </div>
      </>
    );
  }

  function findPeople() {
    act((current) => applyDraft(current, draft));
    if (reduce) router.push(href);
    else setStep("search");
  }

  if (step === "search") return <SearchReplay heading={heading} startup={state.company.name} role={role} search={search} href={href} />;

  if (step === "review") {
    return (
      <>
        <Head
          title={heading}
          tag={<SampleTag />}
          aside={
            <div className="flex items-center gap-2">
              <Button className="max-sm:min-h-11" variant="quiet" onClick={() => go("posting")}>Back</Button>
              <Button className="max-sm:min-h-11" variant="primary" onClick={findPeople}>Find people</Button>
            </div>
          }
        />
        {steps}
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
      <Head title={heading} tag={<SampleTag />} aside={
        <div className="hidden items-center gap-2 lg:flex">
          <Button variant="quiet" onClick={() => go("style")}>Back</Button>
          <Button variant="primary" onClick={() => go("review")}>Read the posting</Button>
        </div>
      } />
      {steps}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start">
        <Panel title="The role">
          <RoleKind role={role} act={stage} />
          <div className="mt-4 border-t border-hairline pt-4">
            <WorkChoices founder value={role.activities} onChange={(activities) => stage((s) => setRoleWork(s, SAMPLE_ROLE_ID, activities))} />
          </div>
        </Panel>
        <Panel i={1} title="The job post" hint="When you join, you paste a link or the text of your own post.">
          <SamplePosting company={state.company} />
          <p className="mt-4 border-t border-hairline pt-3 text-small text-ink-3">
            The demo reads this same clinic post for every startup. You can also <TextLink href={demoHref("startup", "post", person)} onClick={() => act((s) => applyDraft(s, { ...(draft.roleType && { roleType: draft.roleType }), ...(draft.activities && { activities: draft.activities }) }))}>write your own post</TextLink> and set its requirements yourself.
          </p>
          <div className="mt-4 flex flex-wrap gap-2 lg:hidden">
            <Button className="min-h-11" onClick={() => go("style")}>Back</Button>
            <Button className="min-h-11" variant="primary" onClick={() => go("review")}>Read the posting</Button>
          </div>
        </Panel>
      </div>
    </>
  );
}

/** Where the visitor is, and a way to jump, since someone watching the demo may only want one part of it. */
function Steps({ at, go }: { at: StepId | "search"; go: (to: StepId) => void }) {
  const now = STEPS.findIndex(({ id }) => id === at);
  return (
    <nav aria-label="Setup steps" className="mb-4">
      <ol className="flex gap-1.5 sm:gap-3">
        {STEPS.map(({ id, label, short }, i) => (
          <li key={id} className="min-w-0 flex-1">
            <button
              type="button"
              aria-current={id === at ? "step" : undefined}
              onClick={() => id !== at && go(id)}
              className={cx("block min-h-11 w-full border-t-2 py-2.5 text-left text-label font-medium sm:text-small", i <= now ? "border-copper" : "border-ink-4 hover:border-ink-2", id === at ? "text-ink" : "text-ink-3 hover:text-ink")}
            >
              <span className="sm:hidden">{i + 1}. {short}</span>
              <span data-label className="max-sm:hidden">{i + 1}. {label}</span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** The startup as a student reads it on a request, updated as the visitor types. */
function StudentsSee({ form, style, practices }: { form: StartupForm; style: WorkStyle; practices?: boolean }) {
  const card = companyCard({ preferences: null, workStyle: style, roleActivities: undefined, industries: [] });
  const people = Number(form.headcount);
  const facts = [form.stage && stageWord(form.stage), people > 0 && plural(people, "person", "people"), form.industry.trim()].filter(Boolean).join(", ");
  const { details } = checkStartup(form);
  return (
    <Panel i={1} title="What students see" hint="This is how you look when you request an intro.">
      <div className="flex items-start gap-3">
        <StartupLogo name={form.name.trim() || "?"} size={40} />
        <div className="min-w-0">
          <p className="wrap-anywhere text-heading font-semibold leading-snug text-ink">{form.name.trim() || "Your company"}</p>
          {facts && <p className="mt-0.5 wrap-anywhere text-small text-ink-2">{facts}</p>}
        </div>
      </div>
      <p className="mt-3 wrap-anywhere text-body text-ink">{form.oneLiner.trim() || <span className="text-ink-3">Your one line goes here.</span>}</p>
      {details?.website && <p className="mt-1 wrap-anywhere text-small text-ink-2">{siteName(details.website)}</p>}
      {practices && (
        <div className="mt-4 space-y-3 border-t border-hairline pt-4 text-small">
          <h3 className="font-semibold text-ink">What the team says about working here</h3>
          {!card.practices.length && !card.notFor && <p className="text-ink-3">Your answers show up here as you pick them.</p>}
          {card.practices.length > 0 && <PracticeList practices={card.practices} />}
          {card.notFor && (
            <div>
              <p className="text-label text-ink-3">What isn’t for everyone</p>
              <p className="mt-1 wrap-anywhere text-ink">{card.notFor}</p>
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}

/** Play the same graph as the presentation, using this search instead of the saved example. */
function SearchReplay({ heading, startup, role, search, href }: { heading: React.ReactNode; startup: string; role: PostedRole; search: DemoSearch; href: string }) {
  const router = useRouter();
  const reduce = useReduce();
  const recording = useMemo(() => demoSearchRecording(role, search, startup), [role, search, startup]);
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
