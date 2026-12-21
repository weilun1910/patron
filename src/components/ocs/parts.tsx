/**
 * What goes inside the panels of the career office dashboard. Server-safe: no hooks, and the bars come in with the
 * kit's entrances (data-arrive), so everything is in the page from the start and nothing moves under reduced motion.
 *
 * Counts only. Nothing here takes a student's name, photo or anything else about one person.
 */
import type { LogoRef } from "@/core/types";
import { StartupLogo } from "@/components/faces";
import { SampleTag, cx, timeAgo } from "@/components/ui";

/** `--i` is an element's place in the order its panel arrives in (see the kit). */
const order = (i: number) => ({ "--i": i }) as React.CSSProperties;

/** A count as the board writes it: 12,480. */
const figure = (n: number) => n.toLocaleString("en-US");

/* ---------- from shortlist to hire ---------- */

export interface FunnelStep {
  label: string;
  value: number;
  /** `yes` is the step that is a student's yes (moss). `hire` is the one the rest led to (the page's one copper). */
  tone?: "yes" | "hire";
}

/**
 * The steps from a shortlist to a hire as horizontal bars, each as long as its share of the first step. The counts
 * stand in one column before the bars, so they can be read straight down. On a phone each label and its count share
 * a line and the bar runs the full width under them. Counts only, never percentages.
 */
export function Funnel({ steps }: { steps: FunnelStep[] }) {
  const base = Math.max(1, ...steps.map((s) => s.value));
  return (
    <ol className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-3 sm:grid-cols-[auto_auto_minmax(0,1fr)] sm:gap-x-5 sm:gap-y-0">
      {steps.map((s, idx) => {
        const width = s.value > 0 ? Math.max(1.5, (s.value / base) * 100) : 0;
        return (
          <li key={s.label} className="col-span-full grid grid-cols-subgrid items-center gap-y-1.5 sm:h-8">
            <span className="text-small text-ink-2 sm:pr-3">{s.label}</span>
            <span className={cx("text-right text-body font-semibold tabular-nums", s.value === 0 ? "text-ink-4" : s.tone === "hire" ? "text-copper-ink" : "text-ink")}>{figure(s.value)}</span>
            <span aria-hidden className="col-span-full block h-2.5 rounded-full bg-sunken sm:col-span-1">
              {width > 0 ? <span data-arrive="draw" style={{ ...order(Math.min(1 + idx, 6)), width: `${width}%` }} className={cx("block h-full rounded-full", s.tone === "hire" ? "bg-copper" : s.tone === "yes" ? "bg-moss" : "bg-ink")} /> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/* ---------- worth continuing ---------- */

/** One bar split between the yes answers and the no answers. Counts only: the bar has no percentage on it. */
export function Split({ yes, no, i = 0, className }: { yes: number; no: number; i?: number; className?: string }) {
  const total = yes + no;
  const part = total ? (yes / total) * 100 : 0;
  return (
    <div role="img" aria-label={`${figure(yes)} said yes, ${figure(no)} said no`} className={cx("flex h-2.5 w-full gap-1", className)}>
      {yes > 0 ? <span data-arrive="draw" style={{ ...order(i), width: `${part}%` }} className="block h-full rounded-full bg-moss" /> : null}
      {no > 0 ? <span data-arrive="rise" style={order(i + 1)} className="block h-full min-w-2.5 flex-1 rounded-full bg-ink-4" /> : null}
    </div>
  );
}

/** One side of the split: its count, with the dot that ties it to its part of the bar. */
export function Answer({ tone, value, label }: { tone: "yes" | "no"; value: number; label: string }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="flex items-center gap-2 text-small text-ink-2">
        <span aria-hidden className={cx("size-2 shrink-0 rounded-full", tone === "yes" ? "bg-moss" : "bg-ink-4")} />
        {label}
      </dt>
      <dd className="text-title font-semibold tabular-nums tracking-[-0.02em] text-ink">{figure(value)}</dd>
    </div>
  );
}

/* ---------- by startup ---------- */

export interface StartupRow {
  startupId: string;
  name: string;
  roles: number;
  intros: number;
  interviews: number;
  hires: number;
  logo?: LogoRef | null;
  sample?: boolean;
}

const COLUMNS = [
  ["roles", "Roles"],
  ["intros", "Intros"],
  ["interviews", "Interviews"],
  ["hires", "Hires"],
] as const;

// The name keeps at least 10rem, and the four counts share what is left evenly, so a name is never squeezed out.
const ROW = "sm:grid sm:grid-cols-[minmax(10rem,1.7fr)_repeat(4,minmax(3.5rem,0.6fr))] sm:items-center sm:gap-x-4";

/**
 * Startups and what came of their roles. A table from a tablet up. On a phone each startup is its name with its four
 * counts under it, each count carrying its own label, so nothing scrolls sideways.
 */
export function StartupTable({ rows }: { rows: StartupRow[] }) {
  return (
    <div role="table" aria-label="By startup">
      <div role="row" className={cx("hidden border-y border-hairline px-6 py-2 text-label font-medium text-ink-3", ROW)}>
        <span role="columnheader">Startup</span>
        {COLUMNS.map(([key, label]) => (
          <span key={key} role="columnheader" className="text-right">
            {label}
          </span>
        ))}
      </div>
      <div role="rowgroup" className="divide-y divide-hairline border-t border-hairline sm:border-t-0">
        {rows.map((s) => (
          <div key={s.startupId} role="row" className={cx("px-5 py-3.5 transition-colors duration-150 hover:bg-sunken/40 sm:px-6 sm:py-2.5", ROW)}>
            <span role="cell" className="flex min-w-0 items-center gap-2.5">
              <StartupLogo name={s.name} logo={s.logo} size={20} />
              <span className="truncate text-small font-medium text-ink">{s.name}</span>
              {s.sample ? <SampleTag className="shrink-0" /> : null}
            </span>
            <div role="presentation" className="mt-2.5 grid grid-cols-[1fr_1fr_auto_1fr] gap-x-4 pl-[30px] sm:contents">
              {COLUMNS.map(([key, label]) => {
                const n = s[key];
                return (
                  <span key={key} role="cell" className="sm:text-right">
                    <span className={cx("block text-small tabular-nums", n === 0 ? "text-ink-4" : key === "hires" ? "font-semibold text-ink" : "text-ink")}>{figure(n)}</span>
                    <span className="block text-label text-ink-3 sm:hidden">{label}</span>
                  </span>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- lately ---------- */

/** What happened lately, newest first. Startups are named, and a student is only ever "a student". */
export function Feed({ items }: { items: Array<{ at: string; text: string }> }) {
  return (
    <ul className="divide-y divide-hairline border-t border-hairline">
      {items.map((r, idx) => (
        <li key={idx} className="flex items-baseline gap-4 px-5 py-2.5 sm:px-6">
          <span className="min-w-0 flex-1 text-small text-ink">{r.text}</span>
          <span className="shrink-0 text-label tabular-nums text-ink-3">{timeAgo(r.at)}</span>
        </li>
      ))}
    </ul>
  );
}
