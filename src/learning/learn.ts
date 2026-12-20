/**
 * Learning from one reason a founder gave: a shortlist answer (either way), an intro they ended, or a hire. The reason
 * is screened by the same guard as role text, then the writer turns its work part into at most two notes for that
 * company (src/learning/writer.ts). Nothing is learned from a reason with no words, a reason about who someone is, a
 * reason too vague to say what fell short, or from counts of interviews, offers or hires.
 *
 * Notes belong to the company. The person a reason was about is only read here, to check the note never points to
 * them, and never stored with the note.
 */
import { isPicked } from "./reasons";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { Ai } from "../ai/gemini";
import { id as newId } from "../core/ids";
import type { Requirement, RoleSpec } from "../core/types";
import { db } from "../db/client";
import { founderFeedback, intros, learningNotes, outcomeReasons, roles } from "../db/schema/matching";
import { privateTerms } from "../ingest/types";
import type { IdentityTerms } from "../match/lint";
import { identityFor, loadBundles } from "../match/store";
import { guardFounderText } from "../roles/guard";
import { BUSY_WHY, DROPPED_WHY, GRADES_WHY, reasonLine, VAGUE_WHY, type FounderNoteView, type NoteResult, type ReasonMoment } from "./lines";
import { isSampleNote, type NoteRow, type NoteSource } from "./notes";
import { cannedWriter, textProblem, writeNotes, type NoteAnswer, type NoteMoment, type NoteTag } from "./writer";

/** A reason Patron can learn from: a shortlist answer, an intro the founder ended, or a hire. */
export type ReasonSource = { kind: "feedback" | "ended" | "hired"; id: string };

export interface LearnOpts {
  interactive?: boolean;
  /** Fixed notes in place of the writer's answer, checked exactly like the writer's own. The seed uses this. */
  canned?: NoteAnswer;
  /**
   * Made up for the demo (the seed): the notes are marked as samples, so they're only read when judging sample
   * students, and they never merge into a real note or take one over.
   */
  sample?: boolean;
}

/**
 * Not about who someone is, but not about their work either: Patron never learns a company's reading of grades, test
 * scores or age, even when the guard lets the rest of a reason through. Stricter than the guard on purpose.
 */
const NOT_WORK = /\b(gpa|grade point|grades|transcripts?|sat|act scores?|test scores?|too young|too old|young for)\b/i;

const EMPTY_TERMS: IdentityTerms = { phrases: [], exactTokens: [], looseTokens: [] };

/** Everything the writer and the checks need about one reason. */
interface ReasonContext {
  source: ReasonSource;
  startupId: string;
  roleId: string;
  roleTitle: string;
  requirements: Requirement[];
  studentId: string;
  moment: NoteMoment;
  stage: string;
  tag: NoteTag;
  reason: string;
  lineMoment: ReasonMoment;
}

async function reasonContext(src: ReasonSource): Promise<ReasonContext | null> {
  if (src.kind === "feedback") {
    const [f] = await db.select().from(founderFeedback).where(eq(founderFeedback.id, src.id));
    if (!f) return null;
    const [role] = await db.select().from(roles).where(eq(roles.id, f.roleId));
    if (!role) return null;
    const yes = f.verdict === "would_interview";
    return {
      source: src,
      startupId: role.startupId,
      roleId: role.id,
      roleTitle: role.title,
      requirements: (role.spec as RoleSpec).requirements,
      studentId: f.studentId,
      moment: yes ? "shortlist_yes" : "shortlist_pass",
      stage: "none",
      tag: { requirementId: f.requirementId, notListed: f.notListed },
      reason: f.reason,
      lineMoment: yes ? "yes" : "pass",
    };
  }
  const [r] = await db.select().from(outcomeReasons).where(eq(outcomeReasons.id, src.id));
  if (!r) return null;
  // Only the founder's own decision or their hire is theirs to explain.
  if (r.kind === "ended" && r.endedBy !== "startup") return null;
  const [i] = await db.select().from(intros).where(eq(intros.id, r.introId));
  if (!i) return null;
  const [role] = await db.select().from(roles).where(eq(roles.id, i.roleId));
  if (!role) return null;
  return {
    source: src,
    startupId: role.startupId,
    roleId: role.id,
    roleTitle: role.title,
    requirements: (role.spec as RoleSpec).requirements,
    studentId: i.studentId,
    moment: r.kind === "hired" ? "hired" : "ended",
    stage: r.stage,
    tag: { requirementId: r.requirementId, notListed: r.notListed },
    reason: r.reason,
    lineMoment: r.kind === "hired" ? "hired" : "ended",
  };
}

