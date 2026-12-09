"use client";

/**
 * Step 7. The student decides. The two buttons work: approving lifts the bars on the founder's card, and
 * declining leaves every bar where it was.
 *
 * `requirements` are the ones Candidate A was sent on: the founder's edits from step 4 when they still put Maya on
 * the shortlist, and the post as written when they don't. The founder's card names her level on the requirement
 * that matters most.
 *
 * Playing it again opens on the request as it arrived and then gives the answer the visitor chose, so the bars lift
 * a second time. Start over is what clears the answer.
 */
import { useEffect, useRef, useState } from "react";
import type { Requirement } from "@/core/types";
import { AnimatePresence, motion } from "motion/react";
import { IconCheck, IconQuote } from "../icons";
import { Button, cx, LevelBar, LEVEL_WORD, Pill, TrustChip } from "../ui";
import { arrive, Reveal } from "../ui-client";
import { useCalm, useReplay, useSeen, useSequence } from "./motion";
import { Chapter, Panel, Reset } from "./parts";
import { CANDIDATES, ROLE, STARTUP, STUDENT } from "./sample";

type Answer = "waiting" | "approved" | "declined";

const A = CANDIDATES[0];
const REASON = A.why[0];
const PROOF = REASON.evidence[0];
// A replay holds on the request for the first beat, then shows the answer. After the second the bars have lifted.
const AGAIN = [700, 900] as const;

