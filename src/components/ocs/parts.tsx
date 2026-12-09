/**
 * The pieces of the career office dashboard. Server-safe: no hooks, and the entrances are the kit's (data-arrive),
 * so everything is in the page from the start and nothing moves under reduced motion.
 *
 * Counts only. Nothing here takes a student's name, photo or anything else about one person.
 */
import type { LogoRef } from "@/core/types";
import type { IconComponent } from "@/components/icons";
import { StartupLogo } from "@/components/faces";
import { Arrive, Count, Numeral, Rule } from "@/components/kit";
import { SampleTag, cx, timeAgo } from "@/components/ui";

/** `--i` is an element's place in the order its section arrives in (see the kit). */
const order = (i: number) => ({ "--i": i }) as React.CSSProperties;

/* ---------- who is on Patron ---------- */

export interface LedgerRow {
  title: string;
  icon: IconComponent;
  counts: Array<{ value: number; label: string }>;
}

/**
 * Three lines of a ledger: who each line is about on the left, its counts in columns that line up from one line to
 * the next. On a phone the name sits above its counts.
 */
export function Ledger({ rows }: { rows: LedgerRow[] }) {
  // Four figures across three columns don't fit a phone at the large size.
  const size = rows.some((row) => row.counts.some((c) => c.value > 999)) ? "md" : "lg";
  return (
    <div className="mt-10 md:mt-14">
      {rows.map((row, r) => {
        const Icon = row.icon;
        return (
          <div key={row.title} role="group" aria-label={row.title}>
            <Rule i={2 + r} strong={r === 0} />
            <div className="grid grid-cols-[minmax(0,1fr)] gap-y-5 py-8 md:grid-cols-4 md:gap-x-8 md:py-10">
              <Arrive i={2 + r} as="p" className="flex items-center gap-2.5 self-start text-heading font-semibold text-ink md:pt-3">
                <Icon className="size-[18px] shrink-0 text-ink-3" />
                {row.title}
              </Arrive>
              <div className="grid grid-cols-3 gap-x-5 md:col-span-3 md:gap-x-8">
                {row.counts.map((c, k) => (
                  <Count key={c.label} size={size} value={c.value} label={c.label} i={2 + r + k} />
                ))}
              </div>
            </div>
          </div>
        );
      })}
      <Rule i={2 + rows.length} />
    </div>
  );
}

/* ---------- from shortlist to hire ---------- */

export interface FunnelStep {
  label: string;
  value: number;
  /** The one ember numeral on the page: the step the rest led to. */
  accent?: boolean;
}

/**
 * The steps from a shortlist to a hire, each a numeral standing on a rule that is inked for its share of the first
 * step, so the set reads as a narrowing. From a laptop up the steps run across in one row. Below that they stack,
 * with each label beside its numeral and the rule the full width under both, so the rules line up like bars.
 */
export function Funnel({ steps }: { steps: FunnelStep[] }) {
  const base = Math.max(1, ...steps.map((s) => s.value));
  // Seven across leaves each step about 120px on a small laptop, which holds two figures at the large size.
  const size = base > 99 ? "md" : "lg";
  return (
    <ol className="mt-10 grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-6 md:mt-14 lg:grid-cols-7 lg:gap-x-6 lg:gap-y-0">
      {steps.map((s, idx) => {
        // One step after the last, and the long tail arrives together.
        const i = Math.min(2 + idx, 7);
        return (
          <li key={s.label} className="col-span-2 grid grid-cols-subgrid items-baseline lg:col-span-1 lg:block">
            <Numeral size={size} i={i} accent={s.accent} className="col-start-1 row-start-1">
              {s.value}
            </Numeral>
            <Rule i={i} fill={s.value / base} className="col-span-2 col-start-1 row-start-2 mt-2 lg:mt-1.5" />
            <Arrive i={i + 1} as="p" className="col-start-2 row-start-1 text-body font-medium text-ink lg:mt-3 lg:text-pretty">
              {s.label}
            </Arrive>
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
    <div role="img" aria-label={`${yes} said yes, ${no} said no`} className={cx("flex h-2 w-full gap-1", className)}>
      {yes > 0 ? <span data-arrive="draw" style={{ ...order(i), width: `${part}%` }} className="block h-full rounded-full bg-moss" /> : null}
      {no > 0 ? <span data-arrive="rise" style={order(i + 1)} className="block h-full min-w-2 flex-1 rounded-full bg-ink-4" /> : null}
    </div>
  );
}

/** The dot that ties a count to its part of the split bar. */
export function Key({ tone, children }: { tone: "yes" | "no"; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden className={cx("size-2 shrink-0 rounded-full", tone === "yes" ? "bg-moss" : "bg-ink-4")} />
      {children}
    </span>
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

// The name keeps at least 11rem, and the four counts share what is left evenly, so a name is never squeezed out.
const ROW = "sm:grid sm:grid-cols-[minmax(11rem,1.6fr)_repeat(4,minmax(3.5rem,0.6fr))] sm:items-center sm:gap-x-4";

/**
 * Startups and what came of their roles. A table from a tablet up. On a phone each startup is its name with its four
 * counts under it, each count carrying its own label, so nothing scrolls sideways.
 */
export function StartupTable({ rows }: { rows: StartupRow[] }) {
  return (
    <div role="table" aria-label="By startup">
      <div role="row" className={cx("hidden border-b border-hairline px-6 py-3 text-label font-medium text-ink-3", ROW)}>
        <span role="columnheader">Startup</span>
        {COLUMNS.map(([key, label]) => (
          <span key={key} role="columnheader" className="text-right">
            {label}
          </span>
        ))}
      </div>
      <div role="rowgroup" className="divide-y divide-hairline">
        {rows.map((s) => (
          <div key={s.startupId} role="row" className={cx("px-5 py-4 transition-colors duration-150 hover:bg-sunken/40 sm:px-6 sm:py-3.5", ROW)}>
            <span role="cell" className="flex min-w-0 items-center gap-3">
              <StartupLogo name={s.name} logo={s.logo} size={28} />
              <span className="truncate text-body font-medium text-ink">{s.name}</span>
              {s.sample ? <SampleTag className="shrink-0" /> : null}
            </span>
            <div role="presentation" className="mt-3 grid grid-cols-[1fr_1fr_auto_1fr] gap-x-4 pl-10 sm:contents">
              {COLUMNS.map(([key, label]) => {
                const n = s[key];
                return (
                  <span key={key} role="cell" className="sm:text-right">
                    <span className={cx("block text-body tabular-nums", n === 0 ? "text-ink-4" : key === "hires" ? "font-semibold text-ink" : "text-ink")}>{n}</span>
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
    <ul>
      {items.map((r, idx) => (
        <Arrive key={idx} as="li" i={Math.min(2 + idx, 7)} className={cx("flex items-baseline gap-5 border-hairline py-3.5", idx === 0 ? "border-y" : "border-b")}>
          <span className="min-w-0 flex-1 text-body text-ink">{r.text}</span>
          <span className="shrink-0 text-label tabular-nums text-ink-3">{timeAgo(r.at)}</span>
        </Arrive>
      ))}
    </ul>
  );
}