/** Saves what the guard and the writer decided on the reason's own row. */
async function markReason(src: ReasonSource, patch: { usedInMatching: boolean; workCriterion: string | null; why: string | null }) {
  if (src.kind === "feedback") await db.update(founderFeedback).set(patch).where(eq(founderFeedback.id, src.id));
  else await db.update(outcomeReasons).set(patch).where(eq(outcomeReasons.id, src.id));
}

const sameSource = (a: { kind: string; id: string }, b: { kind: string; id: string }) => a.kind === b.kind && a.id === b.id;

/**
 * Takes a reason back out of every note it fed: when the founder changes the reason, undoes an ending or a hire. A
 * note left with no reason behind it is deleted, unless the founder edited it, which makes it theirs.
 */
export async function detachSource(src: ReasonSource): Promise<void> {
  const rows = await db.select().from(learningNotes).where(sql`${learningNotes.sources} @> ${JSON.stringify([{ kind: src.kind, id: src.id }])}::jsonb`);
  for (const n of rows) {
    // A sample note's marker goes with the made-up reason that made it.
    const left = (n.sources ?? []).filter((s) => !sameSource(s, src) && !(s.kind === "seed" && s.id === src.id));
    if (!left.length && !n.edited) await db.delete(learningNotes).where(eq(learningNotes.id, n.id));
    else await db.update(learningNotes).set({ sources: left, updatedAt: new Date() }).where(eq(learningNotes.id, n.id));
  }
}

/** Identifying words for the person a reason was about, for the writer's avoid list and the checks. */
export async function personTerms(studentId: string): Promise<{ terms: IdentityTerms; nameTerms: string[]; avoid: string[] }> {
  const [b] = await loadBundles([studentId]);
  if (!b) return { terms: EMPTY_TERMS, nameTerms: [], avoid: [] };
  const idn = identityFor(b);
  // Private terms, and the names in a private repo the student added, stay in the checks but are never written into a
  // prompt (docs/architecture.md, "Reading a private repo").
  const hidden = new Set([...privateTerms(), ...idn.privateRepoTerms].map((t) => t.toLowerCase()));
  const avoid = [...new Set([...idn.terms.phrases, ...idn.terms.looseTokens, ...idn.terms.exactTokens])]
    .filter((t) => !hidden.has(t.toLowerCase()) && !t.includes("@") && !idn.nameTerms.some((n) => n.toLowerCase() === t.toLowerCase()) && !b.student.name.toLowerCase().includes(t.toLowerCase()))
    .sort();
  return { terms: idn.terms, nameTerms: [...idn.nameTerms, b.student.email].filter(Boolean), avoid };
}

/** Role titles by id, for note views. */
async function roleTitles(ids: Array<string | null>): Promise<Map<string, string>> {
  const want = [...new Set(ids.filter((x): x is string => !!x))];
  if (!want.length) return new Map();
  const rows = await db.select({ id: roles.id, title: roles.title }).from(roles).where(inArray(roles.id, want));
  return new Map(rows.map((r) => [r.id, r.title]));
}

