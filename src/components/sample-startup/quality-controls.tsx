"use client";

import { REQUIREMENTS, WEIGHT_WORD } from "@/components/home/sample";
import type { Priority, Quality } from "./model";

export function QualityControls({ qualities, onChange }: {
  qualities: Quality[];
  onChange: (qualities: Quality[]) => void;
}) {
  const update = (id: string, patch: Partial<Quality>) =>
    onChange(qualities.map((q) => q.id === id ? { ...q, ...patch } : q));

  return <div className="space-y-3">{qualities.map((q) => <div key={q.id} className="border-b border-hairline pb-3">
    <p className="font-medium text-ink [overflow-wrap:anywhere]">{q.text}</p>
    <p className="my-1.5 text-label text-ink-3">{REQUIREMENTS.find((r) => r.id === q.id)?.evidenceHint ?? "No evidence recorded in this sample."}</p>
    <div className="flex flex-wrap gap-3">
      <label className="text-small">Priority
        <select aria-label={`Priority for ${q.text}`} className="ml-2 rounded-control border border-line bg-raised px-3 py-2"
          value={q.priority} onChange={(e) => update(q.id, { priority: e.target.value as Priority })}>
          <option value="not_required">Not required</option><option value="nice">Nice to have</option>
          <option value="required">Required</option><option value="must">Must have</option>
        </select>
      </label>
      <label className="text-small">Importance
        <select aria-label={`Importance for ${q.text}`} disabled={q.priority === "not_required"}
          className="ml-2 rounded-control border border-line bg-raised px-3 py-2 disabled:opacity-50" value={q.weight}
          onChange={(e) => update(q.id, { weight: Number(e.target.value) })}>
          {[1, 2, 3].map((n) => <option key={n} value={n}>{WEIGHT_WORD[n]}</option>)}
        </select>
      </label>
    </div>
  </div>)}</div>;
}
