import { describe, expect, it } from "vitest";
import { applyEligibility, domainMatches, eligibility, isBlocked, type EligibilityStudent } from "../../src/match/eligibility";
import { cosine, ramp, topK } from "../../src/match/vector";
import { keywordOverlap, retrieveStudent, selectForJudging, topEvidenceFor, type RetrievalRequirement } from "../../src/match/retrieval";
import { enforceLevels, evidenceCeiling, hasConcreteResult, type LevelEvidence, professionField } from "../../src/match/levels";
import { mutualFit, orderingScore, qualification, rankAndSelect, shortfall, shortfallNote, workFit } from "../../src/match/score";
import { assertApproved, assertCanApprove, furthest, IntroCapError, introMessage, NotApprovedError } from "../../src/intros/rules";
import { validateMatchEvent } from "../../src/match/events";
import type { Requirement, RequirementResult, StudentPreferences } from "../../src/core/types";

const prefs = (p: Partial<StudentPreferences> = {}): StudentPreferences => ({
  openTo: ["internship", "full_time"],
  roleKinds: [],
  stages: [],
  domains: [],
  blockedCompanies: [],
  note: "",
  ...p,
});

const student = (p: Partial<EligibilityStudent> = {}): EligibilityStudent => ({
  published: true,
  preferences: prefs(),
  activeIntros: 0,
  declinedStartupIds: [],
  founderPassedOnRole: false,
  introducedForRole: false,
  visibleEvidence: 5,
  ...p,
});

const startup = { id: "su_1", name: "Ledgerline Inc.", domain: "ledgerline.com", website: "https://www.ledgerline.com", stage: "seed" as const, industry: "Fintech", oneLiner: "AI bookkeeping for small businesses" };

describe("eligibility (two-way rules)", () => {
  it("lets an open, published student through", () => {
    expect(eligibility(student(), { type: "full_time" }, startup)).toEqual({ ok: true });
  });
  it("excludes for every rule with a named reason", () => {
    const role = { type: "internship" as const };
    expect(eligibility(student({ published: false }), role, startup)).toEqual({ ok: false, reason: "not_published" });
    expect(eligibility(student({ preferences: prefs({ openTo: ["full_time"] }) }), role, startup)).toEqual({ ok: false, reason: "not_open_to_type" });
    expect(eligibility(student({ preferences: prefs({ blockedCompanies: ["ledgerline.com"] }) }), role, startup)).toEqual({ ok: false, reason: "blocked_company" });
    expect(eligibility(student({ preferences: prefs({ blockedCompanies: ["Ledgerline"] }) }), role, startup)).toEqual({ ok: false, reason: "blocked_company" });
    expect(eligibility(student({ declinedStartupIds: ["su_1"] }), role, startup)).toEqual({ ok: false, reason: "declined_before" });
    expect(eligibility(student({ preferences: prefs({ stages: ["series_a"] }) }), role, startup)).toEqual({ ok: false, reason: "stage_preference" });
    expect(eligibility(student({ preferences: prefs({ domains: ["healthcare"] }) }), role, startup)).toEqual({ ok: false, reason: "domain_preference" });
    expect(eligibility(student({ activeIntros: 5 }), role, startup)).toEqual({ ok: false, reason: "at_intro_cap" });
    expect(eligibility(student({ founderPassedOnRole: true }), role, startup)).toEqual({ ok: false, reason: "founder_passed" });
    expect(eligibility(student({ introducedForRole: true }), role, startup)).toEqual({ ok: false, reason: "already_introduced" });
    expect(eligibility(student({ visibleEvidence: 0 }), role, startup)).toEqual({ ok: false, reason: "no_visible_work" });
  });
  it("runs the student's own exclusions before Patron's rules", () => {
    const r = eligibility(student({ activeIntros: 9, preferences: prefs({ blockedCompanies: ["Ledgerline"] }) }), { type: "full_time" }, startup);
    expect(r).toEqual({ ok: false, reason: "blocked_company" });
  });
  it("matches domain preferences through synonyms and word boundaries", () => {
    expect(domainMatches("fintech", startup)).toBe(true);
    expect(domainMatches("AI", startup)).toBe(true);
    expect(domainMatches("finance", { industry: "Payments", oneLiner: "Stablecoin rails" })).toBe(true);
    expect(domainMatches("AI", { industry: "Retail", oneLiner: "We maintain stores" })).toBe(false);
    expect(domainMatches("dev tools", { industry: "Developer tools", oneLiner: "CI for monorepos" })).toBe(true);
    expect(domainMatches("climate", { industry: "Fintech", oneLiner: "Banking APIs" })).toBe(false);
  });
  it("blocks by domain, subdomain or core name, not by substring", () => {
    expect(isBlocked(["https://app.ledgerline.com/x"], startup)).toBe(true);
    expect(isBlocked(["ledgerline ai"], startup)).toBe(true);
    expect(isBlocked(["Ledger"], startup)).toBe(false);
  });
  it("counts reasons", () => {
    const r = applyEligibility([student(), student({ published: false }), student({ activeIntros: 5 }), student({ activeIntros: 6 })], (s) => eligibility(s, { type: "full_time" }, startup));
    expect(r.eligible).toHaveLength(1);
    expect(r.filteredBy).toEqual({ not_published: 1, at_intro_cap: 2 });
  });
});

