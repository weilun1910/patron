"use client";

/**
 * The public demo's three workspaces. It has its own sample state (./state.ts, kept in this browser by ./store.ts)
 * and never calls a signed-in workspace action, a server or a model.
 *
 * One state feeds all three views, so they react to each other: a student's switch changes the founder's
 * shortlist, a founder's request lands in the student's intros, and the career office counts follow both.
 * Searches are the sample scorer in ./matching.ts, always asked about Maya's own choices.
 */
import Link from "next/link";
import { useMemo, useState } from "react";
import type { Role, Startup } from "@/core/types";
import { FILTER_REASONS } from "@/match/eligibility";
import { DemoViewer } from "../demo-header";
import { BackLink, WorkspaceOpening } from "../kit";
import { Button, EmptyState, LinkButton, SampleTag, cx } from "../ui";
import { Avatar, StartupLogo } from "../faces";
import { StartupHome } from "../startup/startup-home";
import { ROLE, STARTUP } from "../home/sample";
import { DEMO_PEOPLE, type DemoPerson } from "./graph";
import { FounderIntros, Learned, PostRole, RolePage, type NoteEffect } from "./founder";
import { demoHref, type DemoRole } from "./links";
import { NOTE, availability, matchDemo, noteEffect } from "./matching";
import { DemoOcs } from "./ocs";
import { shortlistPlaces } from "./ocs-counts";
import type { Act, DemoSearch } from "./parts";
import { MAYA_CARD, founderShortlist, mayaVisible } from "./reveal";
import { SAMPLE_ROLE_ID, founderSees, introOf, isSampleRole, demoOptions, ocsFigures, requirementsFor, roleOf, waitingOnMaya, type Reach } from "./state";
import { changeDemo, resetDemo, useDemoReady, useDemoState } from "./store";
import { StartupSetup } from "./startup-setup";
import { StudentSetup } from "./choices";
import { SAMPLE_STYLE } from "./fit";
import { StudentIntros, StudentPreferences, StudentPreview, StudentWork } from "./student";

export type { DemoRole } from "./links";

const STUDENT_TABS: Array<[string, string]> = [
  ["work", "Your work"],
  ["setup", "Sample setup"],
  ["preview", "What startups see"],
  ["intros", "Intros"],
  ["preferences", "Preferences"],
];
const SHORT_TABS: Record<string, string> = { work: "Work", setup: "Setup", preview: "Preview", role: "Shortlist", learned: "Learned" };
const OCS_TABS: Array<[string, string]> = [
  ["overview", "Overview"],
  ["activity", "Activity"],
];

