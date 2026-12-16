"use client";

/**
 * The sample startup's tabs: its roles with the requirement controls and the shortlist, its intros, and the one note
 * Patron learned. Every shortlist comes from the shared search (../demo/matching.ts) through ./workflow.ts.
 *
 * Before the student says yes, nothing here carries her name, email, a title, a quote or a link. Candidate A's card
 * is passed through `anonymous` before it is drawn, whatever the search returned.
 */
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import type { Requirement } from "@/core/types";
import { SAMPLE_MAX_DRAFTS, SAMPLE_ROLE_ID, SAMPLE_TEXT_MAX, SAMPLE_TITLE_MAX, type SampleRoleState, type SampleRoleType, type SampleState } from "@/core/patron-sample";
import { IconCheck, IconEyeOff, IconMail, IconPlus } from "../icons";
import { Raised } from "../kit";
import { InfoTip } from "../kit/info-tip";
import { Panel } from "../kit/tool";
import { RevealFace } from "../face-reveal";
import { EvidenceDrawer } from "../student/evidence-drawer";
import { ProfileExplorer } from "../student/profile-explorer";
import type { FlowTarget } from "../student/profile-flow";
import { buildModel } from "../student/profile-model";
import { Button, Divider, EmptyState, Field, LEVEL_WORD, LevelBar, LinkButton, Pill, TextArea, TextInput, TrustChip, cx, roleTypeWord } from "../ui";
import { Segmented, Toggle } from "../ui-client";
import { LEFT_OUT, STARTUP, WEIGHT_WORD, type SampleCandidate } from "../home/sample";
import { changeSample } from "./store";
import {
  JANE, anonymous, canRequest, draftCount, editRequirement, founderGraph, founderSees, introOf, introRoles, isEditedRole, isJane, isLastMust,
  isSampleRole, janeCard, noteEffect, requestIntro, requirementsFor, resetRequirements, roleOf, saveDraft, searchOf, searchRole, setNote,
  setReviewed, setRoleType,
} from "./workflow";

/** The founder's one note, as the shared search applies it. */
const NOTE_TEXT = "A shipped project has people using it outside a course.";

const ROLE_TYPES: Array<{ value: SampleRoleType; label: string }> = [
  { value: "full_time", label: "Full-time" },
  { value: "internship", label: "Internship" },
];

const letter = (alias: string) => alias.replace("Candidate ", "").slice(0, 1);

/* ---------- roles ---------- */

export function FounderRoles({ state }: { state: SampleState }) {
  const [openId, setOpenId] = useState<string>(SAMPLE_ROLE_ID);
  const [composing, setComposing] = useState(false);
  const role = roleOf(state, openId) ?? state.roles[0];
  const full = draftCount(state) >= SAMPLE_MAX_DRAFTS;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
      <nav aria-label="Your roles" className="min-w-0">
        <ul className="no-scrollbar -mx-6 flex gap-2 overflow-x-auto px-6 py-1 lg:mx-0 lg:block lg:space-y-2 lg:overflow-visible lg:p-0">
          {state.roles.map((r) => {
            const active = !composing && r.id === role.id;
            const intro = introOf(state, r.id);
            return (
              <li key={r.id} className="shrink-0">
                <button
                  type="button"
                  aria-current={active ? "true" : undefined}
                  onClick={() => { setOpenId(r.id); setComposing(false); }}
                  className={cx("w-[220px] rounded-card border bg-raised p-3.5 text-left transition-colors duration-150 lg:w-full", active ? "border-copper" : "border-hairline hover:border-line")}
                >
                  <span className="block truncate text-small font-semibold text-ink">{r.title}</span>
                  <span className="mt-1 block text-label text-ink-3">
                    {roleTypeWord(r.roleType)}, {r.searched ? "searched" : r.reviewed ? "checked, not searched yet" : "draft"}
                    {intro !== "idle" ? <span className="text-copper">, intro {intro}</span> : null}
                  </span>
                </button>
              </li>
            );
          })}
          <li className="shrink-0 lg:pt-1">
            <Button variant="secondary" size="sm" disabled={full} onClick={() => setComposing(true)}>
              <IconPlus className="size-3.5" />
              New draft
            </Button>
            {full ? <p className="mt-1.5 text-label text-ink-3">The sample keeps up to five drafts.</p> : null}
          </li>
        </ul>
      </nav>
      <div className="min-w-0 space-y-4">
        {composing ? (
          <DraftForm onCancel={() => setComposing(false)} onSaved={(id) => { setOpenId(id); setComposing(false); }} />
        ) : (
          <>
            <RoleDetail role={role} />
            <Shortlist state={state} role={role} />
          </>
        )}
      </div>
    </div>
  );
}

