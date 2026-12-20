"use client";

/**
 * The founder's intros. Before a student says yes, the founder sees only the alias, the anonymized headline
 * and the reasons. After the yes, the redaction bars lift and the name and email appear.
 * Identity shown here only ever comes from `intro.revealed`, which the server fills for approved intros.
 */
import { useEffect, useState } from "react";
import { IconCheck, IconClock, IconMail, IconPerson } from "../icons";
import type { FounderIntro } from "@/match/views";
import type { FounderNoteView } from "@/learning/lines";
import { endIntroAction, recordOutcomeAction, saveHireReasonAction, submitCheckInAction, undoEndingAction, undoOutcomeAction } from "@/app/actions";
import { founderEndingLine, type EndedBy } from "@/intros/lines";
import { Button, LinkButton, Pill, Redacted, TextArea, buttonClass, cx, timeAgo } from "../ui";
import { ErrorNote, Reveal, useAct } from "../ui-client";
import { ReasonResult } from "./note-card";
import { ReasonStarters } from "./reason-starters";
import { onlyStarter } from "@/learning/starters";
import { Avatar } from "../faces";
import { RevealFace } from "../face-reveal";
import { Arrive, Raised, Well } from "../kit";
import { PanelHead } from "../kit/tool";

type Stage = FounderIntro["stage"];
/** Each role's requirements, by role id, for "Which part of the role was it about?". */
type Requirements = Record<string, Array<{ id: string; text: string }>>;

const STEPS: Array<{ stage: Exclude<Stage, "none">; label: string }> = [
  { stage: "conversation", label: "First conversation" },
  { stage: "interviewed", label: "Interviewed" },
  { stage: "offer", label: "Offer" },
  { stage: "hired", label: "Hired" },
];
const RANK: Record<Stage, number> = { none: 0, conversation: 1, interviewed: 2, offer: 3, hired: 4 };

export function IntrosList({ intros, startupId, requirements = {} }: { intros: FounderIntro[]; startupId: string; requirements?: Requirements }) {
  const introduced = intros.filter((i) => i.status === "approved");
  // Someone who can no longer be asked (they unpublished, or blocked this company) isn't being waited on.
  const waiting = intros.filter((i) => i.status === "requested" && !i.unavailable);
  const earlier = intros.filter((i) => i.status === "declined" || i.status === "withdrawn" || i.status === "closed" || (i.status === "requested" && !!i.unavailable));

  return (
    <div className="space-y-6 wrap-anywhere">
      {introduced.length ? (
        <Group title="Introduced" count={introduced.length} hint="They said yes. Their name and email are open to you now, and so is their full profile for as long as they keep it shared.">
          {introduced.map((i, n) => (
            <IntroducedCard key={i.id} intro={i} startupId={startupId} primary={introduced.length === 1} order={n} requirements={requirements[i.role.id] ?? []} />
          ))}
        </Group>
      ) : null}
      {waiting.length ? (
        <Group title="Waiting for them" count={waiting.length} hint="They can see who you are and what caught your eye. You see their name only if they approve.">
          {waiting.map((i) => (
            <WaitingCard key={i.id} intro={i} />
          ))}
        </Group>
      ) : null}
      {earlier.length ? (
        <Group title="Earlier" count={earlier.length}>
          <Raised className="divide-y divide-hairline">
            {earlier.map((i) => (
              <EarlierRow key={i.id} intro={i} requirements={requirements[i.role.id] ?? []} />
            ))}
          </Raised>
        </Group>
      ) : null}
    </div>
  );
}

function Group({ title, count, hint, children }: { title: string; count: number; hint?: string; children: React.ReactNode }) {
  return (
    <section>
      <PanelHead
        wide
        title={
          <>
            {title}
            <span className="ml-2 font-sans text-small tabular-nums text-ink-3">{count}</span>
          </>
        }
        hint={hint}
      />
      <Arrive className="mt-3.5 space-y-3" i={1}>
        {children}
      </Arrive>
    </section>
  );
}