export function DemoWorkspace({ role, tab: requested, item, person }: { role: DemoRole; tab?: string; item?: string; person: DemoPerson }) {
  const state = useDemoState();
  const ready = useDemoReady();
  const [wasReset, setWasReset] = useState(false);
  const [setupKey, setSetupKey] = useState(0);
  const act: Act = (change) => {
    setWasReset(false);
    return changeDemo(change);
  };

  const who = DEMO_PEOPLE.find((p) => p.id === person)!;
  const visible = useMemo(() => mayaVisible(state.off.maya, state.excluded.maya), [state.off.maya, state.excluded.maya]);
  // Every searched role, read again whenever anything changes. Each is asked about Maya's choices and never Omar's.
  const searches = useMemo(() => {
    const out = new Map<string, DemoSearch>();
    for (const posted of state.roles) {
      if (!posted.searched) continue;
      const found = matchDemo(demoOptions(state, posted));
      // Candidate A's card has nothing to open until this role's own intro is approved and she is still published.
      out.set(posted.id, { ...found, shortlist: founderShortlist(found.shortlist, state.published.maya, visible, founderSees(state, posted.id) === "revealed") });
    }
    return out;
  }, [state, visible]);
  const searched = state.roles.filter((r) => r.searched);
  // Where each search leaves Maya, with the reason in Patron's own words. Only her screens show the reason.
  const reach: Reach[] = searched.map((r) => {
    const on = (searches.get(r.id)?.shortlist ?? []).some((c) => c.id === MAYA_CARD.id);
    const read = availability(demoOptions(state, r));
    return { id: r.id, title: r.title, roleType: r.roleType, on, reason: on ? null : read.ok ? "Read, but not on the shortlist" : FILTER_REASONS[read.reason] };
  });
  const waiting = waitingOnMaya(state).length;

  // The role tab follows the draft that is open. Anything else opens the sample role.
  const asked = role === "startup" && item ? roleOf(state, item) : undefined;
  const open = asked ?? state.roles[0];
  const names: Array<[string, string]> =
    role === "student"
      ? STUDENT_TABS.filter(([id]) => id !== "setup" || person === "maya")
      : role === "ocs"
        ? OCS_TABS
        : [
            ["roles", "Roles"],
            ["role", open.title],
            ["intros", "Intros"],
            ["learned", "What Patron learned"],
          ];
  const startupForm = role === "startup" && (requested === "post" || requested === "setup");
  const tab = requested && (startupForm || names.some(([id]) => id === requested)) ? requested : names[0][0];
  const missing = role === "startup" && tab === "role" && Boolean(item) && !asked;

  const nav = (
    <nav aria-label="Demo dashboard tabs" className="-mx-1 flex flex-wrap items-center gap-x-1 min-[375px]:-mx-1.5 min-[375px]:gap-x-2 sm:-mx-3 sm:gap-x-1">
      {names.map(([id, label]) => {
        const count = role === "student" && id === "intros" && person === "maya" ? waiting : 0;
        return (
          <Link
            key={id}
            href={demoHref(role, id, person, id === "role" && !isSampleRole(open) ? open.id : undefined)}
            aria-current={tab === id ? "page" : undefined}
            className={cx("flex shrink-0 items-center justify-center gap-1 border-b-2 px-1 py-2 text-small font-medium max-sm:min-h-11 max-sm:min-w-10 min-[375px]:px-1.5 sm:gap-1.5 sm:px-3 sm:py-2.5", tab === id ? "border-copper text-copper" : "border-transparent text-ink-3 hover:text-ink")}
          >
            <span className="sm:hidden">{SHORT_TABS[id] ?? label}</span>
            <span className="hidden max-w-[24ch] truncate sm:block">{label}</span>
            {count ? (
              <span className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-ember px-1 text-[11px] font-semibold text-on-ink">
                {count}
                <span className="sr-only"> waiting</span>
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );

  const figures = ocsFigures(state);
  // The career office counts each searched role's list as the founder sees it now. Candidate A keeps their place on a
  // role they were asked about, even after leaving its list. Only ids are passed, never a name.
  const places = shortlistPlaces(searched.map((r) => ({ listed: (searches.get(r.id)?.shortlist ?? []).map((c) => c.id), asked: introOf(state, r.id) === "idle" ? null : MAYA_CARD.id })));
  // What the note changes comes from running each search both ways, so the screen never guesses.
  const effects: NoteEffect[] = role === "startup" && tab === "learned" ? searched.map((r) => ({ id: r.id, title: r.title, line: noteEffect(demoOptions(state, r)) })) : [];

  return (
    <>
      <WorkspaceOpening
        back={<BackLink href="/demo">Demo home</BackLink>}
        mobile={role === "ocs" ? <p className="font-serif text-statement">Yale OCS</p> : <DemoViewer mobile role={role} person={person} state={state} />}
        nav={nav}
        mark={role === "student" ? <Avatar name={who.name} photo={person === "omar" ? "/people/1fiw3bxo.jpg" : null} size={40} /> : role === "startup" ? <StartupLogo name={STARTUP.name} size={40} /> : undefined}
        title={role === "student" ? who.name : role === "startup" ? STARTUP.name : "Yale OCS"}
        tag={<SampleTag />}
        lead={role === "student" ? `${who.major}, class of ${who.year}` : undefined}
      />
      <div data-sheet className="mx-auto w-full max-w-[1200px] px-4 pb-10 pt-1 sm:px-6 sm:pt-2">
        {role === "startup" && tab === "roles" ? (
          <div className="mx-auto max-w-4xl px-4 sm:px-6">
            <LinkButton href={demoHref("startup", "setup", person)} variant="quiet" className="min-h-11">Try startup setup</LinkButton>
          </div>
        ) : null}
        {role === "ocs" ? (
          // Counts and lines only. No name or email is ever handed to the career office view.
          <main>
            <DemoOcs tab={tab} published={figures.published} requested={figures.requested} approved={figures.approved} roles={searched.length} shortlisted={places} activity={figures.activity} />
          </main>
        ) : role === "startup" && tab === "roles" ? (
          <StartupHome
            startup={
              {
                id: "demo-startup",
                name: STARTUP.name,
                domain: "patron.com",
                website: null,
                oneLiner: STARTUP.oneLiner,
                stage: "seed",
                headcount: 14,
                industry: STARTUP.industry,
                workStyle: SAMPLE_STYLE,
                verified: true,
                isSample: true,
                sourceNote: null,
                roles: [],
              } satisfies Startup & { roles: Role[] }
            }
            rows={state.roles.map((r) => ({
              role: {
                id: r.id,
                startupId: "demo-startup",
                title: r.title,
                type: r.roleType,
                location: isSampleRole(r) ? ROLE.location : "",
                sourceUrl: null,
                rawText: r.text,
                spec: { summary: r.text, activities: r.activities, outcomes: [], requirements: requirementsFor(r.edits), greatLooksLike: [], notUsed: [] },
                shortlistSize: 3,
                status: r.searched ? ("matched" as const) : ("draft" as const),
                createdAt: isSampleRole(r) ? "2026-11-30T15:00:00.000Z" : "",
              },
              shortlisted: searches.get(r.id)?.shortlist.length ?? 0,
              run: null,
            }))}
            mine
            roleHref={(id) => demoHref("startup", "role", person, id === SAMPLE_ROLE_ID ? undefined : id)}
            postHref={demoHref("startup", "post", person)}
          />
        ) : (
          <main>
            {role === "student" && tab === "setup" ? <StudentSetup key={setupKey} state={state} act={act} /> : null}
            {role === "student" && tab === "work" ? <StudentWork key={person} state={state} person={person} reach={reach} act={act} /> : null}
            {role === "student" && tab === "preview" ? <StudentPreview key={person} state={state} person={person} name={who.name} visible={visible} act={act} /> : null}
            {role === "student" && tab === "intros" ? <StudentIntros focus={item} state={state} person={person} visible={visible} act={act} /> : null}
            {role === "student" && tab === "preferences" ? <StudentPreferences state={state} person={person} reach={reach} act={act} /> : null}
            {role === "startup" && tab === "setup" ? <StartupSetup key={setupKey} state={state} person={person} act={act} search={searches.get(SAMPLE_ROLE_ID)!} /> : null}
            {role === "startup" && tab === "post" ? <PostRole state={state} person={person} act={act} /> : null}
            {role === "startup" && tab === "role" && !missing ? <RolePage key={open.id} state={state} role={open} search={searches.get(open.id) ?? null} person={person} act={act} /> : null}
            {missing && ready ? (
              <EmptyState
                titleAs="h1"
                title="That role isn't here"
                action={
                  <LinkButton href={demoHref("startup", "roles", person)} variant="secondary">
                    All roles
                  </LinkButton>
                }
              >
                It may have been cleared when the demo was reset. The roles you still have are on the Roles tab.
              </EmptyState>
            ) : null}
            {missing && !ready ? <p className="text-small text-ink-3">Opening the role.</p> : null}
            {role === "startup" && tab === "intros" ? <FounderIntros act={act} focus={item} state={state} visible={visible} person={person} /> : null}
            {role === "startup" && tab === "learned" ? <Learned state={state} note={NOTE.text} effects={effects} act={act} /> : null}
          </main>
        )}
      </div>
      <footer className="mx-auto w-full max-w-[1200px] px-4 pb-16 sm:px-6">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-hairline pt-4">
          <Button
            variant="quiet"
            onClick={() => {
              resetDemo();
              setSetupKey((key) => key + 1);
              setWasReset(true);
            }}
          >
            Reset demo
          </Button>
          <p role="status" className="text-small text-ink-3">
            {wasReset ? "The demo is back to how it started." : "Your changes stay in this browser. Reset puts all three views back to the start."}
          </p>
        </div>
      </footer>
    </>
  );
}
