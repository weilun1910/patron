/**
 * The walkthrough's search, worked out with Patron's own scorer (src/match/score.ts). Step 4 lets a visitor change
 * how much each requirement matters and which ones are must haves. Steps 5 to 7 read what `runSample` returns for
 * those requirements, so the page never shows a shortlist the product wouldn't send.
 *
 * Nothing here is invented beyond the sample itself: the levels are fixed in sample.ts, and who clears the bar, the
 * order they come in and what stopped everyone are the real functions run on them.
 */
import type { Requirement, RequirementResult, RunEvent } from "@/core/types";
import { scoreJudgement, rankAndSelect, shortfall, type Shortfall, type Verdict } from "@/match/score";
import { CANDIDATES, OTHERS, REQUIREMENTS } from "./sample";

/** What a visitor changed in step 4, by requirement id. */
export type Edits = Record<string, Partial<Pick<Requirement, "kind" | "weight">>>;

/** The founder asks for up to three, as Patron does in the sample. */
export const SHORTLIST_SIZE = 3;

export function applyEdits(edits: Edits): Requirement[] {
  return REQUIREMENTS.map((r) => ({ ...r, ...edits[r.id] }));
}

/** True when the requirements differ from the post as Patron wrote it. */
export function isEdited(requirements: Requirement[]): boolean {
  return requirements.some((r, i) => r.kind !== REQUIREMENTS[i].kind || r.weight !== REQUIREMENTS[i].weight);
}

/** Everyone read closely, in the order Patron read them. Aliases follow that order, as they do in a real search. */
export const READ = [...CANDIDATES.map((c) => ({ alias: c.alias, levels: c.levels })), ...OTHERS];

export interface Judged {
  alias: string;
  workFit: number;
  qualified: boolean;
  /** Must haves this person came out below Solid on. */
  missingMusts: string[];
  verdict: Verdict;
}

export interface SampleSearch {
  requirements: Requirement[];
  /** In the order Patron read them. */
  judged: Judged[];
  /** Who goes to the founder, closest match first. */
  shortlist: string[];
  /** Why the list came out short, or null when it is full. */
  shortfall: Shortfall | null;
}

const results = (levels: (typeof READ)[number]["levels"]): RequirementResult[] => levels.map((l) => ({ requirementId: l.requirementId, level: l.level, evidenceIds: [], note: "" }));

export function runSample(requirements: Requirement[], options: {
  aliases?: readonly string[];
  requiredIds?: readonly string[];
} = {}): SampleSearch {
  const pool = options.aliases ? READ.filter((c) => options.aliases!.includes(c.alias)) : READ;
  const scored = pool.map((c) => {
    const evidence = results(c.levels);
    const q = scoreJudgement(evidence, requirements, null, options.requiredIds);
    // No sample student stated a kind of role or a note, so mutual fit is unknown and every score uses the neutral value.
    return { key: c.alias, alias: c.alias, workFit: q.workFit, mutualFit: null, score: q.score, qualified: q.qualified, missingMusts: q.missingMusts, strong: q.strong, results: evidence };
  });
  const ranked = rankAndSelect(scored, SHORTLIST_SIZE);
  const verdict = new Map(ranked.map((r) => [r.alias, r.verdict]));
  const shortlist = ranked.filter((r) => r.verdict === "shortlisted").map((r) => r.alias);
  return {
    requirements,
    judged: scored.map((s) => ({ alias: s.alias, workFit: s.workFit, qualified: s.qualified, missingMusts: s.missingMusts, verdict: verdict.get(s.alias)! })),
    shortlist,
    shortfall: shortfall(requirements, scored, shortlist.length, SHORTLIST_SIZE),
  };
}

/** The search with Patron's post as written. */
export const ORIGINAL = runSample(REQUIREMENTS);

/**
 * The pool is the number of published students on the career office demo (../demo/ocs-counts.ts).
 *
 * The same events a real search sends, in order, with how long to hold before each one. The number of events and
 * the holds are the same for every result, so a change in step 4 updates the picture in place instead of starting
 * the search over: a slot for writing up someone who isn't sent stays in the list as a pause the funnel ignores.
 */
export function searchEvents(result: SampleSearch): RunEvent[] {
  const out: Array<{ type: string; data: Record<string, unknown> }> = [
    { type: "run.started", data: { pool: 26 } },
    { type: "filter.applied", data: { eligible: 14, filteredBy: { not_open_to_type: 6, stage_preference: 3, domain_preference: 2, at_intro_cap: 1 } } },
    { type: "retrieval.done", data: { kept: READ.length } },
  ];
  for (const j of result.judged) {
    out.push({ type: "candidate.judging", data: { alias: j.alias } });
    out.push({ type: "candidate.judged", data: { alias: j.alias, workFit: j.workFit } });
  }
  for (let i = 0; i < SHORTLIST_SIZE; i++) out.push(i < result.shortlist.length ? { type: "explain.writing", data: { alias: result.shortlist[i] } } : { type: "sample.pause", data: {} });
  out.push({ type: "shortlist.ready", data: { shortlisted: result.shortlist.length } });
  out.push({ type: "run.finished", data: { shortlisted: result.shortlist.length } });
  return out.map((e, i) => ({ runId: "sample-search", seq: i + 1, at: "2026-11-30T15:00:00.000Z", type: e.type, data: e.data }));
}

/** How long to hold before each event of `searchEvents`. The first person read gets longer, so the judging can be followed. */
export const SEARCH_WAITS: readonly number[] = [500, 1100, 1100, ...READ.flatMap((_, i) => (i === 0 ? [900, 2300] : [300, 360])), ...Array.from({ length: SHORTLIST_SIZE }, () => 520), 520, 400];
