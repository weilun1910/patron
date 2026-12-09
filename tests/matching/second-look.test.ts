import { describe, expect, it } from "vitest";
import type { Requirement, RequirementResult } from "../../src/core/types";
import { normalizePassageText, passageIn } from "../../src/match/ground";
import type { LevelEvidence } from "../../src/match/levels";
import { checkLift } from "../../src/match/pipeline";
import { nearMiss, pickNearMisses } from "../../src/match/score";

const req = (id: string, kind: "must" | "nice", weight: number, text = `Has done ${id}`): Requirement => ({ id, kind, weight, text, evidenceHint: "" });
const at = (levels: Record<string, number>): RequirementResult[] =>
  Object.entries(levels).map(([requirementId, level]) => ({ requirementId, level: level as RequirementResult["level"], evidenceIds: [], note: "" }));

// Weights 3, 2, 2, 1: work fit is 100 * sum(weight * level / 3) / 8.
const reqs = [req("m1", "must", 3), req("m2", "must", 2), req("n1", "nice", 2), req("n2", "nice", 1)];

describe("near misses", () => {
  it("takes the missing must-have when lifting it alone clears the bar", () => {
    // 54.2 now; m2 at 2 makes it 62.5.
    expect(nearMiss(at({ m1: 2, m2: 1, n1: 2, n2: 1 }), reqs)).toEqual({ lift: ["m2"], workFit: 54.2, liftedWorkFit: 62.5 });
  });

  it("adds the heaviest level-1 requirement when the missing must-have is not enough", () => {
    // m1 alone gets to 54.2; n1 (weight 2) beats n2 (weight 1) and takes it to 62.5.
    expect(nearMiss(at({ m1: 1, m2: 2, n1: 1, n2: 1 }), reqs)).toEqual({ lift: ["m1", "n1"], workFit: 41.7, liftedWorkFit: 62.5 });
  });

  it("lifts nice-to-haves alone when every must-have is met and only the bar is in the way", () => {
    expect(nearMiss(at({ m1: 2, m2: 2, n1: 1, n2: 1 }), reqs)).toEqual({ lift: ["n1"], workFit: 54.2, liftedWorkFit: 62.5 });
  });

  it("breaks a tie in weight by requirement order, and stops as soon as the bar is cleared", () => {
    const tie = [req("m1", "must", 3), req("a", "nice", 1), req("b", "nice", 1)];
    expect(nearMiss(at({ m1: 2, a: 1, b: 1 }), tie)).toEqual({ lift: ["a"], workFit: 53.3, liftedWorkFit: 60 });
    expect(nearMiss(at({ m1: 2, b: 1, a: 1 }), tie)?.lift).toEqual(["a"]);
  });

  it("is not a near miss with a must-have at 0, more than two missing must-haves, two lifts that still fall short, or nothing at 1", () => {
    expect(nearMiss(at({ m1: 0, m2: 2, n1: 3, n2: 3 }), reqs)).toBeNull();
    // A must-have with no result at all counts as 0.
    expect(nearMiss(at({ m2: 2, n1: 3, n2: 3 }), reqs)).toBeNull();
    const threeMusts = [req("a", "must", 1), req("b", "must", 1), req("c", "must", 1)];
    expect(nearMiss(at({ a: 1, b: 1, c: 1 }), threeMusts)).toBeNull();
    // Both must-haves at 2 only reach 50.
    expect(nearMiss(at({ m1: 1, m2: 1, n1: 1, n2: 0 }), reqs)).toBeNull();
    expect(nearMiss(at({ m1: 2, m2: 2, n1: 0, n2: 0 }), reqs)).toBeNull();
  });

  it("is not a near miss when they already qualify", () => {
    expect(nearMiss(at({ m1: 2, m2: 2, n1: 2, n2: 1 }), reqs)).toBeNull();
  });

  it("picks the nearest first (fewer lifts, then higher work fit, then key) and stops at the limit", () => {
    const cands = [
      { key: "two_lifts", results: at({ m1: 1, m2: 2, n1: 1, n2: 1 }) },
      { key: "one_lift_b", results: at({ m1: 2, m2: 1, n1: 2, n2: 1 }) },
      { key: "one_lift_high", results: at({ m1: 2, m2: 1, n1: 2, n2: 2 }) },
      { key: "one_lift_a", results: at({ m1: 2, m2: 1, n1: 2, n2: 1 }) },
      { key: "zero_must", results: at({ m1: 0, m2: 3, n1: 3, n2: 3 }) },
      { key: "qualified", results: at({ m1: 3, m2: 3, n1: 3, n2: 3 }) },
    ];
    // one_lift_high is at 58.3, the two others at 54.2.
    expect(pickNearMisses(cands, reqs, 10).map((x) => x.c.key)).toEqual(["one_lift_high", "one_lift_a", "one_lift_b", "two_lifts"]);
    expect(pickNearMisses(cands, reqs, 2).map((x) => x.c.key)).toEqual(["one_lift_high", "one_lift_a"]);
    expect(pickNearMisses(cands, reqs, 0)).toEqual([]);
  });
});

