"use client";

/**
 * The shortlist. A few people on the left, one of them open on the right with every reason tied to
 * evidence. Who they are stays behind bars until they approve an intro, and then the bars lift.
 */
import Link from "next/link";
import { tidyQuote } from "@/lib/quote";
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { IconArrowUpRight, IconCheck, IconClock, IconDashedCircle, IconLock, IconMail } from "../icons";
import { PRIVATE_NO_LINK, PRIVATE_TRUST_NOTE } from "@/core/private-copy";
import type { EvidencePreview, FitLevel, Requirement } from "@/core/types";
import type { FounderCandidate } from "@/match/views";
import { requestIntroAction, submitFeedbackAction } from "@/app/actions";
import { Button, Card, LEVEL_WORD, LevelBar, Pill, TextArea, TrustChip, buttonClass, cx, plural } from "../ui";
import { ErrorNote, Reveal, arrive, rise, settle, stagger, useAct, leave } from "../ui-client";
import { ReasonResult } from "./note-card";
import { Avatar } from "../faces";
import { RevealFace } from "../face-reveal";

const letter = (alias: string) => alias.replace(/^Candidate\s+/i, "");
const STAGE_NOTE: Record<string, string> = { conversation: "First conversation done", interviewed: "Interviewed", offer: "Offer made", hired: "Hired" };

export function CandidateShortlist({ candidates, requirements, startupId, fresh }: { candidates: FounderCandidate[]; requirements: Requirement[]; startupId: string; fresh: boolean }) {
  const [selected, setSelected] = useState<string | null>(candidates[0]?.id ?? null);
  const current = candidates.find((c) => c.id === selected) ?? candidates[0];
  if (!current) return null;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-x-8 gap-y-5 lg:grid-cols-[300px_minmax(0,1fr)]">
      <motion.div variants={stagger} initial={fresh ? "hidden" : false} animate="show" className="space-y-2.5 lg:sticky lg:top-20 lg:self-start">
        {candidates.map((c) => {
          const on = c.id === current.id;
          return (
            <motion.button
              key={c.id}
              type="button"
              variants={rise}
              onClick={() => setSelected(c.id)}
              aria-pressed={on}
              className={cx("relative block w-full rounded-card border bg-surface p-3.5 text-left transition-colors", on ? "border-transparent" : "border-hairline hover:border-line")}
            >
              {on ? <motion.span layoutId="shortlist-selected" transition={settle} className="absolute inset-0 rounded-card border border-ink" /> : null}
              <span className="relative flex items-center gap-2.5">
                {c.revealed ? (
                  <Avatar name={c.revealed.name} photo={c.revealed.photo} size={24} />
                ) : (
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-ember text-[11px] font-semibold leading-none text-white">{letter(c.alias)}</span>
                )}
                <span className="min-w-0 flex-1 truncate text-small font-semibold text-ink">{c.revealed ? c.revealed.name : c.alias}</span>
                <IntroPill c={c} />
              </span>
              <span className="relative mt-2 line-clamp-2 block text-small text-ink-2">{c.headline}</span>
              <span className="relative mt-3 flex items-end gap-[3px]" aria-hidden>
                {requirements.map((r) => {
                  const level = c.requirementResults.find((x) => x.requirementId === r.id)?.level ?? 0;
                  return <span key={r.id} title={`${r.text}: ${LEVEL_WORD[level as FitLevel]}`} className={cx("w-[7px] rounded-[2px]", level === 3 ? "h-4 bg-moss" : level === 2 ? "h-3 bg-moss/70" : level === 1 ? "h-2 bg-ink-4" : "h-1 bg-line")} />;
                })}
                <span className="ml-1.5 text-label text-ink-3">against your {plural(requirements.length, "requirement")}</span>
              </span>
            </motion.button>
          );
        })}
        <p className="px-1 pt-1 text-label text-ink-3">Closest match first. Everyone here cleared your must haves.</p>
      </motion.div>

      <AnimatePresence mode="wait" initial={fresh}>
        <motion.div key={current.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4, transition: leave }} transition={{ ...arrive, delay: fresh ? 0.12 : 0 }} className="min-w-0">
          <CandidateDetail c={current} requirements={requirements} startupId={startupId} />
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function IntroPill({ c }: { c: FounderCandidate }) {
  const status = c.intro?.status;
  if (status === "approved")
    return (
      <Pill tone="moss">
        <IconCheck className="-ml-0.5 size-3.5" />
        Said yes
      </Pill>
    );
  if (status === "requested")
    return (
      <Pill tone="ember">
        <IconClock className="-ml-0.5 size-3.5" />
        Waiting for reply
      </Pill>
    );
  if (status === "declined") return <Pill>Declined</Pill>;
  if (c.feedback?.verdict === "not_a_fit") return <Pill>Not a fit</Pill>;
  return null;
}