describe("cosine and retrieval", () => {
  it("cosine basics", () => {
    expect(cosine([1, 0], [1, 0])).toBeCloseTo(1);
    expect(cosine([1, 0], [0, 1])).toBeCloseTo(0);
    expect(cosine([1, 1], [-1, -1])).toBeCloseTo(-1);
    expect(cosine([], [1])).toBe(0);
    expect(cosine([0, 0], [1, 1])).toBe(0);
    expect(ramp(0.5, 0, 1)).toBe(0.5);
    expect(ramp(2, 0, 1)).toBe(1);
    expect(topK([3, 1, 2], (x) => x, 2).map((x) => x.item)).toEqual([3, 2]);
  });
  it("keeps the top four per requirement, one per claimKey", () => {
    const ev = [
      { id: "a", claimKey: "k1", embedding: [1, 0] },
      { id: "b", claimKey: "k1", embedding: [0.99, 0.01] }, // same accomplishment seen twice
      { id: "c", claimKey: null, embedding: [0.9, 0.1] },
      { id: "d", claimKey: "k2", embedding: [0.8, 0.2] },
      { id: "e", claimKey: "k3", embedding: [0.7, 0.3] },
      { id: "f", claimKey: "k4", embedding: [0, 1] },
    ];
    const hits = topEvidenceFor([1, 0], ev, 4);
    expect(hits.map((h) => h.evidenceId)).toEqual(["a", "c", "d", "e"]);
  });
  it("coarse score is sum of weight * best similarity", () => {
    const reqs: RetrievalRequirement[] = [
      { id: "r1", kind: "must", weight: 3, embedding: [1, 0] },
      { id: "r2", kind: "nice", weight: 1, embedding: [0, 1] },
    ];
    const r = retrieveStudent(reqs, { key: "s", evidence: [{ id: "a", claimKey: null, embedding: [1, 0] }] });
    expect(r.coarse).toBeCloseTo(3);
    expect(r.best.r2).toBe(0);
  });
  it("judge selection: design limits 16/12/3, free-tier cap of 5, specialists kept", () => {
    const reqs: RetrievalRequirement[] = [
      { id: "r1", kind: "must", weight: 3, embedding: [1, 0] },
      { id: "r2", kind: "must", weight: 1, embedding: [0, 1] },
    ];
    const mk = (n: number) =>
      Array.from({ length: n }, (_, i) => retrieveStudent(reqs, { key: `s${String(i).padStart(2, "0")}`, evidence: [{ id: `e${i}`, claimKey: null, embedding: [1 - i / 100, 0] }] }));
    const design = { judgeAllThreshold: 16, keepTop: 12, bestPerMust: 3 };
    expect(selectForJudging(reqs, mk(16), design)).toHaveLength(16);
    const pool = mk(20);
    // A specialist with weak coarse score but the best r2 evidence.
    const specialist = retrieveStudent(reqs, { key: "zz", evidence: [{ id: "x", claimKey: null, embedding: [0, 1] }] });
    const sel = selectForJudging(reqs, [...pool, specialist], design);
    expect(sel.map((s) => s.key)).toContain("zz");
    expect(sel.length).toBeLessThanOrEqual(12 + 3 + 3);
    expect(sel.length).toBeGreaterThan(12);
    // Free-tier defaults: everyone up to 5, else exactly 5: the top 4, the best per must-have, then by coarse score.
    expect(selectForJudging(reqs, mk(5))).toHaveLength(5);
    const small = selectForJudging(reqs, [...mk(12), specialist]);
    expect(small.map((s) => s.key)).toContain("zz");
    expect(small).toHaveLength(5);
    expect(selectForJudging(reqs, mk(12))).toHaveLength(5);
  });
  it("keyword baseline misses the same skill in different words", () => {
    expect(keywordOverlap("Has built data pipelines", "Wrote the nightly ETL jobs that load the warehouse")).toBe(0);
  });
});

