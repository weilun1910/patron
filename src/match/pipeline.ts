/**
 * The matching pipeline, with every dependency injected (model client, event sink) so tests can stub it.
 *
 *   eligibility -> retrieval -> judge -> enforce levels -> score + bar -> explain -> ground (ids, lint, numbers, support) -> verdicts
 *
 * Persistence and run bookkeeping live in run.ts.
 */
import { z } from "zod";
import type { Ai } from "../ai/gemini";
import type { EvidenceKind, Requirement, RequirementResult, RoleSpec, RoleType, StudentPreferences, Trust } from "../core/types";
import { id as newId } from "../core/ids";
import { applyEligibility, eligibility, FILTER_REASONS, type EligibilityStartup } from "./eligibility";
import { checkIds, ECHO_LIMIT, requirementEcho, ungroundedNumbers } from "./ground";
import { enforceLevels, type LevelAdjustment, type LevelEvidence, type RawJudgement } from "./levels";
import { describeIssues, dropRestatements, lintFounderText, offendingTerms, stripEvidenceMarkers, verbFirst, type IdentityTerms, type LintIssue } from "./lint";
import { describeEvidence, headlinePrefix, sourceTypeFor, type PreviewArtifact } from "./preview";
import {
  EXPLAIN_SYSTEM,
  explainFixPrompt,
  explainPrompt,
  JUDGE_SYSTEM,
  judgePrompt,
  SUPPORT_SYSTEM,
  supportPrompt,
  type PromptEvidence,
} from "./prompts";
import { JUDGE_MAX_BRIEF, JUDGE_MAX_EVIDENCE, retrieveStudent, selectForJudging, type RetrievalRequirement, type StudentRetrieval } from "./retrieval";
import { privateTerms } from "../ingest/types";
import { mutualFit, orderingScore, qualification, rankAndSelect, shortfall, shortfallNote, type Shortfall } from "./score";
import type { CandidateRecord, StoredPreview, StoredWhyLine } from "./views";
import { cosine } from "./vector";

/* ---------- inputs ---------- */

export interface PoolEvidence {
  id: string;
  artifactId: string;
  claim: string;
  quote: string;
  context: string; // ~300 chars around the quote in the artifact text
  locator: string;
  kind: EvidenceKind;
  trust: Trust;
  status: "done" | "planned" | "unclear";
  actor: "student" | "team" | "unclear";
  claimKey: string | null;
  embedding: number[] | null;
  workLabel: string | null;
}

export interface PoolStudent {
  id: string;
  name: string;
  email: string;
  classYear: number;
  major: string;
  published: boolean;
  preferences: StudentPreferences;
  evidence: PoolEvidence[]; // visible work from allowed sources only
  artifacts: Record<string, PreviewArtifact & { id: string }>;
  identity: IdentityTerms; // everything that identifies them (for the lint)
  nameTerms: string[]; // name parts, email, handles (redacted from anything the model reads)
  /** The anonymous headline on their own profile ("Junior, engineering. Built ..."), used when one can't be written for the role. */
  profileHeadline?: string | null;
  activeIntros: number;
  declinedStartupIds: string[];
  withdrawnStartupIds: string[];
  founderPassedOnRole: boolean;
  introducedForRole: boolean;
}

export interface MatchContext {
  runId: string;
  role: { id: string; title: string; type: RoleType; spec: RoleSpec; shortlistSize: number };
  startup: EligibilityStartup;
  pool: PoolStudent[];
  feedback: Array<{ requirementId: string | null; reason: string }>;
  now?: Date;
}

export type MatchEventSink = (type: string, data: Record<string, unknown>) => Promise<void>;

export interface MatchDeps {
  ai: Ai;
  emit: MatchEventSink;
  judgeConcurrency?: number;
  explainConcurrency?: number;
  judgeTier?: "fast" | "smart";
}

/* ---------- outputs ---------- */

export interface CandidateDebug {
  coarse: number;
  retrieval: Record<string, Array<{ evidenceId: string; similarity: number }>>;
  adjustments: LevelAdjustment[];
  droppedRefs: number;
  missingMusts: string[];
  explain?: ExplainStats;
}

export interface ExplainStats {
  proposed: number;
  passedFirst: number;
  fixed: number;
  dropped: number;
  idFails: number;
  lintFails: number;
  numberFails: number;
  supportFails: number;
  /** Lines that used the requirement's words for something the cited evidence never says. */
  echoFails: number;
  headlineFallback: boolean;
  droppedLines: Array<{ text: string; problems: string }>;
  /** First-round outcome per proposed why-line (before any regeneration), by category. */
  first: { grounding: number; anonymity: number; readability: number; style: number; support: number };
}

export type MatchCandidate = CandidateRecord & { debug: CandidateDebug | null };

export interface MatchOutcome {
  candidates: MatchCandidate[];
  pool: number;
  eligible: number;
  judged: number;
  shortlisted: number;
  filteredBy: Record<string, number>;
  note: string | null;
  /** Why the shortlist is short, as data (null when it is full). */
  shortfall: Shortfall | null;
  explain: ExplainStats[];
}

/* ---------- helpers ---------- */

export async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}

export function aliasFor(i: number): string {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  return i < 26 ? `Candidate ${letters[i]}` : `Candidate ${letters[Math.floor(i / 26) - 1]}${letters[i % 26]}`;
}

