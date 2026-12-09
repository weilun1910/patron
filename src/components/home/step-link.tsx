"use client";

/**
 * Step 1. A student links where their work lives. The four kinds of source are typed in one after another
 * and land in the list, where each one keeps its own switch. Playing it again leaves the switches as they are.
 */
import { useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { IconDocument, IconGlobe, IconPen, IconRepo } from "../icons";
import { cx } from "../ui";
import { arrive, Segmented, Toggle } from "../ui-client";
import { useCalm, useReplay, useSeen, useSequence, useSettled } from "./motion";
import { Chapter, Panel } from "./parts";
import { LINKED, type LinkKind } from "./sample";

const ICON = { repo: IconRepo, link: IconGlobe, pdf: IconDocument, describe: IconPen } as const;

const KIND_NOTE: Record<LinkKind, string> = {
  repo: "Paste a public repo, and Patron reads the README, the file tree and your own commit messages.",
  link: "A portfolio, a live product, a post. Patron reads the text on the page.",
  pdf: "A paper, a deck or a resume. A resume counts as self-described.",
  describe: "For work you can't link. Patron has nothing to open here, so this is marked self-described and counts for less.",
};

// Each source takes two beats: its locator is typed, then it lands in the list.
const BEATS = [400, 950, 320, 950, 320, 950, 320, 1300] as const;

/** The switches live in the journey, so the handoff under this step can say what goes to Patron. */
export function StepLink({ off, onOff }: { off: Set<string>; onOff: (next: Set<string> | ((prev: Set<string>) => Set<string>)) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useSeen(ref);
  const calm = useCalm();
  const replay = useReplay();
  const { run } = replay;
  // Choosing a kind ends the typing for that play. A replay types all four again, then comes back to the kind chosen.
  const [picked, setPicked] = useState<{ kind: LinkKind; run: number } | null>(null);
  const step = useSequence(seen, BEATS, calm, run);

  const skipped = picked?.run === run;
  const done = skipped || step >= BEATS.length;
  const settled = useSettled(done, 500, calm, run);
  const landed = done ? LINKED.length : Math.floor(step / 2);
  const typing = !done && step % 2 === 1;
  const index = done ? LINKED.findIndex((l) => l.kind === (picked?.kind ?? "describe")) : Math.min(LINKED.length - 1, Math.floor(step / 2));
  const current = LINKED[index];
  const showText = done || typing;
  const on = LINKED.length - off.size;

  return (
    <Chapter
      n={1}
      who="student"
      title="Link your work once."
      lead="Add a repo, a link, a PDF, or a few lines about work you can't link. You choose which of them Patron may read. After this there's no resume to tailor and nothing to apply to."
    >
      <div ref={ref}>
        <Panel caption="Maya's sources" replay={{ ...replay, done: settled }}>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div>
              <p className="text-small font-semibold text-ink">Add a source</p>
              <div className="no-scrollbar -mx-1 mt-2.5 overflow-x-auto px-1 py-0.5">
                <Segmented
                  size="sm"
                  label="Kind of source"
                  value={current.kind}
                  onChange={(kind) => setPicked({ kind, run })}
                  options={[
                    { value: "repo", label: "Repo" },
                    { value: "link", label: "Link" },
                    { value: "pdf", label: "PDF" },
                    { value: "describe", label: "Describe" },
                  ]}
                />
              </div>
              <div className={cx("mt-2.5 flex rounded-control border border-line bg-raised px-3 py-2 text-small text-ink", current.kind === "describe" ? "min-h-[84px] items-start" : "min-h-10 items-center", current.kind === "repo" && "font-mono")}>
                <AnimatePresence mode="wait" initial={false}>
                  {showText ? (
                    <motion.span
                      key={`${run}-${current.kind}`}
                      className="min-w-0 break-words"
                      initial={done ? { opacity: 0 } : { clipPath: "inset(0 100% 0 0)" }}
                      animate={done ? { opacity: 1 } : { clipPath: "inset(0 0% 0 0)" }}
                      exit={{ opacity: 0, y: 6 }}
                      transition={done ? { duration: 0.18 } : { clipPath: { duration: 0.6, ease: "linear" }, opacity: { duration: 0.14 }, y: { duration: 0.14 } }}
                    >
                      {current.typed}
                    </motion.span>
                  ) : (
                    <span key="empty" className="hv2-caret" aria-hidden />
                  )}
                </AnimatePresence>
              </div>
              <p className="mt-2 min-h-[38px] max-w-[52ch] text-label text-ink-3">{KIND_NOTE[current.kind]}</p>
            </div>

            <div>
              <p className="text-small font-semibold text-ink">Sources</p>
              <p className="text-label text-ink-3">{landed === LINKED.length ? `Patron may read ${on} of ${LINKED.length}. Each one has its own switch.` : "What you linked. You decide what Patron may read."}</p>
              <ul className="mt-3 min-h-[252px] space-y-2">
                <AnimatePresence initial={false}>
                  {LINKED.slice(0, landed).map((s) => {
                    const Icon = ICON[s.kind];
                    const allowed = !off.has(s.kind);
                    return (
                      <motion.li
                        key={`${run}-${s.kind}`}
                        layout="position"
                        initial={skipped ? false : { opacity: 0, y: -10, scale: 0.985 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        transition={arrive}
                        className={cx("flex items-center gap-2.5 rounded-card border px-3 py-2.5 transition-[border-color,background-color] duration-200", allowed ? "border-hairline bg-surface" : "border-dashed border-line bg-transparent")}
                      >
                        <span className="grid size-7 shrink-0 place-items-center rounded-control bg-sunken text-ink-2">
                          <Icon className="size-3.5" />
                        </span>
                        <span className={cx("min-w-0 flex-1 transition-opacity duration-200", !allowed && "opacity-50")}>
                          <span className="block truncate text-small font-medium text-ink">{s.title}</span>
                          <span className="block truncate text-label text-ink-3">{allowed ? s.status : "Not read or used"}</span>
                        </span>
                        <Toggle
                          size="sm"
                          on={allowed}
                          onChange={(next) =>
                            onOff((prev) => {
                              const out = new Set(prev);
                              if (next) out.delete(s.kind);
                              else out.add(s.kind);
                              return out;
                            })
                          }
                          label={allowed ? `Patron may read ${s.title}. Turn off to keep it out.` : `Patron won't read or use ${s.title}. Turn on to let it.`}
                        />
                      </motion.li>
                    );
                  })}
                </AnimatePresence>
              </ul>
            </div>
          </div>
        </Panel>
      </div>
    </Chapter>
  );
}
