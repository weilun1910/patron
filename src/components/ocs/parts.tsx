/**
 * What goes inside the panels of the career office dashboard. Server-safe: no hooks, and the bars come in with the
 * kit's entrances (data-arrive), so everything is in the page from the start and nothing moves under reduced motion.
 *
 * Counts only. Nothing here takes a student's name, photo or anything else about one person.
 */
import type { LogoRef } from "@/core/types";
import Link from "next/link";
import { IconArrowRight } from "../icons";
import { InfoTip } from "../kit/info-tip";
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
  tone?: "yes" | "hire";
}

/** One mark per place for a small set. Large sets use the same scale without forcing tiny marks. */
function Track({ value, total, tone, i, remainder = "bg-sunken" }: { value: number; total: number; tone: string; i: number; remainder?: string }) {
  return (
    <span aria-hidden className="relative block h-2.5 sm:h-3.5">
      <span className={cx("absolute inset-0", remainder)} />
      {value > 0 && <span data-arrive="draw" style={{ ...order(i), width: `${(value / total) * 100}%` }} className={cx("absolute inset-y-0 left-0 min-w-px", tone)} />}
      {total <= 40 && (
        <span className="absolute inset-0 grid divide-x-2 divide-raised" style={{ gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))` }}>
          {Array.from({ length: total }, (_, k) => <span key={k} />)}
        </span>
      )}
    </span>
  );
}

/** A role's latest search can be smaller than its historical requests. Compare counts on a common scale. */
export function Funnel({ steps, historyFrom }: { steps: FunnelStep[]; historyFrom?: number }) {
  const base = Math.max(1, ...steps.map((s) => s.value));
  return (
    <ol className="grid flex-1 grid-cols-[minmax(0,1fr)_auto] gap-x-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-x-5">
      {steps.map((s, idx) => (
        <li key={s.label} className="col-span-full grid grid-cols-subgrid content-center items-center gap-y-0.5 py-1 sm:min-h-10 sm:gap-y-1 sm:py-1.5">
          {idx === historyFrom && (
            <span className="col-span-full mb-0.5 flex items-center gap-3 text-label font-medium text-ink-3">
              Fictional history only<span aria-hidden className="h-px flex-1 bg-hairline" />
            </span>
          )}
          <span className={cx("text-small", s.tone === "hire" && s.value > 0 ? "font-semibold text-copper-ink" : "text-ink-2")}>{s.label}</span>
          <span className="order-last col-span-full sm:order-none sm:col-span-1">
            <Track value={s.value} total={base} tone={s.tone === "hire" ? "bg-copper" : s.tone === "yes" ? "bg-moss" : idx ? "bg-ember" : "bg-ink"} i={Math.min(1 + idx, 6)} />
          </span>
          <span className={cx("text-right text-small font-semibold tabular-nums sm:text-heading", s.value === 0 ? "text-ink-4" : s.tone === "hire" ? "text-copper-ink" : "text-ink")}>{figure(s.value)}</span>
        </li>
      ))}
    </ol>
  );
}

/** Participation counts sit beside the outcomes, with their units next to each value. */
export function Participation({ rows }: { rows: { label: string; value: number }[] }) {
  return (
    <dl className="divide-y divide-hairline border-t border-hairline">
      {rows.map((row) => (
        <div key={row.label} className="flex items-center justify-between gap-3 py-1.5 last:pb-0">
          <dt className="text-small text-ink-2">{row.label}</dt>
          <dd className="text-heading font-semibold tabular-nums text-ink">{figure(row.value)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Keep the tip inline so the heading and its button share one row even on a small phone. */
export function FunnelTitle({ children }: { children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-2">
      From shortlist to hire
      <InfoTip label="How to read the funnel">{children}</InfoTip>
    </span>
  );
}

export function ApprovalLine({ approved, requested, sample = false }: { approved: number; requested: number; sample?: boolean }) {
  if (!requested) return <>No intro requests yet.</>;
  if (requested === 1) return approved ? <>The student approved the only intro request.</> : <>One intro request so far. No approvals yet.</>;
  return <>Students approved <strong className="font-semibold text-ink">{figure(approved)} of {figure(requested)}</strong> {sample ? "sample " : ""}intro requests.</>;
}

export function StatusLine({ children, href }: { children: React.ReactNode; href?: string }) {
  const style = "mb-2 border-l-2 border-ember bg-ember-soft px-3 py-2 text-small text-ember-ink";
  if (!href) return <p className={style} role="status">{children}</p>;
  return (
    <Link className={cx(style, "flex items-center justify-between gap-2 font-semibold underline-offset-2 hover:underline focus-visible:underline")} href={href}>
      {children}
      <IconArrowRight className="size-4 shrink-0" />
    </Link>
  );
}

/* ---------- worth continuing ---------- */

export function Split({ yes, no, i = 0, className }: { yes: number; no: number; i?: number; className?: string }) {
  const total = yes + no;
  return (
    <div role="img" aria-label={`${figure(yes)} said yes, ${figure(no)} said no`} className={className}>
      {total > 0 && <Track value={yes} total={total} tone="bg-moss" remainder="bg-ink-4" i={i} />}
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
export function StartupTable({ rows, scheduled = false }: { rows: StartupRow[]; scheduled?: boolean }) {
  const columns = COLUMNS.map(([key, label]) => [key, key === "interviews" && scheduled ? "Scheduled" : label] as const);
  return (
    <div role="table" aria-label="By startup">
      <div role="row" className={cx("hidden border-y border-hairline px-6 py-2 text-label font-medium text-ink-3", ROW)}>
        <span role="columnheader">Startup</span>
        {columns.map(([key, label]) => (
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
            <div role="presentation" className="mt-2.5 grid grid-cols-[1fr_1fr_auto_1fr] gap-x-2 min-[390px]:pl-[30px] sm:contents">
              {columns.map(([key, label]) => {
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
