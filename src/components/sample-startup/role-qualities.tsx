"use client";

import Link from "next/link";
import { Panel } from "@/components/kit/tool";
import { WEIGHT_WORD } from "@/components/home/sample";
import { startupEdits, type DashboardState } from "./workspace";
import type { Priority } from "./model";

export function RoleQualities({ state, save }: { state: DashboardState; save: (patch: Partial<DashboardState>) => void }) {
  const edits = startupEdits(state);
  return <Panel title="What Patron learned from your role" hint="Set how each quality counts in the search. Required qualities need some sign. Must haves need solid evidence.">
    <div className="space-y-3">{edits.qualities.map((q) => <div key={q.id} className="border-b border-hairline pb-3">
      <p className="mb-2 font-medium text-ink">{q.text}</p>
      <div className="flex flex-wrap gap-3">
        <label className="text-small">Priority
          <select aria-label={`Priority for ${q.text}`} className="ml-2 rounded-control border border-line bg-raised px-3 py-2"
            value={q.priority} onChange={(e) => save({ startupEdits: { ...edits, qualities: edits.qualities.map((x) => x.id === q.id ? { ...x, priority: e.target.value as Priority } : x) } })}>
            <option value="not_required">Not required</option><option value="nice">Nice to have</option>
            <option value="required">Required</option><option value="must">Must have</option>
          </select>
        </label>
        <label className="text-small">Importance
          <select aria-label={`Importance for ${q.text}`} disabled={q.priority === "not_required"}
            className="ml-2 rounded-control border border-line bg-raised px-3 py-2 disabled:opacity-50" value={q.weight}
            onChange={(e) => save({ startupEdits: { ...edits, qualities: edits.qualities.map((x) => x.id === q.id ? { ...x, weight: Number(e.target.value) } : x) } })}>
            {[1, 2, 3].map((n) => <option key={n} value={n}>{WEIGHT_WORD[n]}</option>)}
          </select>
        </label>
      </div>
    </div>)}</div>
    <Link href="/sample/startups?tab=roles" className="mt-4 inline-block text-small underline">View updated shortlist</Link>
  </Panel>;
}
