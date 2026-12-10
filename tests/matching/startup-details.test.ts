import { describe, expect, it } from "vitest";
import { startupDetailPatch, startupDetails } from "../../src/core/startup-details";
import { isBlocked } from "../../src/match/eligibility";

const original = { name: " Birch ", oneLiner: " Build better books. ", stage: "seed" };

describe("editable startup details", () => {
  it("trims the same fields on creation and edit, and leaves omitted fields out of a patch", () => {
    const expected = { name: "Birch", oneLiner: "Build better books.", stage: "seed" };
    expect(startupDetails(original)).toEqual(expected);
    expect(startupDetailPatch(original)).toEqual(expected);
    expect(startupDetailPatch({ name: original.name })).toEqual({ name: "Birch" });
    expect(startupDetailPatch({ oneLiner: "a".repeat(140) }).oneLiner).toHaveLength(140);
  });

  it.each([
    [{ name: "   " }, "Add your company's name."],
    [{ oneLiner: " 1234567 " }, "Say what you do in a few words."],
    [{ oneLiner: 42 }, "Say what you do in a few words."],
    [{ oneLiner: "a".repeat(141) }, "Keep the description to 140 characters."],
    [{ stage: "public" }, "Choose a startup stage."],
  ] as const)("rejects %j at both entry points", (change, message) => {
    expect(() => startupDetails({ ...original, ...change })).toThrow(message);
    expect(() => startupDetailPatch(change)).toThrow(message);
  });

  it("rejects a patch with no editable values or with extra fields", () => {
    expect(() => startupDetailPatch({})).toThrow("Choose a detail to change.");
    for (const extra of ["domain", "verified", "previousNames", "isSample", "sampleOf", "removedAt"]) {
      expect(() => startupDetailPatch({ name: "Birch", [extra]: "other" })).toThrow("Only the name, description and stage can be edited.");
    }
  });

  it("honors blocks by any former company name after a rename", () => {
    const company = { name: "Birch", previousNames: ["Maple Labs", "Elm LLC"], domain: "birch.example", website: null };
    for (const block of ["Maple", "elm", "Birch", "birch.example"]) expect(isBlocked([block], company)).toBe(true);
    expect(isBlocked(["Cedar"], company)).toBe(false);
  });
});