/** Where a note's first reason came from, with the intro's stage for an ending. */
async function originsOf(notes: NoteRow[]): Promise<Map<string, { kind: FounderNoteView["from"]["kind"]; stage: string | null }>> {
  const firstIds = notes.map((n) => n.sources?.[0]).filter((s): s is NoteSource => !!s && (s.kind === "ended" || s.kind === "hired")).map((s) => s.id);
  const stages = firstIds.length ? new Map((await db.select({ id: outcomeReasons.id, stage: outcomeReasons.stage }).from(outcomeReasons).where(inArray(outcomeReasons.id, firstIds))).map((r) => [r.id, r.stage])) : new Map<string, string>();
  return new Map(
    notes.map((n) => {
      const s = n.sources?.[0];
      return [n.id, { kind: (s?.kind ?? "feedback") as FounderNoteView["from"]["kind"], stage: s ? (stages.get(s.id) ?? null) : null }];
    }),
  );
}

/** Founder views of these notes, built field by field. */
export async function noteViews(notes: NoteRow[]): Promise<FounderNoteView[]> {
  if (!notes.length) return [];
  const [titles, origins] = await Promise.all([roleTitles(notes.map((n) => n.roleId)), originsOf(notes)]);
  return notes.map((n) => ({
    id: n.id,
    kind: n.kind as FounderNoteView["kind"],
    direction: n.direction as FounderNoteView["direction"],
    text: n.text,
    status: n.status,
    requirementId: n.requirementId,
    requirementText: n.requirementText,
    suggestion: n.suggestion ?? null,
    timesSaid: Math.max(1, (n.sources ?? []).filter((x) => x.kind !== "seed").length),
    sample: isSampleNote(n),
    edited: n.edited,
    roleId: n.roleId,
    roleTitle: n.roleId ? (titles.get(n.roleId) ?? null) : null,
    from: origins.get(n.id) ?? { kind: "feedback", stage: null },
    createdAt: n.createdAt.toISOString(),
  }));
}

export const reasonKey = (s: ReasonSource) => `${s.kind}:${s.id}`;

/** A saved reason, as views load it again later. */
export interface ReasonItem {
  src: ReasonSource;
  moment: ReasonMoment;
  row: { reason: string; usedInMatching: boolean; why: string | null };
}

/**
 * The line and the notes under each of these saved reasons, by reasonKey. A note that an earlier reason made first
 * and this one only added to reads as "You've told Patron this before".
 */
export async function reasonResults(items: ReasonItem[]): Promise<Map<string, NoteResult>> {
  const out = new Map<string, NoteResult>();
  if (!items.length) return out;
  const keys = [...new Set(items.map((i) => reasonKey(i.src)))];
  const rows = await db
    .select()
    .from(learningNotes)
    .where(sql`exists (select 1 from jsonb_array_elements(${learningNotes.sources}) e where (e->>'kind') || ':' || (e->>'id') in (${sql.join(keys.map((k) => sql`${k}`), sql`, `)}))`);
  const views = new Map((await noteViews(rows)).map((v) => [v.id, v]));
  for (const it of items) {
    const mine = rows
      .filter((n) => (n.sources ?? []).some((x) => sameSource(x, it.src)))
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : 1));
    const first = mine[0]?.sources?.[0];
    const repeated = !!first && !sameSource(first, it.src);
    const notes = mine.map((n) => views.get(n.id)!);
    out.set(reasonKey(it.src), resultOf(it.moment, it.row, notes, repeated));
  }
  return out;
}

function resultOf(moment: ReasonMoment, row: ReasonItem["row"], notes: FounderNoteView[], repeated: boolean): NoteResult {
  const r: NoteResult = { usedInMatching: row.usedInMatching, line: reasonLine({ moment, reason: row.reason, usedInMatching: row.usedInMatching, why: row.why, notes, repeated }), notes };
  // The guard's own explanation, when part of the reason was set aside. Patron's status markers aren't shown as text.
  if (row.why && ![BUSY_WHY, VAGUE_WHY, DROPPED_WHY].includes(row.why)) r.why = row.why;
  return r;
}

/**
 * Learns from one reason. Takes the reason out of any notes it fed before (the founder may have changed it), then
 * screens it and writes notes. Returns what happened, for the line under the reason. A busy model saves the reason
 * unused; the learned page offers to try again.
 */
