/**
 * Step 3b: the level rules, enforced in code after the judge answers.
 * The judge proposes a level; code decides the ceiling from the evidence it cited.
 *
 *   only self-reported                         -> at most 1
 *   status planned or unclear, actor unclear   -> at most 1
 *   team work without the student's own share  -> at most 1
 *   a result from a repo where they wrote a small share is not theirs -> at most 2
 *   level 3 = level 2 + a concrete observed result (hosting does not matter: a document can reach 3)
 *   no valid cited evidence                    -> 0
 */
import type { EvidenceKind, FitLevel, RequirementResult, Trust } from "../core/types";

export const SMALL_SHARE = 0.25;

export interface LevelEvidence {
  id: string;
  trust: Trust;
  status: "done" | "planned" | "unclear";
  actor: "student" | "team" | "unclear";
  kind: EvidenceKind;
  claim: string;
  quote: string;
  /** Commit share of the artifact the evidence comes from, when it is a repo. */
  commitShare: number | null;
  /** Read in a private repo: nothing behind it can be shown, so it supports level 2 at most. */
  private?: boolean;
}

const RESULT_NUMBER =
  /(\$\s?\d)|(\d[\d,.]*\s*(k|m|b|thousand|million|billion)?\+?\s*(%|percent\b|x\b|×|users|customers|clients|people|downloads|installs|stars|readers|subscribers|students|merchants|invoices|teams|companies|businesses|stores|members|visitors|views|sessions|transactions|requests|orders|patients|clinics|schools|hours|minutes|seconds|ms\b|dollars|devices|units|accounts|signups|sign-ups|deals|leads|records|rows|files|calls))/i;
const RESULT_WORDS =
  /\b(launched|shipped|released|deployed|went live|in production|published|won|winner|first place|1st place|2nd place|second place|third place|finalist|adopted by|acquired|merged into|accepted (to|at|by|into)|presented at|cited by)\b/i;

/** Is there a concrete observed result in this evidence (users, numbers, adoption, a publication)? */
export function hasConcreteResult(e: Pick<LevelEvidence, "kind" | "claim" | "quote" | "status">): boolean {
  if (e.status !== "done") return false;
  if (e.kind === "measured_result") return true;
  const text = `${e.claim} ${e.quote}`;
  return RESULT_NUMBER.test(text) || RESULT_WORDS.test(text);
}

export interface Ceiling {
  max: FitLevel;
  why: string;
}

/** The highest level this one piece of evidence can support on its own. */
export function evidenceCeiling(e: LevelEvidence): Ceiling {
  if (e.trust === "self_reported") return { max: 1, why: "self-described only" };
  if (e.status === "planned") return { max: 1, why: "planned, not done" };
  if (e.status === "unclear") return { max: 1, why: "unclear whether it happened" };
  if (e.actor === "unclear") return { max: 1, why: "unclear who did it" };
  if (e.actor === "team" && !(e.commitShare != null && e.commitShare >= SMALL_SHARE)) {
    return { max: 1, why: "team work without the student's own part shown" };
  }
  // Level 3 needs a result a founder can see for themselves, and nothing from a private repo can be shown.
  if (e.private) return { max: 2, why: "read in a private repo, so the result can't be shown" };
  const result = hasConcreteResult(e);
  if (e.commitShare != null && e.commitShare < SMALL_SHARE) {
    return { max: 2, why: "small share of a team repo: the project's results are not clearly theirs" };
  }
  return result ? { max: 3, why: "done, theirs, with a concrete result" } : { max: 2, why: "done and theirs, no concrete result" };
}

export interface RawJudgement {
  requirementId: string;
  level: number;
  evidence: string[]; // refs as given to the judge
  note: string;
}

export interface LevelAdjustment {
  requirementId: string;
  from: number;
  to: number;
  reason: string;
}

/**
 * Regulated professions. A requirement that names one is shown only by work plainly inside it: writing a business
 * contract is not practising law, and an invoice tool is not a legal workflow. Without a field word in the cited
 * evidence, the level is capped at 1 ("some sign").
 */
