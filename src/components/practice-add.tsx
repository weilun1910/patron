"use client";

/** One dropdown that adds a practice from the shared list (src/core/practices.ts), grouped by topic. */
import { PRACTICE_SHORT, TOPICS } from "@/core/practices";
import type { Practice } from "@/core/types";
import { inputClass } from "./ui";

export function PracticeAdd({ label, hide, full, onAdd }: { label: string; /** Left out of the list. */ hide: (p: Practice) => boolean; full: boolean; onAdd: (p: Practice) => void }) {
  if (full) return null;
  return (
    <select aria-label={label} className={inputClass} value="" onChange={(e) => e.target.value && onAdd(e.target.value as Practice)}>
      <option value="">Choose one</option>
      {TOPICS.map((t) => {
        const options = t.options.filter((p) => !hide(p));
        return options.length ? (
          <optgroup key={t.id} label={t.label}>
            {options.map((p) => <option key={p} value={p}>{PRACTICE_SHORT[p]}</option>)}
          </optgroup>
        ) : null;
      })}
    </select>
  );
}
