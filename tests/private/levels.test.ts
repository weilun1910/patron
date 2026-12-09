/**
 * Private repos in matching, with no database and no model: a private row supports level 2 at most and can't carry a
 * second look on its own; it reaches every prompt as its checked claim only, with a rule the judge gets only when such
 * a row is there; founders see "Private repo" with the language and a broad commit count; and the pool leaves out
 * items the student hasn't approved and repos Patron can't open, keeps the repo's names in the lint and out of every
 * prompt.
 */
import { describe, expect, it } from "vitest";
import type { Requirement } from "../../src/core/types";
import { evidenceCeiling, type LevelEvidence } from "../../src/match/levels";
import { describeEvidence, sourceTypeFor, type PreviewArtifact } from "../../src/match/preview";
import { PRIVATE_ROW_RULE, judgePrompt, renderBrief, renderEvidence, supportPrompt, type PromptEvidence } from "../../src/match/prompts";
import { avoidTerms, checkLift } from "../../src/match/pipeline";
import { lintFounderText } from "../../src/match/lint";
import { bundleToPool, visibleEvidenceIds, type StudentBundle } from "../../src/match/store";

const lv = (over: Partial<LevelEvidence> = {}): LevelEvidence => ({ id: "e1", trust: "verified", status: "done", actor: "student", kind: "built", claim: "Shipped a payments backend used by 1,200 people", quote: "", commitShare: 1, ...over });

describe("the level cap", () => {
  it("lets a private row support 2 at most, even with a result in its claim", () => {
    expect(evidenceCeiling(lv()).max).toBe(3);
    expect(evidenceCeiling(lv({ private: true }))).toEqual({ max: 2, why: "read in a private repo, so the result can't be shown" });
  });

  it("keeps the stricter caps for private rows", () => {
    expect(evidenceCeiling(lv({ private: true, status: "planned" })).max).toBe(1);
    expect(evidenceCeiling(lv({ private: true, actor: "team", commitShare: 0.1 })).max).toBe(1);
  });

  it("never lifts a near miss on a private row alone, because it has no passage to copy", () => {
    const requirement: Requirement = { id: "m1", kind: "must", weight: 3, text: "Has built a backend service", evidenceHint: "" };
    const refs = new Map([["E1", lv({ private: true, claim: "Built a backend service with retries" })]]);
    const shown = new Map([["E1", { quote: "", context: "" }]]);
    const answer = { shown: true, evidence: ["E1"], passage: "Built a backend service with retries", note: "built it" };
    expect(checkLift(requirement, answer, refs, shown).lifted).toBeNull();
  });
});

const pe = (over: Partial<PromptEvidence> = {}): PromptEvidence => ({ ref: "E1", claim: "Wrote integration tests for a payments backend", quote: "The tests cover every payout path.", context: "", trust: "verified", status: "done", actor: "student", kind: "built", facts: "source: Private repo, languages: TypeScript", ...over });

describe("private rows in prompts", () => {
  it("render as the claim only, marked private repo", () => {
    const r = renderEvidence(pe({ private: true, quote: "", context: "" }));
    expect(r).toContain("private repo");
    expect(r).toContain("Quote: none, because the code is private.");
    expect(renderBrief(pe({ private: true }))).toContain("| private repo]");
    expect(renderEvidence(pe())).toBe(`E1 [trust: verified | status: done | actor: student | kind: built | source: Private repo, languages: TypeScript]\nClaim: Wrote integration tests for a payments backend\nQuote: "The tests cover every payout path."`);
  });

  it("add the judge's rule only when a private row is there, so every other prompt stays the same", () => {
    const base = { roleTitle: "Backend engineer", spec: { summary: "Build the API", greatLooksLike: [] } as never, requirements: [{ id: "m1", kind: "must" as const, weight: 3, text: "Has built a backend", evidenceHint: "" }], retrieved: { m1: ["E1"] }, feedback: [] };
    expect(judgePrompt({ ...base, evidence: [pe()] })).not.toContain(PRIVATE_ROW_RULE);
    expect(judgePrompt({ ...base, evidence: [pe({ private: true, quote: "" })] })).toContain(PRIVATE_ROW_RULE);
    expect(judgePrompt({ ...base, evidence: [pe()], brief: [pe({ ref: "E2", private: true })] })).toContain(PRIVATE_ROW_RULE);
    expect(supportPrompt([{ index: 1, text: "Wrote tests", evidence: [pe()] }])).not.toContain("private repo");
    expect(supportPrompt([{ index: 1, text: "Wrote tests", evidence: [pe({ private: true, quote: "" })] }])).toContain("has no quote");
  });
});