function DraftForm({ onCancel, onSaved }: { onCancel: () => void; onSaved: (id: string) => void }) {
  const [roleType, setType] = useState<SampleRoleType>("full_time");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <Panel title="New draft" hint="Give the role a title and paste the post. Patron doesn't read the post in this sample, so you'll set the requirements yourself next.">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const input = { title: String(data.get("title") ?? ""), text: String(data.get("text") ?? ""), roleType };
          const out: { id: string | null; problem: string | null } = { id: null, problem: null };
          changeSample((s) => {
            const result = saveDraft(s, input);
            out.id = result.id;
            out.problem = result.problem;
            return result.state;
          });
          setProblem(out.problem);
          if (out.id) onSaved(out.id);
        }}
      >
        <Field label="Role title">
          <TextInput name="title" required maxLength={SAMPLE_TITLE_MAX} placeholder="Founding engineer" />
        </Field>
        <Field label="Job post" hint="Kept next to the role for you to read">
          <TextArea name="text" required maxLength={SAMPLE_TEXT_MAX} rows={5} />
        </Field>
        <div>
          <p className="text-small font-medium text-ink">Kind of role</p>
          <div className="mt-1.5">
            <Segmented label="Kind of role" value={roleType} onChange={setType} options={ROLE_TYPES} />
          </div>
        </div>
        {problem ? <p role="alert" className="text-small text-rust">{problem}</p> : null}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary">Save draft</Button>
          <Button variant="quiet" onClick={onCancel}>Cancel</Button>
        </div>
      </form>
    </Panel>
  );
}

