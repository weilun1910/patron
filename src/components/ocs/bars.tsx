"use client";

/**
 * Plain horizontal bars for the home page's career office band. Counts only, never percentages. Bars grow in once,
 * then rest. (The dashboard itself draws its counts with src/components/ocs/parts.tsx.)
 */
import { motion, useReducedMotion } from "motion/react";
import { cx } from "../ui";
import { arrive } from "../ui-client";

export interface FunnelRow {
  label: string;
  value: number;
  tone?: "ink" | "moss";
}

export function FunnelBars({ rows }: { rows: FunnelRow[] }) {
  const reduce = useReducedMotion();
  const base = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-3 sm:space-y-2.5">
      {rows.map((r, i) => {
        const width = r.value > 0 ? Math.max(1.5, (r.value / base) * 100) : 0;
        return (
          // On a phone the label sits above its bar, so the bar gets the whole width. Beside it, the longest bar had about 64px.
          <li key={r.label} className="grid grid-cols-[minmax(0,1fr)] gap-y-1 sm:grid-cols-[170px_minmax(0,1fr)] sm:items-center sm:gap-x-4 sm:gap-y-0">
            <span className="truncate text-small text-ink-2">{r.label}</span>
            <span className="relative mr-12 h-5 sm:h-6">
              {width > 0 ? (
                <motion.span
                  className={cx("absolute inset-y-0 left-0 rounded-[5px]", r.tone === "moss" ? "bg-moss" : "bg-ink")}
                  initial={{ width: reduce ? `${width}%` : "0%" }}
                  animate={{ width: `${width}%` }}
                  transition={reduce ? { duration: 0 } : { ...arrive, delay: i * 0.04 }}
                />
              ) : (
                <span className="absolute inset-y-0 left-0 w-px bg-line" />
              )}
              <motion.span
                className={cx("absolute top-1/2 -translate-y-1/2 whitespace-nowrap pl-2.5 text-small font-semibold tabular-nums", r.tone === "moss" ? "text-moss-ink" : "text-ink")}
                initial={{ left: reduce ? `${width}%` : "0%" }}
                animate={{ left: `${width}%` }}
                transition={reduce ? { duration: 0 } : { ...arrive, delay: i * 0.04 }}
              >
                {r.value}
              </motion.span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function SplitBar({ yes, no }: { yes: number; no: number }) {
  const reduce = useReducedMotion();
  const total = yes + no;
  const yesWidth = total ? (yes / total) * 100 : 0;
  return (
    <div className="flex h-3 w-full overflow-hidden rounded-full bg-sunken" role="img" aria-label={`${yes} said yes, ${no} said no`}>
      <motion.span
        className="block h-full bg-moss"
        initial={{ width: reduce ? `${yesWidth}%` : "0%" }}
        animate={{ width: `${yesWidth}%` }}
        transition={reduce ? { duration: 0 } : arrive}
      />
      {no > 0 ? <span className={cx("block h-full flex-1 bg-ink-4", yes > 0 && "ml-0.5")} /> : null}
    </div>
  );
}
