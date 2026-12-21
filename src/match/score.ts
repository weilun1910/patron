/**
 * Step 4: score and the bar. Pure functions, exactly as specified in docs/architecture.md:
 *   workFit   = 100 * sum(weight * level/3) / sum(weight)
 *   qualified = workFit >= 60 AND every must-have at level >= 2   (preferences never decide qualification)
 *   mutualFit = 0..100 from role kind + preference-note similarity + activity overlap, null when none was stated
 *   score     = workFit * (0.85 + 0.15 * (mutualFit ?? 70) / 100), used only to order qualified candidates
 */
import type { Activity, Requirement, RequirementResult, StudentPreferences } from "../core/types";
import { activityOverlap } from "../core/activities";
import { normName } from "./eligibility";
import { ramp } from "./vector";

export const BAR = 60;
export const MUST_MIN_LEVEL = 2;
export const NEUTRAL_MUTUAL = 70;

/**
 * Cosine calibration for the embedding model, used in mutual fit: the similarity between the role and the kinds of
 * role a student wants (or their note) counts as 0 at `lo` or below, 1 at `hi` or above, and linearly in between.
 */
export const SIM_CALIBRATION = { lo: 0.5, hi: 0.78 };

export const round1 = (x: number) => Math.round(x * 10) / 10;

export function workFit(results: RequirementResult[], reqs: Requirement[]): number {
  const byId = new Map(results.map((r) => [r.requirementId, r.level as number]));
  let num = 0;
  let den = 0;
  for (const q of reqs) {
    const w = q.weight > 0 ? q.weight : 1;
    num += w * ((byId.get(q.id) ?? 0) / 3);
    den += w;
  }
  return den ? round1((100 * num) / den) : 0;
}

export function qualification(results: RequirementResult[], reqs: Requirement[]): {
  workFit: number;
  qualified: boolean;
  missingMusts: string[]; // must-have ids below level 2
} {
  const wf = workFit(results, reqs);
  const byId = new Map(results.map((r) => [r.requirementId, r.level as number]));
  const missingMusts = reqs.filter((q) => q.kind === "must" && (byId.get(q.id) ?? 0) < MUST_MIN_LEVEL).map((q) => q.id);
  return { workFit: wf, qualified: wf >= BAR && missingMusts.length === 0, missingMusts };
}

export interface MutualInput {
  prefs: Pick<StudentPreferences, "roleKinds" | "note"> & Pick<Partial<StudentPreferences>, "activities">;
  roleTitle: string;
  /** The kinds of work the founder confirmed for the role. Counts only when both sides picked some. */
  roleActivities?: Activity[];
  /** Best cosine between any stated role kind and the role (title + summary). null when not computed. */
  kindSimilarity: number | null;
  /** Cosine between the preference note and the role summary. null when not computed. */
  noteSimilarity: number | null;
}

export function statedSoftPreferences(prefs: Pick<StudentPreferences, "roleKinds" | "note">): boolean {
  return (prefs.roleKinds ?? []).some((k) => k.trim()) || (prefs.note ?? "").trim().length > 0;
}

/** 0..100, or null when the student stated no role kinds and no note. */
export function mutualFit(m: MutualInput): number | null {
  const parts: number[] = [];
  const kinds = (m.prefs.roleKinds ?? []).map((k) => k.trim()).filter(Boolean);
  if (kinds.length) {
    const title = normName(m.roleTitle);
    const direct = kinds.some((k) => {
      const nk = normName(k);
      return nk.length > 0 && (" " + title + " ").includes(" " + nk + " ");
    });
    parts.push(direct ? 1 : ramp(m.kindSimilarity ?? 0, SIM_CALIBRATION.lo, SIM_CALIBRATION.hi));
  }
  if ((m.prefs.note ?? "").trim()) {
    parts.push(ramp(m.noteSimilarity ?? 0, SIM_CALIBRATION.lo, SIM_CALIBRATION.hi));
  }
  const overlap = activityOverlap(m.prefs.activities, m.roleActivities).share;
  if (overlap !== null) parts.push(overlap);
  if (!parts.length) return null;
  return Math.round((100 * parts.reduce((a, b) => a + b, 0)) / parts.length);
}

export function orderingScore(wf: number, mf: number | null): number {
  return round1(wf * (0.85 + (0.15 * (mf ?? NEUTRAL_MUTUAL)) / 100));
}

