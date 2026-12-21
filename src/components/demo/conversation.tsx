"use client";

import { GUIDE_LABEL, type GuideQuestion } from "@/intros/guide-lines";
import { reasonsFor } from "@/learning/reasons";
import { inputClass } from "../ui";
import { MAYA_CARD, type MayaVisible } from "./reveal";
import { founderSees, setReason, type DemoState } from "./state";
import type { Act } from "./parts";

/** The pilot generates questions on demand. Here each sample question travels with a verified reason. */
const PROMPTS: GuideQuestion[] = [
  {
    kind: "ownership",
    question: "When the clinics started using the scheduler, what did you own and what did the volunteers handle?",
    listenFor: "Listen for a decision they made themselves and what changed because of it.",
  },
  {
    kind: "judgment",
    question: "What did you see at the front desk that you would have missed from the code alone?",
    listenFor: "Listen for a moment when someone got stuck and how they decided what to fix first.",
  },
  {
    kind: "transfer",
    question: "If no-shows stayed high at a new clinic after you added reminders, what would you check first?",
    listenFor: "Listen for how they’d work out whether the reminders reached patients and what else might explain the result.",
  },
];

export function DemoGuide({ state, roleId, visible }: { state: DemoState; roleId: string; visible: MayaVisible }) {
  if (founderSees(state, roleId) !== "revealed") return null;
  const questions = PROMPTS.filter((_, i) => visible.reasons.some((line) => line.text === MAYA_CARD.why[i]?.text));
  if (!questions.length) return null;
  return (
    <details className="mt-1 text-small">
      <summary className="min-h-11 cursor-pointer py-3 font-medium text-ember hover:text-ember-ink">Questions for the first conversation</summary>
      <ol className="mt-2 space-y-3">
        {questions.map((q) => (
          <li key={q.kind}>
            <p className="text-label text-ink-3">{GUIDE_LABEL[q.kind]}</p>
            <p className="mt-1 font-medium text-ink">{q.question}</p>
            <p className="mt-1 text-ink-2">{q.listenFor}</p>
          </li>
        ))}
      </ol>
    </details>
  );
}

/** Keep the team's ready choices. Free text isn't needed to try the demo. */
export function Feedback({ state, roleId, candidate, act }: {
  state: DemoState;
  roleId: string;
  candidate: { id: string; alias: string };
  act: Act;
}) {
  const current = state.feedback[roleId]?.[candidate.id] ?? "";
  return (
    <div className="mt-4 border-t border-hairline pt-4">
      <label className="block text-small font-semibold text-ink">
        Would you interview them?
        <select
          aria-label={`Feedback on ${candidate.alias}`}
          className={`${inputClass} mt-2 min-h-11`}
          value={current}
          onChange={(event) => act((s) => setReason(s, roleId, candidate.id, event.target.value))}
        >
          <option value="">No feedback</option>
          {(["yes", "pass"] as const).map((answer) => (
            <optgroup key={answer} label={answer === "yes" ? "Yes, I would" : "Not a fit"}>
              {reasonsFor(answer).map((reason) => <option key={reason} value={reason}>{reason}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      <p role="status" className="mt-2 text-label text-ink-3">
        {current ? "Saved for this role. Only the startup sees your answer." : "Pick a reason to save a private note. This demo keeps the ranking as it is."}
      </p>
    </div>
  );
}