export async function learnFrom(ai: Ai, src: ReasonSource, opts: LearnOpts = {}): Promise<NoteResult> {
  const ctx = await reasonContext(src);
  if (!ctx) return { usedInMatching: false, line: "Saved." };
  await detachSource(src);
  const text = ctx.reason.trim();
  const done = async (usedInMatching: boolean, workCriterion: string | null, why: string | null, notes: FounderNoteView[] = [], repeated = false): Promise<NoteResult> => {
    await markReason(src, { usedInMatching, workCriterion, why });
    return resultOf(ctx.lineMoment, { reason: text, usedInMatching, why }, notes, repeated);
  };
  if (!text) return done(false, null, null);
  // One from the dropdown says what was wrong but not with what, so it needs a requirement beside it. Costs no call.
  if (isPicked(text) && !ctx.tag.requirementId) return done(false, null, VAGUE_WHY);

  const screened = await screenReason(ai, text, src.kind === "feedback" ? "guard:feedback" : "guard:outcome", opts);
  if (!screened.criterion) return done(false, null, screened.why);
  const criterion = screened.criterion;

  const person = await personTerms(ctx.studentId);
  // A real reason can repeat a real note, never a sample one, and a sample reason repeats nothing.
  const existing = opts.sample
    ? []
    : (
        await db
          .select()
          .from(learningNotes)
          .where(and(eq(learningNotes.startupId, ctx.startupId), inArray(learningNotes.status, ["on", "open"])))
          .orderBy(desc(learningNotes.createdAt))
          .limit(40)
      )
        .filter((n) => !isSampleNote(n))
        .slice(0, 20);
  let written;
  try {
    written = await writeNotes(
      opts.canned ? cannedWriter(ai, opts.canned) : ai,
      { roleTitle: ctx.roleTitle, requirements: ctx.requirements, moment: ctx.moment, stage: ctx.stage, tag: ctx.tag, reason: criterion, existing: existing.map((n) => ({ id: n.id, text: n.text })), nameTerms: person.nameTerms, avoid: person.avoid },
      person.terms,
      opts,
    );
  } catch {
    return done(false, criterion, BUSY_WHY);
  }
  if (!written.notes.length) return done(false, criterion, written.vague ? VAGUE_WHY : DROPPED_WHY);

  const saved: NoteRow[] = [];
  let repeated = false;
  for (const n of written.notes) {
    const old = n.repeats ? existing.find((e) => e.id === n.repeats) : undefined;
    if (old) {
      const [u] = await db
        .update(learningNotes)
        .set({ sources: [...(old.sources ?? []), { kind: src.kind, id: src.id }], updatedAt: new Date() })
        .where(eq(learningNotes.id, old.id))
        .returning();
      if (!saved.length) repeated = true;
      saved.push(u);
      continue;
    }
    const req = n.requirementId ? ctx.requirements.find((q) => q.id === n.requirementId) : undefined;
    const [row] = await db
      .insert(learningNotes)
      .values({
        id: newId("note"),
        startupId: ctx.startupId,
        roleId: ctx.roleId,
        requirementId: req?.id ?? null,
        requirementText: req?.text ?? null,
        kind: n.kind,
        direction: n.direction,
        text: n.text,
        appliesTo: n.appliesTo,
        suggestion: n.suggestion,
        status: n.kind === "reading" ? "on" : "open",
        sources: opts.sample ? [{ kind: src.kind, id: src.id }, { kind: "seed", id: src.id }] : [{ kind: src.kind, id: src.id }],
      })
      .returning();
    saved.push(row);
  }
  return done(true, criterion, screened.why, await noteViews(saved), repeated);
}

/**
 * What Patron may learn from a reason: its work part, after the founder text guard, or why there's none. A mixed
 * reason keeps its work part and says what was set aside. Reads and writes nothing. The eval runs it too.
 */
