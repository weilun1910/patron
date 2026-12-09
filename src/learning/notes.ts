/**
 * What Patron learned from one company: notes written from the reasons its founder gave about people's work. A note
 * only ever changes that company's own searches. Notes from the same role sit under the requirement they're about, as
 * role feedback always has; notes from the company's other roles go in one block the judge reads for every role there.
 *
 * With no notes, a search sends the judge exactly what it sent before notes existed, byte for byte, so cached answers
 * still apply (tests/learning/pins.test.ts).
 */
import { and, asc, eq } from "drizzle-orm";
import type { RoleSpec } from "../core/types";
import { db } from "../db/client";
import { founderFeedback, learningNotes } from "../db/schema/matching";

export type NoteRow = typeof learningNotes.$inferSelect;
export type NoteKind = "reading" | "missing" | "emphasis";
export type NoteDirection = "stricter" | "broader";
export type NoteSource = { kind: "feedback" | "ended" | "hired" | "converted" | "seed"; id: string };

/** A note the seed made up. It is only read when judging a sample student. */
export const isSampleNote = (n: Pick<NoteRow, "sources">): boolean => (n.sources ?? []).some((s) => s.kind === "seed");

/** Oldest first, then by id, so the same notes always make the same prompt. */
const byAge = (a: Pick<NoteRow, "createdAt" | "id">, b: Pick<NoteRow, "createdAt" | "id">) => a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Every reading note of this startup that's switched on. */
export async function loadReadingNotes(startupId: string): Promise<NoteRow[]> {
  const rows = await db
    .select()
    .from(learningNotes)
    .where(and(eq(learningNotes.startupId, startupId), eq(learningNotes.kind, "reading"), eq(learningNotes.status, "on")))
    .orderBy(asc(learningNotes.createdAt), asc(learningNotes.id));
  return rows.sort(byAge);
}

/**
 * Splits a company's reading notes for one role's search. Pure.
 * - A note from this role whose requirement still has the text it had when the note was made goes under it.
 * - A note from this role otherwise (no requirement, or one since edited or removed) goes in the role's general lines.
 * - A note from another role, or from a role since deleted, goes in the company block.
 */
export function notesForRole(
  notes: Array<Pick<NoteRow, "id" | "roleId" | "requirementId" | "requirementText" | "text" | "sources" | "createdAt" | "kind" | "status">>,
  role: { id: string; spec: Pick<RoleSpec, "requirements"> },
): { feedback: Array<{ requirementId: string | null; reason: string; sample: boolean }>; companyNotes: Array<{ text: string; sample: boolean }>; ids: string[] } {
  const feedback: Array<{ requirementId: string | null; reason: string; sample: boolean }> = [];
  const companyNotes: Array<{ text: string; sample: boolean }> = [];
  const ids: string[] = [];
  for (const n of [...notes].filter((x) => x.kind === "reading" && x.status === "on").sort(byAge)) {
    const text = n.text.trim();
    if (!text) continue;
    const sample = isSampleNote(n);
    ids.push(n.id);
    if (n.roleId !== role.id) {
      companyNotes.push({ text, sample });
      continue;
    }
    const req = n.requirementId ? role.spec.requirements.find((q) => q.id === n.requirementId) : undefined;
    const same = !!req && (n.requirementText ?? "").trim() === req.text.trim();
    feedback.push({ requirementId: same ? req!.id : null, reason: text, sample });
  }
  return { feedback, companyNotes, ids };
}

/**
 * What one role's search reads from its founder: this role's earlier "not a fit" reasons that passed the guard, then
 * the company's notes. With no notes this is exactly what searches read before notes existed.
 */
export async function searchInputs(role: { id: string; startupId: string; spec: RoleSpec }): Promise<{
  feedback: Array<{ requirementId: string | null; reason: string; sample?: boolean }>;
  companyNotes: Array<{ text: string; sample: boolean }>;
  noteIds: string[];
}> {
  const fb = await db
    .select()
    .from(founderFeedback)
    .where(and(eq(founderFeedback.roleId, role.id), eq(founderFeedback.verdict, "not_a_fit"), eq(founderFeedback.usedInMatching, true)));
  const lines = fb
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))
    .map((f) => ({ requirementId: f.requirementId, reason: (f.workCriterion || f.reason).trim() }))
    .filter((f) => f.reason);
  const split = notesForRole(await loadReadingNotes(role.startupId), role);
  return { feedback: [...lines, ...split.feedback], companyNotes: split.companyNotes, noteIds: split.ids };
}