export function StepYes({ requirements }: { requirements: Requirement[] }) {
  const calm = useCalm();
  // The requirement that counts for most, with a must have ahead of a nice to have and the post's order after that.
  const top = [...requirements].sort((a, b) => b.weight - a.weight || (a.kind === b.kind ? 0 : a.kind === "must" ? -1 : 1))[0];
  const topLevel = A.levels.find((l) => l.requirementId === top.id)?.level ?? 0;
  // What the visitor chose. A replay keeps it and shows it again from the top.
  const [chosen, setAnswer] = useState<Answer>("waiting");
  const panel = useRef<HTMLDivElement>(null);
  const seen = useSeen(panel);
  const replay = useReplay();
  const beat = useSequence(seen, AGAIN, calm, replay.run);
  const answer: Answer = replay.run > 0 && beat < 1 ? "waiting" : chosen;
  const founder = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  // On a phone the founder's card sits below the student's. Bring it into view first, so the bars are seen lifting.
  const decide = (next: Answer) => {
    clearTimeout(timer.current);
    const el = founder.current;
    const r = el?.getBoundingClientRect();
    if (el && r && next !== "waiting" && (r.top < 64 || r.bottom > window.innerHeight)) {
      el.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: r.height > window.innerHeight - 80 ? "start" : "center" });
      timer.current = setTimeout(() => setAnswer(next), calm ? 0 : 480);
    } else setAnswer(next);
  };

  const locked = answer !== "approved";

  return (
    <Chapter
      n={7}
      who="student"
      title="You decide who gets your name."
      lead="An intro request shows you the startup, the role and which of your work caught the founder's eye. Approving shares your name, Yale email and full profile. Declining shares nothing, and the founder isn't told why."
    >
      <div ref={panel}>
        <Panel
          caption="One intro, from both sides"
          replay={{ ...replay, done: !calm && beat >= AGAIN.length }}
          action={chosen !== "waiting" ? <Reset label="Start over" onClick={() => decide("waiting")} /> : <span className="hidden text-label text-ink-3 sm:inline">Both buttons work. Try one.</span>}
        >
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-8 gap-y-6 lg:grid-cols-2">
            <div>
              <p className="mb-2.5 text-small font-semibold text-ink">What Maya sees</p>
              <div className="rounded-card border border-hairline bg-surface p-4 sm:p-5">
                <h4 className="text-heading font-semibold leading-snug text-ink">{STARTUP.message}</h4>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Pill>{STARTUP.stage}</Pill>
                  <Pill>{STARTUP.people}</Pill>
                  <Pill>{STARTUP.industry}</Pill>
                </div>
                <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-4 sm:grid-cols-2">
                  <div>
                    <p className="text-label font-medium text-ink-3">The role</p>
                    <p className="mt-1 text-small font-medium text-ink">{ROLE.title}</p>
                    <p className="text-label text-ink-3">
                      {ROLE.type}, {ROLE.location}
                    </p>
                    <p className="mt-1.5 text-small text-ink-2">{ROLE.summary}</p>
                  </div>
                  <div>
                    <p className="text-label font-medium text-ink-3">Why Patron matched you</p>
                    <ul className="mt-1 space-y-2">
                      {A.why.slice(0, 2).map((w) => (
                        <li key={w.text} className="flex gap-2 text-small text-ink">
                          <span className="mt-[3px] grid size-4 shrink-0 place-items-center rounded-full bg-moss-soft text-moss-ink">
                            <IconCheck className="size-2.5" strokeWidth={2.6} />
                          </span>
                          {w.text}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                <figure className="mt-4 rounded-control bg-sunken/70 px-3.5 py-2.5">
                  <figcaption className="flex items-center gap-1.5 text-label font-medium text-ink-3">
                    <IconQuote className="size-3" />
                    From the founder
                  </figcaption>
                  <p className="mt-1 text-small text-ink-2">You&apos;ve already built for clinics what we&apos;re building for bigger ones. I&apos;d like to hear how the text reminders came about.</p>
                </figure>

                <div className="mt-4 min-h-[88px] border-t border-hairline pt-4">
                  <AnimatePresence mode="wait" initial={false}>
                    {answer === "waiting" ? (
                      <motion.div key="waiting" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
                        <div className="flex flex-wrap items-center gap-2">
                          <Button variant="approve" onClick={() => decide("approved")}>
                            <IconCheck className="size-3.5" strokeWidth={2} />
                            Approve intro
                          </Button>
                          <Button variant="quiet" onClick={() => decide("declined")}>
                            Decline
                          </Button>
                          <span className="flex-1" />
                          <span className="text-label text-ink-3">Up to 5 active intros at a time</span>
                        </div>
                        <p className="mt-2.5 text-label text-ink-3">Approving shares your name, Yale email and full profile with Fernway. Declining shares nothing, and they aren&apos;t told why.</p>
                      </motion.div>
                    ) : answer === "approved" ? (
                      <motion.div key="approved" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={arrive}>
                        <Pill tone="moss" dot>
                          You&apos;re introduced
                        </Pill>
                        <p className="mt-2 text-small text-ink-2">Fernway now has your name and Yale email, and can open your full profile.</p>
                      </motion.div>
                    ) : (
                      <motion.div key="declined" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={arrive}>
                        <Pill>You declined</Pill>
                        <p className="mt-2 text-small text-ink-2">Nothing about you was shared with Fernway, and they weren&apos;t told why.</p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            </div>

            <div ref={founder} className="scroll-mt-20">
              <p className="mb-2.5 text-small font-semibold text-ink">What Fernway&apos;s founder sees</p>
              <div className={cx("rounded-card border bg-surface p-4 transition-[border-color,box-shadow] duration-500 sm:p-5", answer === "approved" ? "border-moss/50 shadow-lift" : "border-hairline")}>
                <div className="flex items-center justify-between gap-3">
                  <p className="text-label font-medium text-ink-3">Candidate A</p>
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span key={answer} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
                      {answer === "approved" ? (
                        <Pill tone="moss" dot>
                          {STUDENT.first} said yes to your intro
                        </Pill>
                      ) : answer === "declined" ? (
                        <Pill>They declined</Pill>
                      ) : (
                        <Pill tone="ember">Waiting for their reply</Pill>
                      )}
                    </motion.span>
                  </AnimatePresence>
                </div>
                <div className="mt-1.5 text-heading font-semibold text-ink">
                  <Reveal locked={locked} width={150}>
                    {STUDENT.name}
                  </Reveal>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-small text-ink-2">
                  <Reveal locked={locked} width={132} delay={0.08}>
                    {STUDENT.email}
                  </Reveal>
                  <Reveal locked={locked} width={96} delay={0.16}>
                    {STUDENT.major}, class of {STUDENT.classYear}
                  </Reveal>
                </div>
                <p className="mt-4 font-medium text-ink">{A.headline}</p>
                <div className="mt-4 flex gap-2.5">
                  <span className="mt-[3px] grid size-4 shrink-0 place-items-center rounded-full bg-moss-soft text-moss-ink">
                    <IconCheck className="size-2.5" strokeWidth={2.6} />
                  </span>
                  <p className="text-small text-ink">{REASON.text}</p>
                </div>
                <div className="ml-[26px] mt-2 rounded-control bg-sunken/70 px-3 py-2">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <TrustChip trust={PROOF.trust} short />
                    <span className="whitespace-nowrap text-label text-ink-3">{PROOF.sourceType}</span>
                    <span className="flex-1" />
                    <span className="text-label">
                      <Reveal locked={locked} width={70} delay={0.26}>
                        <span className="whitespace-nowrap font-medium text-ink-2">{PROOF.title}</span>
                      </Reveal>
                    </span>
                  </div>
                  <p className="mt-1.5 text-small text-ink-2">{PROOF.description}</p>
                  <AnimatePresence initial={false}>
                    {!locked && PROOF.quote ? (
                      <motion.blockquote
                        key="quote"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ ...arrive, delay: calm ? 0 : 0.36 }}
                        className="overflow-hidden"
                      >
                        <span className="mt-2 block border-l-2 border-ember pl-2.5 text-small leading-relaxed text-ink-2">{PROOF.quote}</span>
                      </motion.blockquote>
                    ) : null}
                  </AnimatePresence>
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-3.5">
                  <span className="flex items-center gap-2.5">
                    <LevelBar level={topLevel} />
                    <span className={cx("text-label font-medium", topLevel >= 2 ? "text-moss-ink" : "text-ink-3")}>{LEVEL_WORD[topLevel]} on the top requirement</span>
                  </span>
                  <span className="text-label text-ink-3">{answer === "declined" ? "Patron doesn't share why." : answer === "approved" ? "Fernway can now open the quotes and links from Maya's public work." : "Free to ask. The name shows only after a yes."}</span>
                </div>
              </div>
            </div>
          </div>
        </Panel>
      </div>
    </Chapter>
  );
}
