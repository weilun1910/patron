"use client";

/**
 * The startup side of the public demo: a role with its requirements and shortlist, posting a draft, the intros and
 * the note Patron learned.
 *
 * A founder's card never carries a name before the student's yes. Candidate A is the one student whose side a
 * visitor can open, so only that card can be asked, and every request stays with the role it was sent from.
 */
import { useId, useRef, useState } from "react";
import type { Requirement } from "@/core/types";
import { activityList } from "@/core/activities";
import { WorkChoices } from "./choices";
import { postIntro, type DemoCompany } from "./company";
import { pinnedLines, sharedWork } from "./fit";
import { Schedule } from "./schedule";
import { DemoGuide, Feedback } from "./conversation";
import { IconChevronRight, IconDashedCircle, IconEyeOff, IconMail } from "../icons";
import { Raised } from "../kit";
import { InfoTip } from "../kit/info-tip";
import { StatusLine } from "../kit/student";
import { Head, Panel } from "../kit/tool";
import { Avatar } from "../faces";
import { Button, EmptyState, Field, LEVEL_WORD, LevelBar, LinkButton, Pill, Redacted, SampleTag, TextArea, TextInput, cx, inputClass, roleTypeWord } from "../ui";
import { ErrorNote, Segmented, Toggle } from "../ui-client";
import { LEFT_OUT, LEFT_OUT_NOTE, POST_LINES, ROLE, STUDENT, WEIGHT_WORD, type SampleCandidate } from "../home/sample";
import { founderCard } from "./anonymous";
import type { DemoPerson } from "./graph";
import { demoHref } from "./links";
import { MiniBars, NOT_AVAILABLE, PartLabel, Reasons, TextLink, type Act, type DemoSearch } from "./parts";
import { MAYA_CARD, mayaVisible, type MayaVisible } from "./reveal";
import {
  MAX_DRAFTS,
  TEXT_MAX,
  TITLE_MAX,
  canRequest,
  draftCount,
  editRequirement,
  founderSees,
  introRoles,
  isEditedRole,
  isLastMust,
  isSampleRole,
  requestIntro,
  requirementsFor,
  resetRequirements,
  roleOf,
  saveDraft,
  searchRole,
  setNote,
  setReviewed,
  setRoleType,
  setRoleWork,
  type DemoRoleType,
  type DemoState,
  type FounderSees,
  type PostedRole,
} from "./state";

const KINDS: Array<{ value: Requirement["kind"]; label: string }> = [
  { value: "must", label: "Must have" },
  { value: "nice", label: "Nice to have" },
];
const TYPES: Array<{ value: DemoRoleType; label: string }> = [
  { value: "full_time", label: "Full-time" },
  { value: "internship", label: "Internship" },
];
const NUMBER_WORD = ["No one", "One person", "Two people", "Three people"];
const NOBODY = "Nobody cleared the bar this time";
const letter = (alias: string) => alias.replace(/^Candidate\s+/, "");

/* ---------- one role ---------- */

