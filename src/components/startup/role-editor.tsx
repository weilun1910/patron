"use client";

/**
 * Where a founder says what they are looking for. Patron drafts the requirements from the posting;
 * this is where they get rewritten until they sound like the founder.
 */
import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { IconArrowUpRight, IconBothSides, IconEyeOff, IconLightbulb, IconLock, IconPlus, IconQuote, IconTrash } from "../icons";
import { dismissSuggestionAction } from "@/app/actions";
import type { Activity, Requirement, Role, RoleSpec } from "@/core/types";
import { ACTIVITIES, ACTIVITY_LABEL, ACTIVITY_MAX, suggestActivities } from "@/core/activities";
import type { FounderNoteView } from "@/learning/lines";
import { Button, Card, Heading, Hint, TextArea, TextInput, cx, roleTypeWord } from "../ui";
import { ErrorNote, Segmented, arrive, useAct } from "../ui-client";
import { Arrive, Raised } from "../kit";
import { PanelHead } from "../kit/tool";

const DEFAULT_QUESTIONS = [
  "Think of the best person you've worked with in a role like this. What had they already done?",
  "What would make you say yes after one conversation?",
  "What looks good on paper but doesn't matter here?",
];

const WEIGHT_WORD: Record<number, string> = { 1: "Matters a little", 2: "Matters", 3: "Matters a lot" };

export interface RoleDraft {
  title: string;
  type: Role["type"];
  location: string;
  shortlistSize: number;
  spec: RoleSpec;
}

/** Whether an edited requirement still says roughly what the saved one did (most of its longer words survive). */
function sameGist(before: string, after: string): boolean {
  const words = (t: string) => new Set(t.toLowerCase().match(/[a-z0-9]{4,}/g) ?? []);
  const a = words(before);
  const b = words(after);
  if (!a.size || !b.size) return false;
  let shared = 0;
  for (const w of a) if (b.has(w)) shared += 1;
  return shared / Math.max(a.size, b.size) >= 0.6;
}

function toDraft(role: Role): RoleDraft {
  const asked = role.spec.greatLooksLike ?? [];
  const questions = asked.length ? asked : DEFAULT_QUESTIONS.map((question) => ({ question, answer: "" }));
  return { title: role.title, type: role.type, location: role.location, shortlistSize: role.shortlistSize, spec: { ...role.spec, greatLooksLike: questions.slice(0, 3), notUsed: role.spec.notUsed ?? [] } };
}

/** What gets saved: empty requirements and unanswered questions are dropped. */
function clean(draft: RoleDraft): RoleDraft {
  return {
    ...draft,
    title: draft.title.trim(),
    location: draft.location.trim(),
    spec: {
      ...draft.spec,
      requirements: draft.spec.requirements.filter((r) => r.text.trim()).map((r) => ({ ...r, text: r.text.trim() })),
      greatLooksLike: draft.spec.greatLooksLike.filter((q) => q.answer.trim()).map((q) => ({ question: q.question, answer: q.answer.trim() })),
    },
  };
}