export const PROFESSION_FIELDS: Array<{ name: string; req: RegExp; ev: RegExp }> = [
  {
    name: "legal",
    req: /\b(law|legal|lawyers?|attorneys?|paralegals?|j\.?d\.?)\b/i,
    ev: /\b(law|legal|lawyers?|attorneys?|paralegals?|litigation|litigators?|statutes?|case law|counsel|bar exam|law firms?|law school|legal clinic|legal aid|j\.?d\.?|clerkship|clerked|depositions?|contract law)\b/i,
  },
  {
    name: "clinical",
    req: /\b(clinical|clinicians?|medical|medicine|patients?|physicians?|nurs(e|es|ing))\b/i,
    ev: /\b(clinical|clinicians?|clinics?|hospitals?|medical|medicine|patients?|physicians?|nurs(e|es|ing)|ehr|emr|hipaa|health ?care)\b/i,
  },
  {
    name: "accounting",
    req: /\b(cpa|accounting|accountants?|gaap)\b/i,
    ev: /\b(cpa|accounting|accountants?|gaap|ifrs|bookkeeping|general ledger|audit\w*|reconcil\w*|tax(es)?)\b/i,
  },
];

/**
 * The profession a requirement insists on, if any. A field word offered as one option ("technical or legal
 * concepts", "law, accounting, or consulting") does not count; one the requirement is built around ("for legal use
 * cases", "practiced law ... legal documents") does.
 */
export function professionField(requirementText: string): (typeof PROFESSION_FIELDS)[number] | null {
  for (const f of PROFESSION_FIELDS) {
    const re = new RegExp(f.req.source, "gi");
    for (const m of requirementText.matchAll(re)) {
      const before = requirementText.slice(Math.max(0, m.index - 4), m.index);
      const after = requirementText.slice(m.index + m[0].length, m.index + m[0].length + 4);
      const option = /(\bor\s|,\s?)$/i.test(before) || /^(\s?,|\sor\b)/i.test(after);
      if (!option) return f;
    }
  }
  return null;
}

/**
 * Applies the rules. `refs` maps the refs the judge saw to the evidence it may cite.
 * Unknown refs are dropped. Returns results with real evidence ids plus a log of every change for the eval report.
 */
export function enforceLevels(
  requirementIds: string[],
  raw: RawJudgement[],
  refs: Map<string, LevelEvidence>,
  requirementTexts: Map<string, string> = new Map(),
): { results: RequirementResult[]; adjustments: LevelAdjustment[]; droppedRefs: number } {
  const byReq = new Map<string, RawJudgement>();
  for (const r of raw) if (!byReq.has(r.requirementId)) byReq.set(r.requirementId, r);
  const results: RequirementResult[] = [];
  const adjustments: LevelAdjustment[] = [];
  let droppedRefs = 0;
  for (const reqId of requirementIds) {
    const r = byReq.get(reqId);
    if (!r) {
      results.push({ requirementId: reqId, level: 0, evidenceIds: [], note: "Not assessed." });
      continue;
    }
    let level = Math.max(0, Math.min(3, Math.round(Number.isFinite(r.level) ? r.level : 0)));
    const cited: LevelEvidence[] = [];
    const seen = new Set<string>();
    for (const ref of r.evidence ?? []) {
      const e = refs.get(String(ref).trim());
      if (!e) {
        droppedRefs++;
        continue;
      }
      if (seen.has(e.id)) continue;
      seen.add(e.id);
      cited.push(e);
    }
    const proposed = level;
    if (cited.length === 0) {
      if (level > 0) adjustments.push({ requirementId: reqId, from: level, to: 0, reason: "no valid evidence cited" });
      level = 0;
    } else {
      const ceilings = cited.map(evidenceCeiling);
      const best = ceilings.reduce((a, b) => (b.max > a.max ? b : a));
      if (level > best.max) {
        adjustments.push({ requirementId: reqId, from: proposed, to: best.max, reason: best.why });
        level = best.max;
      }
      const field = professionField(requirementTexts.get(reqId) ?? "");
      if (field && level > 1 && !cited.some((e) => field.ev.test(`${e.claim} ${e.quote}`))) {
        adjustments.push({ requirementId: reqId, from: level, to: 1, reason: `work outside the ${field.name} field the requirement names` });
        level = 1;
      }
    }
    // Keep only evidence that actually supports the final level (order: strongest first).
    const ids = level === 0 ? [] : cited
      .map((e) => ({ e, c: evidenceCeiling(e).max }))
      .sort((a, b) => b.c - a.c)
      .map(({ e }) => e.id);
    results.push({ requirementId: reqId, level: level as FitLevel, evidenceIds: ids, note: (r.note ?? "").trim() });
  }
  return { results, adjustments, droppedRefs };
}