/** `search` is null for a draft that hasn't been searched. Its shortlist has already been through `founderShortlist`. */
export function RolePage({ state, role, search, person, act }: { state: DemoState; role: PostedRole; search: DemoSearch | null; person: DemoPerson; act: Act }) {
  const sample = isSampleRole(role);
  const shown = search?.shortlist ?? [];
  const putBack = () => act((s) => resetRequirements(s, role.id));

  return (
    <>
      <Head back={{ href: demoHref("startup", "roles", person), label: "All roles" }} title={role.title} tag={sample ? <SampleTag /> : undefined}>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-small text-ink-2">{[roleTypeWord(role.roleType), sample && ROLE.location].filter(Boolean).join(", ")}</span>
          {!role.searched && <Pill>Draft</Pill>}
        </div>
      </Head>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-start">
        <div className={cx("grid grid-cols-[minmax(0,1fr)] gap-4", role.searched && "order-last lg:order-none")}>
          <Panel title="Day-to-day work">
            <WorkChoices founder value={role.activities} onChange={(activities) => act((s) => setRoleWork(s, role.id, activities))} />
          </Panel>
          <Panel
            i={1}
            title={<span className="flex items-center gap-2">Requirements <InfoTip label="About requirements">Patron matches on things a person has done. A must have sets the bar, and how much a requirement matters decides who comes first.</InfoTip></span>}
            hint={role.searched ? "Change what matters and the shortlist follows." : "These start as the sample role's requirements. Set them to fit your post."}
          >
            <RoleKind role={role} act={act} />
            <RequirementList role={role} act={act} />
          </Panel>
          <Posting role={role} company={state.company} />
        </div>
        <Panel
          i={2}
          title={<span id="shortlist" tabIndex={-1} className="inline-block scroll-mt-24">{role.searched && shown.length ? `Shortlist (${shown.length})` : "Shortlist"}</span>}
          hint={!role.searched ? "Check the requirements before searching." : "Names stay hidden until a student says yes."}
        >
          {search ? <Shortlist key={role.id} state={state} role={role} search={search} shown={shown} person={person} act={act} onPutBack={putBack} /> : <Unsearched role={role} act={act} />}
        </Panel>
      </div>
    </>
  );
}

type RoleControls = { role: PostedRole; act: Act };

export function RoleKind({ role, act }: RoleControls) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="text-small font-medium text-ink">Kind of role</p>
        <Segmented size="sm" label="Kind of role" value={role.roleType} onChange={(roleType) => act((s) => setRoleType(s, role.id, roleType))} options={TYPES} />
      </div>
      <p className="mt-1 text-label text-ink-3">Patron only sends people who are open to this kind of role.</p>
    </>
  );
}

export function RequirementList({ role, act, showSource }: RoleControls & { showSource?: boolean }) {
  // The app won't search without a must have, so the last one can't be turned off here either.
  const [blocked, setBlocked] = useState<string | null>(null);
  const edit = (id: string, patch: Partial<Pick<Requirement, "kind" | "weight">>) => {
    if (patch.kind === "nice" && isLastMust(role, id)) return setBlocked(id);
    setBlocked(null);
    act((s) => editRequirement(s, role.id, id, patch));
  };

  return (
    <>
      <p className="mt-3 text-label font-medium text-ink" aria-live="polite">
        {blocked && isLastMust(role, blocked) ? "Mark at least one requirement as a must have. That is what sets the bar." : null}
      </p>
      <ul className="mt-3 divide-y divide-hairline border-t border-hairline">
        {requirementsFor(role.edits).map((r) => (
          <li key={r.id} className="@container py-4 last:pb-0">
            {showSource && <blockquote className="mb-1 border-l-2 border-copper pl-2 text-small text-ink-2">{POST_LINES.find(({ to }) => "req" in to && to.req === r.id)?.text}</blockquote>}
            <p className="font-medium leading-snug text-ink">{r.text}</p>
            <p className="mt-0.5 text-label text-ink-3">Shown by {r.evidenceHint}</p>
            <div className="mt-2.5 grid grid-cols-1 gap-2 @sm:grid-cols-[max-content_10.5rem] @sm:gap-3">
              <Segmented size="lg" label={`Must have or nice to have for ${r.text}`} value={r.kind} onChange={(kind) => edit(r.id, { kind })} options={KINDS} />
              <div className="relative flex min-w-0 items-center text-small">
                <select
                  aria-label={`How much it matters for ${r.text}`}
                  className={cx(inputClass, "h-11 min-w-0 cursor-pointer appearance-none pr-10 hover:border-ember max-sm:h-12 forced-colors:appearance-auto")}
                  value={r.weight}
                  onChange={(e) => edit(r.id, { weight: Number(e.target.value) })}
                >
                  {[1, 2, 3].map((n) => (
                    <option key={n} value={n}>
                      {WEIGHT_WORD[n]}
                    </option>
                  ))}
                </select>
                <IconChevronRight className="pointer-events-none absolute right-3 size-4 rotate-90 text-ink-2 forced-colors:hidden" />
              </div>
            </div>
          </li>
        ))}
      </ul>
      {isEditedRole(role) ? (
        <div className="mt-3">
          <Button variant="quiet" onClick={() => act((s) => resetRequirements(s, role.id))}>
            Put the requirements back
          </Button>
        </div>
      ) : null}
    </>
  );
}