function CandidateDetail({ c, requirements, startupId }: { c: FounderCandidate; requirements: Requirement[]; startupId: string }) {
  const rev = c.revealed;
  const first = rev?.name.split(/\s+/)[0] ?? "";
  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="flex min-w-0 items-center gap-3.5">
          <RevealFace locked={!rev} name={rev?.name ?? ""} photo={rev?.photo} size={40} />
          <div className="min-w-0">
            <p className="text-label font-medium text-ink-3">{c.alias}</p>
            <div className="mt-1 text-heading font-semibold text-ink">
              <Reveal locked={!rev} width={176}>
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
        {c.unavailable ? <Pill>No longer available</Pill> : <IntroPanel c={c} first={first} startupId={startupId} />}
      </div>

      {c.unavailable ? (
        <p className="mt-5 max-w-[66ch] rounded-control bg-sunken px-3.5 py-2.5 text-small text-ink-2">
          {c.unavailable} Patron stops showing a student&apos;s work as soon as they change what they share or who they are open to.
        </p>
      ) : null}
      {c.sourceNote && !c.unavailable ? <p className="mt-5 max-w-[66ch] rounded-control bg-sunken px-3.5 py-2.5 text-small text-ink-2">{c.sourceNote}</p> : null}

      <p className="mt-5 max-w-[66ch] font-medium text-ink">{c.headline}</p>

      <Section title="Why Patron sent them">
        {c.why.some((l) => l.evidence.some((e) => e.privateSource)) ? <p className="-mt-1 mb-3 max-w-[66ch] text-small text-ink-3">{PRIVATE_TRUST_NOTE}</p> : null}
        <ul className="space-y-4">
          {c.why.map((line, i) => (
            <li key={i}>
              <p className="flex gap-2.5 text-ink">
                <span className="mt-[3px] grid size-4 shrink-0 place-items-center rounded-full bg-moss-soft text-moss-ink">
                  <IconCheck className="size-2.5" strokeWidth={2.6} />
                </span>
                <span className="max-w-[64ch]">{line.text}</span>
              </p>
              <ul className="ml-[26px] mt-2 space-y-1.5">
                {sameOnce(line.evidence).map(({ ev, count }, j) => (
                  <EvidenceRow key={ev.evidenceId} ev={ev} count={count} delay={0.2 + (i * 2 + j) * 0.05} />
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Against what you asked for">
        <ul>
          {requirements.map((r) => {
            const result = c.requirementResults.find((x) => x.requirementId === r.id);
            const level = (result?.level ?? 0) as FitLevel;
            return (
              <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-5 border-t border-hairline py-3 first:border-t-0 first:pt-0">
                <div className="min-w-0">
                  <p className="text-small font-medium text-ink">
                    {r.text}
                    {r.kind === "must" ? <span className="ml-2 whitespace-nowrap text-label font-normal text-ink-3">Must have</span> : null}
                  </p>
                  {result?.note ? <p className="mt-0.5 text-small text-ink-2">{result.note}</p> : null}
                </div>
                <div className="flex items-center gap-2.5 self-start pt-1">
                  <LevelBar level={level} />
                  <span className={cx("w-[62px] text-label font-medium", level >= 2 ? "text-moss-ink" : "text-ink-3")}>{LEVEL_WORD[level]}</span>
                </div>
              </li>
            );
          })}
        </ul>
      </Section>

      {c.gaps.length ? (
        <Section title="Worth asking about">
          <p className="-mt-1 mb-2.5 max-w-[62ch] text-small text-ink-3">Patron couldn&apos;t confirm these from the work it read, which doesn&apos;t mean they can&apos;t do them. They&apos;re good things to ask about in a first conversation.</p>
          <ul className="space-y-1.5">
            {c.gaps.map((g, i) => (
              <li key={i} className="flex gap-2.5 text-small text-ink-2">
                <IconDashedCircle className="mt-[3px] size-3.5 shrink-0 text-ink-4" />
                <span>{g}</span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Feedback key={c.id + (c.feedback?.verdict ?? "")} c={c} requirements={requirements} />
    </Card>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-7">
      <h3 className="mb-3 text-small font-semibold text-ink">{title}</h3>
      {children}
    </section>
  );
}

/**
 * Before approval two passages from one source read the same on the card (same kind of source, same
 * description), so they show once with a count. After approval each one has its own quote and shows on its own.
 */
function sameOnce(evidence: EvidencePreview[]): { ev: EvidencePreview; count: number }[] {
  const rows: { ev: EvidencePreview; count: number }[] = [];
  for (const ev of evidence) {
    const twin = ev.revealed ? undefined : rows.find((r) => !r.ev.revealed && r.ev.trust === ev.trust && r.ev.sourceType === ev.sourceType && r.ev.description === ev.description);
    if (twin) twin.count += 1;
    else rows.push({ ev, count: 1 });
  }
  return rows;
}

function EvidenceRow({ ev, delay, count = 1 }: { ev: EvidencePreview; delay: number; count?: number }) {
  const r = ev.revealed;
  // The chip already says "Document" or "Self-described": don't say it twice.
  const chipSaysIt = (ev.trust === "document" && ev.sourceType === "Document") || (ev.trust === "self_reported" && ev.sourceType === "Self-described");
  return (
    <li className="rounded-control bg-sunken/70 px-3 py-2">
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
                <a href={r.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-medium text-ink-2 underline decoration-line underline-offset-2 hover:text-ink">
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
      <p className="mt-1.5 text-small text-ink-2">{ev.description}</p>
      {r?.quote ? (
        <motion.blockquote initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ ...arrive, delay: delay + 0.1 }} className="mt-1.5 border-l-2 border-ember pl-2.5 text-small leading-relaxed text-ink">
          {tidyQuote(r.quote)}
        </motion.blockquote>
      ) : null}
    </li>
  );
}

/* ---------- asking to meet them ---------- */

function IntroPanel({ c, first, startupId }: { c: FounderCandidate; first: string; startupId: string }) {
  const [act, busy, error] = useAct();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const status = c.intro?.status;

  if (status === "approved" && c.revealed) {
    return (
      <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ ...arrive, delay: 0.25 }} className="flex flex-col items-end gap-2">
        <Pill tone="moss">
          <IconCheck className="-ml-0.5 size-3.5" />
          {STAGE_NOTE[c.intro?.stage ?? ""] ?? `${first} said yes to your intro`}
        </Pill>
        <div className="flex items-center gap-2">
          <Link href={`/startup/${startupId}/intros/${c.intro!.id}`} className={buttonClass("secondary", "md")}>
            See full profile
          </Link>
          <a href={`mailto:${c.revealed.email}`} className={buttonClass("primary", "md")}>
            <IconMail className="size-3.5" />
            Email {first}
          </a>
        </div>
      </motion.div>
    );
  }
  if (status === "requested") {
    return (
      <div className="max-w-[260px] text-right">
        <Pill tone="ember">
          <IconClock className="-ml-0.5 size-3.5" />
          Waiting for their reply
        </Pill>
        <p className="mt-1.5 text-label text-ink-3">They can see your company, the role and what caught your eye. Their name appears here if they say yes.</p>
      </div>
    );
  }
  if (status === "declined") {
    return (
      <div className="max-w-[240px] text-right">
        <Pill>They declined</Pill>
        <p className="mt-1.5 text-label text-ink-3">Patron doesn&apos;t share why.</p>
      </div>
    );
  }
  if (status === "withdrawn" || status === "closed") return <Pill>No longer active</Pill>;

  if (!open) {
    return (
      <div className="max-w-[240px] text-right">
        <Button variant="primary" onClick={() => setOpen(true)}>
          Request intro
        </Button>
        <p className="mt-1.5 text-label text-ink-3">Free to ask. You see their name only if they say yes.</p>
      </div>
    );
  }
  return (
    <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={arrive} className="w-full max-w-[340px]">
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
    </motion.div>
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
      <section className="mt-7 border-t border-hairline pt-5">
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone={f.verdict === "would_interview" ? "moss" : "neutral"}>{f.verdict === "would_interview" ? "You'd interview them" : "You said not a fit"}</Pill>
          {f.reason ? <span className="min-w-0 text-small text-ink-2">{f.reason}</span> : null}
          <span className="flex-1" />
          <button type="button" onClick={() => setEditing(true)} className="text-label font-medium text-ink-2 underline decoration-line underline-offset-2 hover:text-ink">
            Change
          </button>
        </div>
        <ReasonResult line={f.line ?? "Saved."} notes={f.notes} />
      </section>
    );
  }

  return (
    <section className="mt-7 border-t border-hairline pt-5">
      <h3 className="text-small font-semibold text-ink">Would you interview them?</h3>
      <p className="text-label text-ink-3">The student never sees this. Patron learns from your reason and uses it in the next search for each of your roles.</p>
      <div className="mt-3 flex flex-wrap gap-1.5">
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
            className={cx("h-8 rounded-full border px-3 text-small font-medium transition-colors", verdict === value ? "border-ink bg-ink text-paper" : "border-line bg-raised text-ink hover:border-ink-3")}
          >
            {label}
          </button>
        ))}
      </div>
      <AnimatePresence initial={false}>
        {verdict ? (
          <motion.div key="why" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={arrive} className="overflow-hidden">
            <div className="pt-3">
              <TextArea value={reason} maxLength={400} onChange={(e) => setReason(e.target.value)} placeholder={verdict === "not_a_fit" ? "What was missing? One line is enough." : "What stood out? One line is enough."} className="min-h-16 text-small" />
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <select value={about} onChange={(e) => setAbout(e.target.value)} aria-label="Which requirement is this about" className="h-8 max-w-[300px] truncate rounded-full border border-line bg-raised px-3 text-small text-ink-2 focus:border-ink focus:outline-none">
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