describe("what a founder reads about a private row", () => {
  const art: PreviewArtifact = { kind: "repo", title: "a private repo", url: null, trust: "verified", meta: { private: true, languages: { TypeScript: 90, Shell: 10 }, studentCommits: 64, totalCommits: 64 }, words: 900 };
  it("says private repo, the language and a broad count, never what it's for", () => {
    expect(sourceTypeFor("verified", art)).toBe("Private repo");
    expect(describeEvidence("built", "verified", art, "a book club scheduler")).toBe("A private TypeScript repo where the candidate wrote 50+ commits. Patron read the code and checked this line against it.");
    expect(describeEvidence("built", "verified", { ...art, meta: { private: true } }, null)).toBe("A private repo. Patron read the code and checked this line against it.");
  });
});

/* ---------------- the pool ---------------- */

const at = new Date("2026-12-01T00:00:00Z");
function bundle(over: { review?: string; status?: string } = {}): StudentBundle {
  const student = { id: "stu_x", name: "Sam Rivera", email: "sam.rivera@yale.edu", classYear: 2027, major: "Computer Science", published: true, isSample: false, preferences: { openTo: ["internship"], roleKinds: [], stages: [], domains: [], blockedCompanies: [], note: "" }, anonymizedHeadline: null };
  const sources = [
    { id: "s_pub", studentId: "stu_x", kind: "text", label: "Dorm app", locator: "I built a dorm app", readAllowed: true, status: "read", access: "public", repoId: null },
    { id: "s_priv", studentId: "stu_x", kind: "github_repo", label: "sam-dev/zarnwick-ledger", locator: "sam-dev/zarnwick-ledger", readAllowed: true, status: over.status ?? "read", access: "private", repoId: "4242" },
  ];
  const artifacts = [
    { id: "a_pub", studentId: "stu_x", sourceId: "s_pub", kind: "note", title: "Dorm app", url: null, text: "I built a dorm app in TypeScript for my floor.", trust: "self_reported", meta: {}, isPrivate: false },
    { id: "a_priv", studentId: "stu_x", sourceId: "s_priv", kind: "repo", title: "zarnwick-ledger", url: null, text: "", trust: "verified", meta: { private: true, words: 1234, filesRead: ["README.md", "src/payouts/zarnwickRetry.ts"], languages: { TypeScript: 100 } }, isPrivate: true },
  ];
  const nodes = [{ id: "n1", studentId: "stu_x", type: "project", label: "A payments backend", visible: true, meta: {} }];
  const evidence = [
    { id: "e_priv", studentId: "stu_x", artifactId: "a_priv", workNodeId: "n1", claim: "Wrote tests that cover every payout path of a payments backend", quote: "The tests cover every payout path and run on each push.", locator: "README.md", kind: "built", trust: "verified", status: "done", actor: "student", claimKey: null, embedding: null, workLabel: null, isPrivate: true, review: over.review ?? "approved", createdAt: at },
  ];
  return { student, sources, artifacts, nodes, edges: [], evidence } as unknown as StudentBundle;
}
const state = { activeIntros: 0, declinedStartupIds: [], withdrawnStartupIds: [], founderPassedOnRole: false, introducedForRole: false };

describe("private rows in the matching pool", () => {
  it("enter as the claim only, with their words from when they were read", () => {
    const pool = bundleToPool(bundle(), state);
    const e = pool.evidence.find((x) => x.id === "e_priv")!;
    expect(e).toMatchObject({ private: true, quote: "", context: "", locator: "" });
    expect(pool.artifacts.a_priv.words).toBe(1234);
  });

  it("leave out items the student hasn't approved, and repos Patron can't open", () => {
    expect(visibleEvidenceIds(bundle())).toContain("e_priv");
    expect(visibleEvidenceIds(bundle({ review: "pending" }))).not.toContain("e_priv");
    expect(visibleEvidenceIds(bundle({ review: "hidden" }))).not.toContain("e_priv");
    expect(visibleEvidenceIds(bundle({ status: "no_access" }))).not.toContain("e_priv");
  });

  it("keep the repo's names in the founder lint and out of every prompt", () => {
    const pool = bundleToPool(bundle(), state);
    expect(lintFounderText("They built zarnwick-ledger, a payments backend.", pool.identity).length).toBeGreaterThan(0);
    expect(lintFounderText("They wrote zarnwickRetry for payouts.", pool.identity).length).toBeGreaterThan(0);
    const avoid = avoidTerms(pool).map((t) => t.toLowerCase());
    for (const t of ["zarnwick-ledger", "zarnwickretry", "zarnwickretry.ts", "sam-dev/zarnwick-ledger"]) expect(avoid).not.toContain(t);
  });
});