describe("a copied passage must really be in the source", () => {
  const quote = "I wrote the colour and spacing tokens as a Tailwind config that the engineers dropped into the codebase.";
  const context = "Design system notes. I wrote the colour and spacing tokens as a Tailwind config that the engineers dropped into the codebase. They “merged it” the same week – no changes.";

  it("matches whatever the case, the spacing, the quote marks or the dash", () => {
    expect(passageIn("Tailwind config that the engineers dropped into the codebase", [quote])).toBe(true);
    expect(passageIn("  TAILWIND   config that the\nengineers dropped  ", [quote])).toBe(true);
    expect(passageIn('They "merged it" the same week - no changes', [quote, context])).toBe(true);
    expect(passageIn("...dropped into the codebase.", [quote])).toBe(true);
    expect(normalizePassageText("It’s “done” — really")).toBe("its done - really");
  });

  it("fails a changed word, two pieces joined, a passage from somewhere else, or one too short to mean anything", () => {
    expect(passageIn("Tailwind config that the engineers merged into the codebase", [quote, context])).toBe(false);
    expect(passageIn("spacing tokens ... dropped into the codebase", [quote, context])).toBe(false);
    expect(passageIn("Wrote the colour and spacing tokens as a config file", [quote, context])).toBe(false);
    expect(passageIn("the codebase", [quote])).toBe(false);
    expect(passageIn("", [quote])).toBe(false);
    expect(passageIn("Tailwind config that the engineers", ["", ""])).toBe(false);
  });
});

describe("a lift needs a real passage in a row that can stand at level 2", () => {
  const requirement = req("d2", "must", 2, "Has contributed to a codebase to implement or modify design changes");
  const row = (id: string, p: Partial<LevelEvidence> = {}): LevelEvidence => ({ id, trust: "document", status: "done", actor: "student", kind: "built", claim: "Wrote the tokens", quote: "", commitShare: null, ...p });
  const quote = "I wrote the colour and spacing tokens as a Tailwind config that the engineers dropped into the codebase";
  const refs = new Map<string, LevelEvidence>([
    ["E1", row("ev_doc")],
    ["E2", row("ev_self", { trust: "self_reported" })],
    ["E3", row("ev_plan", { status: "planned" })],
    ["E4", row("ev_team", { actor: "team" })],
  ]);
  const shown = new Map([...refs.keys()].map((k) => [k, { quote, context: quote }]));
  const answer = (p: Partial<{ shown: boolean; evidence: string[]; passage: string; note: string }> = {}) => ({
    shown: true,
    evidence: ["E1"],
    passage: "a Tailwind config that the engineers dropped into the codebase",
    note: "Wrote the design tokens as a config file engineers merged into the app.",
    ...p,
  });

  it("lifts to exactly 2, on the rows that hold the passage, with the new note", () => {
    const v = checkLift(requirement, answer({ evidence: ["E1", "E2"] }), refs, shown);
    expect(v.reason).toBeNull();
    expect(v.lifted).toEqual({ requirementId: "d2", level: 2, evidenceIds: ["ev_doc"], note: "Wrote the design tokens as a config file engineers merged into the app." });
    // A row that can reach 3 is still lifted to 2.
    const strongRefs = new Map([["E1", row("ev_shipped", { trust: "verified", kind: "shipped", quote: "shipped to 400 users" })]]);
    expect(checkLift(requirement, answer(), strongRefs, shown).lifted?.level).toBe(2);
  });

  it("does not lift a self-described, planned or team row, whatever the passage", () => {
    expect(checkLift(requirement, answer({ evidence: ["E2"] }), refs, shown)).toMatchObject({ lifted: null, reason: "self-described only" });
    expect(checkLift(requirement, answer({ evidence: ["E3"] }), refs, shown)).toMatchObject({ lifted: null, reason: "planned, not done" });
    expect(checkLift(requirement, answer({ evidence: ["E4"] }), refs, shown)).toMatchObject({ lifted: null, reason: "team work without the student's own part shown" });
  });

  it("does not lift without a yes, a known ref and a passage that is really there", () => {
    expect(checkLift(requirement, undefined, refs, shown).lifted).toBeNull();
    expect(checkLift(requirement, answer({ shown: false }), refs, shown).lifted).toBeNull();
    expect(checkLift(requirement, answer({ evidence: ["E9"] }), refs, shown)).toMatchObject({ lifted: null, reason: "cites no evidence it was given" });
    expect(checkLift(requirement, answer({ passage: "Wrote the tokens" }), refs, shown)).toMatchObject({ lifted: null, reason: "the passage is not in the cited evidence" });
  });

  it("keeps the field rule: work outside a named profession stays at 1", () => {
    const legal = req("l1", "must", 2, "Has drafted documents for legal teams");
    expect(checkLift(legal, answer(), refs, shown)).toMatchObject({ lifted: null, reason: "work outside the legal field the requirement names" });
  });
});
