/**
 * The rules for a student's own details, with no database: what a valid change is, and how the anonymous headline's
 * opening follows the class year and major.
 */
import { describe, expect, it } from "vitest";
import { cleanDetails, detailsProblems, swapHeadlinePrefix } from "../../src/core/student-details";
import { headlinePrefix } from "../../src/profile/lint";

const good = { name: "Ada Quill", email: "ada@yale.edu", classYear: 2027, major: "Computer Science" };

describe("details", () => {
  it("are kept trimmed, with the email in lower case", () => {
    expect(cleanDetails({ name: "  Ada   Quill ", email: " ADA@Yale.EDU ", classYear: "2028", major: " Economics " })).toEqual({ name: "Ada Quill", email: "ada@yale.edu", classYear: 2028, major: "Economics" });
  });

  it("need a name, a real-looking email, a major and one of the two class years", () => {
    expect(detailsProblems(good)).toEqual({});
    const p = detailsProblems({ name: "", email: "ada@", classYear: 2031, major: "" });
    expect(p).toEqual({
      name: "Add your name. Startups only see it after you approve an intro.",
      email: "That doesn't look like an email address.",
      classYear: "Pick 2027 or 2028.",
      major: "Add your major, or what you're planning to major in.",
    });
    expect(detailsProblems({ ...good, name: "x".repeat(81) }).name).toBe("Use a shorter name.");
  });

  it("let a student keep a class year they already have", () => {
    expect(detailsProblems({ ...good, classYear: 2026 }).classYear).toBeDefined();
    expect(detailsProblems({ ...good, classYear: 2026 }, 2026)).toEqual({});
  });

  it("use only plain words a person reads", () => {
    const all = Object.values(detailsProblems({ name: "", email: "", classYear: 0, major: "" })).join(" ");
    expect(all).not.toMatch(/[–—·!]/);
  });
});

describe("the headline's opening", () => {
  const now = new Date("2026-12-09T12:00:00Z");
  it("follows a new class year and major, and keeps the model's sentence", () => {
    const old = `${headlinePrefix(2027, "Computer Science", now)} Built a payments ledger used by two clubs.`;
    expect(old.startsWith("Senior, engineering.")).toBe(true);
    expect(swapHeadlinePrefix(old, headlinePrefix(2028, "Economics", now))).toBe("Junior, economics. Built a payments ledger used by two clubs.");
    expect(swapHeadlinePrefix("Senior, math and data. Ran the stats for a lab.", "Junior, economics.")).toBe("Junior, economics. Ran the stats for a lab.");
  });

  it("leaves a headline that doesn't open that way alone", () => {
    expect(swapHeadlinePrefix("Built a payments ledger.", "Senior, economics.")).toBe("Built a payments ledger.");
    expect(swapHeadlinePrefix(null, "Senior, economics.")).toBeNull();
    expect(swapHeadlinePrefix("Junior, engineering.", "Senior, economics.")).toBe("Senior, economics.");
  });
});
