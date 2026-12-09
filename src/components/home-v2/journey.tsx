"use client";

/**
 * The seven steps, in the order they happen. A thread runs down the left and fills as the page scrolls, with
 * what each step hands to the next riding on it.
 */
import { useRef } from "react";
import { motion, MotionConfig, useScroll, useSpring } from "motion/react";
import { useCalm } from "./motion";
import { Handoff } from "./parts";
import { StepLink } from "./step-link";
import { StepProfile } from "./step-profile";
import { StepRead } from "./step-read";
import { StepRole } from "./step-role";
import { StepSearch } from "./step-search";
import { StepShortlist } from "./step-shortlist";
import { StepYes } from "./step-yes";

export function Journey() {
  const ref = useRef<HTMLDivElement>(null);
  const calm = useCalm();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.62", "end 0.62"] });
  const drawn = useSpring(scrollYProgress, { stiffness: 240, damping: 42, restDelta: 0.0005 });

  return (
    <MotionConfig reducedMotion="user">
      <section id="how" className="scroll-mt-16 pt-20 md:pt-28">
        <div className="md:pl-16">
          <h2 className="text-[1.625rem] font-semibold leading-[2rem] tracking-[-0.012em] text-ink sm:text-title">How a repo becomes an intro</h2>
          <p className="mt-2 max-w-[58ch] text-ink-2">Seven steps, shown with one made-up student, Maya, and one made-up startup, Fernway. Most of what you see below can be clicked.</p>
        </div>
        <div ref={ref} className="relative mt-12 md:mt-16 md:pl-16">
          <div aria-hidden className="absolute bottom-0 left-4 top-2 hidden w-px -translate-x-1/2 bg-hairline md:block" />
          <motion.div aria-hidden style={{ scaleY: calm ? 1 : drawn }} className="absolute bottom-0 left-4 top-2 hidden w-px -translate-x-1/2 origin-top bg-ink md:block" />
          <StepLink />
          <Handoff>4 sources go to Patron to be read</Handoff>
          <StepRead />
          <Handoff>9 quotes from 4 sources become Maya&apos;s profile</Handoff>
          <StepProfile />
          <Handoff>Maya publishes her profile, with no name on it</Handoff>
          <StepRole />
          <Handoff>4 requirements go into the search</Handoff>
          <StepSearch />
          <Handoff>3 people cleared the bar and go to the founder</Handoff>
          <StepShortlist />
          <Handoff>The founder asks to meet Candidate A</Handoff>
          <StepYes />
        </div>
      </section>
    </MotionConfig>
  );
}
