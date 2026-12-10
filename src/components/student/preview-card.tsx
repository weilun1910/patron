"use client";

/**
 * The card exactly as a founder reads it, with a switch between before and after the student says yes.
 * Switching to "after" is the yes moment: the redaction bars lift one after another.
 */
import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { IconArrowUpRight, IconBook, IconBriefcase, IconCheck, IconFolder, IconLock, IconMail, IconPen } from "../icons";
import type { EvidencePreview } from "@/core/types";
import { PRIVATE_NO_LINK, PRIVATE_TRUST_LINE } from "@/core/private-copy";
import { Divider, Pill, TRUST_LABEL, TrustChip } from "../ui";
import { Raised } from "../kit";
import { Reveal, Segmented, arrive, fade, rise, settle } from "../ui-client";
import { RevealFace } from "../face-reveal";

/** `private`: from a private repo, so there is never a link or a title to show, before or after an intro. */
export type PreviewLink = { title: string; url: string | null; private?: boolean } | null;
export interface PreviewWork {
  id: string;
  type: string;
  label: string;
  url: string | null;
  /** The work rests only on private repos. */
  private?: boolean;
}

type Mode = "before" | "after";

const STEP = 0.06; // seconds between one bar lifting and the next
const MAX_STEPS = 10;

const WORK_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  project: IconFolder,
  experience: IconBriefcase,
  writing: IconPen,
  course: IconBook,
};
const WORK_WORD: Record<string, string> = { project: "Project", experience: "Experience", writing: "Writing", course: "Coursework" };

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export function PreviewCard({
  name,
  email,
  photo = null,
  headline,
  bullets,
  evidence,
  links,
  work,
  anonymousOnly = false,
}: {
  name: string;
  email: string;
  /** The student's own photo, shown once the switch is on "after". Never passed for someone else's profile. */
  photo?: string | null;
  headline: string;
  bullets: string[];
  evidence: EvidencePreview[];
  links: PreviewLink[];
  work: PreviewWork[];
  /** Someone else's profile on a shared copy of Patron: the card before approval only, with no switch. */
  anonymousOnly?: boolean;
}) {
  const [mode, setMode] = useState<Mode>("before");
  const reduce = useReducedMotion();
  const before = anonymousOnly || mode === "before";
  const delayAt = (i: number) => Math.min(i, MAX_STEPS) * STEP;
  const workDelay = delayAt(evidence.length + 2);

  return (
    <div>
      {anonymousOnly ? (
        <p className="text-small text-ink-3">This is what a founder sees, plus reasons written for their role.</p>
      ) : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Segmented
            value={mode}
            onChange={setMode}
            options={[
              { value: "before", label: "Before you approve" },
              { value: "after", label: "After you approve" },
            ]}
          />
          <AnimatePresence mode="wait" initial={false}>
            <motion.p key={mode} initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -3 }} transition={fade} className="text-small text-ink-3">
              {before ? "This is what a founder sees, plus reasons written for their role." : "Only the startup you approve sees this."}
            </motion.p>
          </AnimatePresence>
        </div>
      )}

      {/* The card is the one thing this page is for, so it is the raised surface. */}
      <Raised as="article" className="relative mt-4 overflow-hidden p-6">
        <motion.span aria-hidden className="absolute inset-x-0 top-0 h-[3px] origin-left bg-moss" initial={false} animate={{ scaleX: before ? 0 : 1 }} transition={settle} />

        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3.5">
            <RevealFace locked={before} name={name} photo={anonymousOnly ? null : photo} size={40} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <Reveal locked={before} width={clamp(name.length * 9, 80, 260)} className="text-heading font-semibold text-ink">
                  {name}
                </Reveal>
                <span className="text-small text-ink-3">Candidate A</span>
              </div>
              <div className="mt-1.5 flex items-center gap-2 text-small text-ink-2">
                <IconMail className="size-3.5 shrink-0 text-ink-3" />
                <Reveal locked={before} width={clamp(email.length * 7, 90, 280)} delay={STEP}>
                  {email}
                </Reveal>
              </div>
            </div>
          </div>
          <AnimatePresence mode="wait" initial={false}>
            {before ? (
              <motion.span key="anon" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }} transition={fade}>
                <Pill>
                  <IconLock className="-ml-0.5 size-3.5" />
                  Anonymous
                </Pill>
              </motion.span>
            ) : (
              <motion.span key="approved" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }} transition={fade}>
                <Pill tone="moss">
                  <IconCheck className="-ml-0.5 size-3.5" />
                  Intro approved
                </Pill>
              </motion.span>
            )}
          </AnimatePresence>
        </div>

        <p className="mt-6 font-medium leading-relaxed text-ink">{headline}</p>
        {bullets.length ? (
          <ul className="mt-3 space-y-2">
            {bullets.map((b, i) => (
              <li key={i} className="flex gap-2.5 text-small leading-relaxed text-ink-2">
                <span className="mt-[8px] size-1 shrink-0 rounded-full bg-ink-4" />
                <span className="min-w-0">{b}</span>
              </li>
            ))}
          </ul>
        ) : null}

        <Divider className="mt-6" />
        <p className="mt-5 text-small font-semibold text-ink">Evidence a founder can see</p>
        <p className="text-label text-ink-3">{before ? "Each piece is described without names. Links and titles stay locked." : "Each piece with a link now opens to the work itself."}</p>
        {evidence.length ? (
          <ul className="mt-3 divide-y divide-hairline">
            {evidence.map((e, i) => (
              <li key={`${e.evidenceId}-${i}`} className="py-3.5 first:pt-1 last:pb-0">
                <div className="flex flex-wrap items-center gap-2">
                  <TrustChip trust={e.trust} />
                  {e.privateSource ? (
                    <span title={PRIVATE_TRUST_LINE} className="inline-flex items-center gap-1 text-label text-ink-3">
                      <IconLock className="size-3" />
                      Private repo
                    </span>
                  ) : e.sourceType && !TRUST_LABEL[e.trust].toLowerCase().includes(e.sourceType.toLowerCase()) ? (
                    <span className="text-label text-ink-3">{e.sourceType}</span>
                  ) : null}
                </div>
                <p className="mt-1.5 text-small leading-relaxed text-ink">{e.description}</p>
                <LinkSlot locked={before} link={e.privateSource ? { title: "", url: null, private: true } : (links[i] ?? null)} selfDescribed={e.sourceType === "Self-described"} delay={delayAt(i + 2)} theirs={anonymousOnly} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-small text-ink-3">{anonymousOnly ? "No evidence is attached to this summary yet." : "No evidence is attached to your summary yet. It appears here after Patron reads your work."}</p>
        )}

        <AnimatePresence initial={false}>
          {!before && work.length ? (
            <motion.div
              key="work"
              className="overflow-hidden"
              initial={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
              animate={reduce ? { opacity: 1 } : { opacity: 1, height: "auto" }}
              exit={reduce ? { opacity: 0, transition: fade } : { opacity: 0, height: 0, transition: fade }}
              transition={{ ...arrive, delay: workDelay }}
            >
              <Divider className="mt-6" />
              <p className="mt-5 text-small font-semibold text-ink">Work they can open</p>
              <p className="text-label text-ink-3">Your full profile, with every piece of work you left visible.</p>
              <motion.ul
                className="mt-3 grid gap-2 sm:grid-cols-2"
                initial="hidden"
                animate="show"
                variants={{ hidden: {}, show: { transition: { staggerChildren: 0.04, delayChildren: workDelay } } }}
              >
                {work.map((w) => {
                  const Icon = WORK_ICON[w.type] ?? IconFolder;
                  const body = (
                    <>
                      <Icon className="size-3.5 shrink-0 text-ink-3" />
                      <span className="min-w-0 flex-1 truncate text-small text-ink">{w.label}</span>
                      <span className="shrink-0 text-label text-ink-3">{w.private ? "From a private repo" : (WORK_WORD[w.type] ?? "Work")}</span>
                      {w.url ? <IconArrowUpRight className="size-3 shrink-0 text-ink-3" /> : null}
                    </>
                  );
                  return (
                    <motion.li key={w.id} variants={rise}>
                      {w.url ? (
                        <a href={w.url} target="_blank" rel="noreferrer" className="flex items-center gap-2.5 rounded-control border border-hairline px-3 py-2 transition-colors hover:border-ink-3 hover:bg-sunken/50">
                          {body}
                        </a>
                      ) : (
                        <div className="flex items-center gap-2.5 rounded-control border border-hairline px-3 py-2">{body}</div>
                      )}
                    </motion.li>
                  );
                })}
              </motion.ul>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </Raised>
    </div>
  );
}

/**
 * The link for one piece of evidence: a locked bar before approval, the work itself after. `theirs` is a visitor
 * reading someone else's card, so the hints talk about the student.
 */
function LinkSlot({ locked, link, selfDescribed, delay, theirs = false }: { locked: boolean; link: PreviewLink; selfDescribed: boolean; delay: number; theirs?: boolean }) {
  // A private repo has nothing to lock or open, before or after an intro: say so in both states.
  if (link?.private) return <div className="mt-2 flex min-h-5 items-center text-small text-ink-3">{PRIVATE_NO_LINK}</div>;
  let opened: React.ReactNode;
  if (link?.url) {
    opened = (
      <a href={link.url} target="_blank" rel="noreferrer" className="inline-flex max-w-[360px] items-center gap-1 font-medium text-ink underline decoration-line underline-offset-2 transition-colors hover:decoration-ink">
        <span className="truncate">{link.title || "Open the work"}</span>
        <IconArrowUpRight className="size-3 shrink-0" />
      </a>
    );
  } else if (selfDescribed) {
    opened = <span className="text-ink-3">{theirs ? "In their words, nothing to open" : "In your words, nothing to open"}</span>;
  } else {
    opened = <span className="text-ink-2">{link?.title ? `${link.title}, shown in your full profile` : "Shown in your full profile"}</span>;
  }
  // Typed descriptions have nothing behind them, so there is nothing to lock: say so in both states.
  if (selfDescribed && !link?.url) return <div className="mt-2 flex min-h-5 items-center text-small">{opened}</div>;
  return (
    <div className="mt-2 flex min-h-5 items-center gap-2.5 text-small">
      <Reveal locked={locked} width={84} delay={delay}>
        {opened}
      </Reveal>
      <AnimatePresence initial={false}>
        {locked ? (
          <motion.span key="hint" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { ...fade, delay } }} transition={fade} className="text-label text-ink-4">
            {theirs ? "Hidden until they approve" : link?.url ? "Link hidden, opens after you approve" : link?.title ? "Title hidden until you approve" : "Hidden until you approve"}
          </motion.span>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
