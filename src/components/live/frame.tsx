/**
 * One frame of a run's picture is a pure function of the playhead: which steps have started, and how far into its
 * beat the current one is. These helpers answer that for any step, plus the masked text both pictures use.
 */
import { Fragment } from "react";
import { maskParts, type Beat } from "@/core/recording";

export interface Frame {
  /** The playhead, in ms at 1x. */
  t: number;
  /** The step playing now. -1 before the first. */
  cur: number;
  beats: Beat[];
  /**
   * Reduced motion: nothing eases. A step shows finished the moment it starts, so the picture cuts from one step to
   * the next and still follows the clock and the caption. The finished picture is the playhead at the end.
   */
  snap: boolean;
}

/** Has this step started? */
export function seen(f: Frame, step: number | undefined): boolean {
  if (step === undefined || step < 0) return false;
  return step <= f.cur;
}

/** How far into its beat a step is, 0 to 1. Steps before the current one are done, after it not started. */
export function prog(f: Frame, step: number | undefined): number {
  if (step === undefined || step < 0) return 0;
  if (step < f.cur) return 1;
  if (step > f.cur) return 0;
  if (f.snap) return 1;
  const b = f.beats[step];
  if (!b || b.dur <= 0) return 1;
  return Math.max(0, Math.min(1, (f.t - b.start) / b.dur));
}

/** Is this the step the eye should be on: playing now, or finished within `hold` ms? */
export function fresh(f: Frame, step: number | undefined, hold = 700): boolean {
  if (step === undefined || step < 0 || step > f.cur) return false;
  if (f.snap) return step === f.cur;
  const b = f.beats[step];
  return !!b && f.t - (b.start + b.dur) < hold;
}

export const easeOut = (p: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, p)), 3);

/** The first part of a beat, stretched to 0..1: `part(p, 0.3)` is done a third of the way in. */
export const part = (p: number, until: number) => easeOut(until <= 0 ? 1 : p / until);

/**
 * A prose quote without its Markdown marks, for reading on screen: "**Jan 2026.** `syllabot`" reads as
 * "Jan 2026. syllabot". Never used on code, where the marks are the content.
 */
export const plain = (text: string) =>
  text
    .replace(/^\s{0,3}(?:#{1,6}|>|[-*+])\s+/gm, "")
    .replace(/(\*\*|__)(?=\S)(.+?)(?<=\S)\1/g, "$2")
    // Bold markers left over when a quote cuts a sentence in half.
    .replace(/\*\*(?=\S)|(?<=\S)\*\*/g, "")
    // A row of a Markdown table reads as its cells, separated by commas.
    .replace(/^.*\|.*\|.*$/gm, (row) => row.split("|").map((c) => c.trim()).filter(Boolean).join(", "))
    .replace(/`([^`\n]+)`/g, "$1")
    .replace(/\[([^\]\n]+)\]\((?:[^)\n]+)\)/g, "$1");

/** Text with names drawn as short ink bars when names are hidden. */
export function Masked({ text, terms, hide }: { text: string; terms: string[]; hide: boolean }) {
  if (!hide || !terms.length || !text) return <>{text}</>;
  return (
    <>
      {maskParts(text, terms).map((p, i) =>
        p.masked ? (
          <span key={i} role="img" aria-label="A name, hidden" className="inline-block h-[0.78em] rounded-[2px] bg-ink/75 align-[-0.06em]" style={{ width: `${Math.max(1.4, Math.min(6, p.text.length * 0.48))}em` }} />
        ) : (
          <Fragment key={i}>{p.text}</Fragment>
        ),
      )}
    </>
  );
}
