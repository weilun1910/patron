/**
 * What a founder sees about the notes Patron learned from them, and the lines under a saved reason. Pure, so the
 * shortlist, the intros page and the learned page say the same thing, and tests can check the words.
 */

import { isPicked } from "./reasons";

export type NoteKind = "reading" | "missing" | "emphasis";
export type NoteDirection = "stricter" | "broader";
export type NoteSourceKind = "feedback" | "ended" | "hired" | "converted" | "seed";

/** One note as its founder sees it. Holds nothing about the person the reason was about. */
export interface FounderNoteView {
  id: string;
  kind: NoteKind;
  direction: NoteDirection;
  text: string;
  /** reading: on | off. missing and emphasis: open | applied | dismissed. */
  status: string;
  requirementId: string | null;
  requirementText: string | null;
  suggestion: { action: "add" | "must" | "weight"; text: string | null } | null;
  /** How many reasons said this. */
  timesSaid: number;
  /** Made up by the seed, for a sample company. */
  sample: boolean;
  edited: boolean;
  roleId: string | null;
  /** null when that role has since been deleted. */
  roleTitle: string | null;
  /** Where the first reason behind it came from, and the intro's stage then. */
  from: { kind: NoteSourceKind; stage: string | null };
  createdAt: string;
  /** What the founder wrote, oldest first. Only on the learned page, and never for a person barred from this startup. */
  wrote?: string[];
}

/** What saving a reason did. `line` is the sentence shown under it. */
export interface NoteResult {
  usedInMatching: boolean;
  line: string;
  why?: string;
  notes?: FounderNoteView[];
}

/** Stored in a reason's `why` for the outcomes that aren't the guard's own words. */
export const BUSY_WHY = "Patron could not check this reason right now, so it is saved but not used in matching.";
export const VAGUE_WHY = "vague";
export const DROPPED_WHY = "dropped";
export const GRADES_WHY = "Grades, test scores and age aren’t about the work, so Patron doesn’t learn from them.";

export type ReasonMoment = "pass" | "yes" | "ended" | "hired";

/**
 * The line under a saved reason. `notes` are the notes this reason made or added to; `repeated` when the first of
 * them came from an earlier reason.
 */
export function reasonLine(o: { moment: ReasonMoment; reason: string; usedInMatching: boolean; why: string | null; notes: FounderNoteView[]; repeated?: boolean }): string {
  const positive = o.moment === "yes" || o.moment === "hired";
  if (!o.reason.trim()) {
    if (o.moment === "yes") return "Saved. Add what stood out in their work and Patron will learn from that too.";
    if (o.moment === "hired") return "Saved.";
    if (o.moment === "ended") return "Saved. If you add what was missing in their work, Patron can learn from it.";
    return "Saved. Add what was missing in their work and Patron will learn from it.";
  }
  if (o.why === BUSY_WHY) return BUSY_WHY;
  if (o.why === VAGUE_WHY && isPicked(o.reason)) return "Saved. Choose which part of the role it was about and Patron can learn from it.";
  if (o.why === VAGUE_WHY)
    return positive
      ? `Saved. Patron couldn’t tell which part of their work stood out. Name it, like "they’d run real user interviews", and Patron will learn from it.`
      : `Saved. Patron couldn’t tell which part of their work fell short. Name it, like "they hadn’t shipped anything people used", and Patron will learn from it.`;
  if (o.why === DROPPED_WHY) return "Saved. Patron couldn’t write a note from this without details that point to this person, so it won’t use it.";
  const n = o.notes[0];
  if (o.usedInMatching && !n) return "Saved. You deleted the note Patron wrote from this, so it isn’t used.";
  if (!o.usedInMatching || !n) return `Saved, but not used in matching. ${o.why ?? "Patron only learns from reasons about the work."}`;
  const setAside = o.why ? ` ${o.why}` : "";
  if (n.kind === "reading" && n.status === "off") return "Saved. You switched off the note below, so Patron isn’t using it.";
  if (n.kind !== "reading" && n.status === "applied") return "You added this to the role.";
  if (n.kind !== "reading" && n.status === "dismissed") return "Saved. You said not now, so the role stays as it is.";
  if (o.repeated) return `You’ve told Patron this before, so it’s already using it.${setAside}`;
  if (n.kind === "missing") return `Your role doesn’t ask for this yet. Add it as a requirement?${setAside}`;
  if (n.kind === "emphasis")
    return n.suggestion?.action === "must"
      ? `You’ve said this matters more than a nice to have. Make "${n.requirementText ?? "it"}" a must have?${setAside}`
      : `You’ve said this matters more than the role says. Make "${n.requirementText ?? "it"}" matter a lot?${setAside}`;
  return `${n.direction === "broader" ? "Patron will count work like this in your searches from now on." : "Patron will read work this way in your searches from now on."}${setAside}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (iso: string) => {
  const d = new Date(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
};
const AFTER: Record<string, string> = { none: "before a first conversation", conversation: "after the first conversation", interviewed: "after the interview", offer: "after the offer" };

/** "From what you said about someone on the Product Engineer shortlist, 9 Dec." */
export function noteMeta(n: Pick<FounderNoteView, "from" | "roleTitle" | "createdAt" | "sample">): string {
  const when = day(n.createdAt);
  if (n.from.kind === "seed") return `A sample note for ${n.roleTitle ?? "a sample role"}, ${when}.`;
  if (!n.roleTitle) return `From what you said about someone for a role you’ve since deleted, ${when}.`;
  if (n.from.kind === "hired") return `From what you said about someone you hired for ${n.roleTitle}, ${when}.`;
  if (n.from.kind === "ended") return `From what you said about someone for ${n.roleTitle} ${AFTER[n.from.stage ?? "interviewed"] ?? "after the interview"}, ${when}.`;
  return `From what you said about someone on the ${n.roleTitle} shortlist, ${when}.`;
}
