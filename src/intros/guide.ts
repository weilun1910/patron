/**
 * A first-conversation guide for a founder, once a student has said yes: three questions about the work, one each to
 * check that the work was theirs, to test their judgment and to see whether it carries over to this role.
 *
 * It reads only what the founder's approved intro already shows (the why-lines, the things Patron couldn't confirm)
 * and the role itself. No name, link, quote or private-repo text goes into the prompt, so the guide can't show a
 * founder anything their intro doesn't. Every question is checked in code, rewritten once if it fails, then dropped.
 * The model's answer is cached by prompt, so opening the guide again costs nothing.
 */
import { z } from "zod";
import type { Ai } from "../ai/gemini";
import type { Requirement, RoleSpec } from "../core/types";
import { patternVeto } from "../roles/guard";
import { NOTE_VETO } from "../learning/writer";
import { GUIDE_KINDS, type GuideKind, type GuideQuestion } from "./guide-lines";

export type { GuideQuestion } from "./guide-lines";

const GuideKind = z.enum(GUIDE_KINDS as [GuideKind, ...GuideKind[]]);

const GuideOut = z.object({
  questions: z.array(z.object({ kind: GuideKind, question: z.string(), listenFor: z.string() })),
});

export interface GuideInput {
  roleTitle: string;
  spec: Pick<RoleSpec, "summary" | "outcomes" | "requirements">;
  /** The why-lines on the intro, as the founder reads them. */
  why: string[];
  /** What Patron couldn't confirm, as the founder reads it. */
  gaps: string[];
}

export const GUIDE_SYSTEM = `You help a startup founder prepare for a first conversation with a student who has agreed to meet them. Write exactly three questions the founder can ask, one of each kind:
- ownership: find out which part of a piece of work was the candidate's own decision or doing, especially where a team was involved.
- judgment: ask them to make a tradeoff about that work, such as what they would cut, change or do first, and why.
- transfer: ask how something from their work would apply to what this role will actually do, and where it wouldn't.

Rules:
- Every question is about the work described below and names the work in plain words, never by a product or company name.
- One sentence each, ending with a question mark, under 35 words. Plain words, no jargon the student wouldn't use.
- Ask about the work only. Never about age, school, grades, family, health, background, nationality, personality or "fit".
- listenFor is one short sentence on what a strong answer would show.
- Refer to the person as "you" in the question. Never use a name.`;

export function guidePrompt(g: GuideInput, fix?: string): string {
  const reqs = (g.spec.requirements ?? []).map((r: Requirement) => `- ${r.text}${r.kind === "must" ? " (must have)" : ""}`).join("\n");
  const outs = (g.spec.outcomes ?? []).map((o) => `- ${o}`).join("\n");
  return [
    `Role: ${g.roleTitle}`,
    g.spec.summary ? `About the role: ${g.spec.summary}` : "",
    outs ? `What the hire will do in the first months:\n${outs}` : "",
    reqs ? `What the founder asked for:\n${reqs}` : "",
    `Why Patron sent this candidate:\n${g.why.map((w) => `- ${w}`).join("\n")}`,
    g.gaps.length ? `What Patron couldn't confirm from their work:\n${g.gaps.map((w) => `- ${w}`).join("\n")}` : "",
    fix ? `Your last answer had these problems. Fix them:\n${fix}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Why a question can't be shown, or null. */
export function questionProblem(q: { question: string; listenFor: string }): string | null {
  const t = q.question.trim();
  const words = t.split(/\s+/).filter(Boolean).length;
  if (!t.endsWith("?")) return "A question has to end with a question mark.";
  if (words < 6 || words > 40) return "A question has to be one sentence of 6 to 40 words.";
  if ((t.match(/\?/g) ?? []).length > 1) return "Ask one thing per question.";
  if (NOTE_VETO.test(t) || NOTE_VETO.test(q.listenFor)) return "It asks about who someone is, not their work.";
  if (patternVeto(t) || patternVeto(q.listenFor)) return "It asks about who someone is, not their work.";
  if (/[—–·]/.test(t) || /[—–·]/.test(q.listenFor)) return "Use plain hyphens only.";
  return null;
}

/** Keeps the first good question of each kind, in the order ownership, judgment, transfer. */
export function keepGood(raw: z.infer<typeof GuideOut>["questions"]): { kept: GuideQuestion[]; problems: string[] } {
  const kept: GuideQuestion[] = [];
  const problems: string[] = [];
  for (const kind of GUIDE_KINDS) {
    const tries = raw.filter((q) => q.kind === kind);
    const good = tries.find((q) => !questionProblem(q));
    if (good) kept.push({ kind, question: good.question.trim(), listenFor: good.listenFor.trim() });
    else problems.push(tries.length ? `${kind}: ${questionProblem(tries[0])}` : `${kind}: missing.`);
  }
  return { kept, problems };
}

/**
 * Three questions, or fewer when some can't be written cleanly. An intro with no why-lines gets none, since there is
 * nothing to ask about.
 */
export async function writeGuide(ai: Ai, g: GuideInput, opts: { interactive?: boolean } = {}): Promise<GuideQuestion[]> {
  if (!g.why.length) return [];
  const ask = (fix?: string) =>
    ai.json({ purpose: "intro:guide", tier: "fast", system: GUIDE_SYSTEM, prompt: guidePrompt(g, fix), schema: GuideOut, temperature: 0.3, interactive: opts.interactive ?? true });
  const first = keepGood((await ask()).questions);
  if (!first.problems.length) return first.kept;
  // One rewrite, naming what was wrong. Keep the good ones from the first answer and fill in from the second.
  const second = keepGood((await ask(first.problems.map((p) => `- ${p}`).join("\n"))).questions);
  const byKind = new Map([...second.kept, ...first.kept].map((q) => [q.kind, q]));
  return GUIDE_KINDS.map((k) => byKind.get(k)).filter((q): q is GuideQuestion => !!q);
}
