"use client";

/**
 * What the student wants next. These decide which roles they are matched to, never how their work is judged.
 */
import { useId, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { IconCheck, IconEyeOff, IconPlus } from "../icons";
import type { Activity, Practice, RoleType, Stage, StudentPreferences } from "@/core/types";
import { ACTIVITIES, ACTIVITY_LABEL, ACTIVITY_MAX } from "@/core/activities";
import { PRACTICE_MAX, PRACTICES, cleanPicks, practiceLabel } from "@/core/practices";
import { updatePreferencesAction } from "@/app/actions";
import { Button, TextArea, cx, stageWord } from "../ui";
import { ErrorNote, TagInput, fade, useAct, withTag } from "../ui-client";
import { useUnsaved } from "../use-unsaved";
import { CardFoot, Raised } from "../kit";
import { PracticeAdd } from "../practice-add";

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
    ...cleanPicks(p?.priorities, p?.dealbreakers),
    blockedDomains: [...(p?.blockedDomains ?? [])],
  };
}

type TagList = "roleKinds" | "domains" | "blockedCompanies" | "blockedDomains";

/** The form with any half-typed tags counted in, so Save never leaves one behind. */
function withTyped(p: StudentPreferences, typed: Partial<Record<TagList, string>>): StudentPreferences {
  const next = { ...p };
  for (const k of Object.keys(typed) as TagList[]) next[k] = withTag(p[k] ?? [], typed[k] ?? "");
  return next;
}

const keyOf = (p: StudentPreferences) => JSON.stringify({ ...p, note: p.note.trim(), ...cleanPicks(p.priorities, p.dealbreakers) });

export function PreferencesForm({ studentId, initial }: { studentId: string; initial: StudentPreferences }) {
  const [act, pending, error] = useAct();
  const [prefs, setPrefs] = useState(() => normalize(initial));
  const [typed, setTyped] = useState<Partial<Record<TagList, string>>>({});
  const [baseline, setBaseline] = useState(() => keyOf(normalize(initial)));
  const [saved, setSaved] = useState(false);
  const noteId = useId();

  const whole = withTyped(prefs, typed);
  const dirty = keyOf(whole) !== baseline;
  const valid = prefs.openTo.length > 0;
  useUnsaved(dirty && !pending);
  const typing = (list: TagList) => (text: string) => {
    setTyped((t) => ({ ...t, [list]: text }));
    if (text) setSaved(false);
  };

  const update = (patch: Partial<StudentPreferences>) => {
    setPrefs((p) => ({ ...p, ...patch }));
    setSaved(false);
  };
  const toggleIn = <T extends string>(list: T[], value: T, order: T[]) => (list.includes(value) ? list.filter((x) => x !== value) : order.filter((x) => x === value || list.includes(x)));

  const save = () => {
    const next = { ...whole, note: whole.note.trim() };
    setPrefs(whole);
    setTyped({});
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
          <p className="mt-2 text-label text-ink-3">Startups only see the ones that are part of their role.</p>
        </Group>

        <PracticePicks
          label="What matters most to you in your next role?"
          hint="Pick up to three"
          picked={prefs.priorities ?? []}
          other={prefs.dealbreakers ?? []}
          onChange={(priorities) => update({ priorities })}
          note="Only you can see these. They are not used for matching."
        />

        <Group label="Kinds of role" hint="Type one and press Enter, or pick from the list">
          <TagInput value={prefs.roleKinds} onChange={(roleKinds) => update({ roleKinds })} onTyping={typing("roleKinds")} suggestions={ROLE_SUGGESTIONS} placeholder="Product engineer, design, research" />
        </Group>

        <Group label="Industries" hint="Leave empty for any">
          <TagInput value={prefs.domains} onChange={(domains) => update({ domains })} onTyping={typing("domains")} suggestions={DOMAIN_SUGGESTIONS} placeholder="Fintech, developer tools, healthcare" />
        </Group>

        <Group label="Never show me to" icon={<IconEyeOff className="size-3.5" />} hint="Blocking a startup hides your profile and ends your intros with it. Unblocking it won’t reopen them.">
          <TagInput value={prefs.blockedCompanies} onChange={(blockedCompanies) => update({ blockedCompanies })} onTyping={typing("blockedCompanies")} placeholder="A startup’s name or website" />
        </Group>

        <PracticePicks
          label="Dealbreakers"
          icon={<IconEyeOff className="size-3.5" />}
          hint="Pick up to three"
          picked={prefs.dealbreakers ?? []}
          other={prefs.priorities ?? []}
          onChange={(dealbreakers) => update({ dealbreakers })}
          note="You won’t be matched with startups that say these are true. Startups can’t see this."
        />

        <Group label="Industries you won’t work in" icon={<IconEyeOff className="size-3.5" />} hint="Startups can’t see this">
          <TagInput value={prefs.blockedDomains ?? []} onChange={(blockedDomains) => update({ blockedDomains })} onTyping={typing("blockedDomains")} placeholder="Gambling, defense" />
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
          <p className="mt-1.5 text-label text-ink-3">Patron compares this with each role to see whether it fits what you want. Startups don’t see it.</p>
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

/** Picks from the shared list of practices. What is in the form's other list is left out of this one, since it can't be both. */
function PracticePicks({ label, hint, icon, picked, other, onChange, note }: { label: string; hint: string; icon?: React.ReactNode; picked: Practice[]; other: Practice[]; onChange: (next: Practice[]) => void; note: string }) {
  return (
    <Group label={label} hint={hint} icon={icon}>
      {picked.length ? (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {picked.map((p) => (
            <ChoicePill key={p} checked onToggle={() => onChange(picked.filter((x) => x !== p))}>
              {practiceLabel(p)}
            </ChoicePill>
          ))}
        </div>
      ) : null}
      <PracticeAdd label={label} full={picked.length >= PRACTICE_MAX} hide={(p) => picked.includes(p) || other.includes(p)} onAdd={(p) => onChange(PRACTICES.filter((x) => x === p || picked.includes(x)))} />
      <p className="mt-2 text-label text-ink-3">{note}</p>
    </Group>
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
