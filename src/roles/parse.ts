/**
 * parseRole: a real posting -> a role spec whose requirements are things a person has done, not keywords.
 * "3+ years React" for an early-career role becomes "Has built and shipped a real web interface people used".
 */
import { z } from "zod";
import type { Ai } from "../ai/gemini";
import type { Requirement, RoleSpec, RoleType } from "../core/types";
import { detectRoleType, requirementIssues, stripBoilerplate } from "./clean";
import { fetchPosting } from "./fetch";
import { guardFounderText, type GuardResult } from "./guard";

export interface ParsedRole {
  title: string;
  type: RoleType;
  location: string;
  rawText: string;
  spec: RoleSpec;
  sourceUrl: string | null;
}

const ParseOut = z.object({
  title: z.string(),
  type: z.enum(["internship", "full_time"]),
  location: z.string(),
  summary: z.string(),
  outcomes: z.array(z.string()),
  requirements: z.array(
    z.object({
      text: z.string(),
      kind: z.enum(["must", "nice"]),
      weight: z.number().int(),
      evidenceHint: z.string(),
    }),
  ),
  notUsed: z.array(z.object({ text: z.string(), why: z.string() })),
});
type ParseOut = z.infer<typeof ParseOut>;

export const PARSE_SYSTEM = `You turn a startup's job posting into the hiring spec that Patron, a matching service for Yale students, uses to match students by their real work (repos, live apps, case studies, writing, papers, past jobs).

Write requirements as things a person has done, never as keywords, tools or credentials, because the same skill shows up in different words in real work. Rules:
- Every requirement starts with "Has" and names something a person has done that could be seen in their work. Good: "Has built and shipped a web interface that real people used". Bad: "Proficiency in React", "3+ years of frontend experience", "Strong communication skills".
- Translate years of experience into what that experience produces, pitched at an early-career hire (student, intern or new grad). "5+ years backend experience" becomes "Has built and run a backend service that other people or systems depended on".
- Translate traits into the work that shows them. "High agency, scrappy" becomes "Has started something on their own and carried it to a finished, used result". "Excellent communicator" becomes "Has explained technical work in writing or to customers so others could act on it".
- Tools belong in evidenceHint as examples, not in the requirement text. Mention a tool in the text only when the job truly cannot be done without it, and even then phrase it as done work ("Has shipped an iOS app written in Swift").
- 4 to 7 requirements. Each one distinct and checkable on its own. No two requirements about the same thing.
- kind "must" only for what the job cannot be done without from the first week. One or two musts; three only when the posting itself says all three are required. Everything else is "nice", including whatever the posting calls preferred, bonus or plus. A list framed as "you may be a good fit if", "ideally" or "we'd love" is soft: take at most one must from it, the item the posting treats as the core of the job (often the first, or the one the role description keeps returning to), and when the posting says domain background is not needed, the domain items are nice.
- Drop scale and tenure qualifiers a student cannot have yet ("across multiple products", "at scale", "for enterprise customers", "in production for years", "at a high-growth company"). Keep the activity itself: "Has built a design system used across multiple products" becomes "Has built or contributed to a component library or design system that others used".
- weight 3 for the core of the job, 2 for important, 1 for helpful.
- evidenceHint: what work would prove it, in a short phrase ("a live app with users, a repo with deployed code, a case study with results").
- Degrees, GPA, school names and years of experience are never requirements on their own.
- A professional qualification the job cannot be done without (a J.D. or bar admission, a CPA, a medical or engineering license, practice in a profession) stays a must, translated into the professional work it stands for: "J.D. and 1-3 years of legal practice" becomes "Has practiced law or done legal work such as drafting, reviewing or researching legal documents for clients".
- Criteria about who a person is rather than their work (age, gender, race, religion, national origin, citizenship or work authorization, native language, disability, family status, clubs, looks, "culture fit", school prestige) are never requirements. List each one in notUsed with a short plain reason.

Also:
- title: the role title as posted, without the company name, location or requisition numbers.
- type: "internship" if the posting is an internship, co-op or summer program, otherwise "full_time".
- location: as posted, short ("San Francisco (in office)", "New York or remote (US)"). "Not stated" if absent.
- summary: two plain sentences: what the company does and what this person will own. No hype, no boilerplate.
- outcomes: 3 to 5 short lines of what the hire will actually do in the first months.
- Ignore benefits, perks, compensation, equal-opportunity statements, privacy notices and application instructions entirely.`;

function buildPrompt(text: string, hints: { title?: string | null; location?: string | null }): string {
  const h = [hints.title ? `Title shown on the page: ${hints.title}` : "", hints.location ? `Location shown on the page: ${hints.location}` : ""].filter(Boolean).join("\n");
  return `${h ? h + "\n\n" : ""}Job posting:\n"""\n${text}\n"""`;
}

/** Most musts a spec keeps. A must is something the job cannot be done without from the first week. */
export const MAX_MUSTS = 3;

