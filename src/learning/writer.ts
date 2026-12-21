/**
 * Turns one founder's reason about one person's work into at most two notes about how that founder reads work. One
 * fast call; every check after it runs in code with no model. A note that fails a check is written again once with
 * the problem named, then dropped. Text is never patched, so a note is always a sentence the model wrote whole.
 */
import { z } from "zod";
import type { Ai } from "../ai/gemini";
import type { Requirement } from "../core/types";
import { anonymityLint } from "../core/anon";
import { privateTerms } from "../ingest/types";
import { describeIssues, lintFounderText, type IdentityTerms } from "../match/lint";
import { patternVeto } from "../roles/guard";
import type { NoteDirection, NoteKind } from "./lines";

export const NOTE_SYSTEM = `You turn one founder's reason about one candidate into at most two short notes about how this founder reads work. Patron uses the notes when it judges other people's work for this founder's roles, so a note describes a kind of work and how this founder reads it. It never describes the candidate.

Write each note as one plain sentence that starts with "This founder", like "This founder doesn't count a class project as shipped unless people outside the class used it." Say what kind of work it's about and how the founder reads it.

Never describe the candidate or their work: no names, projects, employers, schools, places, numbers about them, or anything that could point to them. Write about a kind of work, never one piece of work.

Never write about who someone is: age, gender, race, religion, nationality, disability, family, looks, personality, culture fit, school or GPA. If that is all the reason says, return no notes.

kind "reading": how the founder judges work for a requirement or a kind of activity. Give requirementId when it is clearly about one requirement in the list.
kind "missing": something the founder needs that no requirement covers. Put the requirement in suggestion.text, starting with "Has", in the same style as the role's requirements.
kind "emphasis": the founder treats a nice to have as essential, or as mattering more than its weight. Give requirementId and suggestion.action "must" or "weight".

direction "stricter" when the reason says some work wasn't enough. direction "broader" when it says some work counted that the role's wording might not obviously cover.

appliesTo: a few words naming the kind of work, like "shipping software to real users".

If the reason is too vague to tell which part of the work fell short or stood out, like "not strong enough" or "great overall", return no notes and set vague to true.

If a note would say the same thing as one of the founder's existing notes, return that note's id in repeats instead of new text.

Plain words, sentence case, and only the plain hyphen.`;

export const NoteOut = z.object({
  vague: z.boolean(),
  notes: z.array(
    z.object({
      kind: z.enum(["reading", "missing", "emphasis"]),
      direction: z.enum(["stricter", "broader"]),
      requirementId: z.string().nullable(),
      text: z.string(),
      appliesTo: z.string(),
      repeats: z.string().nullable(),
      suggestion: z.object({ action: z.enum(["add", "must", "weight"]), text: z.string().nullable() }).nullable(),
    }),
  ),
});
export type NoteDraft = z.infer<typeof NoteOut>["notes"][number];
/** What the writer returns, before its schema fills in defaults. Fixtures write this shape. */
export type NoteAnswer = z.input<typeof NoteOut>;

/**
 * A stand-in for the model that always gives this answer to the writer, so fixed notes (the seed's sample notes) go
 * through exactly the checks the writer's own notes do, with no writer call. Any other call goes to the real client.
 */
export function cannedWriter(ai: Ai, answer: NoteAnswer): Ai {
  return {
    embed: (texts, opts) => ai.embed(texts, opts),
    json: async (o) => (o.purpose === "learn:note" ? o.schema.parse(answer) : ai.json(o)),
  };
}

/** When the founder said it, which the writer reads to know how much they'd seen. */
export type NoteMoment = "shortlist_pass" | "shortlist_yes" | "ended" | "hired";
const MOMENT: Record<NoteMoment, (stage: string) => string> = {
  shortlist_pass: () => "On the shortlist, before meeting them. They said not a fit.",
  shortlist_yes: () => "On the shortlist, before meeting them. They said they would interview them.",
  ended: (stage) => `${stage === "none" ? "Before a first conversation" : stage === "conversation" ? "After a first conversation" : stage === "offer" ? "After an offer" : "After the interview"}. They decided not to go ahead.`,
  hired: () => "When they hired them.",
};

/** The founder's tag on the reason. */
export interface NoteTag {
  requirementId?: string | null;
  notListed?: boolean;
}