const ev = (p: Partial<LevelEvidence> = {}): LevelEvidence => ({
  id: "e1",
  trust: "verified",
  status: "done",
  actor: "student",
  kind: "built",
  claim: "Built the sync API",
  quote: "I wrote the sync API",
  commitShare: null,
  ...p,
});

describe("level caps by trust, status and actor", () => {
  it("evidence ceilings", () => {
    expect(evidenceCeiling(ev({ trust: "self_reported" })).max).toBe(1);
    expect(evidenceCeiling(ev({ status: "planned" })).max).toBe(1);
    expect(evidenceCeiling(ev({ status: "unclear" })).max).toBe(1);
    expect(evidenceCeiling(ev({ actor: "unclear" })).max).toBe(1);
    expect(evidenceCeiling(ev({ actor: "team", commitShare: 0.08 })).max).toBe(1);
    expect(evidenceCeiling(ev({ actor: "team", commitShare: null })).max).toBe(1);
    expect(evidenceCeiling(ev({ actor: "team", commitShare: 0.6 })).max).toBe(2);
    expect(evidenceCeiling(ev()).max).toBe(2);
    expect(evidenceCeiling(ev({ kind: "shipped", claim: "Launched the app", quote: "1,200 people installed it" })).max).toBe(3);
    // A document can reach 3: hosting does not matter.
    expect(evidenceCeiling(ev({ trust: "document", kind: "measured_result", quote: "cut task time by 25%" })).max).toBe(3);
    // A small share of a team repo: the project's results are not clearly theirs.
    expect(evidenceCeiling(ev({ commitShare: 0.1, quote: "used by 5,000 people" })).max).toBe(2);
  });
  it("detects concrete results, and planned work never counts as one", () => {
    expect(hasConcreteResult({ kind: "built", claim: "x", quote: "used by 400 people", status: "done" })).toBe(true);
    expect(hasConcreteResult({ kind: "built", claim: "x", quote: "won first place at the hackathon", status: "done" })).toBe(true);
    expect(hasConcreteResult({ kind: "built", claim: "x", quote: "We plan to roll out to 400 clinics", status: "planned" })).toBe(false);
    expect(hasConcreteResult({ kind: "built", claim: "Built a scraper", quote: "a scraper in Python", status: "done" })).toBe(false);
  });
  it("enforces: unknown ids dropped, no evidence -> 0, self-reported caps at 1, level 3 needs a result", () => {
    const refs = new Map<string, LevelEvidence>([
      ["E1", ev({ id: "ev_self", trust: "self_reported", kind: "shipped", quote: "shipped to 10,000 users" })],
      ["E2", ev({ id: "ev_code" })],
      ["E3", ev({ id: "ev_plan", status: "planned", quote: "will launch to 400 clinics" })],
      ["E4", ev({ id: "ev_win", kind: "shipped", quote: "about 1,200 installs in the first month" })],
    ]);
    const { results, adjustments, droppedRefs } = enforceLevels(
      ["r1", "r2", "r3", "r4", "r5", "r6"],
      [
        { requirementId: "r1", level: 3, evidence: ["E1"], note: "" },
        { requirementId: "r2", level: 3, evidence: ["E2"], note: "" },
        { requirementId: "r3", level: 2, evidence: ["E9"], note: "" },
        { requirementId: "r4", level: 3, evidence: ["E3"], note: "" },
        { requirementId: "r5", level: 3, evidence: ["E4", "E1"], note: "" },
      ],
      refs,
    );
    const lv = Object.fromEntries(results.map((r) => [r.requirementId, r.level]));
    expect(lv).toEqual({ r1: 1, r2: 2, r3: 0, r4: 1, r5: 3, r6: 0 });
    expect(droppedRefs).toBe(1);
    expect(results.find((r) => r.requirementId === "r3")!.evidenceIds).toEqual([]);
    expect(results.find((r) => r.requirementId === "r5")!.evidenceIds[0]).toBe("ev_win");
    expect(adjustments.map((a) => a.requirementId).sort()).toEqual(["r1", "r2", "r3", "r4"]);
  });
  it("a requirement that names a profession needs work inside it: a business contract is not legal practice", () => {
    const texts = new Map([
      ["r1", "Has practiced law or performed legal work such as drafting, reviewing, or researching legal documents for clients"],
      ["r2", "Has built prompts, workflows, or automated tools for legal use cases and tested their effectiveness"],
      ["r3", "Has built automated tools that saved a team time"],
    ]);
    const refs = new Map([
      ["E1", ev({ id: "contract", kind: "led", claim: "Wrote the client contract and ran the project.", quote: "I brought the client in and wrote the contract myself" })],
      ["E2", ev({ id: "invoices", kind: "built", claim: "Built an invoice flagging service", quote: "a service that flags unusual invoices, tested on about 300K invoices" })],
      ["E3", ev({ id: "clinic", kind: "customer_work", claim: "Drafted tenancy letters at a law school legal clinic", quote: "At the legal clinic I drafted 40 tenancy letters for clients" })],
    ]);
    const run = (r1: string[], r2: string[]) =>
      Object.fromEntries(
        enforceLevels(["r1", "r2", "r3"], [
          { requirementId: "r1", level: 2, evidence: r1, note: "" },
          { requirementId: "r2", level: 2, evidence: r2, note: "" },
          { requirementId: "r3", level: 2, evidence: ["E2"], note: "" },
        ], refs, texts).results.map((r) => [r.requirementId, r.level]),
      );
    expect(run(["E1"], ["E2"])).toEqual({ r1: 1, r2: 1, r3: 2 });
    expect(run(["E3"], ["E2", "E3"])).toEqual({ r1: 2, r2: 2, r3: 2 });
    // A profession offered as one option is not a requirement for it.
    expect(professionField("Has explained complex technical or legal concepts in writing")).toBeNull();
    expect(professionField("Has run sales cycles in industries like law, accounting, or consulting")).toBeNull();
  });
  it("a teammate's work cannot reach level 2", () => {
    const refs = new Map([["E1", ev({ id: "t", actor: "team", commitShare: 0.05, kind: "shipped", quote: "Our team shipped to 3,000 users" })]]);
    const { results } = enforceLevels(["r1"], [{ requirementId: "r1", level: 3, evidence: ["E1"], note: "" }], refs);
    expect(results[0].level).toBe(1);
  });
});