/** Keeps the MAX_MUSTS heaviest musts (earlier first on ties) and turns the rest into nice-to-haves. */
export function capMusts<T extends { kind: "must" | "nice"; weight: number }>(reqs: T[]): T[] {
  const musts = reqs.map((r, i) => ({ r, i })).filter((x) => x.r.kind === "must");
  if (musts.length <= MAX_MUSTS) return reqs;
  const keep = new Set(musts.sort((a, b) => b.r.weight - a.r.weight || a.i - b.i).slice(0, MAX_MUSTS).map((x) => x.i));
  return reqs.map((r, i) => (r.kind === "must" && !keep.has(i) ? { ...r, kind: "nice" as const } : r));
}

/** Scale and tenure qualifiers a student cannot have yet. Only flagged for the model to rewrite, never cut by regex. */
const SCALE_QUALIFIERS =
  /\b(across (multiple|many|several|different) (products|teams|business units|product lines)|at (large |massive |global |enterprise |production )?scale|for (large )?enterprise (customers|clients)|enterprise-grade|in production for (years|several years|many years)|for (several|many|multiple) years|millions of (users|customers|requests)|high-growth (company|startup|companies|startups))\b/i;

export function scaleQualifier(text: string): string | null {
  return text.match(SCALE_QUALIFIERS)?.[0] ?? null;
}

/** Normalizes the model output into a valid spec: ids, weight range, at most three musts, 4-7 requirements. */
export function normalizeRequirements(reqs: ParseOut["requirements"]): Requirement[] {
  const seen = new Set<string>();
  const out: Requirement[] = [];
  for (const r of reqs) {
    const text = r.text.trim().replace(/\s+/g, " ").replace(/\.$/, "");
    const key = text.toLowerCase();
    if (!text || seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: "",
      text: /^has\b/i.test(text) ? "Has" + text.slice(3) : text,
      kind: r.kind,
      weight: Math.max(1, Math.min(3, Math.round(r.weight || 1))),
      evidenceHint: r.evidenceHint.trim(),
    });
  }
  // At most three musts; the extras compete as nice-to-haves. Then keep the 7 most important (musts first, then
  // weight), preserving the original order among those kept.
  const capped = capMusts(out);
  const ranked = capped.map((r, i) => ({ r, i })).sort((a, b) => (a.r.kind === b.r.kind ? 0 : a.r.kind === "must" ? -1 : 1) || b.r.weight - a.r.weight || a.i - b.i);
  const kept = new Set(ranked.slice(0, 7).map((x) => x.i));
  const final = capped.filter((_, i) => kept.has(i));
  if (!final.some((r) => r.kind === "must") && final.length) {
    const top = final.reduce((a, b) => (b.weight > a.weight ? b : a));
    top.kind = "must";
  }
  return final.map((r, i) => ({ ...r, id: `r${i + 1}` }));
}

export function specIssues(p: ParseOut): string[] {
  const issues: string[] = [];
  if (p.requirements.length < 4 || p.requirements.length > 7) issues.push(`There are ${p.requirements.length} requirements; write 4 to 7.`);
  const musts = p.requirements.filter((r) => r.kind === "must").length;
  if (musts < 1) issues.push("Mark at least one requirement as must.");
  if (musts > MAX_MUSTS) issues.push(`There are ${musts} musts; keep one or two, three only when the posting says all three are required.`);
  p.requirements.forEach((r, i) => {
    const is = requirementIssues(r.text);
    const scale = scaleQualifier(r.text);
    if (scale) is.push(`asks for scale or tenure a student cannot have yet ("${scale}"); keep the activity and drop the qualifier`);
    if (is.length) issues.push(`Requirement ${i + 1} ("${r.text}") ${is.join("; ")}.`);
  });
  return issues;
}

export interface ParseDeps {
  ai: Ai;
  fetchPosting?: typeof fetchPosting;
  /** A founder is watching a spinner: model calls give up after ~45 s with ModelBusyError. Seeds leave it off. */
  interactive?: boolean;
}

