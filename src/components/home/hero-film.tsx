"use client";

/**
 * The top of the homepage, with a film behind it. The words and the two doors are the ones the first hero had
 * (hero.tsx).
 *
 * The film runs edge to edge behind the whole hero and up under the top bar. On phones the campus shot stays
 * sharp above the words, and the picture sits just below the film with the secondary links. The picture
 * is the whole loop in four steps, from a student linking their work to their name going through. The words are
 * white on the film, and the top bar, the doors and the picture are one family of smoked glass.
 *
 * Four earlier layouts (beside, wide, card, melt) are in this file's history, and so is the card the picture
 * replaced, a README sentence becoming a reason on a founder's card.
 */
import { useRef } from "react";
import Link from "next/link";
import { MotionConfig } from "motion/react";
import { IconArrowRight, IconBuilding, IconCheck, IconLink, IconPerson, IconPlay, IconQuote } from "../icons";
import { cx } from "../ui";
import { demoEntry } from "../demo-entry";
import { Film } from "./film";
import type { Film as FilmList } from "./film-manifest";
import { useCalm, useReplay, useSeen, useSequence, useSettled } from "./motion";
import { Door, ReplayButton } from "./parts";

interface FilmProps {
  film: FilmList;
  /** Off shows the footage as it was shot. */
  graded?: boolean;
  /** Starts the film on its still. */
  paused?: boolean;
}

const BEATS = [400, 650, 650, 650] as const;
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
                <h1 className="hv2-headline hv2-full-in hv2-full-lift hv2-on-film text-balance font-serif text-paper">
                  Get hired for the <span className="block sm:inline">work you’ve</span> already done.
                </h1>
                <p className="hv2-full-in hv2-on-film mt-4 text-pretty text-base leading-[1.48] text-paper/95 [--i:1] sm:hidden">
                  Yale students meet early-stage tech startups through their work. You decide who sees your name.
                </p>
                <p className="hv2-full-in hv2-on-film hidden sm:block mt-4 max-w-[46ch] text-pretty text-body font-normal leading-relaxed text-paper/90 [--i:1] sm:mt-6 sm:text-heading sm:leading-[1.65] lg:max-w-[52ch]">
                  Patron matches Yale juniors and seniors with early-stage tech startups, for engineering, product, design, growth and operations roles. A founder sees evidence from your real work before they see your name, and you decide whether they ever get it.
                </p>
              </div>
              <div className="hv2-full-in mt-6 max-w-[560px] [--i:2] sm:mt-8 lg:max-w-none">
                <p className="hv2-on-film mb-3 hidden sm:block text-small font-medium text-paper/90">Try the demo without an account.</p>
                <nav aria-label="Try the demo without an account" className="grid grid-cols-2 gap-2.5 sm:gap-3">
                  <Door href={demoEntry.setup} title="I’m a student" icon={IconPerson} line="Set up Maya’s sample profile and choose which work startups can see." className="hv2-glass-door" />
                  <Door href={demoEntry.shortlist} title="I’m hiring" icon={IconBuilding} line="Review a tech startup’s shortlist, see how each student’s work fits the role and ask for an intro." className="hv2-glass-door" />
                </nav>
              </div>
              <div className="hv2-full-in mt-3 grid grid-cols-1 justify-items-center gap-x-5 gap-y-1 [--i:3] sm:mt-7 sm:grid-cols-2 sm:justify-items-start sm:self-start">
                <Link href={demoEntry.work} className="hv2-on-film inline-flex min-h-11 items-center gap-1.5 text-[14px] font-medium text-ink-2 decoration-paper/45 underline-offset-[3px] hover:underline hover:decoration-paper sm:min-h-9 sm:gap-1 sm:text-small sm:text-paper sm:underline">
                  Open Maya’s sample profile
                  <IconArrowRight className="size-3.5" />
                </Link>
                <Link href={demoEntry.ocs} className="hv2-on-film hidden sm:inline-flex min-h-9 items-center gap-1 text-small font-medium text-paper underline decoration-paper/45 underline-offset-[3px] hover:decoration-paper">
                  Yale career office dashboard
                  <IconArrowRight className="size-3.5" />
                </Link>
                <a href="#how" className="hv2-on-film hidden sm:inline-flex min-h-9 items-center gap-1 text-small font-medium text-paper underline decoration-paper/45 underline-offset-[3px] hover:decoration-paper">
                  See how it works, step by step
                  <IconArrowRight className="size-3.5 rotate-90" />
                </a>
                {/* Straight to the recorded runs, which sit many screens down. The band carries the id (home-page.tsx). */}
                <a href="#runs" className="hv2-on-film hidden sm:inline-flex min-h-9 items-center gap-1 text-small font-medium text-paper underline decoration-paper/45 underline-offset-[3px] hover:decoration-paper">
                  Watch a real run
                  <IconPlay className="size-3.5" />
                </a>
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

/**
 * Below 1024px the picture has no room beside the words, so the page shows it at the top of the first band, on
 * paper. There it plays once it comes into view.
 */