const reqs: Requirement[] = [
  { id: "r1", text: "Has shipped a product people used", kind: "must", weight: 3, evidenceHint: "" },
  { id: "r2", text: "Has built a backend service", kind: "must", weight: 2, evidenceHint: "" },
  { id: "r3", text: "Has written about technical work", kind: "nice", weight: 1, evidenceHint: "" },
];
const res = (levels: number[]): RequirementResult[] => levels.map((l, i) => ({ requirementId: `r${i + 1}`, level: l as 0 | 1 | 2 | 3, evidenceIds: l ? ["e"] : [], note: "" }));

describe("score and the bar", () => {
  it("workFit formula", () => {
    expect(workFit(res([3, 3, 3]), reqs)).toBe(100);
    expect(workFit(res([0, 0, 0]), reqs)).toBe(0);
    // (3*3/3 + 2*2/3 + 1*0) / 6 = (3 + 1.333) / 6 = 72.2
    expect(workFit(res([3, 2, 0]), reqs)).toBe(72.2);
  });
  it("qualified = workFit >= 60 and every must at level >= 2", () => {
    expect(qualification(res([3, 2, 0]), reqs).qualified).toBe(true);
    // High work fit but a must at level 1: not qualified.
    const r = qualification(res([3, 1, 3]), reqs);
    expect(r.workFit).toBeGreaterThanOrEqual(60);
    expect(r.qualified).toBe(false);
    expect(r.missingMusts).toEqual(["r2"]);
    // Musts at 2 but work fit under 60: (3*2/3 + 2*2/3 + 0)/6 = 55.6
    expect(qualification(res([2, 2, 0]), reqs).qualified).toBe(false);
  });
  it("mutualFit is null when nothing soft was stated, and preferences never decide qualification", () => {
    expect(mutualFit({ prefs: { roleKinds: [], note: "" }, roleTitle: "Engineer", kindSimilarity: 0.9, noteSimilarity: 0.9 })).toBeNull();
    expect(mutualFit({ prefs: { roleKinds: ["product engineer"], note: "" }, roleTitle: "Product Engineer", kindSimilarity: 0, noteSimilarity: null })).toBe(100);
    expect(mutualFit({ prefs: { roleKinds: ["designer"], note: "x" }, roleTitle: "Backend Engineer", kindSimilarity: 0.2, noteSimilarity: 0.2 })).toBe(0);
    expect(orderingScore(80, null)).toBe(76.4); // 80 * (0.85 + 0.15*0.7)
    expect(orderingScore(80, 100)).toBe(80);
    expect(orderingScore(80, 0)).toBe(68);
  });
  it("never pads: only qualified candidates are shortlisted, at most shortlistSize", () => {
    const c = (key: string, wf: number, q: boolean, mf: number | null = null) => ({ key, workFit: wf, mutualFit: mf, score: orderingScore(wf, mf), qualified: q, strong: 0 });
    const out = rankAndSelect([c("a", 90, true), c("b", 95, false), c("c", 70, true), c("d", 65, true), c("e", 61, true)], 3);
    expect(out.filter((x) => x.verdict === "shortlisted").map((x) => x.key)).toEqual(["a", "c", "d"]);
    expect(out.find((x) => x.key === "e")!.verdict).toBe("qualified_not_selected");
    expect(out.find((x) => x.key === "b")!.verdict).toBe("below_bar");
    const none = rankAndSelect([c("a", 59, false), c("b", 95, false)], 3);
    expect(none.filter((x) => x.verdict === "shortlisted")).toHaveLength(0);
    // Mutual fit orders qualified candidates only.
    const ord = rankAndSelect([c("a", 70, true, 0), c("b", 66, true, 100)], 1);
    expect(ord[0].key).toBe("b");
  });
  it("says which requirement nobody could show when no one qualifies", () => {
    const note = shortfallNote(reqs, [{ workFit: 55, results: res([3, 1, 0]), qualified: false }, { workFit: 40, results: res([2, 0, 0]), qualified: false }], 0, 3, 2);
    expect(note).toMatch(/none cleared the bar/);
    expect(note).toMatch(/built a backend service/);
    // Fit is shown as words in the product: the note never prints a work fit, the bar or "we".
    expect(note).not.toMatch(/\b55\b|\b60\b|work fit|\bwe\b/i);
    expect(shortfallNote(reqs, [], 3, 3, 5)).toBeNull();
  });
  it("structured shortfall: the blocking must-have, how many cleared, how many were read", () => {
    const j = (levels: number[], qualified: boolean) => ({ results: res(levels), qualified });
    // Five read closely; everyone misses one must-have (r2), so nobody clears.
    const blocked = [j([3, 1, 2], false), j([3, 0, 3], false), j([2, 1, 1], false), j([2, 0, 0], false), j([3, 1, 2], false)];
    expect(shortfall(reqs, blocked, 0, 3)).toEqual({ blocker: { requirementId: "r2", missed: 5, of: 5 }, cleared: 0, read: 5 });
    // Two of five clear; the most-missed must-have among the five is still named.
    const some = [j([3, 3, 2], true), j([2, 2, 2], true), j([3, 1, 2], false), j([1, 2, 0], false), j([3, 0, 3], false)];
    expect(shortfall(reqs, some, 2, 3)).toEqual({ blocker: { requirementId: "r2", missed: 2, of: 5 }, cleared: 2, read: 5 });
    // Nobody missed a must-have (the bar alone stopped them): no blocker.
    expect(shortfall(reqs, [j([2, 2, 0], false)], 0, 3)).toEqual({ blocker: null, cleared: 0, read: 1 });
    // A full shortlist has no shortfall.
    expect(shortfall(reqs, some, 3, 3)).toBeNull();
    expect(shortfall(reqs, [], 0, 3)).toEqual({ blocker: null, cleared: 0, read: 0 });
  });
});

