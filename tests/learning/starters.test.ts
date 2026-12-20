import { describe, expect, it } from "vitest";
import { mayStart, onlyStarter, startersFor } from "../../src/learning/starters";

describe("chips that start a founder's reason", () => {
  it("only start the sentence, so the founder still says what showed it", () => {
    for (const m of ["pass", "yes", "ended"] as const) for (const s of startersFor(m)) expect(s.text).toMatch(/(because |: )$/);
  });

  it("never overwrite the founder's own words", () => {
    const [first, second] = startersFor("pass");
    expect(mayStart("", "pass")).toBe(true);
    expect(mayStart(first.text, "pass")).toBe(true);
    expect(mayStart(`${first.text}the repo was one weekend of commits`, "pass")).toBe(false);
    expect(mayStart(second.text, "yes")).toBe(false);
  });

  it("count as no reason when nothing was added", () => {
    expect(onlyStarter(startersFor("yes")[0].text)).toBe(true);
    expect(onlyStarter(`  ${startersFor("pass")[1].text.trim()}  `)).toBe(true);
    expect(onlyStarter(`${startersFor("pass")[1].text}three people share every commit`)).toBe(false);
    expect(onlyStarter("")).toBe(false);
  });

  it("never invite a reason about who someone is", () => {
    const all = (["pass", "yes", "ended"] as const).flatMap((m) => startersFor(m).map((s) => `${s.label} ${s.text}`)).join(" ");
    expect(all).not.toMatch(/\b(fit|culture|school|young|personality|vibe)\b/i);
  });
});
