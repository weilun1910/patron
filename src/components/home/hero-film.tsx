"use client";

/**
 * The top of the homepage with a film in it, for the test page at /home-film. The words and the two doors are the
 * same as in hero.tsx, and so is the picture of a README sentence becoming a reason on a card.
 *
 * The film is there for atmosphere. In every layout the headline, the two doors and the picture are what the eye
 * should land on, and the film sits behind or beside them. Five layouts:
 *
 *   beside - the words on the left as now. On the right a soft film panel with the picture standing on its lower part.
 *   wide   - the headline above a wide soft film. The doors sit under it and the picture stands on its lower right.
 *   full   - the film runs edge to edge behind the whole hero, darkened, with the words in white on it.
 *   card   - one large darkened film card with the headline in white inside it. The doors and the picture are below.
 *   melt   - no frame at all: the film runs off the top right corner and fades into the paper behind the picture.
 */
import Link from "next/link";
import { motion, MotionConfig } from "motion/react";
import { IconArrowRight, IconCheck, IconDocument } from "../icons";
import { cx, Pill, Redacted, SampleTag, TrustChip } from "../ui";
import { arrive } from "../ui-client";
import { Film } from "./film";
import type { Film as FilmList } from "./film-manifest";
import { useCalm, useSequence } from "./motion";
import { Door, FillLevel } from "./parts";

export type FilmLayout = "beside" | "wide" | "full" | "card" | "melt";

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
const TWO = "grid grid-cols-[minmax(0,1fr)] gap-x-16 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]";

/* Where each layout holds a shot's focus point in its panel, across and down. People stay clear of the words and the cards. */
const AT_BESIDE = [0.5, 0.3] as const;
const AT_WIDE = [0.5, 0.36] as const;
const AT_FULL = [0.5, 0.16] as const;
const AT_CARD = [0.6, 0.3] as const;
const AT_MELT = [0.3, 0.26] as const;

export function HeroFilm({ layout = "beside", ...film }: FilmProps & { layout?: FilmLayout }) {
  const Layout = { beside: Beside, wide: Wide, full: Full, card: Card, melt: Melt }[layout];
  return (
    <MotionConfig reducedMotion="user">
      <Layout {...film} />
    </MotionConfig>
  );
}

function Beside(film: FilmProps) {
  return (
    <section className={cx(COLUMN, TWO, "items-center gap-y-10 pb-4 pt-10 lg:pt-14")}>
      <div>
        <Headline />
        <Lead className="mt-5" />
        <Doors className="mt-8" />
        <Links className="mt-5" />
      </div>
      <div className="mx-auto w-full max-w-[540px]">
        <Film {...film} at={AT_BESIDE} control="top" className="hv2-film-soft aspect-[16/11]" />
        <div className="relative z-10 -mt-[23%] px-4 sm:px-6">
          <Picture float />
        </div>
      </div>
    </section>
  );
}

function Wide(film: FilmProps) {
  return (
    <section className={cx(COLUMN, "pb-4 pt-10 lg:pt-12")}>
      <div className={cx(TWO, "mb-7 items-end gap-y-4")}>
        <Headline />
        <Lead />
      </div>
      <Film {...film} at={AT_WIDE} control="top" className="hv2-film-soft hv2-film-far aspect-[3/2] sm:aspect-[2.2/1] lg:aspect-[2.9/1]" />
      <div className={cx(TWO, "relative z-10 items-start gap-y-10")}>
        <div className="-mt-11 px-3 sm:px-5">
          <Doors />
          <Links className="mt-5" />
        </div>
        <div className="lg:-mt-48 lg:px-7">
          <Picture float />
        </div>
      </div>
    </section>
  );
}

function Full(film: FilmProps) {
  return (
    <>
      <section className="relative isolate">
        <Film {...film} at={AT_FULL} control="top" className="hv2-film-dim hv2-film-back" />
        {/* The column lets presses through where it is empty, so the pause button in the corner can be reached. */}
        <div className={cx(COLUMN, TWO, "pointer-events-none relative z-10 items-end gap-y-12 pb-10 pt-44 lg:min-h-[min(80vh,720px)] lg:pb-14")}>
          <div className="pointer-events-auto">
            <Headline light />
            <Lead light className="mt-5" />
            <Doors className="mt-8" />
            <Links light className="mt-5" />
          </div>
          <div className="pointer-events-auto hidden lg:block">
            <Picture float light />
          </div>
        </div>
      </section>
      <div className={cx(COLUMN, "pt-10 lg:hidden")}>
        <Picture />
      </div>
    </>
  );
}

function Card(film: FilmProps) {
  return (
    <section className={cx(COLUMN, "pb-4 pt-6 lg:pt-8")}>
      <Film {...film} at={AT_CARD} control="top" className="hv2-film-dim hv2-film-corner aspect-[5/4] sm:aspect-[2/1] lg:aspect-[2.5/1]">
        <div className="absolute inset-x-0 bottom-0 p-5 sm:p-8 lg:w-[56%] lg:p-10 lg:pr-0">
          <Headline light className="max-w-[13em]" />
        </div>
      </Film>
      <div className={cx(TWO, "mt-7 items-start gap-y-10 lg:mt-8")}>
        <div>
          <Lead />
          <Doors className="mt-7" />
          <Links className="mt-5" />
        </div>
        <div className="relative z-10 lg:-mt-40 lg:px-7">
          <Picture float />
        </div>
      </div>
    </section>
  );
}

