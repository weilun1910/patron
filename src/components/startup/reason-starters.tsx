"use client";

/** Chips that start a founder's reason, so the box is quicker to fill. See src/learning/starters.ts. */
import { mayStart, startersFor, type Starter, type StarterMoment } from "@/learning/starters";
import { cx } from "../ui";

export function ReasonStarters({ moment, reason, boxId, onPick }: { moment: StarterMoment; reason: string; boxId: string; onPick: (s: Starter) => void }) {
  const open = mayStart(reason, moment);
  if (!open) return null;
  const pick = (s: Starter) => {
    onPick(s);
    // Put the cursor after the chip's words, where the founder's own part goes.
    requestAnimationFrame(() => {
      const box = document.getElementById(boxId) as HTMLTextAreaElement | null;
      if (!box) return;
      box.focus();
      box.setSelectionRange(box.value.length, box.value.length);
    });
  };
  return (
    <div className="mb-2 flex flex-wrap gap-1.5" role="group" aria-label="Start your reason">
      {startersFor(moment).map((s) => (
        <button
          key={s.label}
          type="button"
          aria-pressed={reason.trim() === s.text.trim()}
          onClick={() => pick(s)}
          className={cx(
            "h-7 rounded-full border px-3 text-label font-medium transition-colors",
            reason.trim() === s.text.trim() ? "border-ink bg-ink text-on-ink" : "border-line bg-raised text-ink-2 hover:border-ink-3 hover:text-ink",
          )}
        >
          {s.label}
        </button>
      ))}
    </div>
  );
}