export async function screenReason(
  ai: Ai,
  text: string,
  purpose: "guard:feedback" | "guard:outcome",
  opts: { interactive?: boolean } = {},
): Promise<{ criterion: string | null; why: string | null }> {
  let g;
  try {
    [g] = await guardFounderText(ai, [text], purpose, opts);
  } catch {
    return { criterion: null, why: BUSY_WHY };
  }
  const criterion = (g.usable ? g.workCriterion || text : g.workCriterion).trim();
  if (!criterion) return { criterion: null, why: g.why ?? "Patron only learns from reasons about the work." };
  // Only reasons the model actually screened are learned from; the pattern check alone is not enough.
  if (g.checked === false) return { criterion: null, why: BUSY_WHY };
  if (NOT_WORK.test(criterion)) return { criterion: null, why: GRADES_WHY };
  return { criterion, why: g.usable ? null : g.why };
}

/* ---------- the founder's changes to a note ---------- */

/** The note, or an error a founder can read. */
async function noteRow(noteId: string): Promise<NoteRow> {
  const [n] = await db.select().from(learningNotes).where(eq(learningNotes.id, noteId));
  if (!n) throw new Error("This note was deleted.");
  return n;
}

/** Identifying words for everyone whose reasons fed this note, so an edit can't name any of them. */
async function termsForSources(n: NoteRow): Promise<IdentityTerms[]> {
  const studentIds = new Set<string>();
  const fb = (n.sources ?? []).filter((s) => s.kind === "feedback").map((s) => s.id);
  const out = (n.sources ?? []).filter((s) => s.kind === "ended" || s.kind === "hired").map((s) => s.id);
  if (fb.length) for (const r of await db.select({ s: founderFeedback.studentId }).from(founderFeedback).where(inArray(founderFeedback.id, fb))) studentIds.add(r.s);
  if (out.length) {
    const rows = await db.select({ s: intros.studentId }).from(outcomeReasons).innerJoin(intros, eq(intros.id, outcomeReasons.introId)).where(inArray(outcomeReasons.id, out));
    for (const r of rows) studentIds.add(r.s);
  }
  const terms = await Promise.all([...studentIds].map(async (s) => (await personTerms(s)).terms));
  return terms.length ? terms : [EMPTY_TERMS];
}

/**
 * The founder rewrites a note. The new words go through the same guard and checks as one Patron wrote, against every
 * person whose reasons fed it. A rewrite that fails keeps the old words and says why.
 */
export async function editNote(ai: Ai, noteId: string, text: string, opts: { interactive?: boolean } = {}): Promise<FounderNoteView> {
  const n = await noteRow(noteId);
  const t = (text ?? "").trim();
  const [g] = await guardFounderText(ai, [t], "guard:note", opts);
  if (!g.usable) throw new Error(`Patron can’t use this note. ${g.why ?? "It isn’t about the work."}`);
  if (g.checked === false) throw new Error(`Patron can’t use this note. ${BUSY_WHY}`);
  if (NOT_WORK.test(t)) throw new Error(`Patron can’t use this note. ${GRADES_WHY}`);
  for (const terms of await termsForSources(n)) {
    const p = textProblem(t, terms, { reading: n.kind === "reading" });
    if (p) throw new Error(`Patron can’t use this note. ${p}`);
  }
  const [u] = await db.update(learningNotes).set({ text: t, edited: true, updatedAt: new Date() }).where(eq(learningNotes.id, noteId)).returning();
  return (await noteViews([u]))[0];
}

/** Switches a reading note on or off. Off means no search reads it, so the company's prompts go back to before it. */
export async function setNoteOn(noteId: string, on: boolean): Promise<void> {
  const n = await noteRow(noteId);
  if (n.kind !== "reading") throw new Error("Only a note about how you read work can be switched off.");
  await db.update(learningNotes).set({ status: on ? "on" : "off", updatedAt: new Date() }).where(eq(learningNotes.id, noteId));
}

/** Deletes a note. What the founder wrote stays with the shortlist card or the intro. */
export async function deleteNote(noteId: string): Promise<void> {
  await db.delete(learningNotes).where(eq(learningNotes.id, noteId));
}

