"use client";

/**
 * The shortlist. A few people on the left, one of them open on the right with every reason tied to
 * evidence. Who they are stays behind bars until they approve an intro, and then the bars lift.
 *
 * The people to pick from are raised cards, and the reading of one person is the one large card. Inside it, each
 * piece of their work is a well, and what the founder tells Patron about them is the card's foot.
 */
import Link from "next/link";
import { tidyQuote } from "@/lib/quote";
import { useId, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { IconArrowUpRight, IconCheck, IconClock, IconDashedCircle, IconLock, IconMail } from "../icons";
import { PRIVATE_NO_LINK, PRIVATE_TRUST_NOTE } from "@/core/private-copy";
import type { EvidencePreview, FitLevel, Requirement } from "@/core/types";
import type { FounderCandidate } from "@/match/views";
import { wantsLine } from "@/core/activities";
import { requestIntroAction, submitFeedbackAction } from "@/app/actions";
import { Button, LEVEL_WORD, LevelBar, Pill, TextArea, TrustChip, buttonClass, cx, plural } from "../ui";
import { ErrorNote, Reveal, arrive, settle, useAct, leave } from "../ui-client";
import { Arrive, CardFoot, Mark, Raised, Statement, Well, raisedClass } from "../kit";
import { ReasonResult } from "./note-card";
import { ReasonStarters } from "./reason-starters";
import { onlyStarter } from "@/learning/starters";
import { Avatar } from "../faces";
import { RevealFace } from "../face-reveal";

const letter = (alias: string) => alias.replace(/^Candidate\s+/i, "");
const STAGE_NOTE: Record<string, string> = { conversation: "First conversation done", interviewed: "Interviewed", offer: "Offer made", hired: "Hired" };

export function CandidateShortlist({
  candidates,
  requirements,
  startupId,
  fresh,
}: {
  candidates: FounderCandidate[];
  requirements: Requirement[];
  startupId: string;
  /** The results arrived while the founder watched the search, so they come in a beat after it settles. */
  fresh?: boolean;
}) {
  const [selected, setSelected] = useState<string | null>(candidates[0]?.id ?? null);
  const ring = useId();
  const reading = useRef<HTMLDivElement>(null);
  const current = candidates.find((c) => c.id === selected) ?? candidates[0];
  if (!current) return null;
  // The panel's heading comes first.
  const first = fresh ? 3 : 1;

  const pick = (id: string) => {
    setSelected(id);
    // On a phone the reading is under the list. Bring it up, or a tap would seem to do nothing.
    const el = reading.current;
    if (!el || id === current.id) return;
    if (el.getBoundingClientRect().top < window.innerHeight * 0.7) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-x-5 gap-y-5 lg:grid-cols-[320px_minmax(0,1fr)]">
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:sticky lg:top-20 lg:self-start">
        {candidates.map((c, i) => {
          const on = c.id === current.id;
          return (
            <Arrive as="li" key={c.id} i={first + i}>
              <button type="button" onClick={() => pick(c.id)} aria-pressed={on} className={raisedClass({ lift: true, extra: "relative block w-full p-4 text-left" })}>
                {on ? <motion.span layoutId={`shortlist-on-${ring}`} transition={settle} className="pointer-events-none absolute inset-0 rounded-card ring-2 ring-ink" /> : null}
                <span className="flex items-center gap-3">
                  {c.revealed ? (
                    <Avatar name={c.revealed.name} photo={c.revealed.photo} size={28} />
                  ) : (
                    // Before a yes there is no face to show: a dark disc with the alias's letter.
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-ink text-label font-semibold leading-none text-on-ink">{letter(c.alias)}</span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-ink">{c.revealed ? c.revealed.name : c.alias}</span>
                    <IntroWord c={c} />
                  </span>
                </span>
                <span className="mt-3 line-clamp-2 block text-small text-ink-2">{c.headline}</span>
                <span className="mt-3.5 flex items-end gap-[3px]" aria-hidden>
                  {requirements.map((r) => {
                    const level = c.requirementResults.find((x) => x.requirementId === r.id)?.level ?? 0;
                    return <span key={r.id} title={`${r.text}: ${LEVEL_WORD[level as FitLevel]}`} className={cx("w-[7px] rounded-[2px]", level === 3 ? "h-4 bg-moss" : level === 2 ? "h-3 bg-moss/70" : level === 1 ? "h-2 bg-ink-4" : "h-1 bg-line")} />;
                  })}
                  <span className="ml-2 text-label text-ink-3">against your {plural(requirements.length, "requirement")}</span>
                </span>
              </button>
            </Arrive>
          );
        })}
      </ul>

      <Arrive i={first + 1} className="min-w-0">
        <div ref={reading} className="scroll-mt-20">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={current.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4, transition: leave }} transition={arrive}>
              <CandidateDetail c={current} requirements={requirements} startupId={startupId} />
            </motion.div>
          </AnimatePresence>
        </div>
      </Arrive>
    </div>
  );
}

/**
 * Where an intro stands, as a word under the name. Only a yes takes a colour here. The person who is waiting is
 * marked once, on their own reading.
 */
function IntroWord({ c }: { c: FounderCandidate }) {
  const status = c.intro?.status;
  const line = "mt-0.5 flex items-center gap-1 text-label";
  // The reading says this in place of the intro, so the picker says it too.
  if (c.unavailable) return <span className={cx(line, "text-ink-3")}>No longer available</span>;
  if (status === "approved")
    return (
      <span className={cx(line, "font-medium text-moss-ink")}>
        <IconCheck className="size-3.5" />
        Said yes
      </span>
    );
  if (status === "requested")
    return (
      <span className={cx(line, "font-medium text-ink-2")}>
        <IconClock className="size-3.5" />
        Waiting for reply
      </span>
    );
  if (status === "declined") return <span className={cx(line, "text-ink-3")}>Declined</span>;
  if (c.feedback?.verdict === "not_a_fit") return <span className={cx(line, "text-ink-3")}>Not a fit</span>;
  return null;
}

function CandidateDetail({ c, requirements, startupId }: { c: FounderCandidate; requirements: Requirement[]; startupId: string }) {
  const rev = c.revealed;
  const first = rev?.name.split(/\s+/)[0] ?? "";
  // The wash goes on one quote only: the first one this person has let the founder read.
  const kept = c.why.flatMap((w) => w.evidence).find((e) => e.revealed?.quote)?.evidenceId;
  return (
    <Raised as="article" className="@container">
      <div className="p-6 md:p-9">
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-8 gap-y-5 @2xl:grid-cols-[minmax(0,1fr)_auto]">
          <div className="flex min-w-0 items-center gap-4">
            <RevealFace locked={!rev} name={rev?.name ?? ""} photo={rev?.photo} size={64} />
            <div className="min-w-0">
              <p className="text-small font-medium text-ink-3">{c.alias}</p>
              <div className="mt-0.5 text-heading font-semibold text-ink">
                <Reveal locked={!rev} width={184}>
                  {rev?.name}
                </Reveal>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-small text-ink-2">
                <Reveal locked={!rev} width={150} delay={0.08}>
                  {rev ? (
                    <a href={`mailto:${rev.email}`} className="underline decoration-line underline-offset-2 hover:text-ink">
                      {rev.email}
                    </a>
                  ) : null}
                </Reveal>
                <Reveal locked={!rev} width={112} delay={0.16}>
                  {rev ? `${rev.major}, class of ${rev.classYear}` : null}
                </Reveal>
              </div>
            </div>
          </div>
          {c.unavailable ? (
            <div>
              <Pill>No longer available</Pill>
            </div>
          ) : (
            <IntroPanel c={c} first={first} startupId={startupId} />
          )}
        </div>

        {c.unavailable ? (
          <Well className="mt-6 max-w-[66ch] px-3.5 py-2.5 text-small text-ink-2">
            {c.unavailable} Patron stops showing a student&apos;s work as soon as they change what they share or who they are open to.
          </Well>
        ) : null}
        {c.sourceNote && !c.unavailable ? <Well className="mt-6 max-w-[66ch] px-3.5 py-2.5 text-small text-ink-2">{c.sourceNote}</Well> : null}

        {/* The one sentence this card is about. */}
        <Statement className="mt-8 max-w-[40ch]">{c.headline}</Statement>

        {/* A person who can no longer be shown has no reasons left on the card, so the heading goes with them. */}
        {c.why.length ? (
          <Part title="Why Patron sent them">
            {c.why.some((l) => l.evidence.some((e) => e.privateSource)) ? <p className="-mt-1 mb-4 max-w-[66ch] text-small text-ink-3">{PRIVATE_TRUST_NOTE}</p> : null}
            <ul className="space-y-6">
              {c.why.map((line, i) => (
                <li key={i}>
                  <p className="flex gap-3 text-ink">
                    <span className="mt-[3px] grid size-[18px] shrink-0 place-items-center rounded-full bg-sunken text-ink-2">
                      <IconCheck className="size-2.5" strokeWidth={2.6} />
                    </span>
                    <span className="max-w-[62ch] font-medium">{line.text}</span>
                  </p>
                  <ul className="mt-3 space-y-2 sm:ml-[30px]">
                    {bySource(line.evidence).map(({ ev, count, quotes }, j) => (
                      <EvidenceRow key={ev.evidenceId} ev={ev} count={count} quotes={quotes} delay={0.2 + (i * 2 + j) * 0.05} kept={kept} />
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </Part>
        ) : null}

        <Part title="Against what you asked for">
          <ul>
            {requirements.map((r) => {
              const result = c.requirementResults.find((x) => x.requirementId === r.id);
              const level = (result?.level ?? 0) as FitLevel;
              return (
                <li key={r.id} className="grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-2 border-t border-hairline py-3.5 first:border-t-0 first:pt-0 last:pb-0 @xl:grid-cols-[minmax(0,1fr)_auto]">
                  <div className="min-w-0">
                    <p className="font-medium text-ink">
                      {r.text}
                      {r.kind === "must" ? <span className="ml-2 whitespace-nowrap text-label font-normal text-ink-3">Must have</span> : null}
                    </p>
                    {result?.note ? <p className="mt-0.5 max-w-[62ch] text-small text-ink-2">{result.note}</p> : null}
                  </div>
                  <div className="flex items-center gap-2.5 self-start @xl:pt-1.5">
                    <LevelBar level={level} />
                    <span className={cx("w-[62px] text-label font-medium", level >= 2 ? "text-moss-ink" : "text-ink-3")}>{LEVEL_WORD[level]}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </Part>

        {c.wants && !c.unavailable ? (
          <Part title="What they want to do more of">
            <p className="max-w-[62ch] text-ink-2">{wantsLine(c.wants)}</p>
            <p className="mt-1.5 max-w-[62ch] text-label text-ink-3">From what they told Patron, not from their work. It changes the order of people who clear the bar, never who clears it.</p>
          </Part>
        ) : null}

        {c.gaps.length ? (
          <Part title="Worth asking about">
            <p className="-mt-1 mb-3 max-w-[62ch] text-small text-ink-3">Patron couldn&apos;t confirm these from the work it read, which doesn&apos;t mean they can&apos;t do them. They&apos;re good things to ask about in a first conversation.</p>
            <ul className="space-y-2">
              {c.gaps.map((g, i) => (
                <li key={i} className="flex gap-2.5 text-ink-2">
                  <IconDashedCircle className="mt-1 size-3.5 shrink-0 text-ink-4" />
                  <span className="max-w-[62ch]">{g}</span>
                </li>
              ))}
            </ul>
          </Part>
        ) : null}
      </div>

      <CardFoot className="px-6 py-6 md:px-9">
        <Feedback key={c.id + (c.feedback?.verdict ?? "")} c={c} requirements={requirements} />
      </CardFoot>
    </Raised>
  );
}

/** A part of the reading, under a card heading. */
function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-10">
      <h3 className="mb-4 text-heading font-semibold text-ink">{title}</h3>
      {children}
    </section>
  );
}

/**
 * One row per source. Before approval two passages from one source read the same on the card (same kind of source,
 * same description), so they show once with a count. After approval each passage has its own words, and they are
 * kept together under the source they came from, so its name and link are said once.
 */
function bySource(evidence: EvidencePreview[]): { ev: EvidencePreview; count: number; quotes: { id: string; text: string }[] }[] {
  const rows: { ev: EvidencePreview; count: number; quotes: { id: string; text: string }[] }[] = [];
  for (const ev of evidence) {
    const twin = rows.find(
      (r) =>
        r.ev.trust === ev.trust &&
        r.ev.sourceType === ev.sourceType &&
        r.ev.description === ev.description &&
        !!r.ev.privateSource === !!ev.privateSource &&
        (ev.revealed ? !!r.ev.revealed && r.ev.revealed.title === ev.revealed.title && r.ev.revealed.url === ev.revealed.url : !r.ev.revealed),
    );
    const row = twin ?? { ev, count: 0, quotes: [] };
    if (!twin) rows.push(row);
    row.count += 1;
    if (ev.revealed?.quote) row.quotes.push({ id: ev.evidenceId, text: ev.revealed.quote });
  }
  return rows;
}

/** One piece of their work: a well in the reading. After a yes it holds the link and the words as they were written. */
function EvidenceRow({ ev, delay, count = 1, quotes, kept }: { ev: EvidencePreview; delay: number; count?: number; quotes: { id: string; text: string }[]; /** The one quote on the card that takes the wash. */ kept?: string }) {
  const r = ev.revealed;
  // The chip already says "Document" or "Self-described": don't say it twice.
  const chipSaysIt = (ev.trust === "document" && ev.sourceType === "Document") || (ev.trust === "self_reported" && ev.sourceType === "Self-described");
  return (
    <Well as="li" className="px-3.5 py-3">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <TrustChip trust={ev.trust} short />
        {/* A private repo has nothing to lock or open, before or after an intro, so it says so instead of showing a locked link. */}
        {ev.privateSource ? (
          <span className="inline-flex items-center gap-1 text-label text-ink-3">
            <IconLock className="size-3" />
            {PRIVATE_NO_LINK}
          </span>
        ) : chipSaysIt ? null : (
          <span className="text-label text-ink-3">{ev.sourceType}</span>
        )}
        {count > 1 ? <span className="text-label text-ink-3">{count} passages</span> : null}
        <span className="flex-1" />
        <span className={cx("text-label", ev.privateSource && "hidden")}>
          <Reveal locked={!r} width={74} delay={delay}>
            {r ? (
              r.url ? (
                <a href={r.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 rounded-sm font-medium text-ink-2 underline decoration-line underline-offset-2 hover:text-ink">
                  {r.title || "Open"}
                  <IconArrowUpRight className="size-3" />
                </a>
              ) : (
                <span className="font-mono text-[11px] text-ink-2">{r.title}</span>
              )
            ) : null}
          </Reveal>
        </span>
      </div>
      <p className="mt-2 text-small text-ink-2">{ev.description}</p>
      {/* Their own words. On a page that opens after the yes they are simply there. They come in only when the yes arrives while the founder is looking. */}
      <AnimatePresence initial={false}>
        {quotes.length ? (
          <motion.div key="quotes" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ ...arrive, delay: delay + 0.1 }} className="mt-3 space-y-2.5">
            {quotes.map((q) => (
              <blockquote key={q.id} className="border-l-2 border-line pl-3 text-small leading-relaxed text-ink">
                {q.id === kept ? <Mark>{tidyQuote(q.text)}</Mark> : tidyQuote(q.text)}
              </blockquote>
            ))}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </Well>
  );
}

/* ---------- asking to meet them ---------- */

/** Beside the name when the card is wide, and under it, on the left, when it isn't. */
const PANEL = "@2xl:text-right";

function IntroPanel({ c, first, startupId }: { c: FounderCandidate; first: string; startupId: string }) {
  const [act, busy, error] = useAct();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const status = c.intro?.status;

  let state: string;
  let box: string;
  let body: React.ReactNode;
  if (status === "approved" && c.revealed) {
    state = "approved";
    box = "flex flex-col items-start gap-2.5 @2xl:items-end";
    body = (
      <>
        <Pill tone="moss">
          <IconCheck className="-ml-0.5 size-3.5" />
          {STAGE_NOTE[c.intro?.stage ?? ""] ?? `${first} said yes to your intro`}
        </Pill>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/startup/${startupId}/intros/${c.intro!.id}`} className={buttonClass("secondary", "md")}>
            See full profile
          </Link>
          <a href={`mailto:${c.revealed.email}`} className={buttonClass("primary", "md")}>
            <IconMail className="size-3.5" />
            Email {first}
          </a>
        </div>
      </>
    );
  } else if (status === "requested") {
    state = "requested";
    box = cx("max-w-[280px]", PANEL);
    body = (
      <>
        <Pill tone="ember">
          <IconClock className="-ml-0.5 size-3.5" />
          Waiting for their reply
        </Pill>
        <p className="mt-2 text-label text-ink-3">They can see your company, the role and what caught your eye. Their name appears here if they say yes.</p>
      </>
    );
  } else if (status === "declined") {
    state = "declined";
    box = cx("max-w-[240px]", PANEL);
    body = (
      <>
        <Pill>They declined</Pill>
        <p className="mt-2 text-label text-ink-3">Patron doesn&apos;t share why.</p>
      </>
    );
  } else if (status === "withdrawn" || status === "closed") {
    state = "over";
    box = "";
    body = <Pill>No longer active</Pill>;
  } else if (!open) {
    state = "ask";
    box = cx("max-w-[240px]", PANEL);
    body = (
      <>
        <Button variant="primary" onClick={() => setOpen(true)}>
          Request intro
        </Button>
        <p className="mt-2 text-label text-ink-3">Free to ask. You see their name only if they say yes.</p>
      </>
    );
  } else {
    state = "write";
    box = "w-full @2xl:w-[340px]";
    body = (
      <>
        <TextArea autoFocus value={note} maxLength={400} onChange={(e) => setNote(e.target.value)} placeholder="Add a line for them, like why their work stood out (optional)" className="min-h-20 text-small" />
        <div className="mt-2 flex items-center justify-end gap-1.5">
          <Button variant="quiet" size="sm" disabled={busy} onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" disabled={busy} onClick={() => act(() => requestIntroAction(c.id, note.trim() || undefined), () => setOpen(false))}>
            {busy ? "Sending" : "Send request"}
          </Button>
        </div>
        <ErrorNote>{error}</ErrorNote>
      </>
    );
  }

  // Where the intro stands changes in front of the founder (they ask, the student answers), so each state comes in.
  // On a page that opens in a state, it is simply there.
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div key={state} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: leave }} transition={{ ...arrive, delay: state === "approved" ? 0.25 : 0 }} className={box}>
        {body}
      </motion.div>
    </AnimatePresence>
  );
}

/* ---------- telling Patron how it did ---------- */

function Feedback({ c, requirements }: { c: FounderCandidate; requirements: Requirement[] }) {
  const [act, busy, error] = useAct();
  const [editing, setEditing] = useState(!c.feedback);
  const [verdict, setVerdict] = useState<"would_interview" | "not_a_fit" | null>(c.feedback?.verdict ?? null);
  const [reason, setReason] = useState(c.feedback?.reason ?? "");
  const [about, setAbout] = useState(c.feedback?.notListed ? "not_listed" : (c.feedback?.requirementId ?? ""));

  if (c.feedback && !editing) {
    const f = c.feedback;
    return (
      <section>
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone={f.verdict === "would_interview" ? "moss" : "neutral"}>{f.verdict === "would_interview" ? "You'd interview them" : "You said not a fit"}</Pill>
          {f.reason ? <span className="min-w-0 text-small text-ink-2">{f.reason}</span> : null}
          <span className="flex-1" />
          <button type="button" onClick={() => setEditing(true)} className="rounded-sm text-label font-medium text-ink-2 underline decoration-line underline-offset-2 hover:text-ink">
            Change
          </button>
        </div>
        <ReasonResult line={f.line ?? "Saved."} notes={f.notes} />
      </section>
    );
  }

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
        <div className="max-w-[52ch]">
          <h3 className="font-semibold text-ink">Would you interview them?</h3>
          <p className="mt-0.5 text-small text-ink-3">The student never sees this. Patron learns from your reason and uses it in the next search for each of your roles.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["would_interview", "Yes, I would"],
              ["not_a_fit", "Not a fit"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={verdict === value}
              onClick={() => setVerdict(value)}
              className={cx("h-9 rounded-full border px-4 text-small font-medium transition-colors", verdict === value ? "border-ink bg-ink text-on-ink" : "border-line bg-raised text-ink hover:border-ink-3")}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <AnimatePresence initial={false}>
        {verdict ? (
          <motion.div key="why" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={arrive} className="overflow-hidden">
            <div className="pt-4">
              <ReasonStarters
                moment={verdict === "not_a_fit" ? "pass" : "yes"}
                reason={reason}
                boxId={`reason-${c.id}`}
                onPick={(s) => {
                  setReason(s.text);
                  if (s.notListed) setAbout("not_listed");
                }}
              />
              <TextArea id={`reason-${c.id}`} value={reason} maxLength={400} onChange={(e) => setReason(e.target.value)} placeholder={verdict === "not_a_fit" ? "What was missing? One line is enough." : "What stood out? One line is enough."} className="min-h-16 text-small" />
              {onlyStarter(reason) ? <p className="mt-1.5 text-label text-ink-2">Finish the sentence with what in their work showed it. That&apos;s the part Patron learns from.</p> : null}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <select value={about} onChange={(e) => setAbout(e.target.value)} aria-label="Which requirement is this about" className="h-8 max-w-full truncate rounded-full border border-line bg-raised px-3 text-small text-ink-2 focus:border-ink focus:outline-none sm:max-w-[300px]">
                  <option value="">Not about one requirement</option>
                  {requirements.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.text.length > 60 ? `${r.text.slice(0, 57)}...` : r.text}
                    </option>
                  ))}
                  <option value="not_listed">Something the role doesn&apos;t list yet</option>
                </select>
                <span className="flex-1" />
                {c.feedback ? (
                  <Button variant="quiet" size="sm" onClick={() => setEditing(false)}>
                    Cancel
                  </Button>
                ) : null}
                <Button variant="secondary" size="sm" disabled={busy} onClick={() => act(() => submitFeedbackAction(c.id, verdict, reason.trim(), about || undefined), () => setEditing(false))}>
                  {busy ? "Saving" : "Save answer"}
                </Button>
              </div>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
      <ErrorNote>{error}</ErrorNote>
    </section>
  );
}
