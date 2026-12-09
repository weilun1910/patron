"use client";

/**
 * The seven steps, in the order they happen. A thread runs down the left and fills as the page scrolls, with
 * what each step hands to the next riding on it.
 *
 * The founder's edits in step 4 carry on down the page: steps 5 to 7 are worked out from them with Patron's own
 * scorer (walkthrough.ts). The source switches in steps 1 and 3 stay in their own step, and the handoff under each
 * one says so when a visitor has changed them.
 */
import { useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { motion, MotionConfig, useScroll, useSpring } from "motion/react";
import type { Requirement } from "@/core/types";
import { useCalm } from "./motion";
import { Handoff } from "./parts";
import { CANDIDATES, LINKED } from "./sample";
import { founderMargin } from "./sides";
import { StepLink } from "./step-link";
import { shownWork, StepProfile } from "./step-profile";
import { StepRead } from "./step-read";
import { StepRole } from "./step-role";
import { StepSearch } from "./step-search";
import { StepShortlist } from "./step-shortlist";
import { StepYes } from "./step-yes";
import { applyEdits, type Edits, isEdited, ORIGINAL, runSample } from "./walkthrough";

const MAYA = CANDIDATES[0].alias;

export function Journey() {
  const ref = useRef<HTMLDivElement>(null);
  const calm = useCalm();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.62", "end 0.62"] });
  const drawn = useSpring(scrollYProgress, { stiffness: 240, damping: 42, restDelta: 0.0005 });

  // Step 1's switches, by kind of source.
  const [linkOff, setLinkOff] = useState<Set<string>>(new Set());
  // Step 3's switches: sources Patron may not read, and work Maya hid.
  const [profileOff, setProfileOff] = useState<Set<string>>(new Set());
  const [hiddenWork, setHiddenWork] = useState<Set<string>>(new Set());
  // Step 4's edits, which steps 5 to 7 are worked out from.
  const [edits, setEdits] = useState<Edits>({});

  const requirements = useMemo(() => applyEdits(edits), [edits]);
  const edited = isEdited(requirements);
  const search = useMemo(() => (edited ? runSample(requirements) : ORIGINAL), [edited, requirements]);
  const sent = search.shortlist.length;
  // Step 7 is Maya's intro. When the edits leave her off the list, it shows the intro from the post as written.
  const mayaSent = search.shortlist.includes(MAYA);

  const linked = LINKED.length - linkOff.size;
  const profileChanged = profileOff.size > 0 || hiddenWork.size > 0;
  const published = shownWork(profileOff, hiddenWork);

  const edit = (id: string, patch: Partial<Pick<Requirement, "kind" | "weight">>) => setEdits((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  const reset = () => setEdits({});

  return (
    <MotionConfig reducedMotion="user">
      <section id="how" className="scroll-mt-16 pt-20 md:pt-28">
        <div className="md:pl-16">
          <h2 className="text-[1.625rem] font-semibold leading-[2rem] tracking-[-0.012em] text-ink sm:text-title">How your work becomes an intro</h2>
          <p className="mt-2 max-w-[58ch] text-ink-2">Seven steps, shown with one made-up student, Maya, and one made-up startup, Fernway. Most of what you see below can be clicked, and whatever you change in Fernway&apos;s job post carries on into its search and its shortlist.</p>
        </div>
        {/* The margin beside the shortlist on very wide screens (home.css, "Sides") follows who is on it. */}
        <div ref={ref} className="relative mt-12 md:mt-16 md:pl-16" style={{ "--hv2-side-quotes": founderMargin(search.shortlist) } as CSSProperties}>
          <div aria-hidden className="absolute bottom-0 left-4 top-2 hidden w-px -translate-x-1/2 bg-hairline md:block" />
          <motion.div aria-hidden style={{ scaleY: calm ? 1 : drawn }} className="absolute bottom-0 left-4 top-2 hidden w-px -translate-x-1/2 origin-top bg-ink md:block" />
          <StepLink off={linkOff} onOff={setLinkOff} />
          <Handoff>
            {linked === LINKED.length
              ? `${LINKED.length} sources go to Patron to be read`
              : linked === 0
                ? `With every source off, nothing goes to Patron. The steps below still use all ${LINKED.length}`
                : `${linked} of ${LINKED.length} sources ${linked === 1 ? "goes" : "go"} to Patron. The steps below still use all ${LINKED.length}`}
          </Handoff>
          <StepRead />
          <Handoff>12 quotes from 4 sources become Maya&apos;s profile</Handoff>
          <StepProfile off={profileOff} hiddenWork={hiddenWork} onOff={setProfileOff} onHiddenWork={setHiddenWork} />
          <Handoff>
            {!profileChanged
              ? "Maya publishes her profile, with no name on it"
              : published === 0
                ? "With everything off, Maya has nothing to publish. The search below still uses her full profile"
                : "Maya publishes what she left on. The search below still uses her full profile"}
          </Handoff>
          <StepRole requirements={requirements} onEdit={edit} onReset={reset} />
          <Handoff>{edited ? `${requirements.length} requirements go into the search, with your changes` : `${requirements.length} requirements go into the search`}</Handoff>
          <StepSearch search={search} edited={edited} />
          <Handoff>{sent === 0 ? "Nobody cleared the bar, so the founder gets no one" : sent === 1 ? "1 person cleared the bar and goes to the founder" : `${sent} people cleared the bar and go to the founder`}</Handoff>
          <StepShortlist search={search} edited={edited} onEdit={edit} onReset={reset} />
          <Handoff>{mayaSent ? `The founder asks to meet ${MAYA}` : `Your changes left ${MAYA} off the list, so step 7 uses the post as Fernway wrote it`}</Handoff>
          <StepYes requirements={mayaSent ? requirements : ORIGINAL.requirements} />
        </div>
      </section>
    </MotionConfig>
  );
}