/** The startup a note belongs to, for the owner check. null when it doesn't exist. */
export async function noteStartup(noteId: string): Promise<string | null> {
  const [n] = await db.select({ s: learningNotes.startupId }).from(learningNotes).where(eq(learningNotes.id, noteId));
  return n?.s ?? null;
}


/* ---------- suggestions ---------- */

/**
 * The role change a suggestion asks for, built on the role as it is now: a missing requirement joins as a nice to
 * have of weight 2, an emphasis note makes its requirement a must have or weight 3. Throws, with a line a founder can
 * read, when the suggestion no longer fits. Nothing is written here: the caller saves it through updateRole, which
 * guards new text and gives the requirement its id.
 */
export async function suggestionChange(noteId: string): Promise<{ roleId: string; spec: RoleSpec }> {
  const n = await noteRow(noteId);
  if (n.status !== "open" || !n.suggestion) throw new Error("This suggestion was already answered.");
  if (!n.roleId) throw new Error("The role this came from was deleted.");
  const [role] = await db.select().from(roles).where(eq(roles.id, n.roleId));
  if (!role) throw new Error("The role this came from was deleted.");
  const spec = role.spec as RoleSpec;
  if (n.suggestion.action === "add") {
    const text = (n.suggestion.text ?? "").trim();
    if (!text) throw new Error("This suggestion has nothing to add.");
    if (spec.requirements.some((q) => q.text.trim().toLowerCase() === text.toLowerCase())) throw new Error("The role already asks for this.");
    return { roleId: role.id, spec: { ...spec, requirements: [...spec.requirements, { id: "", text, kind: "nice", weight: 2, evidenceHint: "" }] } };
  }
  const req = spec.requirements.find((q) => q.id === n.requirementId && q.text.trim() === (n.requirementText ?? "").trim());
  if (!req) throw new Error("That requirement has changed since, so this suggestion no longer fits.");
  const changed = n.suggestion.action === "must" ? { ...req, kind: "must" as const } : { ...req, weight: 3 };
  return { roleId: role.id, spec: { ...spec, requirements: spec.requirements.map((q) => (q.id === req.id ? changed : q)) } };
}

/** Whether the role already does what a suggestion asks: has the requirement, or has made it a must have or weight 3. */
export function suggestionMet(n: Pick<NoteRow, "kind" | "suggestion" | "requirementId">, spec: RoleSpec): boolean {
  if (n.kind === "reading" || !n.suggestion) return false;
  if (n.suggestion.action === "add") {
    const want = (n.suggestion.text ?? "").trim().toLowerCase();
    return !!want && spec.requirements.some((q) => q.text.trim().toLowerCase() === want);
  }
  const req = spec.requirements.find((q) => q.id === n.requirementId);
  return !!req && (n.suggestion.action === "must" ? req.kind === "must" : req.weight >= 3);
}

/**
 * After a role is saved, marks its open suggestions added once the role does what they ask, however it got there:
 * "Add it" in the role editor puts the change in the founder's draft, and it counts when they save.
 */
export async function settleSuggestions(roleId: string, spec: RoleSpec): Promise<void> {
  const open = await db.select().from(learningNotes).where(and(eq(learningNotes.roleId, roleId), eq(learningNotes.status, "open")));
  const met = open.filter((n) => suggestionMet(n, spec)).map((n) => n.id);
  if (met.length) await db.update(learningNotes).set({ status: "applied", updatedAt: new Date() }).where(and(inArray(learningNotes.id, met), eq(learningNotes.status, "open")));
}

/** Marks a suggestion added or set aside. Only an open one changes. */
export async function answerSuggestion(noteId: string, status: "applied" | "dismissed"): Promise<void> {
  const n = await noteRow(noteId);
  if (n.kind === "reading") throw new Error("This note isn’t a suggestion.");
  await db.update(learningNotes).set({ status, updatedAt: new Date() }).where(and(eq(learningNotes.id, noteId), eq(learningNotes.status, "open")));
}
