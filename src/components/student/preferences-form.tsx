"use client";

/**
 * What the student wants next. These decide which roles they are matched to, never how their work is judged.
 */
import { useId, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { IconCheck, IconEyeOff, IconPlus } from "../icons";
import type { Activity, RoleType, Stage, StudentPreferences } from "@/core/types";
import { ACTIVITIES, ACTIVITY_LABEL, ACTIVITY_MAX } from "@/core/activities";
import { updatePreferencesAction } from "@/app/actions";
import { Button, TextArea, cx, stageWord } from "../ui";
import { ErrorNote, TagInput, fade, useAct } from "../ui-client";
import { CardFoot, Raised } from "../kit";

const ROLE_TYPES: Array<{ value: RoleType; label: string }> = [
  { value: "internship", label: "Internship" },
  { value: "full_time", label: "Full-time" },
];
const STAGES: Stage[] = ["pre_seed", "seed", "series_a", "series_b", "growth"];
const ROLE_SUGGESTIONS = ["product engineer", "forward deployed engineer", "product manager", "design", "growth", "research"];
const DOMAIN_SUGGESTIONS = ["fintech", "developer tools", "healthcare", "AI infrastructure", "climate", "education", "consumer"];

function normalize(p: Partial<StudentPreferences> | null | undefined): StudentPreferences {
  return {
    openTo: ROLE_TYPES.map((t) => t.value).filter((t) => (p?.openTo ?? ["internship", "full_time"]).includes(t)),
    roleKinds: [...(p?.roleKinds ?? [])],
    stages: STAGES.filter((s) => (p?.stages ?? []).includes(s)),
    domains: [...(p?.domains ?? [])],
    blockedCompanies: [...(p?.blockedCompanies ?? [])],
    note: p?.note ?? "",
    activities: ACTIVITIES.filter((a) => (p?.activities ?? []).includes(a)),
  };
}

const keyOf = (p: StudentPreferences) => JSON.stringify({ ...p, note: p.note.trim() });

export function PreferencesForm({ studentId, initial }: { studentId: string; initial: StudentPreferences }) {
  const [act, pending, error] = useAct();
  const [prefs, setPrefs] = useState(() => normalize(initial));
  const [baseline, setBaseline] = useState(() => keyOf(normalize(initial)));
  const [saved, setSaved] = useState(false);
  const noteId = useId();

  const dirty = keyOf(prefs) !== baseline;
  const valid = prefs.openTo.length > 0;

  const update = (patch: Partial<StudentPreferences>) => {
    setPrefs((p) => ({ ...p, ...patch }));
    setSaved(false);
  };
  const toggleIn = <T extends string>(list: T[], value: T, order: T[]) => (list.includes(value) ? list.filter((x) => x !== value) : order.filter((x) => x === value || list.includes(x)));

  const save = () => {
    const next = { ...prefs, note: prefs.note.trim() };
    act(
      () => updatePreferencesAction(studentId, next),
      () => {
        setBaseline(keyOf(next));
        setSaved(true);
      },
    );
  };

  return (
    <Raised>
      <div className="space-y-6 px-5 pb-6 pt-5 sm:px-6 sm:pt-6">
        {/* The two rows of choices sit side by side when there is room, so the form is a row shorter. */}
        <div className="grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-6 xl:grid-cols-[216px_minmax(0,1fr)]">
          <Group label="Open to">
            <div className="flex flex-wrap gap-1.5">
              {ROLE_TYPES.map((t) => (
                <ChoicePill
                  key={t.value}
                  checked={prefs.openTo.includes(t.value)}
                  onToggle={() => update({ openTo: toggleIn(prefs.openTo, t.value, ROLE_TYPES.map((x) => x.value)) })}
                >
                  {t.label}
                </ChoicePill>
              ))}
            </div>
            {!valid ? <p className="mt-2 text-label text-rust">Pick at least one, or no role can be matched to you.</p> : null}
          </Group>

          <Group label="Stage" hint="None selected means any stage">
            <div className="flex flex-wrap gap-1.5">
              {STAGES.map((s) => (
                <ChoicePill key={s} checked={prefs.stages.includes(s)} onToggle={() => update({ stages: toggleIn(prefs.stages, s, STAGES) })}>
                  {stageWord(s)}
                </ChoicePill>
              ))}
            </div>
          </Group>
        </div>

        <Group label="What do you want to do more of?" hint="Pick up to three">
          <div className="flex flex-wrap gap-1.5">
            {ACTIVITIES.map((a) => {
              const on = (prefs.activities ?? []).includes(a);
              const full = !on && (prefs.activities ?? []).length >= ACTIVITY_MAX;
              return (
                <ChoicePill key={a} checked={on} disabled={full} onToggle={() => update({ activities: toggleIn<Activity>(prefs.activities ?? [], a, ACTIVITIES) })}>
                  {ACTIVITY_LABEL[a]}
                </ChoicePill>
              );
            })}
          </div>
          <p className="mt-2 text-label text-ink-3">This can differ from what your work shows. A startup sees only which of these its role involves, never the rest.</p>
        </Group>

        <Group label="Kinds of role" hint="Type one and press Enter, or pick from the list">
          <TagInput value={prefs.roleKinds} onChange={(roleKinds) => update({ roleKinds })} suggestions={ROLE_SUGGESTIONS} placeholder="Product engineer, design, research" />
        </Group>

        <Group label="Industries" hint="Leave empty for any">
          <TagInput value={prefs.domains} onChange={(domains) => update({ domains })} suggestions={DOMAIN_SUGGESTIONS} placeholder="Fintech, developer tools, healthcare" />
        </Group>

        <Group label="Never show me to" icon={<IconEyeOff className="size-3.5" />} hint="These startups never see even your anonymized summary">
          <TagInput value={prefs.blockedCompanies} onChange={(blockedCompanies) => update({ blockedCompanies })} placeholder="A startup's name or website" />
        </Group>

        <div>
          <label htmlFor={noteId} className="block text-small font-medium text-ink">
            In your words: what are you looking for?
          </label>
          <TextArea
            id={noteId}
            value={prefs.note}
            onChange={(e) => update({ note: e.target.value })}
            maxLength={600}
            placeholder="The kind of team, the problems you want to work on, where you want to be next year."
            className="mt-2 min-h-24"
          />
          <p className="mt-1.5 text-label text-ink-3">Patron compares this with each role to see whether it fits what you want. Startups don&apos;t see it.</p>
        </div>
      </div>

      {/* From a tablet up the foot stays at the bottom of the window, so Save is in reach from any field. */}
      <CardFoot className="px-5 py-3.5 sm:px-6 md:sticky md:bottom-0">
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" disabled={!dirty || !valid || pending} onClick={save}>
            {pending ? "Saving" : "Save preferences"}
          </Button>
          <AnimatePresence mode="wait" initial={false}>
            {pending ? null : saved && !dirty ? (
              <motion.span key="saved" initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={fade} className="inline-flex items-center gap-1 text-small text-ink-2">
                <IconCheck className="size-3.5" />
                Saved
              </motion.span>
            ) : dirty ? (
              <motion.span key="dirty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade} className="text-label text-ink-2">
                Unsaved changes
              </motion.span>
            ) : null}
          </AnimatePresence>
        </div>
        <ErrorNote>{error}</ErrorNote>
      </CardFoot>
    </Raised>
  );
}

function Group({ label, hint, icon, children }: { label: string; hint?: string; icon?: React.ReactNode; children: React.ReactNode }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id}>
      <p id={id} className="text-small font-medium text-ink">
        {icon ? <span className="mr-1.5 inline-flex align-[-2px] text-ink-3">{icon}</span> : null}
        {label}
        {hint ? <span className="ml-2 text-label font-normal text-ink-3">{hint}</span> : null}
      </p>
      <div className="mt-2">{children}</div>
    </div>
  );
}

function ChoicePill({ checked, disabled, onToggle, children }: { checked: boolean; disabled?: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      disabled={disabled}
      onClick={onToggle}
      className={cx(
        "inline-flex h-8 items-center gap-1.5 rounded-full border pl-2.5 pr-3.5 text-small font-medium transition-colors duration-150",
        checked ? "border-ink bg-raised text-ink" : "border-line text-ink-3 hover:border-ink-3 hover:text-ink-2",
        disabled && "cursor-not-allowed opacity-50 hover:border-line hover:text-ink-3",
      )}
    >
      {checked ? <IconCheck className="size-3.5" strokeWidth={2} /> : <IconPlus className="size-3.5" />}
      {children}
    </button>
  );
}