/** Parses a posting from a link or pasted text. Uses the smart tier; one repair round if the requirement lint fails. */
export async function parseRole(input: { url?: string | null; text?: string | null }, deps: ParseDeps): Promise<ParsedRole> {
  let rawText = (input.text ?? "").trim();
  let hints: { title?: string | null; location?: string | null } = {};
  const sourceUrl = input.url?.trim() || null;
  if (!rawText && sourceUrl) {
    const f = await (deps.fetchPosting ?? fetchPosting)(sourceUrl);
    rawText = f.text;
    hints = { title: f.title, location: f.location };
  }
  if (!rawText) throw new Error("Paste the posting text or a link to it.");
  const cleaned = stripBoilerplate(rawText).slice(0, 20_000);

  const interactive = deps.interactive ? { interactive: true } : {};
  let out = await deps.ai.json({ purpose: "role:parse", tier: "smart", system: PARSE_SYSTEM, prompt: buildPrompt(cleaned, hints), schema: ParseOut, ...interactive });
  let issues = specIssues(out);
  if (issues.length) {
    const fix = `${buildPrompt(cleaned, hints)}\n\nYour previous spec had these problems:\n- ${issues.join("\n- ")}\n\nPrevious spec:\n${JSON.stringify(out)}\n\nReturn the corrected spec.`;
    try {
      out = await deps.ai.json({ purpose: "role:parse:fix", tier: "smart", system: PARSE_SYSTEM, prompt: fix, schema: ParseOut, ...interactive });
    } catch (e) {
      // The repair is a nicety: keep the first spec (the keyword filter below still applies).
      console.warn("[parse] repair round failed, keeping the first spec:", e instanceof Error ? e.message : e);
    }
    issues = specIssues(out);
  }
  // Last resort: drop requirements that still read like keywords, if enough remain.
  let reqs = out.requirements;
  const good = reqs.filter((r) => requirementIssues(r.text).length === 0);
  if (good.length >= 4) reqs = good;

  // Founder text guard on what will be matched on.
  const guard = await guardFounderText(deps.ai, reqs.map((r) => r.text), "guard:role-requirements", { interactive: !!deps.interactive });
  const notUsed = [...out.notUsed];
  const kept = reqs.filter((r, i) => {
    const g: GuardResult | undefined = guard[i];
    if (g && !g.usable) {
      notUsed.push({ text: r.text, why: g.why ?? "Not about the work." });
      return false;
    }
    return true;
  });

  const det = detectRoleType(out.title || hints.title || "", rawText);
  const type: RoleType = det.confident ? det.type : out.type;
  return {
    title: (out.title || hints.title || "Untitled role").trim(),
    type,
    location: (out.location || hints.location || "Not stated").trim(),
    rawText,
    sourceUrl,
    spec: {
      summary: out.summary.trim(),
      outcomes: out.outcomes.map((o) => o.trim()).filter(Boolean).slice(0, 5),
      requirements: normalizeRequirements(kept),
      greatLooksLike: [],
      notUsed: dedupeNotUsed(notUsed),
    },
  };
}

function dedupeNotUsed(x: Array<{ text: string; why: string }>) {
  const seen = new Set<string>();
  return x.filter((n) => {
    const k = n.text.trim().toLowerCase();
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/* ---------- folding "what great looks like" into the requirements ---------- */

const FoldOut = z.object({
  requirements: z.array(
    z.object({
      id: z.string(), // existing id when the requirement is kept or sharpened, "new" for an added one
      text: z.string(),
      kind: z.enum(["must", "nice"]),
      weight: z.number().int(),
      evidenceHint: z.string(),
    }),
  ),
});

const FOLD_SYSTEM = `You revise a role's requirements using the founder's answers to "what does great look like". Keep the requirements phrased as things a person has done (each starts with "Has"), never keywords or credentials. Sharpen existing requirements with the founder's specifics (text, weight, evidenceHint) and keep their ids. Add at most two new requirements only if an answer names something not covered; give those id "new". Keep 4 to 7 requirements and one to three musts (a must is something the job cannot be done without from the first week). Do not drop a requirement unless an answer contradicts it.`;

export async function foldGreatLooksLike(
  ai: Ai,
  spec: RoleSpec,
  answers: Array<{ question: string; answer: string }>,
  opts: { interactive?: boolean } = {},
): Promise<Requirement[]> {
  const usable = answers.filter((a) => a.answer.trim());
  if (!usable.length) return spec.requirements;
  const prompt = `Role summary: ${spec.summary}\n\nCurrent requirements:\n${JSON.stringify(spec.requirements.map((r) => ((r.evidenceHint ?? "").trim() ? r : { ...r, evidenceHint: "(none yet: write one)" })), null, 1)}\n\nFounder's answers:\n${usable.map((a) => `Q: ${a.question}\nA: ${a.answer}`).join("\n\n")}`;
  try {
    const out = await ai.json({ purpose: "role:fold-great", tier: "smart", system: FOLD_SYSTEM, prompt, schema: FoldOut, ...(opts.interactive ? { interactive: true } : {}) });
    const issues = out.requirements.flatMap((r) => requirementIssues(r.text));
    if (out.requirements.length < 4 || out.requirements.length > 7 || issues.length > 1) return spec.requirements;
    const existing = new Set(spec.requirements.map((r) => r.id));
    let next = spec.requirements.length;
    const used = new Set<string>();
    return capMusts(out.requirements).map((r) => {
      let id = existing.has(r.id) && !used.has(r.id) ? r.id : `r${++next}`;
      while (existing.has(id) && used.has(id)) id = `r${++next}`;
      used.add(id);
      return { id, text: r.text.trim().replace(/\.$/, ""), kind: r.kind, weight: Math.max(1, Math.min(3, Math.round(r.weight))), evidenceHint: r.evidenceHint.trim() };
    });
  } catch (e) {
    // A founder waiting on a busy model should see the busy message and retry, not lose their answers silently.
    if (e instanceof Error && e.name === "ModelBusyError") throw e;
    console.warn("[roles] fold failed, keeping requirements:", e instanceof Error ? e.message : e);
    return spec.requirements;
  }
}
