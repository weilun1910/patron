"use client";

/**
 * Step 2. Patron reads a README and keeps the exact words behind each claim. In a window with room for it the
 * stage pins and the scroll drives the reading, quote by quote. Anywhere else it plays once when it comes into view.
 *
 * Either way it can be played again once the reading is complete. Pinned, the replay plays the reading once on its
 * own clock, and the scroll takes it back as soon as it moves the reading to another quote.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "motion/react";
import { IconClose, IconDocument } from "../icons";
import { InfoTip } from "../kit/info-tip";
import { cx, Pill, TrustChip } from "../ui";
import { arrive, Working } from "../ui-client";
import { useCalm, usePinned, useReplay, useSeen, useSequence, useSettled } from "./motion";
import { ChapterHead, Panel } from "./parts";
import { DROPPED, KEPT, README } from "./sample";

// A demo, so it moves faster than a real read does.
const BEATS = [300, 400, 400, 450] as const;
const LAST = BEATS.length;

type Link = { d: string; x: number; y: number };

export function StepRead() {
  const outer = useRef<HTMLElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const doc = useRef<HTMLDivElement>(null);
  const marks = useRef(new Map<string, HTMLElement>());
  const cards = useRef(new Map<string, HTMLElement>());

  const calm = useCalm();
  const pinned = usePinned();
  const seen = useSeen(grid);
  const replay = useReplay();
  const { run } = replay;
  // Pinned, the clock only runs for a replay. Unpinned, it runs once the step is seen.
  const timed = useSequence(pinned ? run > 0 : seen, BEATS, calm, run);
  const [scrolled, setScrolled] = useState(0);
  const { scrollYProgress } = useScroll({ target: outer, offset: ["start 56px", "end end"] });
  useMotionValueEvent(scrollYProgress, "change", (v) => setScrolled(v < 0.05 ? 0 : v < 0.27 ? 1 : v < 0.49 ? 2 : v < 0.71 ? 3 : 4));
  // Where the scroll had the reading when a replay was asked for. The replay holds it until the scroll moves on.
  const [held, setHeld] = useState<number | null>(null);
  const own = run > 0 && held === scrolled;
  const step = calm ? LAST : pinned && !own ? scrolled : timed;
  const settled = useSettled(step >= LAST, 700, calm, run);
  const again = () => {
    setHeld(pinned ? scrolled : null);
    replay.again();
  };

  // The lines between a quote and its card are only drawn where the two sit side by side.
  const [links, setLinks] = useState<Record<string, Link>>({});
  const measure = useCallback(() => {
    const root = grid.current;
    const page = doc.current;
    if (!root || !page) return;
    const r = root.getBoundingClientRect();
    const p = page.getBoundingClientRect();
    const next: Record<string, Link> = {};
    for (const k of KEPT) {
      const m = marks.current.get(k.quote)?.getBoundingClientRect();
      const c = cards.current.get(k.quote)?.getBoundingClientRect();
      if (!m || !c || c.left < p.right + 24) continue;
      const x1 = p.right - r.left;
      const y1 = m.top + m.height / 2 - r.top;
      const x2 = c.left - r.left;
      const y2 = c.top - r.top + Math.min(30, c.height / 2);
      const bend = (x2 - x1) * 0.5;
      next[k.quote] = { d: `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`, x: x1, y: y1 };
    }
    setLinks((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
  }, []);
  useEffect(() => {
    const root = grid.current;
    if (!root) return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(root);
    if (doc.current) ro.observe(doc.current);
    return () => ro.disconnect();
    // A replay puts new nodes in the panel, so watch those.
  }, [measure, run]);

  const regMark = (id: string) => (el: HTMLElement | null) => {
    if (el) marks.current.set(id, el);
    else marks.current.delete(id);
  };
  const regCard = (id: string) => (el: HTMLElement | null) => {
    if (el) cards.current.set(id, el);
    else cards.current.delete(id);
  };

  return (
    <section ref={outer} data-step={2} data-who="patron" className="hv2-read relative">
      <div className="hv2-read-stage">
        <ChapterHead n={2} who="patron" title="Patron reads your work and builds your profile." target={outer}>
          Patron writes down each thing you did and turns it into a profile of your projects, your skills and the traits your work shows. Every claim keeps the exact line it came from, and Patron reads again when you add something.
        </ChapterHead>
        <div className="mt-6">
          <Panel
            caption="Patron reading a source"
            replay={{ ...replay, again, done: settled }}
            action={
              <AnimatePresence mode="wait" initial={false}>
                {step >= LAST ? (
                  <motion.span key="done" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} className="hidden text-label font-medium text-ink-2 sm:inline">
                    3 quotes kept, 1 claim dropped
                  </motion.span>
                ) : (
                  <motion.span key="reading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
                    <Working className="text-label">Reading</Working>
                  </motion.span>
                )}
              </AnimatePresence>
            }
          >
            <div ref={grid} className="relative grid grid-cols-[minmax(0,1fr)] gap-x-20 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <svg className="pointer-events-none absolute inset-0 hidden size-full overflow-visible lg:block" aria-hidden>
                {KEPT.map((k, i) => {
                  const l = links[k.quote];
                  if (!l) return null;
                  const on = step >= i + 1;
                  const newest = step === i + 1;
                  return (
                    <g key={k.quote}>
                      <motion.path
                        d={l.d}
                        fill="none"
                        strokeWidth={1.25}
                        strokeLinecap="round"
                        stroke={newest ? "var(--color-ember)" : "var(--color-line)"}
                        style={{ transition: "stroke 300ms ease-out" }}
                        initial={false}
                        animate={{ pathLength: on ? 1 : 0, opacity: on ? 1 : 0 }}
                        transition={{ pathLength: { duration: calm ? 0 : 0.4, ease: [0.22, 1, 0.36, 1], delay: on && !calm ? 0.1 : 0 }, opacity: { duration: 0.15, delay: on && !calm ? 0.1 : 0 } }}
                      />
                      <motion.circle cx={l.x} cy={l.y} r={2.5} fill={newest ? "var(--color-ember)" : "var(--color-line)"} style={{ transition: "fill 300ms ease-out" }} initial={false} animate={{ opacity: on ? 1 : 0 }} transition={{ duration: 0.15, delay: on && !calm ? 0.2 : 0 }} />
                    </g>
                  );
                })}
              </svg>

              <div>
                <ColumnHead title="The source" info="The README in the repo Maya linked." />
                <div ref={doc} className={cx("rounded-card border bg-surface px-4 py-3.5 transition-[border-color] duration-300", step < LAST ? "border-ember/40" : "border-hairline")}>
                  <div className={cx("-mx-4 -mt-3.5 mb-2.5 flex items-center gap-2 rounded-t-card border-b border-hairline px-4 py-2", step < LAST && "reading")}>
                    <IconDocument className="size-3.5 text-ink-3" />
                    <span className="font-mono text-[11px] text-ink-3">clinic-scheduler/README.md</span>
                  </div>
                  <div className="space-y-1.5 font-mono text-[12px] leading-[1.7]">
                    {README.map((block, i) => (
                      <p key={i} className={block.kind === "p" ? "text-ink-3" : "pt-1 font-semibold text-ink-2"}>
                        {block.parts.map((part, j) =>
                          typeof part === "string" ? (
                            part
                          ) : (
                            <span key={j} ref={regMark(part.quote)} className="hv2-mark" data-on={step >= KEPT.findIndex((k) => k.quote === part.quote) + 1}>
                              {part.text}
                            </span>
                          ),
                        )}
                      </p>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <ColumnHead title="What Patron kept" info="Each claim carries the exact words behind it." />
                <div className="space-y-2">
                  {KEPT.map((k, i) => {
                    const on = step >= i + 1;
                    return (
                      <div key={k.quote} ref={regCard(k.quote)}>
                        <motion.div
                          initial={false}
                          animate={on ? { opacity: 1, x: 0 } : { opacity: 0, x: 14 }}
                          transition={{ ...arrive, delay: on && !calm ? 0.22 : 0 }}
                          aria-hidden={!on}
                          className="rounded-card border border-hairline bg-surface px-3.5 py-3"
                        >
                          <p className="text-small font-medium text-ink">{k.claim}</p>
                          <blockquote className="mt-1.5 border-l-2 border-copper pl-3 text-small leading-relaxed text-ink-2">{k.text}</blockquote>
                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            <TrustChip trust="verified" short />
                            <Pill>{k.shows}</Pill>
                            <span className="ml-auto font-mono text-[11px] text-ink-3">{k.where}</span>
                          </div>
                        </motion.div>
                      </div>
                    );
                  })}
                  <motion.div
                    initial={false}
                    animate={step >= LAST ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}
                    transition={{ ...arrive, delay: step >= LAST && !calm ? 0.2 : 0 }}
                    aria-hidden={step < LAST}
                    className="flex gap-2.5 rounded-card border border-dashed border-line px-3.5 py-2.5"
                  >
                    <IconClose className="mt-0.5 size-3.5 text-ink-3" />
                    <div>
                      <p className="text-small text-ink-3 line-through decoration-line">{DROPPED.claim}</p>
                      <p className="mt-0.5 text-label text-ink-3">{DROPPED.why}</p>
                    </div>
                  </motion.div>
                </div>
              </div>
            </div>
          </Panel>
        </div>
      </div>
    </section>
  );
}

function ColumnHead({ title, info }: { title: string; info?: string }) {
  return (
    <div className="mb-3 flex items-center gap-1.5">
      <p className="text-small font-semibold text-ink">{title}</p>
      {info && <InfoTip label={`About ${title}`}>{info}</InfoTip>}
    </div>
  );
}
