"use client";

/** The small pieces the demo's student and founder screens share. Each one only draws what it is given. */
import Link from "next/link";
import type { FitLevel, Requirement } from "@/core/types";
import { Mark } from "../kit";
import { LEVEL_WORD, Redacted, TrustChip, cx } from "../ui";
import type { SampleCandidate } from "../home/sample";
import type { DemoState } from "./state";

/** A change to the demo's state. Returns the state after it. */
export type Act = (change: (state: DemoState) => DemoState) => DemoState;

/** What the sample search gave back for one role. */
export interface DemoSearch {
  shortlist: SampleCandidate[];
  requirements: Requirement[];
  shortfall: string | null;
}

export const NOT_AVAILABLE = "This student is no longer available to your startup.";

/** A link inside a sentence. Blue, as every link is. */
export function TextLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="rounded-sm font-medium text-ember underline underline-offset-2 hover:text-ember-ink">
      {children}
    </Link>
  );
}

/**
 * The reasons on a card, each with the evidence under it. Before a yes a founder reads how the evidence is
 * described and nothing else. `open` is after the yes: the title shows, and the exact words Patron kept. `mark`
 * draws the copper wash over the first quote, which a screen does once.
 */
export function Reasons({ why, open, mark }: { why: SampleCandidate["why"]; open: boolean; mark?: boolean }) {
  return (
    <ul className="mt-3 space-y-4">
      {why.map((line, i) => (
        <li key={line.text}>
          <p className="text-body font-medium text-ink">{line.text}</p>
          {line.evidence.map((e, j) => (
            <div key={`${e.description}-${j}`} className="mt-1.5 border-l-2 border-hairline pl-3">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-label text-ink-3">
                <TrustChip trust={e.trust} short />
                <span>{e.sourceType}</span>
                {open ? <span className="break-words font-medium text-ink-2">{e.title}</span> : <Redacted width={55} />}
              </div>
              <p className="mt-1 text-small text-ink-2">{e.description}</p>
              {open && e.quote ? (
                <blockquote className="mt-1.5 text-small leading-relaxed text-ink">{mark && i === 0 && j === 0 ? <Mark>{e.quote}</Mark> : e.quote}</blockquote>
              ) : null}
            </div>
          ))}
        </li>
      ))}
    </ul>
  );
}

/** A candidate's levels as four small bars, read out as words. */
export function MiniBars({ levels }: { levels: FitLevel[] }) {
  return (
    <span className="inline-flex h-4 items-end gap-[3px]" role="img" aria-label={`Against ${levels.length} requirements, ${levels.map((l) => LEVEL_WORD[l]).join(", ")}`}>
      {levels.map((l, i) => (
        <span key={i} className={cx("w-[7px] rounded-[2px]", l === 3 ? "h-4 bg-moss" : l === 2 ? "h-3 bg-moss/70" : l === 1 ? "h-2 bg-ink-4" : "h-1 bg-line")} />
      ))}
    </span>
  );
}

/** A small heading inside a card, with a hairline above it. `aside` is for the one (i) a part may carry. */
export function PartLabel({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="mt-5 flex items-center gap-1.5 border-t border-hairline pt-4">
      <h3 className="font-semibold text-ink">{children}</h3>
      {aside}
    </div>
  );
}