function RoleDetail({ role }: { role: SampleRoleState }) {
  const sample = isSampleRole(role);
  const status = role.searched ? "Patron searched for this role. Change anything below and the shortlist updates." : "A draft. Check the requirements, then search.";
  return (
    <Panel
      title={role.title}
      hint={`${STARTUP.name}, ${roleTypeWord(role.roleType).toLowerCase()}. ${status}`}
      aside={
        <InfoTip label="How a sample role works">
          Patron matches on these four requirements. Must haves set the bar, and the weight says how much each one counts toward the order. The kind of role decides which students are read at all.
        </InfoTip>
      }
    >
      <div>
        <p className="text-small font-medium text-ink">Kind of role</p>
        <div className="mt-1.5">
          <Segmented label="Kind of role" value={role.roleType} onChange={(t) => changeSample((s) => setRoleType(s, role.id, t))} options={ROLE_TYPES} />
        </div>
      </div>
      {!sample ? (
        <details className="mt-4 rounded-card border border-hairline px-4 py-3">
          <summary className="cursor-pointer text-small font-medium text-ink">Your post, as you typed it</summary>
          <p className="mt-2 whitespace-pre-wrap break-words text-small text-ink-2">{role.text}</p>
          <p className="mt-2 text-label text-ink-3">Patron doesn&apos;t read this text in the sample. The draft starts from the sample role&apos;s four requirements, and you choose how much each one matters.</p>
        </details>
      ) : null}
      <Requirements role={role} />
      {sample ? (
        <div className="mt-4">
          <p className="flex items-center gap-1.5 text-small font-semibold text-ink">
            <IconEyeOff className="size-3.5 text-ink-3" />
            Left out of matching
          </p>
          <ul className="mt-2 space-y-2">
            {LEFT_OUT.map((item) => (
              <li key={item.text}>
                <p className="text-small text-ink-2 line-through decoration-line">{item.text}</p>
                <p className="text-label text-ink-3">{item.why}</p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {!role.searched ? (
        <div className="mt-5 rounded-card border border-hairline p-4">
          <label className="flex items-start gap-2.5 text-small text-ink">
            <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-ember" checked={role.reviewed} onChange={(e) => changeSample((s) => setReviewed(s, role.id, e.target.checked))} />
            I checked these requirements against my post.
          </label>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button variant="primary" disabled={!role.reviewed} onClick={() => changeSample((s) => searchRole(s, role.id))}>Search for this role</Button>
            {!role.reviewed ? <span className="text-label text-ink-3">Tick the box first. Patron searches only on requirements you&apos;ve checked.</span> : null}
          </div>
        </div>
      ) : null}
    </Panel>
  );
}

function Requirements({ role }: { role: SampleRoleState }) {
  const [needsMust, setNeedsMust] = useState(false);
  const requirements = requirementsFor(role.edits);
  const edit = (r: Requirement, patch: { kind?: "must" | "nice"; weight?: number }) => {
    if (patch.kind === "nice" && isLastMust(role, r.id)) return setNeedsMust(true);
    setNeedsMust(false);
    changeSample((s) => editRequirement(s, role.id, r.id, patch));
  };
  return (
    <div className="mt-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-small font-semibold text-ink">What the person should have done</p>
        {isEditedRole(role) ? (
          <Button variant="quiet" size="sm" onClick={() => { setNeedsMust(false); changeSample((s) => resetRequirements(s, role.id)); }}>
            Put the requirements back
          </Button>
        ) : null}
      </div>
      <p className="text-label text-ink-3" aria-live="polite">
        {needsMust ? <span className="font-medium text-ink">Keep at least one must have. That&apos;s what sets the bar.</span> : null}
      </p>
      <ul className="mt-2 space-y-2">
        {requirements.map((r) => (
          <li key={r.id} className="rounded-card border border-hairline bg-surface p-3.5">
            <p className="text-small font-medium leading-snug text-ink">{r.text}</p>
            <p className="mt-0.5 text-label text-ink-3">Shown by {r.evidenceHint}</p>
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <Segmented
                size="sm"
                label={`Must have or nice to have: ${r.text}`}
                value={r.kind}
                onChange={(kind) => edit(r, { kind })}
                options={[
                  { value: "must", label: "Must have" },
                  { value: "nice", label: "Nice to have" },
                ]}
              />
              <Weight label={`How much it matters: ${r.text}`} value={r.weight} onChange={(weight) => edit(r, { weight })} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Three bars, shortest to tallest, as a radio group: one tab stop, and the arrow keys move between them. */
function Weight({ label, value, onChange }: { label: string; value: number; onChange: (next: 1 | 2 | 3) => void }) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const onKey = (e: React.KeyboardEvent) => {
    const next = e.key === "ArrowRight" || e.key === "ArrowUp" ? Math.min(3, value + 1) : e.key === "ArrowLeft" || e.key === "ArrowDown" ? Math.max(1, value - 1) : e.key === "Home" ? 1 : e.key === "End" ? 3 : 0;
    if (!next) return;
    e.preventDefault();
    onChange(next as 1 | 2 | 3);
    refs.current[next - 1]?.focus();
  };
  return (
    <span className="inline-flex items-center gap-1.5">
      <span role="radiogroup" aria-label={label} onKeyDown={onKey} className="inline-flex items-end">
        {([1, 2, 3] as const).map((n) => (
          <button
            key={n}
            ref={(el) => { refs.current[n - 1] = el; }}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={WEIGHT_WORD[n]}
            tabIndex={value === n ? 0 : -1}
            onClick={() => onChange(n)}
            title={WEIGHT_WORD[n]}
            className={cx("group flex h-8 w-6 items-end rounded-[4px] pb-2", n === 1 ? "justify-end" : n === 2 ? "justify-start pl-2" : "justify-start")}
          >
            <span className={cx("block w-2 rounded-[2px] transition-colors duration-150", n === 1 ? "h-2" : n === 2 ? "h-3" : "h-4", n <= value ? "bg-ink" : "bg-line group-hover:bg-ink-4")} />
          </button>
        ))}
      </span>
      <span className="w-[92px] text-label text-ink-3" aria-hidden>{WEIGHT_WORD[value]}</span>
    </span>
  );
}

/* ---------- the shortlist ---------- */

function Shortlist({ state, role }: { state: SampleState; role: SampleRoleState }) {
  const result = useMemo(() => searchOf(state, role), [state, role]);
  if (!result) {
    return (
      <Panel title="Shortlist" hint="Patron searches once you've checked the requirements.">
        <p className="text-small text-ink-2">Nobody has been read for this draft yet.</p>
      </Panel>
    );
  }
  const count = result.shortlist.length;
  return (
    <Panel
      title="Shortlist"
      hint={count ? `${count === 1 ? "One person" : count === 2 ? "Two people" : "Three people"} worth meeting, closest match first. Names stay hidden until a student says yes.` : "Nobody cleared the bar this time, so Patron sends no one."}
      aside={
        <InfoTip label="How to read the shortlist">
          Each level is a word, from Not shown to Strong, for how far the work shows a requirement. Each reason names the kind of work behind it. In this sample, Candidate A is the one person who can answer an intro.
        </InfoTip>
      }
    >
      {count ? (
        <ul className="space-y-3">
          {result.shortlist.map((candidate) => (
            <li key={candidate.id}>
              <CandidateCard state={state} role={role} candidate={candidate} requirements={result.requirements} />
            </li>
          ))}
        </ul>
      ) : null}
      {result.shortfall ? <p className={cx("text-small text-ink-2", count ? "mt-4" : undefined)}>{result.shortfall}</p> : null}
    </Panel>
  );
}

function CandidateCard({ state, role, candidate, requirements }: { state: SampleState; role: SampleRoleState; candidate: SampleCandidate; requirements: Requirement[] }) {
  const jane = isJane(candidate);
  // Whatever the search returned, a founder's card never carries a title or a quote.
  const card = anonymous(candidate);
  const revealed = jane && founderSees(state, role.id) === "revealed";
  return (
    <Raised as="article" className="p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-ember text-[11px] font-semibold text-on-ink">{letter(card.alias)}</span>
        <h3 className="text-small font-semibold text-ink">{card.alias}</h3>
        {revealed ? <span className="text-small text-ink-2">{JANE.name}</span> : null}
      </div>
      <p className="mt-2 font-medium leading-snug text-ink">{card.headline}</p>
      <dl className="mt-3 space-y-1.5">
        {requirements.map((r) => {
          const level = card.levels.find((l) => l.requirementId === r.id)?.level ?? 0;
          return (
            <div key={r.id} className="flex items-center justify-between gap-3">
              <dt className="min-w-0 truncate text-label text-ink-2" title={r.text}>
                {r.text}
                {r.kind === "must" ? <span className="text-ink-3">, must have</span> : null}
              </dt>
              <dd className="flex shrink-0 items-center gap-2">
                <LevelBar level={level} />
                <span className="w-[64px] text-label text-ink-3">{LEVEL_WORD[level]}</span>
              </dd>
            </div>
          );
        })}
      </dl>
      <ul className="mt-3 space-y-2.5 border-t border-hairline pt-3">
        {card.why.map((line) => (
          <li key={line.text}>
            <p className="text-small text-ink">{line.text}</p>
            {line.evidence.map((e) => (
              <p key={e.description} className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-label text-ink-3">
                <TrustChip trust={e.trust} short />
                {e.description}
              </p>
            ))}
          </li>
        ))}
      </ul>
      {card.gaps.length ? (
        <div className="mt-3">
          <p className="text-label font-medium text-ink-2">Worth asking about</p>
          <ul className="mt-1 space-y-1">
            {card.gaps.map((gap) => <li key={gap} className="text-label text-ink-3">{gap}</li>)}
          </ul>
        </div>
      ) : null}
      <div className="mt-4 border-t border-hairline pt-3">
        {jane ? <IntroControl state={state} role={role} /> : <p className="text-label text-ink-3">A sample person who can&apos;t answer an intro.</p>}
      </div>
    </Raised>
  );
}

function IntroControl({ state, role }: { state: SampleState; role: SampleRoleState }) {
  const sees = founderSees(state, role.id);
  if (sees === "nothing") {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" disabled={!canRequest(state, role.id)} onClick={() => changeSample((s) => requestIntro(s, role.id))}>Request intro</Button>
        <span className="text-label text-ink-3">Patron asks the student. Their name stays hidden unless they say yes.</span>
      </div>
    );
  }
  if (sees === "anonymous") return <IntroLine pill={<Pill dot>Waiting for the student</Pill>}>Patron asked the student. You&apos;ll see their name here if they say yes.</IntroLine>;
  if (sees === "declined") return <IntroLine pill={<Pill>Declined</Pill>}>The student said no. Patron doesn&apos;t share why.</IntroLine>;
  if (sees === "unavailable") return <IntroLine pill={<Pill>Not available</Pill>}>The student isn&apos;t published right now, so there&apos;s nothing to show.</IntroLine>;
  return (
    <IntroLine pill={<Pill tone="moss"><IconCheck className="-ml-0.5 size-3.5" />Intro approved</Pill>}>
      They said yes. <Link href="/sample/startups?tab=intros" className="font-medium text-ember underline underline-offset-2 hover:text-ember-ink">See their details</Link>
    </IntroLine>
  );
}

function IntroLine({ pill, children }: { pill: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      {pill}
      <span className="text-label text-ink-2">{children}</span>
    </div>
  );
}

/* ---------- intros ---------- */

export function FounderIntros({ state }: { state: SampleState }) {
  const list = introRoles(state);
  if (!list.length) {
    return (
      <EmptyState title="No intros yet" action={<LinkButton href="/sample/startups?tab=roles" variant="primary">Open your roles</LinkButton>}>
        <p className="text-small">Ask for one from a shortlist on the Roles tab. Candidate A is the one person in this sample who can answer.</p>
      </EmptyState>
    );
  }
  return (
    <div className="space-y-4">
      {list.map(({ role }, i) => <IntroPanel key={role.id} state={state} role={role} i={i} />)}
    </div>
  );
}

function IntroPanel({ state, role, i }: { state: SampleState; role: SampleRoleState; i: number }) {
  const sees = founderSees(state, role.id);
  const hint: Record<typeof sees, string> = {
    nothing: "",
    anonymous: "Waiting for the student to answer. Their name stays hidden until they say yes.",
    revealed: "The student said yes. Here's who they are and the work they include right now.",
    declined: "The student said no. Patron doesn't share their name or why.",
    unavailable: "The student isn't published right now, so Patron shows nothing about them.",
  };
  return (
    <Panel i={i} title={`${role.title}, ${roleTypeWord(role.roleType).toLowerCase()}`} hint={hint[sees]}>
      {sees === "revealed" ? <RevealedCard state={state} /> : sees === "anonymous" ? <WaitingCard state={state} role={role} /> : null}
    </Panel>
  );
}

function WaitingCard({ state, role }: { state: SampleState; role: SampleRoleState }) {
  const listed = searchOf(state, role)?.shortlist.find(isJane) ?? null;
  const found = listed ?? janeCard(state);
  if (!found) return <p className="text-small text-ink-2">Nothing from their work is included right now.</p>;
  const card = anonymous(found);
  return (
    <Raised as="article" className="p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <RevealFace locked name="" size={28} />
          <span className="text-small font-semibold text-ink">{card.alias}</span>
        </div>
        <Pill dot>Waiting for the student</Pill>
      </div>
      <p className="mt-3 font-medium leading-snug text-ink">{card.headline}</p>
      <ul className="mt-3 space-y-2">
        {card.why.map((line) => (
          <li key={line.text}>
            <p className="text-small text-ink">{line.text}</p>
            {line.evidence.map((e) => (
              <p key={e.description} className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-label text-ink-3">
                <TrustChip trust={e.trust} short />
                {e.description}
              </p>
            ))}
          </li>
        ))}
      </ul>
    </Raised>
  );
}

/** What an approved founder gets: the name and email, and the evidence the student includes now. */
function RevealedCard({ state }: { state: SampleState }) {
  const card = janeCard(state);
  const graph = useMemo(() => founderGraph(state), [state]);
  const model = useMemo(() => buildModel(graph), [graph]);
  const hidden = useMemo(() => new Set<string>(), []);
  const [target, setTarget] = useState<FlowTarget | null>(null);
  const work = model.work;
  return (
    <Raised as="article" className="relative overflow-hidden p-4 sm:p-5">
      <span aria-hidden className="absolute inset-x-0 top-0 h-[3px] bg-moss" />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3.5">
          <RevealFace locked={false} name={JANE.name} size={40} />
          <div className="min-w-0">
            <p className="text-heading font-semibold text-ink">{JANE.name}</p>
            <p className="mt-0.5 flex items-center gap-2 text-small text-ink-2">
              <IconMail className="size-3.5 shrink-0 text-ink-3" />
              {JANE.email}
            </p>
          </div>
        </div>
        <Pill tone="moss"><IconCheck className="-ml-0.5 size-3.5" />Intro approved</Pill>
      </div>
      {card ? (
        <>
          <p className="mt-4 font-medium leading-snug text-ink">{card.headline}</p>
          <Divider className="mt-4" />
          <p className="mt-4 text-small font-semibold text-ink">Evidence they include now</p>
          <ul className="mt-2 divide-y divide-hairline">
            {card.why.map((line) => (
              <li key={line.text} className="py-3 first:pt-1">
                <p className="text-small text-ink">{line.text}</p>
                {line.evidence.map((e) => (
                  <div key={e.description} className="mt-1.5">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-label text-ink-3">
                      <TrustChip trust={e.trust} short />
                      {e.title}
                    </p>
                    {e.quote ? <p className="mt-1 border-l-2 border-hairline pl-3 text-small text-ink-2">&quot;{e.quote}&quot;</p> : null}
                  </div>
                ))}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-4 text-small text-ink-2">They include no work in matching right now, so there&apos;s no evidence to show.</p>
      )}
      {work.length ? (
        <>
          <Divider className="mt-2" />
          <p className="mt-4 text-small font-semibold text-ink">Work you can open</p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {work.map((w) => (
              <li key={w.id}>
                <button type="button" onClick={() => setTarget({ kind: "work", id: w.id })} className="rounded-control border border-hairline px-3 py-1.5 text-small text-ink hover:border-ink-3">
                  {w.label}
                </button>
              </li>
            ))}
          </ul>
          <details className="mt-4">
            <summary className="cursor-pointer text-small font-medium text-ember underline underline-offset-2 hover:text-ember-ink">See their full profile</summary>
            <ProfileExplorer readOnly model={model} hidden={hidden} onOpen={setTarget} />
          </details>
        </>
      ) : null}
      <EvidenceDrawer readOnly target={target} model={model} hidden={hidden} onClose={() => setTarget(null)} />
    </Raised>
  );
}

/* ---------- what Patron learned ---------- */

export function FounderLearned({ state }: { state: SampleState }) {
  const searched = state.roles.filter((r) => r.searched);
  return (
    <Panel
      title="What Patron learned"
      hint="One note, from the reasons you gave about someone's work. It changes only your own searches."
      aside={
        <InfoTip label="About notes">
          A note describes a kind of work, never one person. It never changes how Patron reads a student for any other startup, and you can switch it off at any time.
        </InfoTip>
      }
    >
      <div className="flex items-start justify-between gap-4 rounded-card border border-hairline bg-surface p-4">
        <div className="min-w-0">
          <p className="text-body text-ink">{NOTE_TEXT}</p>
          <p className="mt-1 text-label text-ink-3">{state.noteOn ? "On. Patron uses it in every search for your roles." : "Off. Patron leaves it out of your searches."}</p>
        </div>
        <Toggle on={state.noteOn} onChange={(on) => changeSample((s) => setNote(s, on))} label="Use this note in your searches" />
      </div>
      <p className="mt-4 text-small font-semibold text-ink">What it does to your shortlists now</p>
      <ul className="mt-2 space-y-1.5">
        {searched.map((role) => <li key={role.id} className="text-small text-ink-2">{noteLine(state, role)}</li>)}
      </ul>
    </Panel>
  );
}

function noteLine(state: SampleState, role: SampleRoleState): string {
  const { joins, leaves } = noteEffect(state, role);
  const name = `For the ${role.title} role`;
  if (!joins.length) return `${name}, your shortlist is the same with the note on or off.`;
  if (state.noteOn) return `${name}, the note keeps ${joins.length === 1 ? "one person" : `${joins.length} people`} off your shortlist, because only people inside a course used their project.`;
  const joined = `${name}, ${joins[0]} clears the bar with the note off and is on your shortlist.`;
  return leaves.length ? `${joined} Patron sends three people at most, so ${leaves[0]} comes off it.` : joined;
}
