"use client";

/**
 * The top of the homepage, with a film behind it. The words and the two doors are the ones the first hero had
 * (hero.tsx), and so is the picture of a README sentence becoming a reason on a card.
 *
 * The film runs edge to edge behind the whole hero and up under the top bar, dark and out of focus. It is there for
 * atmosphere: the headline, the two doors and the picture are what the eye should land on. The words are white on
 * it, and the top bar, the doors and the picture are one family of smoked glass.
 *
 * Four earlier layouts (beside, wide, card, melt) are in this file's history.
 */
import Link from "next/link";
import { motion, MotionConfig } from "motion/react";
import { IconArrowRight, IconBuilding, IconCheck, IconDocument, IconPerson, IconPlay } from "../icons";
import { cx, Pill, Redacted, SampleTag, TrustChip } from "../ui";
import { arrive } from "../ui-client";
import { Film } from "./film";
import type { Film as FilmList } from "./film-manifest";
import { useCalm, useReplay, useSequence, useSettled } from "./motion";
import { Door, FillLevel, ReplayButton } from "./parts";

interface FilmProps {
  film: FilmList;
  /** Off shows the footage as it was shot. */
  graded?: boolean;
  /** Starts the film on its still. */
  paused?: boolean;
}

const BEATS = [500, 800, 500, 450] as const;
/** The page's own column. */
const COLUMN = "mx-auto w-full max-w-[1200px] px-6";
const TWO = "grid grid-cols-[minmax(0,1fr)] gap-x-16 lg:grid-cols-2";
/** Where a shot's focus point is held in the panel, across and down. */
const AT = [0.5, 0.24] as const;

/** The top bar goes dark while this is under it: bands.tsx watches for that, and home.css restyles the bar. */
export function HeroFilm(film: FilmProps) {
  return (
    <MotionConfig reducedMotion="user">
      <section className="hv2-full night relative isolate">
        <Film {...film} at={AT} className="hv2-film-dim hv2-film-back" />
        <div className={cx(COLUMN, "hv2-full-column relative z-10 flex flex-col justify-end")}>
          {/* Beside the picture the two halves share a top and a bottom. The left half is three groups (the words, the doors, the links) with the spare height split evenly between them. The block sits at the foot of the film, and grows with the window so the groups have air between them (.hv2-full-two in home.css). */}
          <div className={cx(TWO, "hv2-full-two items-stretch gap-y-10")}>
            <div className="flex flex-col lg:justify-between">
              <div>
                <h1 className="hv2-headline hv2-full-in hv2-full-lift hv2-on-film text-balance font-serif text-paper">Get hired for the work you&apos;ve already done.</h1>
                <p className="hv2-full-in hv2-on-film mt-6 max-w-[46ch] text-pretty text-heading font-normal leading-[1.65] text-paper/90 [--i:1] lg:max-w-[52ch]">
                  Patron matches Yale juniors and seniors with small startups. A founder sees evidence from your real work before they see your name, and you decide whether they ever get it.
                </p>
              </div>
              <div className="hv2-full-in mt-10 grid max-w-[560px] gap-3 [--i:2] sm:grid-cols-2 lg:max-w-none">
                <Door href="/student" title="I'm a student" icon={IconPerson} line="Link your work once. Decide who gets to meet you." className="hv2-glass-door" />
                <Door href="/startup" title="I'm hiring" icon={IconBuilding} line="Paste a job post. See up to three students whose work fits the role." className="hv2-glass-door" />
              </div>
              <div className="hv2-full-in mt-9 flex min-h-7 flex-wrap items-center gap-x-6 gap-y-2 self-start [--i:3]">
                <a href="#how" className="hv2-on-film inline-flex items-center gap-1 text-small font-medium text-paper underline decoration-paper/45 underline-offset-[3px] hover:decoration-paper">
                  See how it works, step by step
                  <IconArrowRight className="size-3.5 rotate-90" />
                </a>
                {/* Straight to the recorded runs, which sit many screens down. The band carries the id (home-page.tsx). */}
                <a href="#runs" className="hv2-on-film inline-flex items-center gap-1 text-small font-medium text-paper underline decoration-paper/45 underline-offset-[3px] hover:decoration-paper">
                  Watch a real run
                  <IconPlay className="size-3.5" />
                </a>
                <Link href="/ocs" className="hv2-on-film inline-flex items-center gap-1 text-small font-medium text-paper/85 underline decoration-paper/35 underline-offset-[3px] hover:text-paper hover:decoration-paper">
                  Yale career office dashboard
                  <IconArrowRight className="size-3.5" />
                </Link>
              </div>
            </div>
            <div className="hv2-full-in hidden [--i:2] lg:block">
              <Picture glass />
            </div>
          </div>
        </div>
      </section>
    </MotionConfig>
  );
}

