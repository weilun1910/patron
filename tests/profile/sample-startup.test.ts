import { describe, expect, it } from "vitest";
import { INITIAL_DESCRIPTION, INITIAL_QUALITIES, qualitiesFromDescription, scoringRequirements, startupShortlist } from "@/components/sample-startup/model";
import { REQUIREMENTS } from "@/components/home/sample";
import { runSample } from "@/components/home/walkthrough";

describe("sample startup qualities", () => {
  it("keeps the original evidence ids when the role description is unchanged", () => {
    expect(qualitiesFromDescription(INITIAL_DESCRIPTION, INITIAL_QUALITIES)).toEqual(INITIAL_QUALITIES);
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
});
