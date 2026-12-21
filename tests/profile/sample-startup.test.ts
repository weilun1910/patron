import { describe, expect, it } from "vitest";
import { INITIAL_DESCRIPTION, INITIAL_QUALITIES, qualitiesFromDescription, restoreRecordedQualities, scoringRequirements, startupShortlist } from "@/components/sample-startup/model";
import { CANDIDATES, POST_LINES, REQUIREMENTS } from "@/components/home/sample";
import { rankAndSelect, scoreJudgement } from "@/match/score";
import { runSample } from "@/components/home/walkthrough";

describe("sample startup qualities", () => {
  it("keeps the original evidence ids when the role description is unchanged", () => {
    expect(qualitiesFromDescription(INITIAL_DESCRIPTION, INITIAL_QUALITIES)).toEqual(INITIAL_QUALITIES);
  });
  it("keeps the shortlist when the first description line is shortened", () => {
    const lines = POST_LINES.slice(0, 4).map((p) => p.text);
    lines[0] = "Ship production features in TypeScript";
    const next = qualitiesFromDescription(lines.join("\n"), INITIAL_QUALITIES);
    expect(next[0]).toMatchObject({ id: "r1", text: lines[0], priority: "must", weight: 3 });
    expect(startupShortlist(next)).toEqual(startupShortlist(INITIAL_QUALITIES));
    expect(qualitiesFromDescription(lines.join("\n"), next)).toEqual(next);
  });
  it("keeps the evidence when the beginning of a quality is deleted", () => {
    const lines = POST_LINES.slice(0, 4).map((p) => p.text);
    lines[0] = "in TypeScript and React, from first sketch to release";
    const next = qualitiesFromDescription(lines.join("\n"), INITIAL_QUALITIES);
    expect(next[0].id).toBe("r1");
    expect(startupShortlist(next).length).toBeGreaterThan(0);
  });
  it("restores a shortened quality already saved in the browser", () => {
    const old = [{ id: "custom-old", text: "Ship production features in TypeScript", priority: "must" as const, weight: 3 }, ...INITIAL_QUALITIES.slice(1)];
    const restored = restoreRecordedQualities(old);
    expect(restored[0].id).toBe("r1");
    expect(startupShortlist(restored)).toEqual(startupShortlist(INITIAL_QUALITIES));
  });
  it("does not attach old evidence to a rewritten quality", () => {
    const next = qualitiesFromDescription(`Has operated a database.\n${REQUIREMENTS[0].text}`, INITIAL_QUALITIES);
    expect(next[0].id).toMatch(/^custom-/);
    expect(next[1].id).toBe("r1");
  });
  it("only returns profiles that can be opened and honors required qualities", () => {
    expect(startupShortlist(INITIAL_QUALITIES)).toEqual(["Candidate A", "Candidate B", "Candidate C"]);
    const required = INITIAL_QUALITIES.map((q) => q.id === "r4" ? { ...q, priority: "required" as const } : q);
    expect(startupShortlist(required)).toEqual(["Candidate C"]);
    expect(startupShortlist([{ id: "custom", text: "New skill", priority: "must", weight: 3 }])).toEqual([]);
  });
  it("removes excluded qualities and applies priority and importance", () => {
    const next = scoringRequirements([
      { ...INITIAL_QUALITIES[0], priority: "not_required" },
      { ...INITIAL_QUALITIES[1], priority: "must", weight: 3 },
    ]);
    expect(next).toHaveLength(1);
    expect(next[0]).toMatchObject({ id: "r2", kind: "must", weight: 3 });
    expect(runSample([]).shortlist).toEqual([]);
  });
  it("uses the live scoring and ranking rules for every priority and weight", () => {
    const priorities = ["not_required", "nice", "required", "must"] as const;
    const walk = (i: number, qualities: typeof INITIAL_QUALITIES) => {
      if (i < INITIAL_QUALITIES.length) {
        for (const priority of priorities) for (const weight of [1, 2, 3]) {
          walk(i + 1, [...qualities, { ...INITIAL_QUALITIES[i], priority, weight }]);
        }
        return;
      }
      const requirements = scoringRequirements(qualities);
      const required = qualities.filter((q) => q.priority === "required").map((q) => q.id);
      const scored = CANDIDATES.map((c) => {
        const results = c.levels.map((l) => ({ ...l, evidenceIds: [] }));
        const q = scoreJudgement(results, requirements, null, required);
        return { key: c.alias, ...q, mutualFit: null };
      });
      const expected = rankAndSelect(scored, 3).filter((c) => c.verdict === "shortlisted").map((c) => c.key);
      expect(startupShortlist(qualities)).toEqual(expected);
    };
    walk(0, []);
  });

});
