"use client";

/** The film holds the setup choices. The first paper band explains the match and leads into the walkthrough. */
import { useRef } from "react";
import Link from "next/link";
import { MotionConfig } from "motion/react";
import { IconArrowRight, IconBuilding, IconCheck, IconLink, IconQuote } from "../icons";
import { cx } from "../ui";
import { demoEntry } from "../demo-entry";
import { Film } from "./film";
import type { Film as FilmList } from "./film-manifest";
import { useCalm, useReplay, useSeen, useSequence, useSettled } from "./motion";
import { DemoDoors, ReplayButton } from "./parts";

interface FilmProps {
  film: FilmList;
  /** Off shows the footage as it was shot. */
  graded?: boolean;
  /** Starts the film on its still. */
  paused?: boolean;
}

const BEATS = [400, 650, 650, 650] as const;
/** Where a shot's focus point sits, across and down. The words fill the lower left, so the subject is pushed right as far as the crop allows. */
const AT = [0.72, 0.36] as const;

export function HeroFilm(film: FilmProps) {
  return (
    <MotionConfig reducedMotion="user">
      <section className="hv2-full night relative isolate">
        <Film {...film} at={AT} className="hv2-film-back" />
        <div className="hv2-full-column relative z-10 mx-auto flex w-full max-w-[1200px] flex-col justify-end px-6">
          <div className="hv2-full-copy flex flex-col">
            <div>
              <h1 className="hv2-headline hv2-full-in hv2-full-lift hv2-on-film text-balance font-serif text-paper">
                Get hired for the <span className="block">work you’ve</span> already done.
              </h1>
              <p className="hv2-full-in hv2-on-film mt-4 text-pretty text-base leading-[1.48] text-paper/95 [--i:1] sm:max-w-[46ch] sm:text-heading sm:leading-normal">
                Yale students meet early-stage tech startups through their work. You decide who sees your name.
              </p>
            </div>
            <div className="hv2-full-in mt-3 max-w-[560px] [--i:2] sm:mt-8 sm:max-w-[30rem]">
              <p className="hv2-on-film mb-1.5 text-[14px] font-medium text-paper/90 sm:mb-3">Try the demo without an account.</p>
              <DemoDoors film />
            </div>
          </div>
        </div>
      </section>
    </MotionConfig>
  );
}

export function HeroPicture() {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useSeen(ref);
  return (
    <div ref={ref} className="flex flex-col pb-14 lg:pb-24">
      {/* On a phone or tablet the links come first, right under the film. On a wide screen they close the section in one row. */}
      <nav aria-label="More about Patron" className="flex flex-wrap items-center justify-between gap-x-3 border-b border-hairline py-2 text-small font-medium text-ember sm:text-body lg:order-3 lg:mt-5 lg:justify-start lg:gap-x-10 lg:border-b-0 lg:py-0">
        <a href="#how" className="inline-flex min-h-11 items-center gap-2 hover:underline">
          <span className="lg:hidden">How it works</span>
          <span className="hidden lg:inline">See how it works, step by step</span>
          <IconArrowRight className="hidden size-4 rotate-90 lg:block" />
        </a>
        <a href="#runs" className="inline-flex min-h-11 items-center gap-2 hover:underline">
          <span className="lg:hidden">Watch a run</span>
          <span className="hidden lg:inline">Watch a real run</span>
          <IconArrowRight className="hidden size-4 rotate-90 lg:block" />
        </a>
        <Link href={demoEntry.ocs} className="inline-flex min-h-11 items-center gap-2 hover:underline">
          <span className="lg:hidden">Yale OCS</span>
          <span className="hidden lg:inline">Yale career office dashboard</span>
          <IconArrowRight className="hidden size-4 lg:block" />
        </Link>
      </nav>
      <p className="mb-6 mt-7 text-pretty text-body text-ink-2 sm:text-heading lg:mb-10 lg:mt-0 lg:max-w-[46ch] lg:text-balance lg:font-serif lg:text-chapter lg:text-ink">
        Patron matches Yale juniors and seniors with engineering, product, design, growth and operations roles.
      </p>
      <Picture active={seen} />
    </div>
  );
}

/**
 * The whole loop in four steps on one thin rail, down the card on a phone or tablet and across it on a wide screen. Every step is there from the first frame, faint, and they light
 * up one after another: the node turns copper, the words come up to full strength and the rail draws on to the
 * next step. It plays once when it comes into view.
 *
 * A replay button shows on the last step's row once it has played. Under reduced motion nothing plays by itself:
 * all four steps show lit and the button is there from the start, and pressing it lights the steps in turn with no
 * movement. The `motion-reduce` classes give that finished state on the first paint, before the page knows the
 * visitor's setting. The button sits outside the list that restarts on each play, so it keeps keyboard focus.
 */
function Picture({ active }: { active: boolean }) {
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

  return (
    <div className="relative w-full rounded-card border border-hairline bg-surface p-5 sm:p-7">
      <ol key={run} role="list" aria-label="How Patron works" className={cx("hv2-steps flex flex-col lg:grid lg:grid-cols-4 lg:gap-x-8", leaving && "hv2-leave")}>
        {steps.map(({ Icon, line }, i) => {
          const lit = step > i;
          // Only the step lit last is copper. The ones before it are done, and home.css colours all three states.
          const mark = !lit ? "wait" : step === i + 1 ? "now" : "done";
          // How the mark ends. Under reduced motion the first paint shows this, before the page knows the visitor's setting.
          const rest = i === steps.length - 1 ? "now" : "done";
          return (
            <li key={line} className="relative flex items-start gap-4 pb-6 last:pb-0 last:pr-10 lg:flex-col lg:pb-0 lg:last:pr-0">
              {i < steps.length - 1 && (
                <span aria-hidden="true" className="hv2-step-track absolute top-7 bottom-0 left-3.5 w-px -translate-x-1/2 lg:top-3.5 lg:-right-8 lg:bottom-auto lg:left-7 lg:h-px lg:w-auto lg:translate-x-0 lg:-translate-y-1/2">
                  <span className={cx(
                    "hv2-step-rail block h-full origin-top lg:origin-left transition-[scale,opacity] duration-[400ms] ease-[cubic-bezier(0.22,1,0.36,1)]",
                    lit ? "delay-[250ms]" : "motion-safe:max-lg:scale-y-0 motion-safe:lg:scale-x-0",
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
        calmToo
        className={cx("absolute right-3 bottom-[18px] sm:right-5 sm:bottom-[26px] lg:top-[26px] lg:bottom-auto", firstView && !leaving && "motion-reduce:visible! motion-reduce:opacity-100!")}
      />
    </div>
  );
}
