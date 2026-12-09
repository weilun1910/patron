/** Startup logos: which startups get one, and that every file in the list is really there with a credit line. */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { logoFiles, logoOf } from "../../src/core/logos";
import { monogram } from "../../src/components/faces";

const PUBLIC = path.resolve(__dirname, "../../public");

describe("logoOf", () => {
  it("gives a sample startup its logo by domain", () => {
    expect(logoOf({ domain: "sapien.ai", isSample: true })?.src).toBe("/logos/sapien.png");
    expect(logoOf({ domain: "WWW.Sapien.ai ", isSample: true })?.src).toBe("/logos/sapien.png");
  });
  it("gives a visitor's copy of a sample the sample's logo", () => {
    expect(logoOf({ domain: "harvey.ai", isSample: false, sampleOf: "su_harvey" })?.src).toBe("/logos/harvey.png");
  });
  it("gives a startup someone added themselves no logo, even on a sample's domain", () => {
    expect(logoOf({ domain: "harvey.ai", isSample: false, sampleOf: null })).toBeNull();
  });
  it("gives a sample with no domain, or one not in the list, no logo", () => {
    expect(logoOf({ domain: "", isSample: true })).toBeNull();
    expect(logoOf({ domain: null, isSample: true })).toBeNull();
    expect(logoOf({ domain: "laurel.ai", isSample: true })).toBeNull();
  });
});

describe("logo files", () => {
  const credits = fs.readFileSync(path.join(PUBLIC, "logos/CREDITS.md"), "utf8");
  it.each(logoFiles())("%s exists, is small, and has a credit line", (src) => {
    const file = path.join(PUBLIC, src);
    expect(fs.existsSync(file)).toBe(true);
    expect(fs.statSync(file).size).toBeLessThan(40_000);
    expect(credits).toContain(path.basename(src));
  });
});

describe("monogram", () => {
  it("uses the first letter for a company and first and last initials for a person", () => {
    expect(monogram("Magic Patterns", false)).toBe("M");
    expect(monogram("omar haddad", true)).toBe("OH");
    expect(monogram("Cher", true)).toBe("C");
    expect(monogram("  ", true)).toBe("");
  });
});