export function HeroPicture({ className }: { className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useSeen(ref);
  return (
    <div ref={ref} className={className}>
      <nav aria-label="More about Patron" className="flex flex-wrap items-center justify-between gap-x-3 border-b border-hairline py-2 text-small font-medium text-ember sm:hidden">
        <a href="#how" className="inline-flex min-h-11 items-center hover:underline">How it works</a>
        <Link href={demoEntry.ocs} className="inline-flex min-h-11 items-center hover:underline">Yale OCS</Link>
        <a href="#runs" className="inline-flex min-h-11 items-center hover:underline">Watch a run</a>
      </nav>
      <p className="mb-6 mt-7 text-pretty text-body text-ink-2 sm:hidden">
        Try the demo without an account. Patron matches Yale juniors and seniors with engineering, product, design, growth and operations roles.
      </p>
      <Picture active={seen} />
    </div>
  );
}

/**
 * The whole loop in four steps on one thin rail. Every step is there from the first frame, faint, and they light
 * up one after another: the node turns copper, the words come up to full strength and the rail draws down to the
 * next step. On the film it plays once on load, and on paper once it comes into view.
 *
 * A replay button shows on the last step's row once it has played. Under reduced motion nothing plays by itself:
 * all four steps show lit and the button is there from the start, and pressing it lights the steps in turn with no
 * movement. The `motion-reduce` classes give that finished state on the first paint, before the page knows the
 * visitor's setting. The button sits outside the list that restarts on each play, so it keeps keyboard focus.
 */
function Picture({ glass, active = true }: { glass?: boolean; active?: boolean }) {
  const calm = useCalm();
  const { run, leaving, again } = useReplay();
  const firstView = run === 0;
  const step = useSequence(active || !firstView, BEATS, calm && firstView, run);
  const settled = useSettled(step >= BEATS.length, 600, calm && firstView, run);
  const steps = [
    { Icon: IconLink, line: "You link your work once and tell Patron what opportunities you’re open to." },
    { Icon: IconQuote, line: "Patron builds a profile of your skills and traits, with evidence from your actual work behind every claim." },
    { Icon: IconBuilding, line: "A founder posts a role and receives anonymous matches, each with explanations of why they fit." },
    { Icon: IconCheck, line: "The founder requests an introduction. You decide whether to share your name and contact information." },
  ];

  // On the film the panel is only as tall as the steps, centred against the words and doors beside it.
  return (
    <div className={cx(glass && "flex h-full flex-col justify-center")}>
      <div className={cx("relative mx-auto w-full", glass ? "hv2-glass p-8" : "max-w-[540px] rounded-card border border-hairline bg-surface p-5 sm:p-7")}>
        <ol key={run} role="list" aria-label="How Patron works" className={cx("hv2-steps flex flex-col", leaving && "hv2-leave")}>
          {steps.map(({ Icon, line }, i) => {
            const lit = step > i;
            // Only the step lit last is copper. The ones before it are done, and home.css colours all three states.
            const mark = !lit ? "wait" : step === i + 1 ? "now" : "done";
            // How the mark ends. Under reduced motion the first paint shows this, before the page knows the visitor's setting.
            const rest = i === steps.length - 1 ? "now" : "done";
            return (
              <li key={line} className={cx("relative flex items-start gap-4 last:pb-0 last:pr-10", glass ? "pb-11" : "pb-6")}>
                {i < steps.length - 1 && (
                  <span aria-hidden="true" className="hv2-step-track absolute top-7 bottom-0 left-3.5 w-px -translate-x-1/2">
                    <span className={cx(
                      "hv2-step-rail block h-full origin-top transition-[scale,opacity] duration-[400ms] ease-[cubic-bezier(0.22,1,0.36,1)]",
                      lit ? "delay-[250ms]" : "motion-safe:scale-y-0",
                      !lit && !firstView && "motion-reduce:opacity-0",
                    )} />
                  </span>
                )}
                <span
                  aria-hidden="true"
                  data-mark={mark}
                  data-rest={firstView ? rest : undefined}
                  className="hv2-step-mark grid size-7 shrink-0 place-items-center rounded-full border transition-colors duration-200"
                >
                  <Icon className="size-3.5" />
                </span>
                <span className={cx(
                  "text-heading leading-7 font-medium text-pretty text-ink transition-opacity duration-200",
                  !lit && (firstView ? "motion-safe:opacity-[0.32]" : "opacity-[0.32]"),
                )}>
                  {line}
                </span>
              </li>
            );
          })}
        </ol>
        <ReplayButton
          shown={!leaving && (settled || (calm && firstView))}
          onClick={again}
          strong={glass}
          calmToo
          className={cx("absolute", glass ? "right-6 bottom-[30px]" : "right-3 bottom-[18px] sm:right-5 sm:bottom-[26px]", firstView && !leaving && "motion-reduce:visible! motion-reduce:opacity-100!")}
        />
      </div>
    </div>
  );
}