function redactNames(text: string, terms: string[]): string {
  let t = text;
  for (const term of [...terms].sort((a, b) => b.length - a.length)) {
    if (!term || term.length < 2) continue;
    t = t.replace(new RegExp(`(?<![\\p{L}\\p{N}])${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "giu"), "the candidate");
  }
  // A first and last name side by side would otherwise read "the candidate the candidate".
  t = t.replace(/\bthe candidate(?:\s+the candidate)+\b/gi, "the candidate");
  return t.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "an email address");
}

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** Facts about the artifact a piece of evidence comes from, for the model (exact numbers are fine here). */
export function artifactFacts(a: (PreviewArtifact & { id: string }) | undefined): string {
  if (!a) return "";
  const m = a.meta ?? {};
  const parts: string[] = [`source: ${sourceTypeFor(a.trust, a)}`];
  const langs = m.languages && typeof m.languages === "object" && !Array.isArray(m.languages) ? Object.entries(m.languages as Record<string, number>).sort((x, y) => y[1] - x[1]).slice(0, 2).map(([k]) => k) : [];
  if (langs.length) parts.push(`languages: ${langs.join(", ")}`);
  const sc = num(m.studentCommits), tc = num(m.totalCommits), cs = num(m.commitShare);
  if (sc != null && tc != null) parts.push(`${sc} of ${tc} commits by the candidate`);
  if (cs != null) parts.push(`commit share ${Math.round(cs * 100)}%`);
  const users = num(m.liveUsers) ?? num(m.users);
  if (users != null) parts.push(`about ${users} users reported in the source`);
  if (a.kind === "writing" || a.kind === "page") parts.push(`${a.words} words`);
  return parts.join(", ");
}

function levelEvidence(e: PoolEvidence, a: (PreviewArtifact & { id: string }) | undefined): LevelEvidence {
  return { id: e.id, trust: e.trust, status: e.status, actor: e.actor, kind: e.kind, claim: e.claim, quote: e.quote, commitShare: num(a?.meta?.commitShare) };
}

/** A why line has to be a sentence about what the person did. A bare label for the work ("a high-traffic retail store") tells a founder nothing. */
function isFragment(text: string): boolean {
  const t = text.trim();
  return /^[a-z]/.test(t) || t.split(/\s+/).length < 6;
}

export function toPromptEvidence(ref: string, e: PoolEvidence, s: PoolStudent): PromptEvidence {
  return {
    ref,
    claim: redactNames(e.claim, s.nameTerms),
    quote: redactNames(e.quote, s.nameTerms),
    context: redactNames(e.context, s.nameTerms),
    trust: e.trust,
    status: e.status,
    actor: e.actor,
    kind: e.kind,
    facts: artifactFacts(s.artifacts[e.artifactId]),
  };
}

/* ---------- model schemas ---------- */
// Small models may answer in plain JSON mode (no schema enforced). These accept the usual drift (numbers as
// strings, a missing note, "E1, E2" instead of a list) without adding JSON Schema keywords Gemini might reject.
const str = z.preprocess((v) => (v == null ? "" : typeof v === "string" ? v : String(v)), z.string());
const numz = z.preprocess((v) => (typeof v === "string" && v.trim() !== "" ? Number(v) : v), z.number());
const strList = z.preprocess(
  (v) => (v == null ? [] : Array.isArray(v) ? v.map((x) => String(x)) : typeof v === "string" ? v.split(/[\s,;]+/).filter(Boolean) : v),
  z.array(z.string()),
);
const bool = z.preprocess((v) => (v === "false" ? false : v === "true" ? true : v), z.boolean());

const JudgeOut = z.object({
  results: z.array(
    z.object({
      requirementId: str,
      level: numz, // no bounds in the schema; code clamps to 0-3
      evidence: strList,
      note: str,
    }),
  ),
});

const ExplainOut = z.object({
  headline: str,
  why: z.array(z.object({ text: str, evidence: strList })),
  gaps: z.preprocess((v) => (v == null ? [] : typeof v === "string" ? [v] : Array.isArray(v) ? v.map((x) => String(x)) : v), z.array(z.string())),
  about: z.preprocess((v) => v ?? [], z.array(z.object({ ref: str, phrase: str }))),
});

const FixOut = z.object({
  replacements: z.array(z.object({ index: numz, text: str, evidence: strList })),
});

const SupportOut = z.object({
  lines: z.array(
    z.object({
      index: numz,
      supported: bool,
      problem: str,
    }),
  ),
});

/** For tests and the eval: the model schemas, to check they convert to Gemini JSON Schema and accept drift. */
export const __schemas = { JudgeOut, ExplainOut, FixOut, SupportOut };

/* ---------- the pipeline ---------- */

export async function runPipeline(ctx: MatchContext, deps: MatchDeps): Promise<MatchOutcome> {
  const { role, startup } = ctx;
  const reqs = role.spec.requirements;
  const size = Math.max(1, Math.min(3, Math.round(role.shortlistSize || 3)));
  await deps.emit("run.started", { kind: "match", roleId: role.id, pool: ctx.pool.length });

  // 1. Eligibility, both directions.
  const elig = applyEligibility(ctx.pool, (s) =>
    eligibility(
      {
        published: s.published,
        preferences: s.preferences,
        activeIntros: s.activeIntros,
        declinedStartupIds: s.declinedStartupIds,
        withdrawnStartupIds: s.withdrawnStartupIds,
        founderPassedOnRole: s.founderPassedOnRole,
        introducedForRole: s.introducedForRole,
        visibleEvidence: s.evidence.length,
      },
      { type: role.type },
      startup,
    ),
  );
  await deps.emit("filter.applied", { eligible: elig.eligible.length, filteredBy: elig.filteredBy });

  const candidates: MatchCandidate[] = [];
  for (const f of elig.filtered) {
    candidates.push(blankCandidate(ctx, f.item.id, "", "filtered", FILTER_REASONS[f.reason]));
  }

  // 2. Retrieval over evidence embeddings.
  const reqTexts = reqs.map((r) => [r.text, (r.evidenceHint ?? "").trim()].filter(Boolean).join(". "));
  const roleText = `${role.title}. ${role.spec.summary}`;
  const missing = elig.eligible.flatMap((s) => s.evidence.filter((e) => !e.embedding || !e.embedding.length));
  const kinds = [...new Set(elig.eligible.flatMap((s) => (s.preferences.roleKinds ?? []).map((k) => k.trim()).filter(Boolean)))].sort();
  const notes = [...new Set(elig.eligible.map((s) => (s.preferences.note ?? "").trim()).filter(Boolean))].sort();
  const texts = [...reqTexts, roleText, ...kinds, ...notes, ...missing.map((e) => `${e.claim} ${e.quote}`)];
  const vecs = texts.length ? await deps.ai.embed(texts) : [];
  let k = 0;
  const reqVecs = reqTexts.map(() => vecs[k++]);
  const roleVec = vecs[k++];
  const kindVec = new Map(kinds.map((t) => [t, vecs[k++]]));
  const noteVec = new Map(notes.map((t) => [t, vecs[k++]]));
  for (const e of missing) e.embedding = vecs[k++];

  const rReqs: RetrievalRequirement[] = reqs.map((r, i) => ({ id: r.id, kind: r.kind, weight: r.weight, embedding: reqVecs[i] }));
  const retrievals = elig.eligible.map((s) => retrieveStudent(rReqs, { key: s.id, evidence: s.evidence }));
  const selected = selectForJudging(rReqs, retrievals);
  const selectedKeys = new Set(selected.map((r) => r.key));
  await deps.emit("retrieval.done", { considered: elig.eligible.length, kept: selected.length });

  const byId = new Map(elig.eligible.map((s) => [s.id, s]));
  for (const r of retrievals) {
    if (selectedKeys.has(r.key)) continue;
    const c = blankCandidate(ctx, r.key, "", "below_bar", "Not among the closest matches by evidence, so not read closely");
    c.debug = { coarse: r.coarse, retrieval: hitsDebug(r), adjustments: [], droppedRefs: 0, missingMusts: [] };
    candidates.push(c);
  }

  // 3-4. Judge each selected student (aliases follow retrieval order), enforce levels, score.
  type Judged = {
    s: PoolStudent;
    r: StudentRetrieval;
    alias: string;
    results: RequirementResult[];
    workFit: number;
    mutualFit: number | null;
    score: number;
    qualified: boolean;
    missingMusts: string[];
    adjustments: LevelAdjustment[];
    droppedRefs: number;
    key: string;
    strong: number;
  };
  const judged: Judged[] = await mapLimit(selected, deps.judgeConcurrency ?? 6, async (r, i) => {
    const s = byId.get(r.key)!;
    const alias = aliasFor(i);
    await deps.emit("candidate.judging", { alias });
    const out = await judgeOne(ctx, s, r, deps);
    const q = qualification(out.results, reqs);
    const kindSim = (s.preferences.roleKinds ?? []).map((t) => kindVec.get(t.trim())).filter(Boolean).reduce((m, v) => Math.max(m, cosine(v!, roleVec)), 0);
    const noteText = (s.preferences.note ?? "").trim();
    const mf = mutualFit({
      prefs: s.preferences,
      roleTitle: role.title,
      kindSimilarity: kindSim,
      noteSimilarity: noteText ? cosine(noteVec.get(noteText) ?? [], roleVec) : null,
    });
    const score = orderingScore(q.workFit, mf);
    await deps.emit("candidate.judged", { alias, workFit: q.workFit, mutualFit: mf, score });
    return {
      s, r, alias, results: out.results, workFit: q.workFit, mutualFit: mf, score, qualified: q.qualified,
      missingMusts: q.missingMusts, adjustments: out.adjustments, droppedRefs: out.droppedRefs, key: s.id,
      strong: out.results.filter((x) => x.level === 3).length,
    };
  });

  const ranked = rankAndSelect(judged, size);

  // 5-6. Explain + ground the shortlisted, promoting the next qualified candidate if one cannot be explained.
  const explainStats: ExplainStats[] = [];
  const records = new Map<string, MatchCandidate>();
  for (const j of ranked) {
    const c = blankCandidate(ctx, j.s.id, j.alias, j.verdict, null);
    c.rank = j.rank;
    c.workFit = j.workFit;
    c.mutualFit = j.mutualFit;
    c.score = j.score;
    c.requirementResults = j.results;
    c.headline = headlinePrefix(j.s.classYear, j.s.major, ctx.now) + ".";
    c.gaps = defaultGaps(reqs, j.results);
    c.debug = { coarse: j.r.coarse, retrieval: hitsDebug(j.r), adjustments: j.adjustments, droppedRefs: j.droppedRefs, missingMusts: j.missingMusts };
    if (!j.qualified) c.filterReason = j.missingMusts.length ? `Must-haves below level 2: ${j.missingMusts.join(", ")}` : `Work fit ${Math.round(j.workFit)} is under the bar`;
    records.set(j.s.id, c);
  }
  const queue = ranked.filter((j) => j.qualified);
  let filled = 0;
  let qi = 0;
  while (filled < size && qi < queue.length) {
    const batch = queue.slice(qi, qi + (size - filled));
    qi += batch.length;
    const results = await mapLimit(batch, deps.explainConcurrency ?? 3, async (j) => {
      await deps.emit("explain.writing", { alias: j.alias });
      return { j, ex: await explainOne(ctx, j.s, j.results, deps) };
    });
    for (const { j, ex } of results) {
      const c = records.get(j.s.id)!;
      explainStats.push(ex.stats);
      c.debug!.explain = ex.stats;
      if (ex.why.length === 0) {
        c.verdict = "qualified_not_selected";
        c.filterReason = "Patron could not write a grounded explanation for this candidate";
        continue;
      }
      c.verdict = "shortlisted";
      c.requirementResults = c.requirementResults.map((r) => ({ ...r, note: ex.notes[r.requirementId] ?? r.note }));
      c.headline = ex.headline;
      c.why = ex.why;
      c.gaps = ex.gaps;
      c.previews = ex.previews;
      filled++;
    }
  }
  // Anyone qualified but not explained into a slot is qualified_not_selected.
  for (const j of queue) {
    const c = records.get(j.s.id)!;
    if (c.verdict === "shortlisted" && c.why.length === 0) c.verdict = "qualified_not_selected";
  }
  // Nobody outside the shortlist is shown to a founder, but stored notes stay clean too: structured fallback, no calls.
  for (const j of ranked) {
    const c = records.get(j.s.id)!;
    if (c.verdict !== "shortlisted") c.requirementResults = cleanNotes(reqs, c.requirementResults, j.s.identity);
  }
  // Re-rank so shortlisted come first in score order, then the rest as ranked.
  const finalList = [...records.values()].sort((a, b) => order(a) - order(b) || b.score - a.score || b.workFit - a.workFit);
  finalList.forEach((c, i) => (c.rank = i + 1));
  candidates.push(...finalList);

  const shortlistedIds = finalList.filter((c) => c.verdict === "shortlisted").map((c) => c.id);
  const note = shortfallNote(
    reqs,
    judged.map((j) => ({ workFit: j.workFit, results: j.results, qualified: j.qualified })),
    shortlistedIds.length,
    size,
    elig.eligible.length,
  );
  const short = shortfall(
    reqs,
    judged.map((j) => ({ results: j.results, qualified: j.qualified })),
    shortlistedIds.length,
    size,
  );
  await deps.emit("shortlist.ready", { candidateIds: shortlistedIds, shortlisted: shortlistedIds.length });

  return {
    candidates,
    pool: ctx.pool.length,
    eligible: elig.eligible.length,
    judged: judged.length,
    shortlisted: shortlistedIds.length,
    filteredBy: elig.filteredBy,
    note,
    shortfall: short,
    explain: explainStats,
  };
}

function order(c: MatchCandidate): number {
  return c.verdict === "shortlisted" ? 0 : c.verdict === "qualified_not_selected" ? 1 : 2;
}

function hitsDebug(r: StudentRetrieval) {
  const out: Record<string, Array<{ evidenceId: string; similarity: number }>> = {};
  for (const [k, v] of Object.entries(r.perRequirement)) out[k] = v.map((h) => ({ evidenceId: h.evidenceId, similarity: Math.round(h.similarity * 1000) / 1000 }));
  return out;
}

function blankCandidate(ctx: MatchContext, studentId: string, alias: string, verdict: CandidateRecord["verdict"], filterReason: string | null): MatchCandidate {
  return {
    id: newId("cand"),
    matchRunId: ctx.runId,
    roleId: ctx.role.id,
    studentId,
    alias,
    rank: 0,
    score: 0,
    workFit: 0,
    mutualFit: null,
    verdict,
    filterReason,
    headline: "",
    why: [],
    gaps: [],
    requirementResults: [],
    previews: {},
    debug: null,
  };
}

export function defaultGaps(reqs: Requirement[], results: RequirementResult[]): string[] {
  return reqs
    .filter((r) => (results.find((x) => x.requirementId === r.id)?.level ?? 0) <= 1)
    .sort((a, b) => (a.kind === b.kind ? b.weight - a.weight : a.kind === "must" ? -1 : 1))
    .slice(0, 3)
    .map((r) => `Patron could not verify that they ${lowerHas(r.text)}.`);
}

/** "Has built X" -> "have built X", so it reads after "they". Anything else becomes a quoted requirement. */
function lowerHas(t: string): string {
  const s = t.trim().replace(/\.$/, "");
  if (/^(has|have)\b/i.test(s)) return "have" + s.replace(/^(has|have)/i, "");
  if (/^(can|is|are|was|were|will|does|did|knows|understands)\b/i.test(s)) return s.charAt(0).toLowerCase() + s.slice(1);
  return `meet the requirement "${s.charAt(0).toLowerCase() + s.slice(1)}"`;
}

/**
 * Identifying words the model must not write, shown to it so founder text is anonymous from the start.
 * Name parts and emails are already replaced in what the model reads, so they are not repeated here.
 */
export function avoidTerms(s: PoolStudent): string[] {
  // Private terms stay in the lint (identity.phrases) but are never written into a prompt: they are skipped at
  // ingestion, so no candidate's evidence contains them, and naming one to the model for every student would spread it.
  const hidden = new Set(privateTerms().map((t) => t.toLowerCase()));
  return [...new Set([...s.identity.phrases, ...s.identity.looseTokens, ...s.identity.exactTokens])]
    .filter((t) => !hidden.has(t.toLowerCase()))
    .filter((t) => !s.nameTerms.some((n) => n.toLowerCase() === t.toLowerCase()) && !t.includes("@") && !s.name.toLowerCase().includes(t.toLowerCase()))
    .sort();
}

const LEVEL_PHRASE = ["No work Patron read shows they", "Their work mentions this, but Patron could not confirm they", "Their work shows they", "Their work shows they"];

/**
 * A requirement note built only from structured fields: always a complete, grammatical, anonymous sentence.
 * Used when the model's note still fails the lint after regeneration, and for candidates no founder sees.
 */
export function fallbackNote(req: Requirement, level: number): string {
  const body = lowerHas(req.text);
  return `${LEVEL_PHRASE[Math.max(0, Math.min(3, level))]} ${body}${level === 3 ? ", with a concrete result" : ""}.`;
}

/** Replaces any requirement note that fails the founder lint with the structured fallback. */
export function cleanNotes(reqs: Requirement[], results: RequirementResult[], identity: IdentityTerms): RequirementResult[] {
  return results.map((r) => {
    const q = reqs.find((x) => x.id === r.requirementId);
    if (!q) return r;
    const note = verbFirst(stripEvidenceMarkers(r.note.trim()));
    return !note || lintFounderText(note, identity, { style: false }).length ? { ...r, note: fallbackNote(q, r.level) } : { ...r, note };
  });
}

/* ---------- judge ---------- */

/** Kinds of evidence that say what came of the work, which is what separates a 2 from a 3. */
const RESULT_KINDS = new Set<string>(["measured_result", "shipped", "customer_work"]);

/**
 * What one judge call reads about one candidate. The closest rows per requirement come first, listed under their
 * requirement. Then the rest of the candidate's work fills up to JUDGE_MAX_EVIDENCE rows: results first, and rows from
 * work already retrieved before rows from other work.
 * Rows past that limit are still listed, as one line each without the quote (up to JUDGE_MAX_BRIEF), so a profile of
 * 200 rows is not judged on 30 of them. The judge can cite those rows like any other.
 *
 * Why the rest is included: a requirement's wording sits closest to a plain "Built X" row, while the proof of how well
 * X worked ("reached 78% of the reference server's throughput") is a different row about the same work. With only the
 * top four per requirement, the deciding row ranked 9th to 17th in 5 of 14 cases a blind grader checked
 * (docs/eval/2026-12-09-judge-models.md), so no model could see it.
 */
export function buildJudgeInput(ctx: Pick<MatchContext, "role" | "feedback">, s: PoolStudent, r: StudentRetrieval) {
  const reqs = ctx.role.spec.requirements;
  const evById = new Map(s.evidence.map((e) => [e.id, e]));
  const refOf = new Map<string, string>();
  const ordered: PoolEvidence[] = [];
  const add = (e: PoolEvidence) => {
    refOf.set(e.id, `E${refOf.size + 1}`);
    ordered.push(e);
  };
  for (const q of reqs) {
    for (const h of r.perRequirement[q.id] ?? []) {
      if (!refOf.has(h.evidenceId) && evById.has(h.evidenceId)) add(evById.get(h.evidenceId)!);
    }
  }
  const retrieved: Record<string, string[]> = {};
  for (const q of reqs) retrieved[q.id] = (r.perRequirement[q.id] ?? []).map((h) => refOf.get(h.evidenceId)!).filter(Boolean);
  const more: string[] = [];
  const brief: PoolEvidence[] = [];
  if (ordered.length > 0) {
    const claimOf = (e: PoolEvidence) => e.claimKey ?? `id:${e.id}`;
    const seenClaims = new Set(ordered.map(claimOf));
    const retrievedWork = new Set(ordered.map((e) => e.artifactId));
    const rest = s.evidence
      .filter((e) => !refOf.has(e.id))
      .map((e, i) => ({ e, i, rank: (RESULT_KINDS.has(e.kind) ? 0 : 1) + (retrievedWork.has(e.artifactId) ? 0 : 2) }))
      .sort((a, b) => a.rank - b.rank || a.i - b.i);
    for (const { e } of rest) {
      if (seenClaims.has(claimOf(e))) continue;
      if (ordered.length >= JUDGE_MAX_EVIDENCE) {
        // Past the limit a row still reaches the judge, as one line without its quote.
        if (brief.length >= JUDGE_MAX_BRIEF) break;
        seenClaims.add(claimOf(e));
        refOf.set(e.id, `E${refOf.size + 1}`);
        brief.push(e);
        continue;
      }
      seenClaims.add(claimOf(e));
      add(e);
      more.push(refOf.get(e.id)!);
    }
  }
  const promptEvidence = ordered.map((e) => toPromptEvidence(refOf.get(e.id)!, e, s));
  const promptBrief = brief.map((e) => toPromptEvidence(refOf.get(e.id)!, e, s));
  const prompt = judgePrompt({ roleTitle: ctx.role.title, spec: ctx.role.spec, requirements: reqs, retrieved, more, evidence: promptEvidence, brief: promptBrief, feedback: ctx.feedback, avoid: avoidTerms(s) });
  const refs = new Map<string, LevelEvidence>();
  for (const e of [...ordered, ...brief]) refs.set(refOf.get(e.id)!, levelEvidence(e, s.artifacts[e.artifactId]));
  return { prompt, refs, ordered, brief, refOf, retrieved, more };
}

async function judgeOne(ctx: MatchContext, s: PoolStudent, r: StudentRetrieval, deps: MatchDeps) {
  const reqs = ctx.role.spec.requirements;
  const { prompt, refs, ordered } = buildJudgeInput(ctx, s, r);
  if (ordered.length === 0) {
    return { results: reqs.map((q) => ({ requirementId: q.id, level: 0 as const, evidenceIds: [], note: "No evidence to read." })), adjustments: [], droppedRefs: 0 };
  }
  const out = await deps.ai.json({ purpose: "match:judge", tier: deps.judgeTier ?? "smart", system: JUDGE_SYSTEM, prompt, schema: JudgeOut });
  const raw: RawJudgement[] = out.results.map((x) => ({
    requirementId: String(x.requirementId).trim(),
    level: Math.max(0, Math.min(3, Math.round(Number(x.level) || 0))),
    evidence: x.evidence.map((e) => String(e).trim()),
    note: x.note,
  }));
  return enforceLevels(reqs.map((q) => q.id), raw, refs, new Map(reqs.map((q) => [q.id, q.text])));
}

/* ---------- explain + ground ---------- */

interface ExplainResult {
  headline: string;
  why: StoredWhyLine[];
  gaps: string[];
  previews: Record<string, StoredPreview>;
  /** Founder-visible requirement notes after lint, regeneration and fallback, by requirement id. */
  notes: Record<string, string>;
  stats: ExplainStats;
}

/** Regeneration rounds for failing lines. PATRON_FIX_ROUNDS=1 saves calls on a tight quota (failing lines are dropped sooner). */
const MAX_FIX_ROUNDS = Math.max(0, Math.min(2, Number(process.env.PATRON_FIX_ROUNDS ?? 2) || 0));

/** The quoted offending words inside problem descriptions, for the fix prompt. */
function wordsOf(problems: string[]): string[] {
  return [...new Set(problems.flatMap((p) => [...p.matchAll(/\("([^"]+)"\)/g)].map((m) => m[1])))];
}

export async function explainOne(ctx: MatchContext, s: PoolStudent, results: RequirementResult[], deps: MatchDeps): Promise<ExplainResult> {
  const reqs = ctx.role.spec.requirements;
  const evById = new Map(s.evidence.map((e) => [e.id, e]));
  const cited: PoolEvidence[] = [];
  const seen = new Set<string>();
  // Strongest requirements first, so the explainer sees the best work first.
  const sortedResults = [...results].sort((a, b) => b.level - a.level);
  for (const res of sortedResults) {
    if (res.level === 0) continue;
    for (const id of res.evidenceIds) {
      if (seen.has(id) || !evById.has(id)) continue;
      seen.add(id);
      cited.push(evById.get(id)!);
    }
  }
  const refOfId = new Map(cited.map((e, i) => [e.id, `E${i + 1}`]));
  const idOfRef = new Map(cited.map((e, i) => [`E${i + 1}`, e.id]));
  const pe = cited.map((e) => toPromptEvidence(refOfId.get(e.id)!, e, s));
  const peByRef = new Map(pe.map((p) => [p.ref, p]));
  const avoid = avoidTerms(s);
  const base = explainPrompt({ roleTitle: ctx.role.title, spec: ctx.role.spec, requirements: reqs, results, refOf: (id) => refOfId.get(id) ?? null, evidence: pe, avoid });
  const stats: ExplainStats = {
    proposed: 0,
    passedFirst: 0,
    fixed: 0,
    dropped: 0,
    idFails: 0,
    lintFails: 0,
    numberFails: 0,
    supportFails: 0,
    echoFails: 0,
    headlineFallback: false,
    droppedLines: [],
    first: { grounding: 0, anonymity: 0, readability: 0, style: 0, support: 0 },
  };
  const prefix = headlinePrefix(s.classYear, s.major, ctx.now);

  const out = await deps.ai.json({ purpose: "match:explain", tier: "smart", system: EXPLAIN_SYSTEM, prompt: base, schema: ExplainOut });
  /** cats: failure categories. grounding = unknown or missing ids, figures not in the cited evidence; anonymity = identifying terms, links, contacts, exact rare figures; style = hype or first person. */
  type Line = { text: string; refs: string[]; ids: string[]; problems: string[]; cats: Set<string> };
  const reqTexts = reqs.map((q) => q.text);
  const check = (text: string, refs: string[], opts: { sentence?: boolean } = {}): Line => {
    const allowed = new Set(idOfRef.keys());
    const { valid, invalid } = checkIds(refs, allowed);
    const problems: string[] = [];
    const cats = new Set<string>();
    if (invalid.length) {
      problems.push(`cites unknown evidence ${invalid.join(", ")}`);
      stats.idFails++;
      cats.add("grounding");
    }
    if (!valid.length) {
      problems.push("cites no evidence");
      if (!invalid.length) stats.idFails++;
      cats.add("grounding");
    }
    const issues: LintIssue[] = lintFounderText(text, s.identity);
    for (const i of issues)
      cats.add(i.kind === "hype" || i.kind === "first_person" || i.kind === "filler" ? "style" : i.kind === "readability" ? "readability" : i.kind === "marker" ? "grounding" : "anonymity");
    const numIssues = issues.filter((i) => i.kind === "number");
    if (issues.length) {
      problems.push(describeIssues(issues));
      if (issues.length > numIssues.length) stats.lintFails++;
      else stats.numberFails++;
    }
    const sources = valid.flatMap((r) => {
      const p = peByRef.get(r)!;
      return [p.claim, p.quote, p.context, p.facts];
    });
    const ung = ungroundedNumbers(text, sources);
    if (ung.length) {
      problems.push(`states figures the cited evidence does not show (${ung.join(", ")})`);
      stats.numberFails++;
      cats.add("grounding");
    }
    // A line describes the work in the work's own terms; borrowing the requirement's words makes it overstate.
    const echo = requirementEcho(text, reqTexts, sources);
    if (echo.length >= ECHO_LIMIT) {
      problems.push(
        `describes the work in the requirement's words, which the cited evidence never uses: ${echo.map((w) => `("${w}")`).join(", ")}. Say what the cited work actually is, with its own nouns and numbers`,
      );
      stats.echoFails++;
      cats.add("grounding");
    }
    if (text.trim().length < 20) problems.push("too short");
    else if (opts.sentence && isFragment(text)) {
      problems.push("is not a full sentence: say what the candidate did in this work, starting with a past-tense verb");
      cats.add("readability");
    }
    return { text: text.trim(), refs: valid, ids: valid.map((r) => idOfRef.get(r)!), problems, cats };
  };
  const supportCheck = async (lines: Array<{ index: number; line: Line }>): Promise<Map<number, string>> => {
    const bad = new Map<number, string>();
    let todo = lines.filter((l) => l.line.problems.length === 0 && l.line.refs.length);
    // The model sees the lines numbered from 1. With the headline numbered -1 it skipped some lines, and a line with
    // no answer passed unchecked. Lines it still skips are asked about once more, on their own.
    for (let attempt = 0; attempt < 2 && todo.length; attempt++) {
      try {
        const res = await deps.ai.json({
          purpose: "match:support",
          tier: "fast",
          system: SUPPORT_SYSTEM,
          prompt: supportPrompt(todo.map((l, k) => ({ index: k + 1, text: l.line.text, evidence: l.line.refs.map((r) => peByRef.get(r)!) }))),
          schema: SupportOut,
        });
        const unanswered: typeof todo = [];
        todo.forEach((l, k) => {
          const v = res.lines.find((x) => Math.round(x.index) === k + 1);
          if (!v) unanswered.push(l);
          else if (!v.supported) bad.set(l.index, v.problem || "the cited evidence does not support this line");
        });
        todo = unanswered;
      } catch (e) {
        // If the support check itself fails, keep lines that passed the deterministic checks.
        console.warn("[match] support check failed:", e instanceof Error ? e.message : e);
        return bad;
      }
    }
    if (todo.length) console.warn(`[match] support check gave no answer for ${todo.length} line(s) after asking twice`);
    return bad;
  };

  // First pass.
  const HEAD = -1;
  let headline: Line = check(out.headline, cited.map((e) => refOfId.get(e.id)!));
  headline.problems = headline.problems.filter((p) => !p.startsWith("cites"));
  const lines: Line[] = out.why.slice(0, 4).map((w) => check(w.text, w.evidence, { sentence: true }));
  stats.proposed = lines.length;
  const sup1 = await supportCheck([{ index: HEAD, line: headline }, ...lines.map((line, index) => ({ index, line }))]);
  for (const [i, p] of sup1) {
    stats.supportFails++;
    const l = i === HEAD ? headline : lines[i];
    l.problems.push(`not supported by the evidence: ${p}`);
    l.cats.add("support");
  }
  stats.passedFirst = lines.filter((l) => l.problems.length === 0).length;
  for (const l of lines) for (const c of l.cats) stats.first[c as keyof ExplainStats["first"]]++;

  // Requirement notes the founder will see on this card: lint them now, regenerate with the lines.
  type Note = { reqIndex: number; text: string; problems: string[]; terms: string[] };
  const noteIssues = (t: string) => (t.trim() ? lintFounderText(t, s.identity, { style: false }) : [{ kind: "readability" as const, term: "(empty)" }]);
  const notes: Note[] = reqs.map((q, k) => {
    const res = results.find((x) => x.requirementId === q.id);
    const text = (res?.note ?? "").trim();
    const iss = noteIssues(text);
    return { reqIndex: k, text, problems: iss.length ? [describeIssues(iss)] : [], terms: offendingTerms(iss) };
  });
  const NOTE_BASE = 100;

  // Up to two regenerations. Each lists the exact sentence and the exact words that failed.
  const fixedIdx = new Set<number>();
  for (let round = 0; round < MAX_FIX_ROUNDS; round++) {
    const failing = [
      ...(headline.problems.length ? [{ index: "headline" as const, text: headline.text, problems: headline.problems.join("; "), words: wordsOf(headline.problems) }] : []),
      ...lines.flatMap((l, index) => (l.problems.length ? [{ index, text: l.text, problems: l.problems.join("; "), words: wordsOf(l.problems) }] : [])),
      ...notes.flatMap((n) => (n.problems.length ? [{ index: NOTE_BASE + n.reqIndex, text: n.text, problems: n.problems.join("; "), words: n.terms, note: reqs[n.reqIndex].text }] : [])),
    ];
    if (!failing.length) break;
    let fix: z.infer<typeof FixOut>;
    try {
      fix = await deps.ai.json({ purpose: "match:explain-fix", tier: "smart", system: EXPLAIN_SYSTEM, prompt: explainFixPrompt(base, failing), schema: FixOut });
    } catch (e) {
      console.warn("[match] explain fix failed:", e instanceof Error ? e.message : e);
      break;
    }
    const replaced: Array<{ index: number; line: Line }> = [];
    for (const rpl of fix.replacements) {
      const idx = Math.round(Number(rpl.index));
      if (idx === HEAD && headline.problems.length) {
        const h = check(rpl.text, cited.map((e) => refOfId.get(e.id)!));
        h.problems = h.problems.filter((p) => !p.startsWith("cites"));
        replaced.push({ index: HEAD, line: h });
      } else if (idx >= 0 && idx < lines.length && lines[idx].problems.length) {
        replaced.push({ index: idx, line: check(rpl.text, rpl.evidence, { sentence: true }) });
      } else if (idx >= NOTE_BASE && idx - NOTE_BASE < notes.length && notes[idx - NOTE_BASE].problems.length) {
        const n = notes[idx - NOTE_BASE];
        const t = rpl.text.trim();
        const iss = noteIssues(t);
        notes[idx - NOTE_BASE] = { ...n, text: t, problems: iss.length ? [describeIssues(iss)] : [], terms: offendingTerms(iss) };
      }
    }
    const sup = await supportCheck(replaced);
    for (const r of replaced) {
      const p = sup.get(r.index);
      if (p) {
        stats.supportFails++;
        r.line.problems.push(`not supported by the evidence: ${p}`);
      }
      if (r.index === HEAD) headline = r.line.problems.length ? { ...r.line } : r.line;
      else {
        if (!r.line.problems.length) fixedIdx.add(r.index);
        // Keep the newest attempt so the next round names its exact problems.
        lines[r.index] = r.line;
      }
    }
  }
  stats.fixed = [...fixedIdx].filter((i) => lines[i].problems.length === 0).length;
  const finalNotes: Record<string, string> = {};
  for (const n of notes) {
    const q = reqs[n.reqIndex];
    const lvl = results.find((x) => x.requirementId === q.id)?.level ?? 0;
    finalNotes[q.id] = verbFirst(stripEvidenceMarkers(n.problems.length ? fallbackNote(q, lvl) : n.text));
  }
  const kept = lines.filter((l) => l.problems.length === 0);
  for (const l of lines) if (l.problems.length) stats.droppedLines.push({ text: l.text, problems: l.problems.join("; ") });
  stats.dropped = lines.length - kept.length;
  // Drop duplicate lines and restatements of an earlier line on the same evidence.
  const keptSet = new Set(dropRestatements(kept.map((l, i) => ({ text: l.text, evidenceIds: l.ids, i }))).map((x) => x.i));
  const uniqLines = kept.filter((_, i) => keptSet.has(i));

  let headText: string;
  if (headline.problems.length || !headline.text) {
    stats.headlineFallback = true;
    // The headline written for this role never held up. The student's own profile headline says more than a count
    // does. It was checked when the profile was built, and it is checked again here before a founder reads it.
    const own = s.profileHeadline?.trim() ?? "";
    const strong = results.filter((r) => r.level >= 2).length;
    headText = own.startsWith(`${prefix}. `) && lintFounderText(own, s.identity).length === 0 ? own : `${prefix}. Shows ${strong} of ${reqs.length} requirements in work Patron read.`;
  } else {
    const h = headline.text.replace(/^[\s"']+|[\s"'.]+$/g, "");
    headText = `${prefix}. ${h.charAt(0).toUpperCase()}${h.slice(1)}.`;
  }

  // Gaps: lint each, drop failures, fall back to deterministic gaps from the requirement text.
  let gaps = out.gaps.map((g) => stripEvidenceMarkers(g.trim())).filter((g) => g && lintFounderText(g, s.identity).length === 0).slice(0, 3);
  if (!gaps.length) gaps = defaultGaps(reqs, results);

  // Evidence previews for what the surviving lines cite.
  const aboutByRef = new Map(out.about.map((a) => [a.ref.trim(), a.phrase.trim()]));
  const previews: Record<string, StoredPreview> = {};
  for (const l of uniqLines) {
    for (const eid of l.ids) {
      if (previews[eid]) continue;
      const e = evById.get(eid)!;
      const a = s.artifacts[e.artifactId];
      let about = aboutByRef.get(refOfId.get(eid)!) ?? null;
      if (about && (lintFounderText(about, s.identity).length || about.split(/\s+/).length > 10)) about = null;
      let description = describeEvidence(e.kind, e.trust, a, about);
      if (lintFounderText(description, s.identity, { style: false }).length) description = describeEvidence(e.kind, e.trust, a, null);
      previews[eid] = { kind: e.kind, trust: e.trust, description, sourceType: sourceTypeFor(e.trust, a) };
    }
  }

  // Belt and braces: no evidence marker is ever saved, whatever the checks above let through.
  return { headline: stripEvidenceMarkers(headText), why: uniqLines.map((l) => ({ text: stripEvidenceMarkers(l.text), evidenceIds: l.ids })), gaps, previews, notes: finalNotes, stats };
}
