/**
 * Step 2 of matching: embedding retrieval over evidence.
 * The same skill in different words lands close in embedding space, which is the product's central claim:
 * a keyword filter would miss "wrote the nightly ETL jobs" for "has built data pipelines".
 */
import { cosine } from "./vector";

export const PER_REQUIREMENT = 4;

const envInt = (k: string, d: number) => {
  const v = Number(process.env[k]);
  return Number.isFinite(v) && v > 0 ? Math.round(v) : d;
};
/**
 * How many students get a judge call (one call each). The design values with billing on are 16 / 12 / 3 / 18:
 * judge everyone up to 16, else the top 12 by coarse score plus the best 3 per must-have. On the free tier every
 * call counts, so the defaults judge at most 5: everyone up to 5, else the top 4 by coarse score, then the best
 * student per must-have, then the next by coarse score until 5. Override with PATRON_JUDGE_ALL_THRESHOLD,
 * PATRON_JUDGE_KEEP_TOP, PATRON_JUDGE_BEST_PER_MUST and PATRON_JUDGE_MAX.
 */
export const JUDGE_ALL_THRESHOLD = envInt("PATRON_JUDGE_ALL_THRESHOLD", 5);
export const KEEP_TOP = envInt("PATRON_JUDGE_KEEP_TOP", 4);
export const BEST_PER_MUST = envInt("PATRON_JUDGE_BEST_PER_MUST", 1);
export const MAX_JUDGED = envInt("PATRON_JUDGE_MAX", 5);
/**
 * The most evidence rows one judge call reads. The closest four per requirement go in first; the rest of the
 * candidate's work fills what is left, so a result that sits in another row about the same work still gets read.
 */
export const JUDGE_MAX_EVIDENCE = envInt("PATRON_JUDGE_MAX_EVIDENCE", 30);
/**
 * Past that limit, the rest of the profile still reaches the judge as one line per row (the claim without its quote),
 * up to this many lines. A profile with 200 rows is otherwise judged on the 30 that sit closest by wording, and
 * wording misses plain rows: "Fixed a data sync issue where updated prices failed to reach the billing system" ranked
 * 65th of 205 for "has diagnosed and fixed bugs by analyzing logs".
 */
export const JUDGE_MAX_BRIEF = envInt("PATRON_JUDGE_MAX_BRIEF", 300);
/**
 * The most second looks one search makes, one smart call each. A near miss is someone left off over one or two
 * requirements at level 1 (`nearMiss` in score.ts), and the closest to qualifying go first. Unlike the limits above,
 * PATRON_SECOND_LOOK_MAX=0 is allowed and turns the step off.
 */
export const SECOND_LOOK_MAX = (() => {
  const raw = process.env.PATRON_SECOND_LOOK_MAX;
  const v = Number(raw);
  return raw != null && raw.trim() !== "" && Number.isFinite(v) && v >= 0 ? Math.round(v) : 6;
})();

export interface RetrievalRequirement {
  id: string;
  kind: "must" | "nice";
  weight: number;
  embedding: number[];
}

export interface RetrievalEvidence {
  id: string;
  claimKey: string | null;
  embedding: number[] | null;
}

export interface RetrievalStudent {
  key: string; // server-side student id
  evidence: RetrievalEvidence[];
}

export interface Hit {
  evidenceId: string;
  similarity: number;
}

export interface StudentRetrieval {
  key: string;
  perRequirement: Record<string, Hit[]>; // top PER_REQUIREMENT, one per claimKey
  best: Record<string, number>; // best similarity per requirement
  coarse: number; // sum of weight * best similarity
}

/** Top-k evidence for one requirement, deduplicated by claimKey (the same accomplishment seen twice counts once). */
export function topEvidenceFor(reqEmbedding: number[], evidence: RetrievalEvidence[], k = PER_REQUIREMENT): Hit[] {
  const scored = evidence
    .filter((e) => e.embedding && e.embedding.length)
    .map((e, i) => ({ e, s: cosine(reqEmbedding, e.embedding), i }))
    .sort((a, b) => b.s - a.s || a.i - b.i);
  const seen = new Set<string>();
  const out: Hit[] = [];
  for (const { e, s } of scored) {
    const key = e.claimKey ?? `id:${e.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ evidenceId: e.id, similarity: s });
    if (out.length >= k) break;
  }
  return out;
}

export function retrieveStudent(reqs: RetrievalRequirement[], s: RetrievalStudent, k = PER_REQUIREMENT): StudentRetrieval {
  const perRequirement: Record<string, Hit[]> = {};
  const best: Record<string, number> = {};
  let coarse = 0;
  for (const r of reqs) {
    const hits = topEvidenceFor(r.embedding, s.evidence, k);
    perRequirement[r.id] = hits;
    best[r.id] = hits.length ? Math.max(0, hits[0].similarity) : 0;
    coarse += r.weight * best[r.id];
  }
  return { key: s.key, perRequirement, best, coarse };
}

/**
 * Picks who the judge reads. 16 or fewer eligible: everyone. Otherwise the top 12 by coarse score
 * plus the best three students for each must-have, so a specialist strong on one must-have is never cut by the sum.
 */
export function selectForJudging(
  reqs: RetrievalRequirement[],
  all: StudentRetrieval[],
  opts: { judgeAllThreshold?: number; keepTop?: number; bestPerMust?: number; maxJudged?: number } = {},
): StudentRetrieval[] {
  const judgeAll = opts.judgeAllThreshold ?? JUDGE_ALL_THRESHOLD;
  const keepTop = opts.keepTop ?? KEEP_TOP;
  const bestPerMust = opts.bestPerMust ?? BEST_PER_MUST;
  const fixedCap = opts.maxJudged ?? (opts.keepTop !== undefined ? null : MAX_JUDGED);
  const maxJudged = fixedCap == null ? Infinity : Math.max(keepTop, fixedCap);
  const ranked = [...all].sort((a, b) => b.coarse - a.coarse || (a.key < b.key ? -1 : 1));
  if (ranked.length <= judgeAll) return ranked;
  const keep = new Set(ranked.slice(0, keepTop).map((r) => r.key));
  // Specialists: the best few per must-have, so one strong requirement is never hidden by a low total.
  // Round-robin over must-haves until the cap, so every must-have gets its best student first.
  const musts = reqs.filter((q) => q.kind === "must");
  const lists = musts.map((r) => [...all].sort((a, b) => (b.best[r.id] ?? 0) - (a.best[r.id] ?? 0) || (a.key < b.key ? -1 : 1)).slice(0, bestPerMust));
  for (let depth = 0; depth < bestPerMust; depth++) {
    for (const l of lists) {
      if (keep.size >= maxJudged) break;
      if (l[depth]) keep.add(l[depth].key);
    }
  }
  // With a fixed cap, use every slot: fill with the next by coarse score.
  if (Number.isFinite(maxJudged)) for (const r of ranked) if (keep.size < maxJudged) keep.add(r.key);
  return ranked.filter((r) => keep.has(r.key));
}

/** Lexical baseline used only by the eval report: how a keyword filter would rank the same pool. */
export function keywordOverlap(requirementText: string, evidenceText: string): number {
  const stop = new Set(["has", "have", "a", "an", "the", "and", "or", "of", "to", "in", "on", "for", "with", "that", "real", "people", "something", "work", "built", "used", "made"]);
  const toks = (s: string) =>
    new Set(
      s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((t) => t.length > 2 && !stop.has(t)),
    );
  const a = toks(requirementText);
  const b = toks(evidenceText);
  let n = 0;
  for (const t of a) if (b.has(t)) n++;
  return a.size ? n / a.size : 0;
}
