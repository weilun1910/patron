import { describe, expect, it } from "vitest";
import { FULL_SAMPLE_PROFILE, sampleHidden, sampleProfile } from "@/components/home/sample-profile-model";
import { SOURCES } from "@/components/home/sample";

describe("sample profile inclusion", () => {
  it("keeps work and its evidence available when nothing is excluded", () => {
    const hidden = sampleHidden(new Set(), new Set());
    const model = sampleProfile(new Set(), hidden);
    expect(hidden.size).toBe(0);
    expect(model.work.map((work) => work.id)).toEqual(FULL_SAMPLE_PROFILE.work.map((work) => work.id));
    expect(model.evidenceCount).toBe(FULL_SAMPLE_PROFILE.evidenceCount);
  });

  it("excludes quotes from an off source and keeps work supported by another source", () => {
    const off = new Set(["s1"]);
    const hidden = sampleHidden(off, new Set());
    const model = sampleProfile(off, hidden);
    expect(model.sources.find((source) => source.id === "s1")?.readAllowed).toBe(false);
    expect(model.evidence.has("e1")).toBe(false);
    expect(model.evidence.has("e10")).toBe(true);
    expect(hidden.has("w1")).toBe(false);
  });

  it("keeps explicit exclusions and excludes work when all sources are off", () => {
    expect(sampleHidden(new Set(), new Set(["w1"])).has("w1")).toBe(true);
    const off = new Set(SOURCES.map((source) => source.id));
    const hidden = sampleHidden(off, new Set());
    expect(hidden.size).toBe(FULL_SAMPLE_PROFILE.work.length);
    expect(sampleProfile(off, hidden).evidenceCount).toBe(0);
    expect(sampleHidden(new Set(), new Set()).size).toBe(0);
  });
});
