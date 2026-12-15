import { describe, expect, it } from "vitest";
import { demoGraph } from "@/components/demo/graph";

describe("independent demo profiles", () => {
  it("reconstructs Omar's public recording with sources, work and quotes", () => {
    const { model, hidden } = demoGraph("omar", new Set(), new Set());
    expect(model.sources).toHaveLength(3);
    expect(model.work).toHaveLength(6);
    expect(model.evidenceCount).toBe(42);
    expect(model.workSources.size).toBeGreaterThan(0);
    expect(hidden.size).toBe(0);
  });

  it("removes source evidence from the demo and restores it on reset", () => {
    const full = demoGraph("omar", new Set(), new Set()).model;
    const source = full.sources[0].id;
    const off = demoGraph("omar", new Set([source]), new Set()).model;
    expect(off.sources[0].readAllowed).toBe(false);
    expect(off.evidenceCount).toBeLessThan(full.evidenceCount);
    expect(demoGraph("omar", new Set(), new Set()).model.evidenceCount).toBe(42);
  });

  it("keeps work exclusions local to the selected demo student", () => {
    const work = demoGraph("maya", new Set(), new Set()).model.work[0].id;
    expect(demoGraph("maya", new Set(), new Set([work])).hidden.has(work)).toBe(true);
    expect(demoGraph("omar", new Set(), new Set()).hidden.size).toBe(0);
  });
});