/** Below 1024px the picture has no room beside the words, so the page shows it at the top of the first band, on paper. */
export function HeroPicture({ className }: { className?: string }) {
  return (
    <MotionConfig reducedMotion="user">
      <div className={className}>
        <Picture />
      </div>
    </MotionConfig>
  );
}

/**
 * The picture from hero.tsx, unchanged in what it says. On the film it is glass: one smoked panel holds both cards
 * and the line between them, and the night tones turn the type light, the highlight to ember on dark and the
 * redaction bars to light bars.
 *
 * Once it has played, a replay button shows at the end of the line between the two cards, which is the picture's
 * own caption. Pressing it plays the highlight, the line, the founder's card and the level bars again from the top.
 * The pieces that move are keyed on the play, so each one starts over from its first frame.
 */
function Picture({ glass }: { glass?: boolean }) {
  const calm = useCalm();
  const replay = useReplay();
  const { run, leaving } = replay;
  const step = useSequence(true, BEATS, calm, run);
  // The level bars are the last thing to move.
  const done = useSettled(step >= BEATS.length, 700, calm, run);
  const out = leaving && "hv2-leave";
  return (
    <div className={cx("mx-auto w-full", glass ? "hv2-glass flex h-full flex-col p-2.5" : "max-w-[540px]")}>
      <div className={cx("border border-hairline bg-surface px-4 py-3.5", glass ? "rounded-[10px]" : "rounded-card")}>
        <div className="flex items-center gap-2">
          <IconDocument className="size-3.5 text-ink-3" />
          <span className="min-w-0 truncate font-mono text-[11px] text-ink-3">clinic-scheduler/README.md</span>
          <span className="flex-1" />
          <span className="shrink-0 whitespace-nowrap text-label text-ink-3">What a student wrote</span>
        </div>
        <p className="mt-2.5 font-mono text-[12px] leading-[1.75] text-ink-3">
          <span key={run} className="hv2-mark" data-on={step >= 1 && !leaving}>
            Three clinics have run every shift on it since September 2025.
          </span>{" "}
          It handled 4,100 patient visits in its first year.
        </p>
      </div>

      {/* On glass the line between the two cards takes up whatever height the left half adds. */}
      <div className={cx("relative ml-8 flex items-center gap-2", glass ? "min-h-12 flex-1" : "h-14")}>
        <motion.span key={`line-${run}`} className={cx("absolute inset-y-0 left-0 w-px origin-top bg-ember", out)} initial={false} animate={{ scaleY: step >= 2 ? 1 : 0 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }} />
        <motion.span key={`words-${run}`} className={cx("min-w-0 flex-1 pl-4 text-label", glass ? "text-ink-2" : "text-ink-3", out)} initial={false} animate={{ opacity: step >= 2 ? 1 : 0 }} transition={{ duration: 0.3, delay: step >= 2 ? 0.2 : 0 }}>
          Patron keeps the exact words and leaves the name off
        </motion.span>
        <ReplayButton shown={done && !leaving} onClick={replay.again} strong={glass} className="mr-2" />
      </div>

      <motion.div key={`card-${run}`} className={cx("border border-hairline bg-surface p-5", glass ? "rounded-[10px]" : "rounded-card shadow-lift", out)} initial={false} animate={step >= 3 ? { opacity: 1, y: 0 } : { opacity: 0, y: 10 }} transition={arrive}>
        <div className="flex items-center justify-between gap-3">
          <p className="text-label font-medium text-ink-3">Candidate A</p>
          <span className="flex items-center gap-2">
            <span className="whitespace-nowrap text-label text-ink-3">What a founder sees</span>
            <SampleTag />
          </span>
        </div>
        <div className="mt-1.5 text-heading font-semibold">
          <Redacted width={150} label="Hidden until the student says yes" />
        </div>
        <div className="mt-4 flex gap-2.5">
          <span className="mt-[3px] grid size-4 shrink-0 place-items-center rounded-full bg-moss-soft text-moss-ink">
            <IconCheck className="size-2.5" strokeWidth={2.6} />
          </span>
          <p className="text-small font-medium text-ink">Built and launched a scheduling tool that three clinics have run every shift on for more than a year.</p>
        </div>
        <div className="ml-[26px] mt-2 rounded-control bg-sunken/70 px-3 py-2">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <TrustChip trust="verified" short />
            <span className="whitespace-nowrap text-label text-ink-3">GitHub repo</span>
            <span className="flex-1" />
            <span className="text-label">
              <Redacted width={70} label="Hidden until the student says yes" />
            </span>
          </div>
          <p className="mt-1.5 text-small text-ink-2">A TypeScript repo with 300+ commits over a year, most of them the candidate&apos;s.</p>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-3.5">
          <span className="flex items-center gap-2.5">
            <FillLevel level={3} shown={step >= 4} />
            <span className="text-label font-medium text-moss-ink">Strong on the top requirement</span>
          </span>
          <Pill>Name hidden</Pill>
        </div>
      </motion.div>
    </div>
  );
}
