"use client";

/**
 * The sample startup's tabs: its roles with the requirement controls and the shortlist, its intros, and the one note
 * Patron learned. Every shortlist comes from the shared search (../demo/matching.ts) through ./workflow.ts.
 *
 * Before the student says yes, nothing here carries her name, email, a title, a quote or a link. Candidate A's card
 * is passed through `anonymous` before it is drawn, whatever the search returned.
 */
import Link from "next/link";
import { useMemo, useState } from "react";
import { SampleSchedule, SampleStartupWorkspace } from "../sample-startup/workspace";
import { RoleQualities } from "../sample-startup/role-qualities";
import { SAMPLE_MAX_DRAFTS, SAMPLE_TEXT_MAX, SAMPLE_TITLE_MAX, type SampleRoleState, type SampleRoleType, type SampleState } from "@/core/patron-sample";
import { IconCheck, IconEyeOff, IconMail, IconPlus } from "../icons";
import { Raised } from "../kit";
import { InfoTip } from "../kit/info-tip";
import { Panel } from "../kit/tool";
import { RevealFace } from "../face-reveal";
import { EvidenceDrawer } from "../student/evidence-drawer";
import { ProfileExplorer } from "../student/profile-explorer";
import type { FlowTarget } from "../student/profile-flow";
import { buildModel } from "../student/profile-model";
import { Button, Divider, EmptyState, Field, LinkButton, Pill, TextArea, TextInput, TrustChip, cx, roleTypeWord } from "../ui";
import { Segmented, Toggle } from "../ui-client";
import { LEFT_OUT } from "../home/sample";
import { changeSample } from "./store";
import {
  JANE, anonymous, candidateAlias, candidateLink, draftCount, founderGraph, founderSees, introRoles, isSampleRole,
  janeCard, noteEffect, saveDraft, searchOf, searchRole, setNote, setReviewed, setRoleType,
} from "./workflow";

/** The founder's one note, as the shared search applies it. */
const NOTE_TEXT = "A shipped project has people using it outside a course.";

const ROLE_TYPES: Array<{ value: SampleRoleType; label: string }> = [
  { value: "full_time", label: "Full-time" },
  { value: "internship", label: "Internship" },
];

/* ---------- roles ---------- */

interface FounderProps {
  state: SampleState;
  role: SampleRoleState;
  setOpenId: (id: string) => void;
  candidateId?: string;
}

export function FounderRoles({ state, role, setOpenId, candidateId }: FounderProps) {
  const [composing, setComposing] = useState(false);
  const intros = introRoles(state);
  const full = draftCount(state) >= SAMPLE_MAX_DRAFTS;

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[230px_minmax(0,1fr)]">
      <nav aria-label="Your roles" className="min-w-0">
        <ul className="no-scrollbar -mx-6 flex gap-2 overflow-x-auto px-6 py-1 xl:mx-0 xl:block xl:space-y-2 xl:overflow-visible xl:p-0">
          {state.roles.map((r) => {
            const active = !composing && r.id === role.id;
            const count = intros.filter((intro) => intro.role.id === r.id).length;
            return (
              <li key={r.id} className="shrink-0">
                <button
                  type="button"
                  aria-current={active ? "true" : undefined}
                  onClick={() => { setOpenId(r.id); setComposing(false); }}
                  className={cx("w-[220px] rounded-card border p-3.5 text-left transition-colors duration-150 xl:w-full", active ? "border-ember bg-ember-soft" : "border-hairline bg-raised hover:border-line")}
                >
                  <span className="block truncate text-small font-semibold text-ink">{r.title}</span>
                  <span className="mt-1 block text-label text-ink-3">
                    {roleTypeWord(r.roleType)}, {r.searched ? "searched" : r.reviewed ? "checked, not searched yet" : "draft"}
                    {count ? <span className="text-ember">, {count} {count === 1 ? "intro" : "intros"}</span> : null}
                  </span>
                </button>
              </li>
            );
          })}
          <li className="shrink-0 xl:pt-1">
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
            <div className="flex flex-wrap items-center gap-3">
              <Segmented label="Kind of role" value={role.roleType} onChange={(t) => changeSample((s) => setRoleType(s, role.id, t))} options={ROLE_TYPES} />
              <InfoTip label="How a sample role works">
                Patron compares the qualities you choose with evidence it read ahead of time. The kind of role decides which students are open to it.
              </InfoTip>
            </div>
            <SampleStartupWorkspace key={role.id} state={state} role={role} candidateId={candidateId} />
            <RoleDetail role={role} />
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
  return (
    <div>
      {!sample ? (
        <details className="mt-4 rounded-card border border-hairline px-4 py-3">
          <summary className="cursor-pointer text-small font-medium text-ink">Your post, as you typed it</summary>
          <p className="mt-2 whitespace-pre-wrap break-words text-small text-ink-2">{role.text}</p>
          <p className="mt-2 text-label text-ink-3">The sample keeps your original post here for reference. You can edit the four recorded qualities in the role description.</p>
        </details>
      ) : null}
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
    </div>
  );
}

