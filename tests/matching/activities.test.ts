import { describe, expect, it } from "vitest";
import { activityList, activityOverlap, cleanActivities, suggestActivities, wantsLine } from "../../src/core/activities";
import { StudentPreferences, RoleSpec } from "../../src/core/types";
import { mutualFit, orderingScore, qualification } from "../../src/match/score";

describe("the shared list of kinds of work", () => {
  it("keeps known values in list order, once each, and stops at three", () => {
    expect(cleanActivities(["design", "nope", "building", "design", "data", "writing"])).toEqual(["building", "data", "design"]);
    expect(cleanActivities(undefined)).toEqual([]);
    expect(cleanActivities("building" as unknown as string[])).toEqual([]);
  });

  it("counts what the student wants that the role involves, and nothing when either side picked none", () => {
    expect(activityOverlap(["customers", "building", "data"], ["customers", "data", "infrastructure"])).toEqual({ shared: ["customers", "data"], wanted: 3, share: 2 / 3 });
    expect(activityOverlap([], ["data"]).share).toBeNull();
    expect(activityOverlap(["data"], undefined).share).toBeNull();
  });

  it("suggests from the posting with outcomes counting double, the same answer every time", () => {
    const spec = {
      summary: "A founding engineer for a small team.",
      outcomes: ["Run customer discovery calls every week", "Build and ship the onboarding flow", "Talk to customers about pricing"],
      requirements: [{ id: "r1", text: "Has shipped a product real people used", kind: "must" as const, weight: 3, evidenceHint: "" }],
    };
    expect(suggestActivities(spec)).toEqual(["customers", "building"]);
    expect(suggestActivities({ summary: "", outcomes: [], requirements: [] })).toEqual([]);
  });

  it("writes a list for a sentence", () => {
    expect(activityList(["customers", "data"])).toBe("Talking to customers and analyzing data");
    expect(activityList(["building", "customers", "data"])).toBe("Building products, talking to customers and analyzing data");
  });

  it("still parses rows saved before the field existed, and refuses more than three", () => {
    expect(StudentPreferences.parse({}).activities).toBeUndefined();
    expect(RoleSpec.parse({ summary: "", outcomes: [], requirements: [] }).activities).toBeUndefined();
    expect(() => StudentPreferences.parse({ activities: ["building", "data", "design", "writing"] })).toThrow();
  });
});

describe("activities in mutual fit", () => {
  const none = { roleKinds: [], note: "" };

  it("changes nothing when either side picked none", () => {
    expect(mutualFit({ prefs: none, roleTitle: "Founding engineer", kindSimilarity: null, noteSimilarity: null })).toBeNull();
    expect(mutualFit({ prefs: { ...none, activities: ["data"] }, roleTitle: "Founding engineer", roleActivities: [], kindSimilarity: null, noteSimilarity: null })).toBeNull();
    expect(mutualFit({ prefs: none, roleTitle: "Founding engineer", roleActivities: ["data"], kindSimilarity: null, noteSimilarity: null })).toBeNull();
  });

  it("counts the share of what the student wants, averaged with the other stated parts", () => {
    expect(mutualFit({ prefs: { ...none, activities: ["customers", "data"] }, roleTitle: "Engineer", roleActivities: ["customers"], kindSimilarity: null, noteSimilarity: null })).toBe(50);
    // A direct role-kind hit (1) and a full activity match (1) average to 100.
    expect(mutualFit({ prefs: { roleKinds: ["engineer"], note: "", activities: ["data"] }, roleTitle: "Data engineer", roleActivities: ["data"], kindSimilarity: null, noteSimilarity: null })).toBe(100);
  });

  it("only orders qualified people: it can't lift anyone over the bar", () => {
    const reqs = [{ id: "r1", text: "Has built data pipelines", kind: "must" as const, weight: 2, evidenceHint: "" }];
    const results = [{ requirementId: "r1", level: 1 as const, evidenceIds: [], note: "" }];
    const best = mutualFit({ prefs: { ...none, activities: ["data"] }, roleTitle: "Data engineer", roleActivities: ["data"], kindSimilarity: null, noteSimilarity: null });
    expect(best).toBe(100);
    expect(qualification(results, reqs).qualified).toBe(false);
    expect(orderingScore(80, 100)).toBeGreaterThan(orderingScore(80, 0));
  });
});

describe("the line on a founder's card", () => {
  it("names only what the role shares, with counts as words", () => {
    expect(wantsLine({ shared: ["customers", "data"], wanted: 3 })).toBe("Two of the three things they want to do more of are in this role: talking to customers and analyzing data.");
    expect(wantsLine({ shared: ["data"], wanted: 2 })).toBe("One of the two things they want to do more of is in this role: analyzing data.");
    expect(wantsLine({ shared: ["building", "data"], wanted: 2 })).toBe("Everything they want to do more of is in this role: building products and analyzing data.");
    expect(wantsLine({ shared: [], wanted: 3 })).toBe("None of the kinds of work they want to do more of are ones you picked for this role.");
  });
});