describe("intro rules", () => {
  it("five-active cap", () => {
    expect(() => assertCanApprove(4)).not.toThrow();
    expect(() => assertCanApprove(5)).toThrow(IntroCapError);
  });
  it("reveal gating", () => {
    expect(() => assertApproved({ status: "approved" })).not.toThrow();
    for (const s of ["requested", "declined", "withdrawn", "closed"] as const) expect(() => assertApproved({ status: s })).toThrow(NotApprovedError);
  });
  it("outcomes only move forward", () => {
    expect(furthest("interviewed", "conversation")).toBe("interviewed");
    expect(furthest("none", "offer")).toBe("offer");
  });
  it("notification message", () => {
    expect(introMessage({ name: "Sapien", stage: "series_a", industry: "Enterprise finance", oneLiner: "" })).toBe("Sapien, a Series A enterprise finance startup, wants to meet you.");
    expect(introMessage({ name: "X", stage: "seed", industry: "AI infrastructure", oneLiner: "" })).toBe("X, a seed-stage AI infrastructure startup, wants to meet you.");
  });
});

describe("match events are validated strictly", () => {
  it("accepts aliases and counts, rejects identities and extra fields", () => {
    expect(validateMatchEvent("candidate.judged", { alias: "Candidate C", workFit: 72.2, mutualFit: null, score: 70 }).ok).toBe(true);
    expect(validateMatchEvent("candidate.judging", { alias: "Maya Ferreira" }).ok).toBe(false);
    expect(validateMatchEvent("candidate.judging", { alias: "Candidate A", studentId: "stu_1" }).ok).toBe(false);
    expect(validateMatchEvent("shortlist.ready", { candidateIds: ["stu_abc"], shortlisted: 1 }).ok).toBe(false);
    expect(validateMatchEvent("filter.applied", { eligible: 3, filteredBy: { blocked_company: 1 } }).ok).toBe(true);
  });
});
