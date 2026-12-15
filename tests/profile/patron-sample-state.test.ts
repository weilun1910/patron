import { describe, expect, it } from "vitest";
import { INITIAL_SAMPLE, parseSampleState } from "@/core/patron-sample";

describe("sample state", () => {
  it("restores older removed sources as switched off without shifting source ids", () => {
    const state = parseSampleState(JSON.stringify({ sources: ["Resume.pdf", "Personal site", "Extra source"] }));
    expect(state.sources).toEqual([...INITIAL_SAMPLE.sources, "Extra source"]);
    expect(state.excludedSources).toEqual(["s1", "s4"]);
  });

  it("keeps current inclusion choices", () => {
    const state = parseSampleState(JSON.stringify({ ...INITIAL_SAMPLE, excludedSources: ["s2"], excludedWork: ["w1"] }));
    expect(state.excludedSources).toEqual(["s2"]);
    expect(state.excludedWork).toEqual(["w1"]);
  });
});