/* ---------- intros ---------- */

export function FounderIntros({ state, candidateId, roleId }: { state: SampleState; candidateId?: string; roleId?: string }) {
  const list = introRoles(state);
  const first = (item: typeof list[number]) => item.role.id === roleId && item.candidateId === candidateId;
  if (candidateId) list.sort((a, b) => Number(first(b)) - Number(first(a)));
  if (!list.length) {
    return (
      <EmptyState title="No intros yet" action={<LinkButton href="/sample/startups?tab=roles" variant="primary">Open your roles</LinkButton>}>
        <p className="text-small">Ask for one from a shortlist on the Roles tab.</p>
      </EmptyState>
    );
  }
  return (
    <div className="space-y-4">
      {list.map(({ role, key, candidateId }, i) => <IntroPanel key={key} state={state} role={role} candidateId={candidateId} i={i} />)}
    </div>
  );
}

function IntroPanel({ state, role, candidateId, i }: { state: SampleState; role: SampleRoleState; candidateId: string; i: number }) {
  const sees = founderSees(state, role.id, candidateId);
  const jane = candidateId === "c1";
  const target = candidateLink(role.id, candidateId);
  const listed = searchOf(state, role)?.shortlist.find((card) => card.id === candidateId);
  const hint: Record<typeof sees, string> = {
    nothing: "",
    anonymous: "Waiting for the student to answer.",
    revealed: jane ? "The student approved your intro. You can see the work they include right now." : "The student approved your intro. This sample uses an alias for them.",
    declined: "The student declined. Their name and reason stay private.",
    unavailable: "This student is unavailable.",
  };
  return (
    <Panel i={i} title={`${candidateAlias(candidateId)} - ${role.title}, ${roleTypeWord(role.roleType).toLowerCase()}`} hint={hint[sees]}>
      {sees === "revealed" && jane ? <RevealedCard state={state} /> : null}
      {sees === "anonymous" && jane ? <WaitingCard state={state} role={role} /> : null}
      <div className="mt-3 flex flex-wrap gap-4 text-small text-ember underline underline-offset-2">
        {listed && <Link href={`/sample/startups?tab=roles${target}`}>View profile</Link>}
        {sees !== "unavailable" && <Link href={`/sample/students?tab=intros${target}`}>Preview candidate view</Link>}
      </div>
      <SampleSchedule state={state} role={role} candidateId={candidateId} />
    </Panel>
  );
}

function WaitingCard({ state, role }: { state: SampleState; role: SampleRoleState }) {
  const found = searchOf(state, role)?.shortlist.find((person) => person.id === "c1");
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

export function FounderLearned({ state, role, setOpenId }: FounderProps) {
  const searched = state.roles.filter((r) => r.searched);
  return (
    <div className="space-y-4">
      {state.roles.length > 1 && <label className="flex flex-wrap items-center gap-3 text-small font-medium">
        Role
        <select value={role.id} className="min-w-0 max-w-full rounded-control border border-line bg-raised px-3 py-2" onChange={(event) => setOpenId(event.target.value)}>
          {state.roles.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
      </label>}
      <RoleQualities role={role} state={state} />
      <Panel
        title="What Patron learned from feedback"
        hint="This example shows how a note about someone's work affects your searches."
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
    </div>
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