/* ---------- waiting ---------- */

function WaitingCard({ intro }: { intro: FounderIntro }) {
  return (
    <Raised as="article" className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,5fr)_minmax(0,9fr)]">
      <div className="p-5 sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1.5">
          <div className="min-w-0">
            <p className="font-medium text-ink">{intro.candidate.alias}</p>
            <p className="text-small text-ink-3">For {intro.role.title}</p>
          </div>
          <Pill>
            <IconClock className="-ml-0.5 size-3.5" />
            Waiting for them
          </Pill>
        </div>
        <p className="mt-3 text-small text-ink-2">{intro.candidate.headline}</p>

        <dl className="mt-4 grid grid-cols-[auto_1fr] items-center gap-x-6 gap-y-2">
          <dt className="text-small text-ink-3">Name</dt>
          <dd>
            <Redacted width={132} />
          </dd>
          <dt className="text-small text-ink-3">Email</dt>
          <dd>
            <Redacted width={176} />
          </dd>
        </dl>
        <p className="mt-4 text-label text-ink-3" suppressHydrationWarning>
          Asked {timeAgo(intro.requestedAt)}
        </p>
      </div>

      {intro.candidate.why.length || intro.founderNote ? (
        <div className="border-t border-hairline p-5 sm:px-6 lg:border-l lg:border-t-0">
          {intro.candidate.why.length ? (
            <>
              <p className="text-small font-semibold text-ink">Why Patron sent them</p>
              <ul className="mt-2.5 space-y-2">
                {intro.candidate.why.map((w, n) => (
                  <li key={n} className="flex gap-2.5 text-small text-ink-2">
                    <span className="mt-[7px] size-1 shrink-0 rounded-full bg-ink-4" />
                    <span>{w.text}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}

          {intro.founderNote ? (
            <Well className={cx("px-3.5 py-3", intro.candidate.why.length ? "mt-4" : undefined)}>
              <p className="text-label font-medium text-ink-3">Your note to them</p>
              <p className="mt-1 text-small text-ink-2">{intro.founderNote}</p>
            </Well>
          ) : null}
        </div>
      ) : null}
    </Raised>
  );
}

/* ---------- introduced ---------- */

const SEEN = (id: string) => `patron.revealed.${id}`;

/**
 * The bars start down and lift once the card is on screen. The first time a founder sees a new yes, the lift
 * waits a beat so it registers; after that it happens right away.
 */
function useLift(id: string, order: number) {
  const [locked, setLocked] = useState(true);
  const [delay, setDelay] = useState(0);
  useEffect(() => {
    let first = true;
    try {
      first = !window.localStorage.getItem(SEEN(id));
      window.localStorage.setItem(SEEN(id), "1");
    } catch {}
    const wait = first ? 450 + order * 160 : 0;
    const t = setTimeout(() => {
      setDelay(first ? 0.09 : 0);
      setLocked(false);
    }, wait);
    return () => clearTimeout(t);
  }, [id, order]);
  return { locked, delay };
}

function IntroducedCard({ intro, startupId, primary, order, requirements }: { intro: FounderIntro; startupId: string; primary: boolean; order: number; requirements: Requirements[string] }) {
  const who = intro.revealed;
  const { locked, delay } = useLift(intro.id, order);
  const firstName = who?.name.split(/\s+/)[0] ?? "them";

  return (
    <Raised as="article" className="grid grid-cols-[minmax(0,1fr)] xl:grid-cols-[minmax(0,5fr)_minmax(0,4fr)_minmax(0,5fr)]">
      <div className="p-5 sm:px-6">
        <div className="flex min-w-0 items-start gap-3.5">
          <span className="mt-1">
            <RevealFace locked={locked || !who} name={who?.name ?? ""} photo={who?.photo} size={40} />
          </span>
          <div className="min-w-0">
            <p className="text-label text-ink-3">
              {intro.candidate.alias} for {intro.role.title}
            </p>
            <p className="mt-1 text-heading font-semibold text-ink">
              {who ? (
                <Reveal locked={locked} width={150} delay={0}>
                  {who.name}
                </Reveal>
              ) : (
                <Redacted width={150} />
              )}
            </p>
            <p className="mt-0.5 text-small text-ink-2">
              {who ? (
                <Reveal locked={locked} width={190} delay={delay}>
                  <a href={`mailto:${who.email}`} className="underline decoration-line underline-offset-2 hover:text-ink">
                    {who.email}
                  </a>
                </Reveal>
              ) : (
                <Redacted width={190} />
              )}
            </p>
            {who ? (
              <p className="mt-1 text-small text-ink-3">
                <Reveal locked={locked} width={170} delay={delay * 2}>
                  {[who.classYear ? `Class of ${who.classYear}` : null, who.major].filter(Boolean).join(", ")}
                </Reveal>
              </p>
            ) : null}
            <p className="mt-1.5 flex items-center gap-1.5 text-small font-medium text-moss-ink">
              <IconCheck className="size-3.5 shrink-0" />
              <span suppressHydrationWarning>Said yes {timeAgo(intro.respondedAt)}</span>
            </p>
          </div>
        </div>

        <p className="mt-4 max-w-[720px] text-small text-ink-2">{intro.candidate.headline}</p>
        {intro.unavailable || intro.sourceNote ? (
          <Well className="mt-3 max-w-[720px] px-3.5 py-2.5">
            <p className="text-small text-ink-2">{intro.unavailable || intro.sourceNote}</p>
          </Well>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {who ? (
            <a href={`mailto:${who.email}`} className={buttonClass(primary ? "primary" : "secondary", "md", "max-w-full")}>
              <IconMail className="size-3.5 shrink-0" />
              <span className="truncate">Email {firstName}</span>
            </a>
          ) : null}
          {intro.canViewProfile ? (
            <LinkButton href={`/startup/${startupId}/intros/${intro.id}`} variant={primary ? "secondary" : "quiet"}>
              <IconPerson className="size-3.5" />
              See full profile
            </LinkButton>
          ) : null}
        </div>
      </div>

      {/* Under the person below a wide screen, side by side from a tablet up. On a wide screen each is a column of the card's own grid. */}
      <div className="grid grid-cols-[minmax(0,1fr)] border-t border-hairline md:grid-cols-2 xl:contents">
        <div className="p-5 sm:px-6 xl:border-l xl:border-hairline">
          <CheckIn intro={intro} />
        </div>
        <div className="border-t border-hairline p-5 sm:px-6 md:border-l md:border-t-0">
          <Track intro={intro} requirements={requirements} />
        </div>
      </div>
    </Raised>
  );
}

function CheckIn({ intro }: { intro: FounderIntro }) {
  const [act, busy, error] = useAct();
  const [note, setNote] = useState("");
  const mine = intro.checkIns.startup;
  const theirs = intro.checkIns.student;

  if (mine) {
    return (
      <div>
        <p className="text-small font-semibold text-ink">After the first conversation</p>
        <p className="mt-2 flex items-center gap-2 text-small text-ink">
          <span className={cx("grid size-4 place-items-center rounded-full", mine.worthContinuing ? "bg-moss text-on-moss" : "bg-sunken text-ink-3")}>
            <IconCheck className="size-2.5" strokeWidth={2.6} />
          </span>
          You said it was {mine.worthContinuing ? "worth continuing" : "not worth continuing"}.
        </p>
        {mine.note ? <p className="mt-1.5 border-l-2 border-line pl-3 text-small text-ink-2">{mine.note}</p> : null}
        <p className="mt-2 text-small text-ink-3">
          {theirs ? (theirs.worthContinuing ? (mine.worthContinuing ? "They said it was worth continuing too." : "They said it was worth continuing.") : "They said it was not worth continuing.") : "They haven't answered yet."}
        </p>
      </div>
    );
  }

  return (
    <div>
      <p className="text-small font-semibold text-ink">Had a first conversation?</p>
      <p className="text-small text-ink-2">Was it worth continuing?</p>
      {theirs ? <p className="mt-1 text-label text-ink-3">They already answered. You see their answer after you give yours.</p> : null}
      <TextArea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={500}
        disabled={busy}
        placeholder="Anything to remember about it? Optional."
        aria-label="Note about the first conversation"
        className="mt-3 min-h-16 text-small"
      />
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => act(() => submitCheckInAction(intro.id, "startup", true, note))}>
          <IconCheck className="size-3.5" />
          Yes
        </Button>
        <Button size="sm" variant="quiet" disabled={busy} onClick={() => act(() => submitCheckInAction(intro.id, "startup", false, note))}>
          No
        </Button>
        <span className="text-label text-ink-3">They see your yes or no, but your note stays private. A no ends the intro.</span>
      </div>
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}

function Track({ intro, requirements }: { intro: FounderIntro; requirements: Requirements[string] }) {
  const [act, busy, error] = useAct();
  const [confirmHire, setConfirmHire] = useState(false);
  const [ending, setEnding] = useState(false);
  const [pendingStage, setPendingStage] = useState<Stage | null>(null);
  const reached = RANK[intro.stage];
  // A check-in means a first conversation happened, so that step can't be taken back once either side has answered.
  const canUndo = reached >= RANK.interviewed || (intro.stage === "conversation" && !intro.checkIns.startup && !intro.checkIns.student);
  const reachedLabel = STEPS.find((s) => s.stage === intro.stage)?.label.toLowerCase();

  const record = (stage: Stage) => {
    setPendingStage(stage);
    setConfirmHire(false);
    act(
      () => recordOutcomeAction(intro.id, stage),
      () => setPendingStage(null),
    );
  };

  return (
    <div>
      <p className="text-small font-semibold text-ink">Where it stands</p>
      <p className="text-label text-ink-3">Mark each step as it happens.</p>
      <ol className="mt-4 grid grid-cols-4">
        {STEPS.map((s, n) => {
          const done = RANK[s.stage] <= reached;
          const loading = busy && pendingStage === s.stage;
          const next = !done;
          return (
            <li key={s.stage} className="relative flex flex-col items-center text-center">
              {n > 0 ? <span className={cx("absolute right-1/2 top-[11px] h-px w-full", RANK[s.stage] <= reached ? "bg-moss" : "bg-line")} aria-hidden /> : null}
              <button
                type="button"
                disabled={!next || busy}
                onClick={() => (s.stage === "hired" ? setConfirmHire(true) : record(s.stage))}
                title={done ? `${s.label}: done` : `Mark ${s.label.toLowerCase()} as done`}
                aria-label={done ? `${s.label}, done` : `Mark ${s.label.toLowerCase()} as done`}
                className={cx(
                  "relative z-10 grid size-[23px] place-items-center rounded-full border transition-colors duration-150",
                  done ? "border-moss bg-moss text-on-moss" : "border-line bg-raised text-transparent hover:border-ink-3 hover:text-ink-4",
                  loading && "reading border-ember",
                  "disabled:cursor-default",
                )}
              >
                <IconCheck className="size-3" strokeWidth={2.6} />
              </button>
              <span className={cx("mt-2 px-1 text-label", done ? "font-medium text-moss-ink" : "text-ink-3")}>{s.label}</span>
            </li>
          );
        })}
      </ol>
      {confirmHire ? (
        <div className="mt-4 rounded-control border border-line bg-surface p-3">
          <p className="text-small text-ink">Did they accept and join? Marking a hire closes the intro.</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => record("hired")}>
              Yes, they joined
            </Button>
            <Button size="sm" variant="quiet" onClick={() => setConfirmHire(false)}>
              Not yet
            </Button>
          </div>
        </div>
      ) : null}
      {ending ? <EndPanel intro={intro} requirements={requirements} onCancel={() => setEnding(false)} /> : null}
      {canUndo && !confirmHire && !ending ? (
        <p className="mt-4 text-label text-ink-3">
          Marked {reachedLabel} by mistake?{" "}
          <button
            type="button"
            disabled={busy}
            onClick={() => act(() => undoOutcomeAction(intro.id, intro.stage, intro.stageOutcomeId))}
            className="rounded-sm underline decoration-line underline-offset-2 transition-colors hover:text-ink disabled:opacity-50"
          >
            Undo
          </button>
        </p>
      ) : null}
      {!ending && !confirmHire && intro.status === "approved" && intro.stage !== "hired" ? (
        <p className={cx("text-label text-ink-3", canUndo ? "mt-1.5" : "mt-4")}>
          <button type="button" disabled={busy} onClick={() => setEnding(true)} className="rounded-sm underline decoration-line underline-offset-2 transition-colors hover:text-ink disabled:opacity-50">
            It didn&apos;t go further
          </button>
        </p>
      ) : null}
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}

const ENDINGS: Array<{ value: EndedBy; label: string }> = [
  { value: "startup", label: "We decided not to go ahead" },
  { value: "student", label: "They decided not to go ahead" },
  { value: "role_closed", label: "The role was filled or closed" },
];

/** What happened, and for the founder's own decision, what was missing in the work. Only the founder sees the reason. */
function EndPanel({ intro, requirements, onCancel }: { intro: FounderIntro; requirements: Requirements[string]; onCancel: () => void }) {
  const [act, busy, error] = useAct();
  const [by, setBy] = useState<EndedBy | null>(null);
  const [reason, setReason] = useState("");
  const [about, setAbout] = useState("");
  return (
    <div className="mt-4 rounded-control border border-line bg-surface p-3.5">
      <p className="text-small font-semibold text-ink">What happened?</p>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {ENDINGS.map((e) => (
          <button
            key={e.value}
            type="button"
            aria-pressed={by === e.value}
            onClick={() => setBy(e.value)}
            className={cx("min-h-8 rounded-full border px-3 py-1 text-small font-medium transition-colors", by === e.value ? "border-ink bg-ink text-on-ink" : "border-line bg-raised text-ink hover:border-ink-3")}
          >
            {e.label}
          </button>
        ))}
      </div>
      {by === "startup" ? (
        <div className="mt-3.5">
          <label className="text-small text-ink" htmlFor={`end-${intro.id}`}>
            What was missing in their work?
          </label>
          <div className="mt-1.5">
            <ReasonStarters
              moment="ended"
              reason={reason}
              boxId={`end-${intro.id}`}
              onPick={(s) => {
                setReason(s.text);
                if (s.notListed) setAbout("not_listed");
              }}
            />
          </div>
          <TextArea id={`end-${intro.id}`} value={reason} maxLength={400} onChange={(e) => setReason(e.target.value)} placeholder="One line is enough. Only you see it." className="mt-1.5 min-h-16 text-small" />
          {onlyStarter(reason) ? <p className="mt-1.5 text-label text-ink-2">Finish the sentence with what in their work showed it. That&apos;s the part Patron learns from.</p> : null}
          <AboutSelect id={`end-about-${intro.id}`} value={about} onChange={setAbout} requirements={requirements} />
          <p className="mt-2.5 text-label text-ink-3">Patron only learns from reasons about the work. Anything else is saved for you and not used.</p>
        </div>
      ) : null}
      {by ? <p className="mt-3.5 text-label text-ink-3">{by === "startup" ? "They'll see that it ended. They won't see your reason." : "They'll see that it ended."}</p> : null}
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        <Button size="sm" variant="secondary" disabled={!by || busy} onClick={() => by && act(() => endIntroAction(intro.id, by, reason.trim(), about))}>
          {busy ? "Ending" : "End the intro"}
        </Button>
        <Button size="sm" variant="quiet" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}

/** "Which part of the role was it about?": a requirement, something the role doesn't list yet, or neither. */
function AboutSelect({ id, value, onChange, requirements }: { id: string; value: string; onChange: (v: string) => void; requirements: Requirements[string] }) {
  return (
    <>
      <label className="mt-2.5 block text-label text-ink-3" htmlFor={id}>
        Which part of the role was it about?
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="mt-1 h-8 w-full max-w-[360px] truncate rounded-full border border-line bg-raised px-3 text-small text-ink-2 focus:border-ink">
        <option value="">Not about one requirement</option>
        {requirements.map((r) => (
          <option key={r.id} value={r.id}>
            {r.text.length > 60 ? `${r.text.slice(0, 57)}...` : r.text}
          </option>
        ))}
        <option value="not_listed">Something the role doesn&apos;t list yet</option>
      </select>
    </>
  );
}

/**
 * A reason added or changed after the fact: what was missing, for an intro the founder ended, or what made a hire the
 * right one. Only the founder sees it.
 */
function ReasonForm({
  intro,
  kind,
  requirements,
  initial,
  onDone,
}: {
  intro: FounderIntro;
  kind: "ended" | "hired";
  requirements: Requirements[string];
  initial: { reason: string; requirementId: string | null; notListed: boolean } | null;
  onDone: () => void;
}) {
  const [act, busy, error] = useAct();
  const [reason, setReason] = useState(initial?.reason ?? "");
  const [about, setAbout] = useState(initial?.notListed ? "not_listed" : (initial?.requirementId ?? ""));
  const save = (text: string) => act(() => (kind === "ended" ? endIntroAction(intro.id, "startup", text, about) : saveHireReasonAction(intro.id, text, about)), onDone);
  const fieldId = `${kind}-${intro.id}`;
  return (
    <div className="mt-2.5 rounded-control border border-line bg-surface p-3">
      <label className="text-small text-ink" htmlFor={fieldId}>
        {kind === "ended" ? "What was missing in their work?" : "What made them the right person? One line is enough."}
      </label>
      <TextArea
        id={fieldId}
        value={reason}
        maxLength={400}
        onChange={(e) => setReason(e.target.value)}
        placeholder={kind === "ended" ? "One line is enough. Only you see it." : `Like "they'd already run a product with real users". Only you see it.`}
        className="mt-1.5 min-h-14 text-small"
      />
      <AboutSelect id={`${fieldId}-about`} value={about} onChange={setAbout} requirements={requirements} />
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        <Button size="sm" variant="secondary" disabled={busy || !reason.trim()} onClick={() => save(reason.trim())}>
          {busy ? "Saving" : "Save"}
        </Button>
        {kind === "hired" && !initial ? (
          <Button size="sm" variant="quiet" disabled={busy} onClick={() => save("")}>
            Skip
          </Button>
        ) : (
          <Button size="sm" variant="quiet" disabled={busy} onClick={onDone}>
            Cancel
          </Button>
        )}
      </div>
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}

/* ---------- earlier ---------- */

function EarlierRow({ intro, requirements }: { intro: FounderIntro; requirements: Requirements[string] }) {
  const who = intro.status === "closed" ? intro.revealed : null;
  let line: string;
  if (intro.status === "requested" && intro.unavailable) line = intro.unavailable;
  else if (intro.status === "declined") line = "They declined. Patron doesn't share why.";
  else if (intro.status === "withdrawn") line = "They decided not to go ahead before the intro.";
  else if (intro.ending) line = founderEndingLine(intro.ending);
  else if (intro.stage === "hired") line = "You hired them.";
  else if (intro.checkIns.startup && !intro.checkIns.startup.worthContinuing) line = "You said it wasn't worth continuing.";
  else if (intro.checkIns.student && !intro.checkIns.student.worthContinuing) line = "They said it wasn't worth continuing.";
  else line = "This intro has ended.";
  // A hire that was undone after the student filled their intros stays closed, and says why.
  if (intro.closedNote) line = intro.closedNote;
  const when = intro.respondedAt ?? intro.requestedAt;
  const [act, busy, error] = useAct();
  const hired = intro.status === "closed" && intro.stage === "hired";
  const ended = intro.status === "closed" && !!intro.ending && !intro.closedNote;
  // The founder's own reason: why they ended it, or what made the hire.
  const mine = ended && intro.ending?.endedBy === "startup" && !!intro.ending.line ? intro.ending : null;
  const hire = hired ? (intro.hire ?? null) : null;
  const [editing, setEditing] = useState<"ended" | "hired" | null>(null);
  const asking = editing ?? (hire && !hire.asked ? "hired" : null);

  return (
    <div className="px-5 py-3 sm:px-6">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-1">
        <div className="min-w-0 max-w-[760px] flex-1 basis-72">
          <p className="flex min-h-6 min-w-0 items-center gap-2 text-small font-medium text-ink">
            {who ? <Avatar name={who.name} photo={who.photo} size={20} /> : null}
            <span className="min-w-0">
              {who ? who.name : intro.candidate.alias}
              <span className="font-normal text-ink-3"> for {intro.role.title}</span>
            </span>
          </p>
          <p className="text-small text-ink-2">
            {line}
            {hired || ended ? (
              <>
                {" "}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => act(() => (ended ? undoEndingAction(intro.id) : undoOutcomeAction(intro.id, intro.stage, intro.stageOutcomeId)))}
                  className="rounded-sm text-ink-3 underline decoration-line underline-offset-2 transition-colors hover:text-ink disabled:opacity-50"
                >
                  Undo
                </button>
              </>
            ) : null}
          </p>
        </div>
        <div className="flex min-h-6 min-w-0 max-w-full flex-wrap items-center gap-x-4 gap-y-1 sm:ml-auto">
          {intro.stage === "hired" ? (
            <Pill tone="moss">
              <IconCheck className="-ml-0.5 size-3.5" />
              Hired
            </Pill>
          ) : intro.status === "declined" ? (
            <Pill>Declined</Pill>
          ) : null}
          {who ? (
            <a href={`mailto:${who.email}`} className="text-small text-ink-3 underline decoration-line underline-offset-2 hover:text-ink">
              {who.email}
            </a>
          ) : null}
          <span className="text-label text-ink-3" suppressHydrationWarning>{timeAgo(when)}</span>
        </div>
      </div>
      <div className="max-w-[760px]">
        {asking ? (
          <ReasonForm
            intro={intro}
            kind={asking}
            requirements={requirements}
            initial={asking === "ended" ? (mine && mine.reason ? mine : null) : hire?.asked ? hire : null}
            onDone={() => setEditing(null)}
          />
        ) : (
          <>
            {mine ? <Said reason={mine.reason} line={mine.line} notes={mine.notes} onEdit={() => setEditing("ended")} add="Add what was missing" /> : null}
            {hire?.asked ? <Said reason={hire.reason} line={hire.reason ? hire.line : ""} notes={hire.notes} onEdit={() => setEditing("hired")} add="Say what made them the right person" /> : null}
          </>
        )}
        <ErrorNote>{error}</ErrorNote>
      </div>
    </div>
  );
}

/** What the founder said, the line under it and its notes, with a way to change it or to add one. */
function Said({ reason, line, notes, onEdit, add }: { reason: string; line?: string; notes?: FounderNoteView[]; onEdit: () => void; add: string }) {
  const edit = "rounded-sm text-label font-medium text-ink-2 underline decoration-line underline-offset-2 transition-colors hover:text-ink";
  if (!reason)
    return (
      <p className="mt-1 text-label text-ink-3">
        {line ? `${line} ` : ""}
        <button type="button" onClick={onEdit} className={edit}>
          {add}
        </button>
      </p>
    );
  return (
    <div className="mt-1.5">
      <p className="border-l-2 border-line pl-3 text-small text-ink-3">
        {reason}{" "}
        <button type="button" onClick={onEdit} className={edit}>
          Change
        </button>
      </p>
      <ReasonResult line={line} notes={notes} />
    </div>
  );
}