/** Score the same judged evidence for a live search or a recorded sample search. */
export function scoreJudgement(
  results: RequirementResult[],
  requirements: Requirement[],
  mutual: number | null,
  requiredIds: readonly string[] = [],
) {
  const q = qualification(results, requirements);
  const levels = new Map(results.map((r) => [r.requirementId, r.level as number]));
  const active = new Set(requirements.map((r) => r.id));
  const missingRequired = requiredIds.filter((id) => !active.has(id) || (levels.get(id) ?? 0) < 1);
  return {
    ...q,
    qualified: q.qualified && missingRequired.length === 0,
    score: orderingScore(q.workFit, mutual),
    strong: results.filter((r) => active.has(r.requirementId) && r.level === 3).length,
    missingRequired,
  };
}

export interface Scored {
  key: string;
  workFit: number;
  mutualFit: number | null;
  score: number;
  qualified: boolean;
  /** Tiebreak: count of requirements at level 3. */
  strong: number;
}

export type Verdict = "shortlisted" | "qualified_not_selected" | "below_bar";

/**
 * Ranks judged candidates and assigns verdicts. Never pads: only qualified candidates can be shortlisted,
 * and at most `size` of them.
 */
export function rankAndSelect<T extends Scored>(cands: T[], size: number): Array<T & { rank: number; verdict: Verdict }> {
  const n = Math.max(0, Math.min(3, Math.floor(size)));
  const q = cands.filter((c) => c.qualified).sort((a, b) => b.score - a.score || b.workFit - a.workFit || b.strong - a.strong || (a.key < b.key ? -1 : 1));
  const rest = cands.filter((c) => !c.qualified).sort((a, b) => b.workFit - a.workFit || b.strong - a.strong || (a.key < b.key ? -1 : 1));
  const out: Array<T & { rank: number; verdict: Verdict }> = [];
  q.forEach((c, i) => out.push({ ...c, rank: out.length + 1, verdict: i < n ? "shortlisted" : "qualified_not_selected" }));
  rest.forEach((c) => out.push({ ...c, rank: out.length + 1, verdict: "below_bar" }));
  return out;
}

/**
 * A candidate left off over one or two requirements the judge put at level 1. `lift` is the set of requirements that,
 * raised from 1 to 2, would make them qualify, and it is chosen the same way every time:
 * - every missing must-have goes in first (one at level 0 means no near miss, and more than two means no near miss);
 * - if work fit would still be under the bar, level-1 requirements are added by descending weight (ties in
 *   requirement order) until it clears or the set has two.
 * If no set of at most two does it, or they already qualify, the answer is null.
 */
export interface NearMiss {
  lift: string[];
  /** Work fit as judged. */
  workFit: number;
  /** Work fit if every requirement in `lift` were at level 2. */
  liftedWorkFit: number;
}

export const NEAR_MISS_MAX_LIFT = 2;

export function nearMiss(results: RequirementResult[], reqs: Requirement[]): NearMiss | null {
  const q = qualification(results, reqs);
  if (q.qualified) return null;
  const levelOf = (id: string) => (results.find((r) => r.requirementId === id)?.level ?? 0) as number;
  if (q.missingMusts.some((id) => levelOf(id) !== 1)) return null;
  const lift = [...q.missingMusts];
  if (lift.length > NEAR_MISS_MAX_LIFT) return null;
  const lifted = () => reqs.map((r) => ({ requirementId: r.id, level: (lift.includes(r.id) ? 2 : levelOf(r.id)) as RequirementResult["level"], evidenceIds: [], note: "" }));
  let wf = workFit(lifted(), reqs);
  const weight = (r: Requirement) => (r.weight > 0 ? r.weight : 1);
  const extra = reqs
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => !lift.includes(r.id) && levelOf(r.id) === 1)
    .sort((a, b) => weight(b.r) - weight(a.r) || a.i - b.i);
  for (const { r } of extra) {
    if (wf >= BAR || lift.length >= NEAR_MISS_MAX_LIFT) break;
    lift.push(r.id);
    wf = workFit(lifted(), reqs);
  }
  if (wf < BAR || !lift.length) return null;
  return { lift, workFit: q.workFit, liftedWorkFit: wf };
}

/**
 * The near misses worth a second look, nearest to qualifying first: fewer requirements to lift, then higher work fit
 * as judged, then key. At most `max`.
 */
