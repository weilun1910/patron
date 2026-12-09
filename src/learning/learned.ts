/**
 * The "What Patron learned" page for one startup: its notes by status, each with what the founder wrote that made it,
 * and the reasons Patron couldn't read yet. Only the founder sees any of it. What they wrote about someone who has
 * since withdrawn from, blocked or left is left out, as it is everywhere else the founder looks.
 */
import { and, desc, eq, inArray, ne, or } from "drizzle-orm";
import { db, ready } from "../db/client";
import { founderFeedback, intros, learningNotes, outcomeReasons, roles } from "../db/schema/matching";
import { barredStudents } from "../intros/intros";
import { noteViews, type ReasonSource } from "./learn";
import { BUSY_WHY, type FounderNoteView } from "./lines";

export interface LearnedNote {
  note: FounderNoteView;
  /** What the founder wrote that made this note, oldest first. Empty for sample notes. */
  wrote: string[];
}
/** A reason Patron couldn't read when it was given, which the founder can ask it to learn from now. */
export interface UnreadReason {
  kind: ReasonSource["kind"];
  id: string;
  reason: string;
  roleTitle: string | null;
  at: string;
}
export interface Learned {
  on: LearnedNote[];
  off: LearnedNote[];
  /** Open suggestions on roles that still exist. */
  suggestions: LearnedNote[];
  unread: UnreadReason[];
}

export async function learnedFor(startupId: string): Promise<Learned> {
  await ready();
  const roleRows = await db.select({ id: roles.id, title: roles.title }).from(roles).where(eq(roles.startupId, startupId));
  const roleIds = roleRows.map((r) => r.id);
  const titles = new Map(roleRows.map((r) => [r.id, r.title]));
  const [rows, busyFeedback, busyOutcomes] = await Promise.all([
    db.select().from(learningNotes).where(eq(learningNotes.startupId, startupId)).orderBy(desc(learningNotes.createdAt), desc(learningNotes.id)),
    roleIds.length
      ? db
          .select({ id: founderFeedback.id, roleId: founderFeedback.roleId, studentId: founderFeedback.studentId, reason: founderFeedback.reason, at: founderFeedback.createdAt })
          .from(founderFeedback)
          .where(and(inArray(founderFeedback.roleId, roleIds), eq(founderFeedback.why, BUSY_WHY), ne(founderFeedback.reason, "")))
      : Promise.resolve([]),
    db
      .select({ id: outcomeReasons.id, kind: outcomeReasons.kind, roleId: intros.roleId, studentId: intros.studentId, reason: outcomeReasons.reason, at: outcomeReasons.createdAt })
      .from(outcomeReasons)
      .innerJoin(intros, eq(intros.id, outcomeReasons.introId))
      .where(and(eq(intros.startupId, startupId), eq(outcomeReasons.why, BUSY_WHY), ne(outcomeReasons.reason, ""), or(eq(outcomeReasons.kind, "hired"), eq(outcomeReasons.endedBy, "startup")))),
  ]);

  // What the founder wrote behind each note.
  const srcs = rows.flatMap((n) => n.sources ?? []);
  const fbIds = [...new Set(srcs.filter((x) => x.kind === "feedback" || x.kind === "converted").map((x) => x.id))];
  const orIds = [...new Set(srcs.filter((x) => x.kind === "ended" || x.kind === "hired").map((x) => x.id))];
  const [fb, or_] = await Promise.all([
    fbIds.length ? db.select({ id: founderFeedback.id, studentId: founderFeedback.studentId, reason: founderFeedback.reason }).from(founderFeedback).where(inArray(founderFeedback.id, fbIds)) : Promise.resolve([]),
    orIds.length
      ? db
          .select({ id: outcomeReasons.id, studentId: intros.studentId, reason: outcomeReasons.reason })
          .from(outcomeReasons)
          .innerJoin(intros, eq(intros.id, outcomeReasons.introId))
          .where(inArray(outcomeReasons.id, orIds))
      : Promise.resolve([]),
  ]);
  const barred = await barredStudents(startupId, [...fb, ...or_, ...busyFeedback, ...busyOutcomes].map((r) => r.studentId));
  const said = new Map<string, string>();
  for (const r of fb) if (!barred.has(r.studentId) && r.reason.trim()) said.set(`feedback:${r.id}`, r.reason.trim());
  for (const r of or_) if (!barred.has(r.studentId) && r.reason.trim()) said.set(`outcome:${r.id}`, r.reason.trim());
  const wroteFor = (n: (typeof rows)[number]) => [
    ...new Set(
      (n.sources ?? [])
        .map((x) => said.get(`${x.kind === "ended" || x.kind === "hired" ? "outcome" : "feedback"}:${x.id}`))
        .filter((x): x is string => !!x),
    ),
  ];

  const views = new Map((await noteViews(rows)).map((v) => [v.id, v]));
  const item = (n: (typeof rows)[number]): LearnedNote => ({ note: views.get(n.id)!, wrote: wroteFor(n) });
  const reading = rows.filter((n) => n.kind === "reading");
  const unread: UnreadReason[] = [
    ...busyFeedback.filter((r) => !barred.has(r.studentId)).map((r) => ({ kind: "feedback" as const, id: r.id, reason: r.reason, roleTitle: titles.get(r.roleId) ?? null, at: r.at.toISOString() })),
    ...busyOutcomes.filter((r) => !barred.has(r.studentId)).map((r) => ({ kind: r.kind === "hired" ? ("hired" as const) : ("ended" as const), id: r.id, reason: r.reason, roleTitle: titles.get(r.roleId) ?? null, at: r.at.toISOString() })),
  ].sort((a, b) => (a.at < b.at ? 1 : -1));
  return {
    on: reading.filter((n) => n.status === "on").map(item),
    off: reading.filter((n) => n.status === "off").map(item),
    suggestions: rows.filter((n) => n.kind !== "reading" && n.status === "open" && n.roleId && titles.has(n.roleId)).map(item),
    unread,
  };
}

/** A note this role's searches read, for the role page. */
export interface RoleNote {
  id: string;
  text: string;
  requirementId: string | null;
  requirementText: string | null;
}

/** The notes from this role that searches use now: about how the founder reads work, and switched on. */
export async function roleNotesFor(roleId: string): Promise<RoleNote[]> {
  await ready();
  const rows = await db
    .select({ id: learningNotes.id, text: learningNotes.text, requirementId: learningNotes.requirementId, requirementText: learningNotes.requirementText })
    .from(learningNotes)
    .where(and(eq(learningNotes.roleId, roleId), eq(learningNotes.kind, "reading"), eq(learningNotes.status, "on")))
    .orderBy(learningNotes.createdAt, learningNotes.id);
  return rows;
}

/** Open suggestions from this role's feedback, for the role editor. */
export async function roleSuggestionsFor(roleId: string): Promise<FounderNoteView[]> {
  await ready();
  const rows = await db
    .select()
    .from(learningNotes)
    .where(and(eq(learningNotes.roleId, roleId), ne(learningNotes.kind, "reading"), eq(learningNotes.status, "open")))
    .orderBy(learningNotes.createdAt, learningNotes.id);
  return noteViews(rows);
}