export function RoleEditor({
  role,
  restore,
  verified,
  startupHref,
  hasShortlist,
  busy,
  error,
  onSave,
  onFind,
  onCancel,
  suggestions = [],
}: {
  role: Role;
  /** What the founder had written when a save failed. Shown instead of the saved role so nothing is lost. */
  restore?: RoleDraft | null;
  verified: boolean;
  startupHref: string;
  hasShortlist: boolean;
  busy: boolean;
  error: string | null;
  onSave: (draft: RoleDraft) => void;
  onFind: (draft: RoleDraft, changed: boolean) => void;
  onCancel?: () => void;
  /** Open suggestions from the founder's feedback on this role (src/learning/learn.ts). */
  suggestions?: FounderNoteView[];
}) {
  const initial = useMemo(() => toDraft(role), [role]);
  // A handed-back draft had its unanswered questions dropped when it was sent, so those come back from the saved role.
  const [draft, setDraft] = useState<RoleDraft>(() => (restore ? { ...restore, spec: { ...restore.spec, greatLooksLike: restore.spec.greatLooksLike.length ? restore.spec.greatLooksLike : initial.spec.greatLooksLike } } : initial));
  const [details, setDetails] = useState(false);
  // The line being written. Its card takes the focus ring, so the ring isn't drawn tight around the words inside it.
  const [writing, setWriting] = useState<string | null>(null);
  // The posting is context, so it stays short until asked for. The requirements below are the thing to edit.
  const [posting, setPosting] = useState(false);
  const dirty = JSON.stringify(clean(draft)) !== JSON.stringify(clean(initial));
  const reqs = draft.spec.requirements;
  const usable = reqs.filter((r) => r.text.trim());
  const musts = usable.filter((r) => r.kind === "must").length;

  // Patron's guess from the posting. It is only offered, never saved, until the founder picks.
  const guess = useMemo(() => suggestActivities(role.spec), [role.spec]);
  const setSpec = (patch: Partial<RoleSpec>) => setDraft((d) => ({ ...d, spec: { ...d.spec, ...patch } }));
  const setReq = (id: string, patch: Partial<Requirement>) => setSpec({ requirements: reqs.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  // "Shown by ..." was written for the saved wording, and matching reads it too. A small edit keeps it; once
  // the requirement says something else, the hint goes, so it can't describe proof for the old one.
  const setReqText = (id: string, text: string) => {
    const was = initial.spec.requirements.find((r) => r.id === id);
    setReq(id, { text, evidenceHint: was && sameGist(was.text, text) ? was.evidenceHint : "" });
  };
  const addReq = () => setSpec({ requirements: [...reqs, { id: `new-${Date.now().toString(36)}`, text: "", kind: "nice", weight: 2, evidenceHint: "" }] });

  let blocked: string | null = null;
  if (!verified) blocked = "Verify your work email first. Students only see requests from verified startups.";
  else if (usable.length < 2) blocked = "Write at least two requirements so there is something to check work against.";
  else if (musts === 0) blocked = "Mark at least one requirement as a must have. That is what sets the bar.";

  return (
    <>
      <PanelHead
        wide
        title="What you're looking for"
        hint="Each line is something a person has done, so Patron can check it against real work. Rewrite them until they sound like you."
        aside={
          <Button aria-expanded={details} onClick={() => setDetails((v) => !v)}>
            {details ? "Done" : "Edit title and details"}
          </Button>
        }
      />
      <AnimatePresence initial={false}>
        {details ? (
          // The padding keeps the fields' focus borders inside the box that clips the unfolding.
          <motion.div key="details" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={arrive} className="-mx-1 overflow-hidden px-1">
            <div className="grid max-w-[784px] gap-3 pb-1 pt-4 sm:grid-cols-[1fr_1fr_auto]">
              <TextInput value={draft.title} onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))} placeholder="Role title" aria-label="Role title" />
              <TextInput value={draft.location} onChange={(e) => setDraft((d) => ({ ...d, location: e.target.value }))} placeholder="Location" aria-label="Location" />
              <Segmented
                label="Kind of role"
                value={draft.type}
                onChange={(type) => setDraft((d) => ({ ...d, type }))}
                options={[
                  { value: "full_time", label: roleTypeWord("full_time") },
                  { value: "internship", label: roleTypeWord("internship") },
                ]}
              />
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          {/* The lines themselves: each one a card the founder rewrites, weighs or removes. */}
          <Arrive i={2} className="space-y-3">
            <AnimatePresence initial={false}>
              {reqs.map((r) => (
                <motion.div key={r.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98 }} transition={arrive}>
                  <Raised on={writing === r.id} className="p-4 md:p-5">
                    <TextArea
                      bare
                      value={r.text}
                      autoFocus={r.id.startsWith("new-") && !r.text}
                      onChange={(e) => setReqText(r.id, e.target.value)}
                      onFocus={() => setWriting(r.id)}
                      onBlur={() => setWriting((id) => (id === r.id ? null : id))}
                      placeholder="Has built and shipped something real people used"
                      aria-label="Requirement"
                      className="font-medium leading-snug focus-visible:outline-none!"
                    />
                    {r.evidenceHint ? <p className="mt-1.5 text-label text-ink-3">Shown by {r.evidenceHint.replace(/\.$/, "")}</p> : null}
                    {/* On a phone the choice takes the first row, so how much it matters and the bin always share the second. */}
                    <div className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-2">
                      <span className="basis-full sm:basis-auto">
                        <Segmented
                          size="sm"
                          label="How firm this is"
                          value={r.kind}
                          onChange={(kind) => setReq(r.id, { kind })}
                          options={[
                            { value: "must", label: "Must have" },
                            { value: "nice", label: "Nice to have" },
                          ]}
                        />
                      </span>
                      <Weight value={r.weight} onChange={(weight) => setReq(r.id, { weight })} />
                      <span className="flex-1" />
                      <button type="button" aria-label="Remove this requirement" onClick={() => setSpec({ requirements: reqs.filter((x) => x.id !== r.id) })} className="grid size-8 place-items-center rounded-full text-ink-3 transition-colors hover:bg-sunken hover:text-rust">
                        <IconTrash className="size-3.5" />
                      </button>
                    </div>
                  </Raised>
                </motion.div>
              ))}
            </AnimatePresence>
            {reqs.length < 8 ? (
              <button type="button" onClick={addReq} className="flex h-12 w-full items-center gap-2 rounded-card border border-dashed border-line px-4 text-small font-medium text-ink-2 transition-colors hover:border-ink-3 hover:bg-raised hover:text-ink md:px-5">
                <IconPlus className="size-4" />
                Add a requirement
              </button>
            ) : null}
          </Arrive>

          <Arrive as="section" i={3} className="mt-9 border-t border-hairline pt-7">
            <Heading as="h3">What does great look like?</Heading>
            <Hint className="mt-1.5 max-w-[62ch]">Answer any of these in a sentence or two. Patron folds your answers into the requirements when you search.</Hint>
            <div className="mt-6 space-y-5">
              {draft.spec.greatLooksLike.map((q, i) => (
                <label key={i} className="block">
                  <span className="text-small font-medium text-ink">{q.question}</span>
                  <TextArea
                    value={q.answer}
                    rows={2}
                    onChange={(e) => setSpec({ greatLooksLike: draft.spec.greatLooksLike.map((x, j) => (j === i ? { ...x, answer: e.target.value } : x)) })}
                    placeholder="Optional"
                    className="mt-2 min-h-[68px] text-small"
                  />
                </label>
              ))}
            </div>
          </Arrive>

          <Arrive as="section" i={3} className="mt-9 border-t border-hairline pt-7">
            <Activities value={draft.spec.activities} suggested={guess} onChange={(activities) => setSpec({ activities })} />
          </Arrive>

          {/* Where the lines came from. It is context, so it comes after the things to edit and stays short until asked for. */}
          <Arrive as="section" i={4} className="mt-9 border-t border-hairline pt-7">
            <Heading as="h3">What Patron read in the posting</Heading>
            <p className={cx("mt-2 max-w-[68ch] text-ink-2", !posting && "line-clamp-2")}>{draft.spec.summary}</p>
            <AnimatePresence initial={false}>
              {posting && draft.spec.outcomes.length ? (
                <motion.ul key="outcomes" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={arrive} className="space-y-1.5 overflow-hidden">
                  {draft.spec.outcomes.map((o, i) => (
                    <li key={i} className={cx("flex gap-2.5 text-small text-ink-2", i === 0 && "pt-3")}>
                      <span className="mt-[9px] h-px w-3 shrink-0 bg-line" />
                      <span>{o}</span>
                    </li>
                  ))}
                </motion.ul>
              ) : null}
            </AnimatePresence>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
              <button type="button" onClick={() => setPosting((v) => !v)} aria-expanded={posting} className="rounded-sm text-small font-medium text-ink-2 underline decoration-line underline-offset-2 hover:text-ink">
                {posting ? "Show less" : "Show everything Patron read"}
              </button>
              {role.sourceUrl ? (
                <a href={role.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 rounded-sm text-small font-medium text-ink-2 underline decoration-line underline-offset-2 hover:text-ink">
                  Open the posting
                  <IconArrowUpRight className="size-3.5" />
                </a>
              ) : null}
            </div>
          </Arrive>
        </div>

        <Arrive as="aside" i={3} className="space-y-3 lg:sticky lg:top-20 lg:self-start">
          {/* The one thing to do on this page, kept beside the lines while they are edited. */}
          <Raised className="p-5">
            <p className="font-semibold leading-snug text-ink">How many people do you want to meet?</p>
            <div className="mt-3">
              <Segmented
                label="How many people"
                value={String(draft.shortlistSize) as "1" | "2" | "3"}
                onChange={(v) => setDraft((d) => ({ ...d, shortlistSize: Number(v) }))}
                options={[
                  { value: "1", label: "One" },
                  { value: "2", label: "Up to two" },
                  { value: "3", label: "Up to three" },
                ]}
              />
            </div>
            <p className="mt-3 text-label text-ink-3">Your shortlist can be shorter than this, or empty, if fewer people clear the bar.</p>
            <div className="mt-5 flex flex-col gap-2">
              <Button variant="primary" size="lg" disabled={busy || !!blocked} onClick={() => onFind(clean(draft), dirty)}>
                {hasShortlist ? "Search again" : "Find people"}
              </Button>
              {dirty ? (
                <Button variant="secondary" disabled={busy} onClick={() => onSave(clean(draft))}>
                  {busy ? "Saving" : "Save without searching"}
                </Button>
              ) : null}
              {onCancel ? (
                <Button variant="quiet" disabled={busy} onClick={onCancel}>
                  Back to the shortlist
                </Button>
              ) : null}
            </div>
            {blocked ? (
              <p className="mt-3 text-label text-ink-2">
                {blocked}{" "}
                {!verified ? (
                  <a href={startupHref} className="rounded-sm font-medium underline decoration-line underline-offset-2 hover:text-ink">
                    Verify now
                  </a>
                ) : null}
              </p>
            ) : null}
            <ErrorNote>{error}</ErrorNote>
          </Raised>

          {suggestions.length ? (
            <Raised className="p-5">
              <p className="flex items-center gap-1.5 text-small font-semibold text-ink">
                <IconLightbulb className="size-3.5 text-ink-3" />
                Suggested from your feedback
              </p>
              <p className="mt-1 text-label text-ink-3">These came from reasons you gave about people for this role. Nothing changes until you add one.</p>
              <ul className="mt-4 space-y-4">
                {suggestions.map((n) => (
                  <Suggestion key={n.id} note={n} requirements={reqs} onAdd={(text) => setSpec({ requirements: [...reqs, { id: `new-${Date.now().toString(36)}`, text, kind: "nice", weight: 2, evidenceHint: "" }] })} onChange={setReq} />
                ))}
              </ul>
            </Raised>
          ) : null}

          {/* A record to read, not something to act on, so it is a flat card. */}
          <AnimatePresence initial={false}>
            {draft.spec.notUsed.length ? (
              <motion.div key="not-used" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={arrive}>
                <Card className="p-5">
                  <p className="flex items-center gap-1.5 text-small font-semibold text-ink">
                    <IconEyeOff className="size-3.5 text-ink-3" />
                    Left out of matching
                  </p>
                  <p className="mt-1 text-label text-ink-3">Patron only matches on work a person has done, so it set these lines from the posting aside. Each one says why.</p>
                  <ul className="mt-4 space-y-3">
                    {draft.spec.notUsed.map((n, i) => (
                      <li key={i}>
                        <p className="text-small text-ink-2 line-through decoration-line">{n.text}</p>
                        <p className="mt-0.5 text-label text-ink-3">{n.why}</p>
                      </li>
                    ))}
                  </ul>
                </Card>
              </motion.div>
            ) : null}
          </AnimatePresence>

          <div className="space-y-3.5 px-1 pt-2">
            <How icon={<IconBothSides className="size-3.5" />} title="Both sides are checked first">
              A student who isn&apos;t open to this kind of role, or to a company like yours, is never shown.
            </How>
            <How icon={<IconQuote className="size-3.5" />} title="Patron checks claims against real work">
              Patron checks each requirement against repos, live products, papers and the exact words in them. A line on a resume can&apos;t clear a must have on its own.
            </How>
            <How icon={<IconLock className="size-3.5" />} title="Names come after a yes">
              You see the reasons and the evidence first. A student&apos;s name appears only when they approve your intro.
            </How>
          </div>
        </Arrive>
      </div>
    </>
  );
}

/**
 * One suggestion from feedback. Adding it changes the founder's draft, like any edit here, and it counts once they
 * save or search. "Not now" is saved straight away and leaves the role alone.
 */
function Suggestion({
  note: n,
  requirements,
  onAdd,
  onChange,
}: {
  note: FounderNoteView;
  requirements: Requirement[];
  onAdd: (text: string) => void;
  onChange: (id: string, patch: Partial<Requirement>) => void;
}) {
  const [act, busy, error] = useAct();
  const [taken, setTaken] = useState(false);
  const action = n.suggestion?.action;
  const req = action === "add" ? undefined : requirements.find((q) => q.id === n.requirementId);
  const fits = action === "add" ? !!n.suggestion?.text : !!req && req.text.trim() === (n.requirementText ?? "").trim();
  const already = action === "add" ? requirements.some((q) => q.text.trim().toLowerCase() === (n.suggestion?.text ?? "").trim().toLowerCase()) : action === "must" ? req?.kind === "must" : (req?.weight ?? 0) >= 3;
  const ask =
    action === "add"
      ? `Add "${n.suggestion?.text ?? ""}" as a requirement?`
      : action === "must"
        ? `You passed on people who didn't show "${n.requirementText ?? ""}", which is a nice to have right now.`
        : `You passed on people who didn't show "${n.requirementText ?? ""}".`;
  const add = () => {
    if (action === "add") onAdd(n.suggestion?.text ?? "");
    else if (req && action === "must") onChange(req.id, { kind: "must" });
    else if (req) onChange(req.id, { weight: 3 });
    setTaken(true);
  };
  return (
    <li>
      <p className="text-small text-ink">{ask}</p>
      <p className="mt-0.5 text-label text-ink-3">{n.text}</p>
      {taken || already ? (
        <p className="mt-1.5 text-label text-moss-ink">{already && !taken ? "Your list already does this. Save to keep it." : "Added below. Save or search to keep it."}</p>
      ) : !fits ? (
        <p className="mt-1.5 text-label text-ink-3">That requirement has changed since, so this suggestion no longer fits.</p>
      ) : null}
      {!taken && !already ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {fits ? (
            <Button size="sm" variant="secondary" disabled={busy} onClick={add}>
              {action === "add" ? "Add it" : action === "must" ? "Make it a must have" : "Make it matter a lot"}
            </Button>
          ) : null}
          <Button size="sm" variant="quiet" disabled={busy} onClick={() => act(() => dismissSuggestionAction(n.id))}>
            Not now
          </Button>
        </div>
      ) : null}
      <ErrorNote>{error}</ErrorNote>
    </li>
  );
}