export function pickNearMisses<T extends { key: string; results: RequirementResult[] }>(cands: T[], reqs: Requirement[], max: number): Array<{ c: T; miss: NearMiss }> {
  const n = Math.max(0, Math.floor(max));
  return cands
    .map((c) => ({ c, miss: nearMiss(c.results, reqs) }))
    .filter((x): x is { c: T; miss: NearMiss } => x.miss !== null)
    .sort((a, b) => a.miss.lift.length - b.miss.lift.length || b.miss.workFit - a.miss.workFit || (a.c.key < b.c.key ? -1 : a.c.key > b.c.key ? 1 : 0))
    .slice(0, n);
}

/**
 * Why a shortlist came out short, as data the UI can phrase. null when the shortlist is full.
 * - blocker: the must-have that the most people read closely fell below MUST_MIN_LEVEL on (ties go to the higher
 *   weight, then requirement order). null when nobody missed a must-have, i.e. the bar alone stopped them.
 * - cleared: how many of those read closely were qualified (every must-have met and work fit at the bar).
 * - read: how many were read closely (judged).
 */
export interface Shortfall {
  blocker: { requirementId: string; missed: number; of: number } | null;
  cleared: number;
  read: number;
}

export function shortfall(
  reqs: Requirement[],
  judged: Array<{ results: RequirementResult[]; qualified: boolean }>,
  shortlisted: number,
  size: number,
): Shortfall | null {
  if (shortlisted >= size) return null;
  const read = judged.length;
  let blocker: Shortfall["blocker"] = null;
  let blockerWeight = -Infinity;
  for (const q of reqs) {
    if (q.kind !== "must") continue;
    const missed = judged.filter((j) => (j.results.find((r) => r.requirementId === q.id)?.level ?? 0) < MUST_MIN_LEVEL).length;
    if (missed === 0) continue;
    if (!blocker || missed > blocker.missed || (missed === blocker.missed && q.weight > blockerWeight)) {
      blocker = { requirementId: q.id, missed, of: read };
      blockerWeight = q.weight;
    }
  }
  return { blocker, cleared: judged.filter((j) => j.qualified).length, read };
}

/**
 * The plain-text version, kept for logs and failed runs: which requirement nobody could show.
 * The product shows fit as words, never numbers, so this never prints a work fit or the bar.
 */
export function shortfallNote(
  reqs: Requirement[],
  judged: Array<{ workFit: number; results: RequirementResult[]; qualified: boolean }>,
  shortlisted: number,
  size: number,
  eligible: number,
): string | null {
  if (shortlisted >= size) return null;
  if (eligible === 0) {
    return "No published student is eligible for this role right now: every student in the pool was excluded by their own preferences or Patron’s rules.";
  }
  if (judged.length === 0) return "Nobody was read closely for this role.";
  const bestLevel = new Map<string, number>();
  for (const q of reqs) bestLevel.set(q.id, 0);
  for (const j of judged) for (const r of j.results) bestLevel.set(r.requirementId, Math.max(bestLevel.get(r.requirementId) ?? 0, r.level));
  const nobody = reqs.filter((q) => q.kind === "must" && (bestLevel.get(q.id) ?? 0) < MUST_MIN_LEVEL);
  const mostMissed = reqs
    .filter((q) => q.kind === "must")
    .map((q) => ({ q, n: judged.filter((j) => (j.results.find((r) => r.requirementId === q.id)?.level ?? 0) < MUST_MIN_LEVEL).length }))
    .sort((a, b) => b.n - a.n)[0];
  const parts: string[] = [];
  const read = `${judged.length} ${judged.length === 1 ? "student" : "students"}`;
  if (shortlisted === 0) parts.push(`Patron read ${read} closely and none cleared the bar.`);
  else parts.push(`Only ${shortlisted} of the ${read} Patron read closely cleared the bar, so this shortlist is shorter than ${size}.`);
  if (nobody.length) {
    const t = nobody.map((q) => `"${lowerFirst(q.text)}"`).join(" or ");
    parts.push(`Nobody could show ${t} in work Patron could read.`);
  } else if (mostMissed && mostMissed.n > 0) {
    parts.push(`The most common gap was "${lowerFirst(mostMissed.q.text)}" (${mostMissed.n} of ${judged.length} could not show it).`);
  }
  return parts.join(" ");
}

function lowerFirst(s: string): string {
  const t = s.trim().replace(/\.$/, "");
  return t.charAt(0).toLowerCase() + t.slice(1);
}