export function LeftOut() {
  return (
    <>
      <p className="mt-1 text-label text-ink-3">{LEFT_OUT_NOTE}</p>
      <ul className="mt-3 space-y-2.5">
        {LEFT_OUT.map((item) => (
          <li key={item.text}>
            <p className="text-small text-ink-2 line-through decoration-line">{item.text}</p>
            <p className="text-label text-ink-3">{item.why}</p>
          </li>
        ))}
      </ul>
    </>
  );
}

export function SamplePosting({ company, read = false }: { company: DemoCompany; read?: boolean }) {
  const [heading, about] = postIntro(company);
  return (
    <div className="text-small leading-relaxed text-ink-2">
      <p className="wrap-anywhere font-semibold text-ink">{heading}</p>
      <p className="mt-1 wrap-anywhere">{about}</p>
      <ul className="mt-2.5 space-y-1.5">
        {POST_LINES.map((line) => (
          <li key={line.text} className="flex gap-2">
            <span aria-hidden className={cx("mt-[9px] size-1 shrink-0 rounded-full", read && "req" in line.to ? "bg-ember" : "bg-ink-4")} />
            <span className={read && "out" in line.to ? "line-through decoration-line" : undefined}>{line.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The post behind a role. The sample role shows which lines became requirements. A draft's text is only kept. */
function Posting({ role, company }: { role: PostedRole; company: DemoCompany }) {
  if (!isSampleRole(role)) {
    return (
      <Panel title="The job post" hint="Your post, kept as you wrote it.">
        <div className="quiet-scroll max-h-64 overflow-y-auto">
          {/* Focusable, so the keyboard can scroll a long post. */}
          <p tabIndex={0} className="whitespace-pre-wrap break-words text-small leading-relaxed text-ink-2">
            {role.text}
          </p>
        </div>
        <StatusLine as="p" className="my-3 px-3 py-2 text-small">
          The demo doesn&apos;t read this text. It stays here as context, and you set the requirements yourself.
        </StatusLine>
      </Panel>
    );
  }
  return (
    <Panel title={<span className="flex items-center gap-2">The job post <InfoTip label="About the job post">Each line of the post became one requirement, or was set aside with the reason.</InfoTip></span>}>
      <SamplePosting company={company} read />
      <p className="mt-4 flex items-center gap-1.5 text-small font-semibold text-ink">
        <IconEyeOff className="size-3.5 text-ink-3" />
        Left out of matching
      </p>
      <LeftOut />
    </Panel>
  );
}

/** A draft before its first search. The founder says the requirements are right, and only then can Patron look. */
function Unsearched({ role, act }: { role: PostedRole; act: Act }) {
  return (
    <div>
      <p className="font-medium text-ink">No search yet</p>
      <p className="mt-1 max-w-[60ch] text-small text-ink-2">A draft isn&apos;t searched until you have checked its requirements. Then the demo reads its sample students against the requirements as you set them.</p>
      <label className="mt-4 flex items-start gap-2.5 text-small text-ink">
        <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-ember" checked={role.reviewed} onChange={(e) => act((s) => setReviewed(s, role.id, e.target.checked))} />
        <span>I checked these requirements against my post.</span>
      </label>
      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button variant="primary" disabled={!role.reviewed} onClick={() => act((s) => searchRole(s, role.id))}>
          Find people
        </Button>
        {role.reviewed ? null : <span className="text-label text-ink-3">Tick the box first, so the search uses requirements you have read.</span>}
      </div>
    </div>
  );
}

function Shortlist({ state, role, search, shown, person, act, onPutBack }: { state: DemoState; role: PostedRole; search: DemoSearch; shown: SampleCandidate[]; person: DemoPerson; act: Act; onPutBack: () => void }) {
  const ids = useId();
  const [picked, setPicked] = useState<string | null>(null);
  const sees = founderSees(state, role.id);
  const candidate = shown.find((c) => c.id === picked) ?? (sees !== "nothing" ? shown.find((c) => c.id === MAYA_CARD.id) : null) ?? shown[0];
  const offList = sees !== "nothing" && !shown.some((c) => c.id === MAYA_CARD.id);
  // The search's own line for an empty list opens with the same words as the heading, so they are said once.
  const why = search.shortfall?.startsWith(`${NOBODY}.`) ? search.shortfall.slice(NOBODY.length + 1).trim() : (search.shortfall ?? "");
  return (
    <div>
      {/* The count is the live part, so a change to the requirements is read out once and not the whole card. */}
      <p role="status" className={candidate ? "sr-only" : "text-heading font-semibold text-ink"}>
        {candidate ? `${NUMBER_WORD[shown.length] ?? `${shown.length} people`} worth meeting` : NOBODY}
      </p>
      {candidate ? null : (
        <p className="mt-1.5 max-w-[62ch] text-small text-ink-2">
          {why ? `${why} ` : null}So Patron sends no one, and it doesn&apos;t fill the list with the nearest misses.
        </p>
      )}
      {sees === "nothing" && !shown.some((c) => c.id === MAYA_CARD.id) && (
        <p className="my-3 text-small text-ink-2">
          The sample student isn’t on this shortlist. To try an intro, <TextLink href={demoHref("student", "work", "maya")}>check the sample profile</TextLink> or change the role requirements.
        </p>
      )}
      {candidate && search.shortfall ? (
        <StatusLine as="p" className="my-3 px-3 py-2 text-small">
          {search.shortfall}
        </StatusLine>
      ) : null}
      {offList && (
        <p className="my-3 text-small text-ink-2">
          You have an intro on this role from an earlier search. <TextLink href={demoHref("startup", "intros", person, role.id)}>Open intros</TextLink>
        </p>
      )}
      {candidate ? (
        <>
          <CandidateTabs ids={ids} candidates={shown} selected={candidate.id} onSelect={setPicked} />
          <div id={`${ids}-panel`} role="tabpanel" aria-labelledby={`${ids}-tab-${candidate.id}`} tabIndex={0} className="mt-4">
            <Detail candidate={candidate} requirements={search.requirements} state={state} role={role} person={person} act={act} />
          </div>
        </>
      ) : isEditedRole(role) ? (
        <div className="mt-4">
          <Button variant="secondary" onClick={onPutBack}>
            Put the requirements back
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** The candidates as tabs: one tab stop, and the arrow keys move between them. */
function CandidateTabs({ ids, candidates, selected, onSelect }: { ids: string; candidates: SampleCandidate[]; selected: string; onSelect: (id: string) => void }) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const at = Math.max(0, candidates.findIndex((c) => c.id === selected));
  const onKey = (e: React.KeyboardEvent) => {
    const n = candidates.length;
    const to = e.key === "ArrowRight" || e.key === "ArrowDown" ? (at + 1) % n : e.key === "ArrowLeft" || e.key === "ArrowUp" ? (at - 1 + n) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    onSelect(candidates[to].id);
    refs.current[to]?.focus();
  };
  return (
    <div role="tablist" aria-label="Candidates" aria-orientation="horizontal" onKeyDown={onKey} className="flex border-b border-hairline">
      {candidates.map((c, i) => {
        const active = c.id === selected;
        return (
          <button
            key={c.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            aria-label={c.alias}
            id={`${ids}-tab-${c.id}`}
            aria-selected={active}
            aria-controls={`${ids}-panel`}
            tabIndex={active ? 0 : -1}
            onClick={() => onSelect(c.id)}
            className={cx("-mb-px flex min-h-11 min-w-0 flex-1 items-center justify-center gap-2 border-b-2 py-2 text-small font-semibold motion-safe:transition-colors", active ? "border-copper text-copper" : "border-transparent text-ink-3 hover:border-line hover:text-ink")}
          >
            <span className="sm:hidden">{letter(c.alias)}</span>
            <span className="hidden whitespace-nowrap sm:inline">{c.alias}</span>
            <MiniBars levels={c.levels.map((l) => l.level)} />
          </button>
        );
      })}
    </div>
  );
}

function Detail({ candidate: given, requirements, state, role, person, act }: { candidate: SampleCandidate; requirements: Requirement[]; state: DemoState; role: PostedRole; person: DemoPerson; act: Act }) {
  const asked = given.id === MAYA_CARD.id;
  const sees: FounderSees = asked ? founderSees(state, role.id) : "nothing";
  const open = sees === "revealed";
  // Only Candidate A after a yes for this role keeps the full card. Everyone else, D included, gets the written one.
  const candidate = open ? given : founderCard(given);
  const shared = asked ? sharedWork(state.fit.activities, role) : [];
  const visible = asked && (open || state.fit.pins.length) ? mayaVisible(state.off.maya, state.excluded.maya) : null;
  const pins = visible ? pinnedLines(state.fit.pins, visible, open) : [];
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="text-heading font-semibold text-ink">{open ? STUDENT.name : candidate.alias}</h3>
        {open ? <Pill tone="moss" dot>Introduced</Pill> : <Redacted width={88} />}
      </div>
      {open && <Contact />}
      <p className="mt-2 max-w-[62ch] text-body text-ink">{candidate.headline}</p>
      {shared.length > 0 && (
        <dl className="mt-2 flex flex-wrap gap-x-2 gap-y-0.5 text-small">
          <dt className="font-medium text-ink">Shared interests</dt>
          <dd className="text-moss-ink">{activityList(shared)}</dd>
        </dl>
      )}
      <div className="mt-4">
        {asked ? <Ask sees={sees} state={state} role={role} person={person} act={act} /> : <p className="text-small text-ink-3">This profile is here for comparison. You can request an intro with Candidate A when they’re on the shortlist.</p>}
      </div>
      {open && visible && <DemoGuide state={state} roleId={role.id} visible={visible} />}
      {pins.length > 0 && (
        <>
          <PartLabel>Work they chose to highlight</PartLabel>
          {pins.map((pin) => (
            <div className="mt-2 text-small" key={pin.text}>
              <p>{pin.title ?? pin.text}</p>
              {pin.quote && <blockquote className="mt-1 border-l-2 border-copper pl-2 text-ink-2">{pin.quote}</blockquote>}
            </div>
          ))}
        </>
      )}

      <PartLabel>Why Patron sent them</PartLabel>
      {candidate.why.length ? <Reasons why={candidate.why} open={open} mark={open} /> : <p className="mt-2.5 text-small text-ink-2">The work behind these reasons isn&apos;t visible right now.</p>}

      <PartLabel>Against what you asked for</PartLabel>
      <ul className="mt-1 divide-y divide-hairline">
        {candidate.levels.map((l) => {
          const r = requirements.find((q) => q.id === l.requirementId);
          return r ? (
            <li key={l.requirementId} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 py-2.5">
              <div>
                <p className="text-small font-medium leading-snug text-ink">
                  {r.text}
                  {r.kind === "must" && <span className="ml-1.5 whitespace-nowrap text-label font-medium text-ink-3">Must have</span>}
                </p>
              </div>
              <div className="flex flex-col items-end gap-1 pt-1">
                <LevelBar level={l.level} />
                <span className={cx("text-label font-medium", l.level >= 2 ? "text-moss-ink" : "text-ink-3")}>{LEVEL_WORD[l.level]}</span>
              </div>
              <p className="col-span-2 mt-0.5 text-label text-ink-3">{l.note}</p>
            </li>
          ) : null;
        })}
      </ul>

      {candidate.gaps.length ? (
        <>
          <PartLabel aside={<InfoTip label="About worth asking about">Patron couldn&apos;t confirm these from the work it read. They are questions for a first conversation, and they say nothing about what the person can do.</InfoTip>}>Worth asking about</PartLabel>
          <ul className="mt-2.5 space-y-2">
            {candidate.gaps.map((g) => (
              <li key={g} className="flex gap-2.5 text-small text-ink-2">
                <IconDashedCircle className="mt-[3px] size-3.5 text-ink-3" />
                {g}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <Feedback state={state} roleId={role.id} candidate={candidate} act={act} />
    </>
  );
}

/** Where one role's intro stands, on Candidate A's card, with the one thing the founder can do next. */
function Ask({ sees, state, role, person, act }: { sees: FounderSees; state: DemoState; role: PostedRole; person: DemoPerson; act: Act }) {
  if (sees === "nothing") {
    if (!canRequest(state, role.id)) return <p className="text-small text-ink-2">{NOT_AVAILABLE}</p>;
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button variant="primary" className="min-h-11" onClick={() => act((s) => requestIntro(s, role.id))}>
          Request intro
        </Button>
        <span className="text-label text-ink-3">You can answer as the student next.</span>
      </div>
    );
  }
  if (sees === "anonymous") {
    return (
      <>
        <Pill tone="ember">Waiting for their reply</Pill>
        <div className="mt-2">
          <LinkButton variant="primary" className="min-h-11" href={demoHref("student", "intros", "maya", role.id)}>Answer as the student</LinkButton>
        </div>
      </>
    );
  }
  if (sees === "revealed") {
    return (
      <>
        <Schedule state={state} role={role} side="startup" act={act} />
        <p className="mt-3 text-small"><TextLink href={demoHref("startup", "intros", person, role.id)}>See the full intro</TextLink></p>
      </>
    );
  }
  if (sees === "declined") {
    return (
      <>
        <Pill>They declined</Pill>
        <p className="mt-2 text-small text-ink-2">Patron doesn&apos;t share why. To try the other answer, reset the demo at the bottom of the page.</p>
      </>
    );
  }
  return <p className="text-small text-ink-2">{NOT_AVAILABLE}</p>;
}

/** The made-up address a founder gets after a yes. It is text, with nothing to send. */
function Contact() {
  return (
    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-small text-ink-2">
      <IconMail className="size-3.5 text-ink-3" />
      <span className="break-all">{STUDENT.email}</span>
      <SampleTag />
    </p>
  );
}

/* ---------- posting a role ---------- */

export function PostRole({ state, person, act }: { state: DemoState; person: DemoPerson; act: Act }) {
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  // Starts from what setup says about the role, until the visitor picks here.
  const [picked, setType] = useState<DemoRoleType | null>(null);
  const first = state.roles[0];
  const roleType = picked ?? first.roleType;
  const [saved, setSaved] = useState<{ id: string; title: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const full = draftCount(state) >= MAX_DRAFTS;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const input = { title, text, roleType, activities: first.activities };
    // The draft is saved against the newest state, which another tab may have changed, so its own answer says what happened.
    const result: { id: string | null; problem: string | null } = { id: null, problem: null };
    const next = act((s) => {
      const out = saveDraft(s, input);
      result.id = out.id;
      result.problem = out.problem;
      return out.state;
    });
    const role = result.id ? roleOf(next, result.id) : undefined;
    if (!role) {
      setSaved(null);
      setProblem(result.problem);
      return;
    }
    setSaved({ id: role.id, title: role.title });
    setProblem(null);
    setTitle("");
    setText("");
    setType(null);
  };
  const useSample = () => {
    setTitle(ROLE.title);
    setText([postIntro(state.company)[1], ...POST_LINES.map((line) => `- ${line.text}`)].join("\n"));
    setSaved(null);
    setProblem(null);
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:items-start">
      <Panel as="h1" title="Post a role" hint="Save a role as a draft. Nothing is searched until you have checked its requirements.">
        <div role="status">
          {saved ? (
            <StatusLine tone="moss" className="mb-4 px-3.5 py-3">
              <p className="break-words text-small font-medium">Saved &quot;{saved.title}&quot; as a draft.</p>
              <p className="mt-0.5 text-small">Open it to set the requirements and find people.</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <LinkButton href={demoHref("startup", "role", person, saved.id)} variant="primary">
                  Open the draft
                </LinkButton>
                <LinkButton href={demoHref("startup", "roles", person)} variant="quiet">
                  All roles
                </LinkButton>
              </div>
            </StatusLine>
          ) : null}
        </div>
        {full ? (
          <StatusLine as="p" className="px-3 py-2 text-small">
            The demo keeps up to five drafts. Reset the demo at the bottom of the page to clear them. <TextLink href={demoHref("startup", "roles", person)}>All roles</TextLink>
          </StatusLine>
        ) : (
          <form className="space-y-4" onSubmit={submit}>
            <Field label="Role title">
              <TextInput name="title" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={TITLE_MAX} />
            </Field>
            <div>
              <p className="text-small font-medium text-ink">Kind of role</p>
              <div className="mt-1.5">
                <Segmented label="Kind of role" value={roleType} onChange={setType} options={TYPES} />
              </div>
            </div>
            <Field label="Job post" hint="Kept as context. The demo doesn't read it.">
              <TextArea name="text" className="min-h-40" value={text} onChange={(e) => setText(e.target.value)} required maxLength={TEXT_MAX} />
            </Field>
            <ErrorNote>{problem}</ErrorNote>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" variant={saved ? "secondary" : "primary"}>
                Save draft
              </Button>
              {saved ? null : (
                <LinkButton href={demoHref("startup", "roles", person)} variant="quiet">
                  All roles
                </LinkButton>
              )}
            </div>
          </form>
        )}
      </Panel>
      <Panel i={1} title="A sample posting" hint="Use it if you don't have a post to hand.">
        <SamplePosting company={state.company} />
        {full ? null : (
          <div className="mt-4">
            <Button onClick={useSample}>Use the sample posting</Button>
          </div>
        )}
        <p className="mt-3 text-label text-ink-3">Whatever you save, you set the requirements yourself on the next screen, and the search runs on those.</p>
      </Panel>
    </div>
  );
}

/* ---------- intros ---------- */

export function FounderIntros({ state, visible, person, act, focus }: { act: Act; focus?: string; state: DemoState; visible: MayaVisible; person: DemoPerson }) {
  const rows = introRoles(state, focus);
  const firstOpen = rows.find(({ role }) => founderSees(state, role.id) === "revealed")?.role.id;
  return (
    <>
      <Head title="Intros" line="Each request stays with the role it was sent from. A name shows only after the student says yes."
        tag={<InfoTip label="About intros">Asking is free. The student sees your startup, the role and why Patron matched them, and then decides.</InfoTip>} />
      {rows.length ? (
        <ul className="space-y-4">
          {rows.map(({ role }) => (
            <li key={role.id}>
              <IntroCard state={state} act={act} sees={founderSees(state, role.id)} role={role} visible={visible} person={person} mark={role.id === firstOpen} />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          title="No intros yet"
          action={
            <LinkButton href={demoHref("startup", "role", person)} variant="secondary">
              Open {ROLE.title}
            </LinkButton>
          }
        >
          Open a role, pick Candidate A and request an intro. The student then decides whether you get a name.
        </EmptyState>
      )}
    </>
  );
}

function IntroCard({ state, act, sees, role, visible, person, mark }: { state: DemoState; act: Act; sees: FounderSees; role: PostedRole; visible: MayaVisible; person: DemoPerson; mark: boolean }) {
  return (
    <Raised as="article" className="p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="text-label font-medium text-ink-3">For the role</p>
          <h2 className="break-words font-semibold text-ink">
            <TextLink href={demoHref("startup", "role", person, isSampleRole(role) ? undefined : role.id)}>{role.title}</TextLink>
          </h2>
          <p className="text-label text-ink-3">{roleTypeWord(role.roleType)}</p>
        </div>
        {sees === "revealed" ? (
          <Pill tone="moss" dot>
            {STUDENT.first} said yes to your intro
          </Pill>
        ) : sees === "anonymous" ? (
          <Pill tone="ember">Waiting for their reply</Pill>
        ) : sees === "declined" ? (
          <Pill>They declined</Pill>
        ) : (
          <Pill>Not available</Pill>
        )}
      </div>

      {sees === "revealed" ? (
        <>
          <div className="mt-4 flex items-center gap-3.5">
            <Avatar name={STUDENT.name} size={40} />
            <div className="min-w-0">
              <p className="text-heading font-semibold text-ink">{STUDENT.name}</p>
              <p className="text-label text-ink-3">
                {STUDENT.major}, class of {STUDENT.classYear}
              </p>
            </div>
          </div>
          <Contact />
          <Schedule state={state} role={role} side="startup" act={act} />
          <DemoGuide state={state} roleId={role.id} visible={visible} />
          <p className="mt-4 max-w-[62ch] font-medium text-ink">{visible.headline}</p>
          {visible.reasons.length ? (
            <>
              <PartLabel>Why Patron sent them</PartLabel>
              <Reasons why={visible.reasons} open mark={mark} />
            </>
          ) : (
            <p className="mt-3 text-small text-ink-2">{STUDENT.first} has switched off the work behind the reasons, so there is no quote to show right now.</p>
          )}
          {visible.work.length ? (
            <>
              <PartLabel>Work {STUDENT.first} left visible</PartLabel>
              <ul className="mt-2.5 flex flex-wrap gap-1.5">
                {visible.work.map((w) => (
                  <li key={w.id}>
                    <Pill>{w.label}</Pill>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </>
      ) : sees === "anonymous" ? (
        <>
          <p className="mt-4 text-label font-medium text-ink-3">{MAYA_CARD.alias}</p>
          <div className="mt-1 text-heading font-semibold">
            <Redacted width={150} />
          </div>
          {/* Before a yes this screen is only given the card with nothing to open. */}
          {visible.anonymous?.why.length ? (
            <>
              <p className="mt-2 max-w-[62ch] font-medium text-ink">{visible.anonymous.headline}</p>
              <Reasons why={visible.anonymous.why} open={false} />
            </>
          ) : (
            <p className="mt-2 text-small text-ink-2">The work behind this match isn&apos;t visible right now.</p>
          )}
          <p className="mt-4 text-small text-ink-2">
            The student hasn&apos;t answered yet. In the demo you can answer it yourself. <TextLink href={demoHref("student", "intros", "maya", role.id)}>Answer as the student</TextLink>
          </p>
        </>
      ) : sees === "declined" ? (
        <p className="mt-4 max-w-[62ch] text-small text-ink-2">{MAYA_CARD.alias} said no to this role. Patron doesn&apos;t share why, and nothing about them was shared with you.</p>
      ) : (
        <p className="mt-4 text-small text-ink-2">{NOT_AVAILABLE}</p>
      )}
    </Raised>
  );
}

/* ---------- what Patron learned ---------- */

/** What the note does to one searched role, in the scorer's own sentence from running the search both ways. */
export interface NoteEffect {
  id: string;
  title: string;
  line: string;
}

export function Learned({ state, note, effects, act }: { state: DemoState; note: string; effects: NoteEffect[]; act: Act }) {
  return (
    <Panel
      as="h1"
      title="What Patron learned"
      hint="Feedback stays with this startup's searches."
      aside={<InfoTip label="About notes">A note comes from a reason you gave about someone&apos;s work. It changes your own searches and nobody else&apos;s, and you can switch it off.</InfoTip>}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-medium text-ink">{note}</p>
            <SampleTag />
          </div>
          <p className="mt-1 text-label text-ink-3">{state.noteOn ? "On. Every search for this startup reads work this way." : "Off. Searches for this startup ignore it."}</p>
        </div>
        <Toggle on={state.noteOn} onChange={(on) => act((s) => setNote(s, on))} label="Use this note in searches" />
      </div>
      <p className="mt-5 text-small font-semibold text-ink">What it changes right now</p>
      <div role="status">
        <ul className="mt-2 divide-y divide-hairline border-y border-hairline">
          {effects.map((effect) => (
            <li key={effect.id} className="grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-0.5 py-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,3fr)]">
              <span className="break-words text-small font-medium text-ink">{effect.title}</span>
              <span className="text-small text-ink-2">{effect.line}</span>
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
}