function Melt(film: FilmProps) {
  return (
    <section className="hv2-melt relative isolate">
      <div className="hv2-melt-box">
        <Film {...film} at={AT_MELT} control="top" className="hv2-film-melt h-full" />
      </div>
      <div className={cx(COLUMN, TWO, "hv2-melt-words relative z-10 items-start gap-y-12 pb-4")}>
        <div className="lg:pt-6">
          <Headline />
          <Lead className="mt-5" />
          <Doors className="mt-8" />
          <Links className="mt-5" />
        </div>
        <div className="hv2-melt-picture">
          <Picture float />
        </div>
      </div>
    </section>
  );
}

function Headline({ light, className }: { light?: boolean; className?: string }) {
  return <h1 className={cx("font-serif text-[2.5rem] leading-[2.875rem] tracking-[-0.015em] sm:text-display", light ? "hv2-on-film text-paper" : "text-ink", className)}>Get hired for the work you&apos;ve already done.</h1>;
}

function Lead({ light, className }: { light?: boolean; className?: string }) {
  return (
    <p className={cx("max-w-[50ch] text-heading font-normal leading-relaxed", light ? "hv2-on-film text-paper/95" : "text-ink-2", className)}>
      Patron matches Yale juniors and seniors with small startups. A founder sees evidence from your real work before they see your name, and you decide whether they ever get it.
    </p>
  );
}

function Doors({ className }: { className?: string }) {
  return (
    <div className={cx("grid max-w-[560px] gap-3 sm:grid-cols-2", className)}>
      <Door href="/student" title="I'm a student" line="Link your work once. Decide who gets to meet you." />
      <Door href="/startup" title="I'm hiring" line="Paste a job post. See up to three students whose work fits the role." />
    </div>
  );
}

function Links({ light, className }: { light?: boolean; className?: string }) {
  return (
    <div className={cx("flex flex-wrap items-center gap-x-6 gap-y-2", className)}>
      <a href="#how" className={cx("inline-flex items-center gap-1 text-small font-medium underline underline-offset-2", light ? "hv2-on-film text-paper decoration-paper/50 hover:decoration-paper" : "text-ink decoration-line hover:decoration-ink")}>
        See how it works, step by step
        <IconArrowRight className="size-3.5 rotate-90" />
      </a>
      <Link href="/ocs" className={cx("inline-flex items-center gap-1 text-small font-medium underline underline-offset-2", light ? "hv2-on-film text-paper/85 decoration-paper/40 hover:text-paper" : "text-ink-3 decoration-line hover:text-ink")}>
        Yale career office dashboard
        <IconArrowRight className="size-3.5" />
      </Link>
    </div>
  );
}

/** The picture from hero.tsx, unchanged in what it says. Where it stands on the film its top card floats, and on a dark film the line between the cards is light. */
function Picture({ float, light }: { float?: boolean; light?: boolean }) {
  const calm = useCalm();
  const step = useSequence(true, BEATS, calm);
  return (
    <div className="mx-auto w-full max-w-[540px]">
      <div className={cx("rounded-card border border-hairline bg-surface px-4 py-3.5", float && "shadow-float")}>
        <div className="flex items-center gap-2">
          <IconDocument className="size-3.5 text-ink-3" />
          <span className="min-w-0 truncate font-mono text-[11px] text-ink-3">clinic-scheduler/README.md</span>
          <span className="flex-1" />
          <span className="shrink-0 whitespace-nowrap text-label text-ink-3">What a student wrote</span>
        </div>
        <p className="mt-2.5 font-mono text-[12px] leading-[1.75] text-ink-3">
          <span className="hv2-mark" data-on={step >= 1}>
            Three clinics have run every shift on it since September 2025.
          </span>{" "}
          It handled 4,100 patient visits in its first year.
        </p>
      </div>

      <div className="relative ml-8 flex h-14 items-center">
        <motion.span className="absolute inset-y-0 left-0 w-px origin-top bg-ember" initial={false} animate={{ scaleY: step >= 2 ? 1 : 0 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }} />
        <motion.span className={cx("text-label", light ? "hv2-on-film-chip" : "pl-4 text-ink-3")} initial={false} animate={{ opacity: step >= 2 ? 1 : 0 }} transition={{ duration: 0.3, delay: step >= 2 ? 0.2 : 0 }}>
          Patron keeps the exact words and leaves the name off
        </motion.span>
      </div>

      <motion.div className="rounded-card border border-hairline bg-surface p-5 shadow-lift" initial={false} animate={step >= 3 ? { opacity: 1, y: 0 } : { opacity: 0, y: 10 }} transition={arrive}>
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
