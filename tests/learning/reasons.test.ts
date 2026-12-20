import { describe, expect, it } from "vitest";
import { VAGUE_WHY, reasonLine } from "../../src/learning/lines";
import { MISSING, STOOD_OUT, isPicked, reasonsFor } from "../../src/learning/reasons";

describe("the reasons a founder picks from", () => {
  it("offer what was missing for a no and what stood out for a yes", () => {
    expect(reasonsFor("pass")).toBe(MISSING);
    expect(reasonsFor("ended")).toBe(MISSING);
    expect(reasonsFor("yes")).toBe(STOOD_OUT);
    expect(reasonsFor("hired")).toBe(STOOD_OUT);
  });

  it("tell a picked reason from the founder's own words", () => {
    expect(isPicked(` ${MISSING[0]} `)).toBe(true);
    expect(isPicked("Three people share every commit")).toBe(false);
    expect(isPicked("")).toBe(false);
  });

  it("still count a pick saved before the list used curly apostrophes", () => {
    expect(isPicked("The work didn't go deep enough")).toBe(true);
    expect(isPicked("It's close to what this role does")).toBe(true);
  });

  it("ask for the part of the role when a picked reason has none", () => {
    const line = (reason: string) => reasonLine({ moment: "pass", reason, usedInMatching: false, why: VAGUE_WHY, notes: [] });
    expect(line(MISSING[0])).toContain("which part of the role");
    expect(line("not strong enough")).toContain("couldn’t tell");
  });

  it("are about the work, never who someone is", () => {
    expect([...MISSING, ...STOOD_OUT].join(" ")).not.toMatch(/\b(fit|culture|school|young|personality|vibe)\b/i);
  });
});
