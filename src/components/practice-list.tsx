/** What a founder said working there is like, as short answers by topic. The startup's home and a student's request both show it. */
import { PRACTICE_SHORT, topicOf } from "@/core/practices";
import type { WorkStyle } from "@/core/types";

export function PracticeList({ practices }: { practices: WorkStyle["practices"] }) {
  return (
    <dl className="space-y-2">
      {practices.map((p) => (
        <div key={p.id}>
          <div className="flex items-baseline justify-between gap-4 text-small">
            <dt className="text-ink-3">{topicOf(p.id).label}</dt>
            <dd className="text-right font-medium text-ink">
              {PRACTICE_SHORT[p.id]}
              {p.status === "intended" ? <span className="font-normal text-ink-3"> (intended)</span> : null}
            </dd>
          </div>
          {p.example ? <p className="mt-0.5 wrap-anywhere text-label text-ink-2">{p.example}</p> : null}
        </div>
      ))}
    </dl>
  );
}