export interface NoteInput {
  roleTitle: string;
  requirements: Requirement[];
  moment: NoteMoment;
  /** The intro's stage, for an ending. */
  stage?: string;
  tag: NoteTag;
  /** The guard's work criterion when it has one, else the reason as typed. */
  reason: string;
  /** This company's notes, newest 20, so a repeat adds to one instead of making another. */
  existing: Array<{ id: string; text: string }>;
  /** Name parts, email and handles of the person the reason is about: replaced before the model reads the reason. */
  nameTerms: string[];
  /** Other identifying words the model must not write (projects, employers, repos). Never private terms. */
  avoid: string[];
}

function tagLine(t: NoteTag, reqs: Requirement[]): string {
  if (t.notListed) return "something the role doesn't list yet";
  const r = t.requirementId ? reqs.find((q) => q.id === t.requirementId) : undefined;
  return r ? `about ${r.id}` : "not about one requirement";
}

/** Replaces the person's name parts, email and handles, as the judge's own inputs are. */
export function redactPerson(text: string, terms: string[]): string {
  let t = text;
  for (const term of [...terms].sort((a, b) => b.length - a.length)) {
    if (!term || term.length < 2) continue;
    t = t.replace(new RegExp(`(?<![\\p{L}\\p{N}])${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "giu"), "the candidate");
  }
  t = t.replace(/\bthe candidate(?:\s+the candidate)+\b/gi, "the candidate");
  return t.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "an email address");
}

export function notePrompt(o: NoteInput, fix?: string): string {
  const reqs = o.requirements.map((r) => `${r.id} (${r.kind === "must" ? "must-have" : "nice-to-have"}, weight ${r.weight}): ${r.text}`).join("\n");
  const existing = o.existing.length ? `\nThe founder's existing notes:\n${o.existing.map((n) => `${n.id}: ${n.text}`).join("\n")}\n` : "";
  const avoid = o.avoid.length ? `\nNever use these words in a note, because they point to the candidate: ${o.avoid.map((a) => JSON.stringify(a)).join(", ")}.\n` : "";
  return `Role: ${o.roleTitle}
Requirements:
${reqs}
When they said it: ${MOMENT[o.moment](o.stage ?? "")}
The founder tagged it as: ${tagLine(o.tag, o.requirements)}
What they said: ${redactPerson(o.reason, o.nameTerms)}
${existing}${avoid}${fix ? `\nYour last answer had problems. ${fix} Write those notes again without them, or leave them out.\n` : ""}`;
}

/** A note that passed every check, ready to save. */
export interface CheckedNote {
  kind: NoteKind;
  direction: NoteDirection;
  requirementId: string | null;
  text: string;
  appliesTo: string;
  repeats: string | null;
  suggestion: { action: "add" | "must" | "weight"; text: string | null } | null;
}

/**
 * Words a note never uses, on top of the guard's pattern check: a note describes a kind of work, so anything about age,
 * grades, schools or who someone is has no place in it, even in passing. Broader than patternVeto on purpose, since a
 * note dropped costs nothing and a note like that would shape every search the company runs.
 */
export const NOTE_VETO =
  /\b(young|younger|youth|aged?|gpa|grades?|transcripts?|test scores?|schools?|universit(y|ies)|colleges?|ivy|prestig\w*|pedigree|culture fit|personality|gender|women|men|male|female|race|racial|ethnic\w*|religio\w*|nationality|citizen\w*|native speakers?|accent|married|kids|children|pregnan\w*|disab\w*|looks|attractive|fraternit\w*|sororit\w*)\b/i;

/** Why a note's text can't be used, or null when it can. The same checks run on a founder's edit. */
export function textProblem(text: string, terms: IdentityTerms, opts: { reading: boolean }): string | null {
  const t = text.trim();
  if (t.length < 25) return "It's too short to say how the work is read.";
  if (t.length > 240) return "It's longer than one sentence.";
  if (/\n/.test(t) || /[.!?]\s+[A-Z]/.test(t)) return "It's more than one sentence.";
  if (opts.reading && !/^This founder\b/.test(t)) return 'It doesn\'t start with "This founder".';
  const veto = patternVeto(t);
  if (veto) return `It mentions ${veto}, which is about who a person is rather than their work.`;
  const word = NOTE_VETO.exec(t);
  if (word) return `It mentions "${word[0]}", and a note only describes work.`;
  if (anonymityLint(t, privateTerms()).length) return "It names something Patron never shows.";
  const issues = lintFounderText(t, terms, { style: true });
  if (issues.length) return `It ${describeIssues(issues)}.`;
  return null;
}

/**
 * Checks one draft against the role, the founder's tag and the person it came from. Pure. The founder's tag wins over
 * the model's requirement; "Something the role doesn't list yet" means no requirement.
 */
export function checkNote(
  n: NoteDraft,
  ctx: { requirements: Requirement[]; tag: NoteTag; terms: IdentityTerms; existingIds: Set<string> },
): { ok: true; note: CheckedNote } | { ok: false; problem: string } {
  const repeats = n.repeats && ctx.existingIds.has(n.repeats) ? n.repeats : null;
  const ids = new Set(ctx.requirements.map((r) => r.id));
  let requirementId = n.requirementId && ids.has(n.requirementId) ? n.requirementId : null;
  if (ctx.tag.notListed) requirementId = null;
  else if (ctx.tag.requirementId && ids.has(ctx.tag.requirementId)) requirementId = ctx.tag.requirementId;
  const text = n.text.trim();
  const problem = textProblem(text, ctx.terms, { reading: n.kind === "reading" });
  if (problem) return { ok: false, problem: `"${text.slice(0, 80)}": ${problem}` };
  let suggestion: CheckedNote["suggestion"] = null;
  if (n.kind === "missing") {
    const s = (n.suggestion?.text ?? "").trim();
    if (!s || !/^Has\b/.test(s)) return { ok: false, problem: `"${text.slice(0, 80)}": a missing requirement needs suggestion.text starting with "Has".` };
    const sp = textProblem(s, ctx.terms, { reading: false });
    if (sp) return { ok: false, problem: `The suggested requirement "${s.slice(0, 80)}": ${sp}` };
    suggestion = { action: "add", text: s };
    requirementId = null;
  }
  if (n.kind === "emphasis") {
    const req = requirementId ? ctx.requirements.find((r) => r.id === requirementId) : undefined;
    const action = n.suggestion?.action;
    // Only a change the role can still take: a nice to have can become a must have, a lighter one can matter a lot.
    if (!req || (action === "must" && req.kind !== "nice") || (action === "weight" && req.weight >= 3) || (action !== "must" && action !== "weight")) {
      return { ok: false, problem: `"${text.slice(0, 80)}": an emphasis note needs a requirement the change still fits.` };
    }
    suggestion = { action, text: null };
  }
  return { ok: true, note: { kind: n.kind, direction: n.direction, requirementId, text, appliesTo: n.appliesTo.trim().slice(0, 80), repeats, suggestion } };
}

/**
 * Writes the notes for one reason. One fast call, and one more only when a note failed a check. Returns the notes that
 * passed, whether the reason was too vague, and what was dropped and why.
 */
export async function writeNotes(
  ai: Ai,
  input: NoteInput,
  terms: IdentityTerms,
  opts: { interactive?: boolean } = {},
): Promise<{ vague: boolean; notes: CheckedNote[]; dropped: string[] }> {
  const ctx = { requirements: input.requirements, tag: input.tag, terms, existingIds: new Set(input.existing.map((e) => e.id)) };
  const ask = (fix?: string) => ai.json({ purpose: "learn:note", tier: "fast", system: NOTE_SYSTEM, prompt: notePrompt(input, fix), schema: NoteOut, ...(opts.interactive ? { interactive: true } : {}) });
  let out = await ask();
  if (out.vague && !out.notes.length) return { vague: true, notes: [], dropped: [] };
  let results = out.notes.slice(0, 2).map((n) => checkNote(n, ctx));
  const failed = results.filter((r): r is { ok: false; problem: string } => !r.ok);
  if (failed.length) {
    out = await ask(failed.map((f) => f.problem).join(" "));
    results = out.notes.slice(0, 2).map((n) => checkNote(n, ctx));
  }
  const notes = results.filter((r): r is { ok: true; note: CheckedNote } => r.ok).map((r) => r.note);
  const dropped = results.filter((r): r is { ok: false; problem: string } => !r.ok).map((r) => r.problem);
  return { vague: out.vague && !notes.length, notes, dropped };
}