function Weight({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className="inline-flex items-end gap-[3px]" role="radiogroup" aria-label="How much this matters">
        {[1, 2, 3].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={WEIGHT_WORD[n]}
            onClick={() => onChange(n)}
            className="group grid h-6 w-3 place-items-end"
          >
            <span className={cx("w-[7px] rounded-[2px] transition-colors", n === 1 ? "h-2" : n === 2 ? "h-3" : "h-4", n <= value ? "bg-ink" : "bg-hairline group-hover:bg-line")} />
          </button>
        ))}
      </span>
      <span className="text-label text-ink-3">{WEIGHT_WORD[value] ?? WEIGHT_WORD[2]}</span>
    </span>
  );
}

function How({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-2.5">
      <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-sunken text-ink-2">{icon}</span>
      <div>
        <p className="text-small font-medium text-ink">{title}</p>
        <p className="text-label text-ink-3">{children}</p>
      </div>
    </div>
  );
}

/**
 * What the hire will spend most of their time on, from the same list students pick from. Nothing is chosen until the
 * founder chooses, so a guess from the posting is offered with one button rather than filled in.
 */
function Activities({ value, suggested, onChange }: { value: Activity[] | undefined; suggested: Activity[]; onChange: (next: Activity[]) => void }) {
  const picked = value ?? [];
  const toggle = (a: Activity) => onChange(picked.includes(a) ? picked.filter((x) => x !== a) : ACTIVITIES.filter((x) => x === a || picked.includes(x)));
  const offer = !value?.length && suggested.length > 0;
  return (
    <>
      <Heading as="h3">What will this person spend most of their time on?</Heading>
      <Hint className="mt-1.5 max-w-[62ch]">Pick up to three. Students pick from the same list, so this tells Patron who wants to do this work. It changes the order of people who clear the bar, never who clears it.</Hint>
      <div className="mt-4 flex flex-wrap gap-1.5" role="group" aria-label="Kinds of work">
        {ACTIVITIES.map((a) => {
          const on = picked.includes(a);
          const full = !on && picked.length >= ACTIVITY_MAX;
          return (
            <button
              key={a}
              type="button"
              role="checkbox"
              aria-checked={on}
              disabled={full}
              onClick={() => toggle(a)}
              className={cx(
                "inline-flex h-8 items-center rounded-full border px-3.5 text-small font-medium transition-colors duration-150",
                on ? "border-ink bg-ink text-on-ink" : "border-line bg-raised text-ink-2 hover:border-ink-3 hover:text-ink",
                full && "cursor-not-allowed opacity-50 hover:border-line hover:text-ink-2",
              )}
            >
              {ACTIVITY_LABEL[a]}
            </button>
          );
        })}
      </div>
      {offer ? (
        <p className="mt-3 text-label text-ink-2">
          From the posting it looks like {suggested.map((a) => ACTIVITY_LABEL[a].toLowerCase()).join(", ")}.{" "}
          <button type="button" onClick={() => onChange(suggested)} className="rounded-sm font-medium underline decoration-line underline-offset-2 hover:text-ink">
            Use these
          </button>
        </p>
      ) : null}
    </>
  );
}
