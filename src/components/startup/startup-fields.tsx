"use client";

/** The startup details form's fields. The signed-in form and the public demo's setup both use them. */
import { checkStartup, type StartupForm, type StartupProblems } from "@/core/startup-form";
import type { Stage } from "@/core/types";
import { Field, TextInput, cx } from "../ui";

const STAGES: Array<{ value: Stage; label: string }> = [
  { value: "pre_seed", label: "Pre-seed" },
  { value: "seed", label: "Seed" },
  { value: "series_a", label: "Series A" },
  { value: "series_b", label: "Series B" },
  { value: "growth", label: "Growth" },
];

/** `domain` is the verified work email's field. The demo has no email to verify, so it leaves this out. */
export function StartupFields({ value, problems: found, onChange, domain, autoFocus }: { value: StartupForm; problems: StartupProblems; onChange: (patch: Partial<StartupForm>) => void; domain?: React.ReactNode; autoFocus?: boolean }) {
  // A problem goes as soon as the answer passes, without waiting for another try at the button.
  const now = checkStartup(value).problems;
  const problems = Object.fromEntries(Object.entries(found).filter(([key]) => key in now)) as StartupProblems;
  const problem = (key: keyof StartupForm) => (problems[key] ? <p className="mt-1 text-label text-rust">{problems[key]}</p> : null);
  const website = (
    <Field label="Website" hint="Optional">
      <TextInput value={value.website} onChange={(e) => onChange({ website: e.target.value })} placeholder="ledgerline.com" inputMode="url" aria-invalid={!!problems.website} />
      {problem("website")}
    </Field>
  );
  return (
    <div className="space-y-4">
      <Field label="Company name">
        <TextInput value={value.name} onChange={(e) => onChange({ name: e.target.value })} placeholder="Ledgerline" autoFocus={autoFocus} aria-invalid={!!problems.name} />
        {problem("name")}
      </Field>
      {domain ? (
        <div className="grid gap-5 sm:grid-cols-2">
          {website}
          {domain}
        </div>
      ) : website}
      <Field label="What you do, in one line">
        <TextInput value={value.oneLiner} onChange={(e) => onChange({ oneLiner: e.target.value })} maxLength={140} placeholder="Bookkeeping software for small restaurants" aria-invalid={!!problems.oneLiner} />
        {problem("oneLiner")}
      </Field>
      <div>
        <p className="text-small font-medium text-ink">Stage</p>
        <div role="group" aria-label="Stage" aria-describedby={problems.stage ? "stage-problem" : undefined} className="mt-1.5 flex flex-wrap gap-1.5">
          {STAGES.map(({ value: stage, label }, i) => (
            <button
              key={stage}
              type="button"
              aria-pressed={value.stage === stage}
              data-invalid={(i === 0 && !!problems.stage) || undefined}
              onClick={() => onChange({ stage })}
              className={cx("h-9 max-sm:h-11 rounded-full border px-3.5 text-small font-medium transition-colors", value.stage === stage ? "border-ink bg-ink text-on-ink" : "border-line bg-raised text-ink hover:border-ink-3")}
            >
              {label}
            </button>
          ))}
        </div>
        {problems.stage ? <p id="stage-problem" className="mt-1 text-label text-rust">{problems.stage}</p> : null}
      </div>
      <div className="grid gap-5 sm:grid-cols-[160px_1fr]">
        <Field label="Headcount" hint="Optional">
          <TextInput value={value.headcount} onChange={(e) => onChange({ headcount: e.target.value.replace(/[^\d]/g, "") })} placeholder="12" inputMode="numeric" aria-invalid={!!problems.headcount} />
          {problem("headcount")}
        </Field>
        <Field label="Industry">
          <TextInput value={value.industry} onChange={(e) => onChange({ industry: e.target.value })} placeholder="Fintech" aria-invalid={!!problems.industry} />
          {problem("industry")}
        </Field>
      </div>
    </div>
  );
}
