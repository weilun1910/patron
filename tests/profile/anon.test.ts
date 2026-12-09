import { describe, expect, it } from "vitest";
import { anonymityLint, assertFounderClean, broadenNumbers, checkFounderText, checkHeadline, dropSubject, exactCountHits, headlineHits, lintTerms, majorTerms, plainDashes, readabilityHits } from "../../src/core/anon";
import { headlinePrefix, yearWord } from "../../src/profile/lint";

const terms = lintTerms({
  name: "Jordan Q Example",
  email: "jordan.example@yale.edu",
  githubHandles: ["jqexample"],
  sourceHosts: ["jordanexample.com", "github.com", "jordan.substack.com"],
  workLabels: ["dbrand E-Commerce Redesign", "TRAP Interactive Film", "Lenovo ThinkPad Input Project", "rain-browser", "Adaptive NPCs", "Kestrel"],
  orgs: ["dbrand", "Lenovo", "Tabs AI"],
  extra: ["coachmark"],
  allow: ["PyTorch", "Swift"],
});

describe("lintTerms", () => {
  it("keeps coined names, orgs, handles, hosts and full labels", () => {
    for (const t of ["dbrand", "TRAP", "ThinkPad", "Lenovo", "Tabs AI", "Tabs", "jqexample", "jordanexample.com", "jordan", "rain-browser", "rain", "Adaptive NPCs", "Kestrel", "coachmark", "TRAP Interactive Film"]) {
      expect(terms).toContain(t);
    }
  });
  it("never treats ordinary words from a label as identifying", () => {
    for (const w of ["Interactive", "Film", "Redesign", "E-Commerce", "store", "experience", "Input", "Adaptive", "NPCs", "PyTorch"]) {
      expect(terms.map((t) => t.toLowerCase())).not.toContain(w.toLowerCase());
    }
  });
});

describe("the two broken founder sentences", () => {
  it("flags the brand, not the ordinary words, in the store sentence", () => {
    const leaked = "Led the redesign of dbrand's store experience, increasing shopper browse depth by 23%.";
    expect(anonymityLint(leaked, terms).map((h) => h.term)).toEqual(["dbrand"]);
    const clean = "Led the redesign of a consumer electronics brand's online store experience, increasing shopper browse depth by 23%.";
    expect(checkFounderText(clean, terms)).toEqual([]);
    expect(clean).toContain("store experience");
  });
  it("flags the project name, not the genre, in the film sentence", () => {
    const leaked = "Directed a 30-person team to produce a 2-hour TRAP interactive horror film series.";
    expect(anonymityLint(leaked, terms).map((h) => h.term)).toEqual(["TRAP"]);
    const clean = "Directed a 30-person team to produce a 2-hour interactive horror film series.";
    expect(checkFounderText(clean, terms)).toEqual([]);
    expect(clean).toContain("interactive horror film series");
  });
  it("rejects the old find-and-replace output", () => {
    expect(readabilityHits("Led the their project of a major their project store experience.")).not.toEqual([]);
    expect(readabilityHits("Directed a 30-person team to produce a 2-hour their project horror their project.")).not.toEqual([]);
    expect(() => assertFounderClean("Led the their project of a major store.", terms)).toThrow();
  });
});

describe("readabilityHits", () => {
  it("catches doubled determiners, placeholders and doubled words", () => {
    expect(readabilityHits("Built the the engine.")).not.toEqual([]);
    expect(readabilityHits("Built a the engine.")).not.toEqual([]);
    expect(readabilityHits("Led the project project.")).not.toEqual([]);
    expect(readabilityHits("Built [redacted] for a client.")).not.toEqual([]);
    expect(readabilityHits("Built a scheduling app in Swift used by hundreds of students.")).toEqual([]);
  });
});

describe("broadenNumbers and exactCountHits", () => {
  it("makes exact counts above 20 broad", () => {
    expect(broadenNumbers("Swift repo, 235 commits, all by the candidate")).toBe("Swift repo, 200+ commits, all by the candidate");
    expect(broadenNumbers("2,090 injected faults")).toBe("2,000+ injected faults");
    expect(broadenNumbers("about 850 survey responses")).toBe("about 800+ survey responses");
    expect(broadenNumbers("4,321 active users")).toBe("4,000+ active users");
    expect(broadenNumbers("in 2026 with 37 customers")).toBe("in 2026 with 30+ customers");
  });
  it("turns exact ratios into percentages", () => {
    expect(broadenNumbers("Matched outputs on 194 of 200 test prompts")).toBe("Matched outputs on 97% of 200 test prompts");
    expect(broadenNumbers("74 of 1,241 commits")).toBe("6% of 1,000+ commits");
  });
  it("keeps percentages, measurements, decimals, years, small and round numbers", () => {
    for (const s of [
      "cut time by 25%",
      "from 38% to 96%",
      "3,950 tokens/s on an A100",
      "from 31 to 52 tokens/s",
      "from 2.3 ms to 1.4 ms",
      "in Nov 2026",
      "15 VPs and directors",
      "a 30-person team",
      "200+ educators",
      "about 500K invoices",
      "10,000 lines of TypeScript",
      "C++17 and CUDA",
      "Win32 overlays",
      "1930s cartoons",
    ]) {
      expect(broadenNumbers(s)).toBe(s);
      expect(exactCountHits(s)).toEqual([]);
    }
  });
  it("lints exact counts", () => {
    expect(exactCountHits("235 commits")).toEqual(["235"]);
    expect(checkFounderText("Built 235 commits of Swift.", terms).map((p) => p.kind)).toContain("count");
  });
});

describe("headline prefix", () => {
  it("uses class year and a broad field", () => {
    const now = new Date("2026-12-09T12:00:00Z");
    expect(yearWord(2028, now)).toBe("Junior");
    expect(yearWord(2027, now)).toBe("Senior");
    expect(headlinePrefix(2028, "Computer Science and Economics", now)).toBe("Junior, engineering.");
    expect(headlinePrefix(2027, "History of Art", now)).toBe("Senior, arts.");
    expect(headlinePrefix(2028, "Art (Graphic Design)", now)).toBe("Junior, design.");
    // the first major decides, and it is the same word a founder's card uses
    expect(headlinePrefix(2027, "Economics and Statistics & Data Science", now)).toBe("Senior, economics.");
    expect(headlinePrefix(2027, "Environmental Studies", now)).toBe("Senior, social sciences.");
    expect(headlinePrefix(2027, "American Studies", now)).toBe("Senior, humanities.");
    expect(headlinePrefix(2027, "East Asian Studies", now)).toBe("Senior, humanities.");
    expect(headlinePrefix(2027, "Film and Media Studies", now)).toBe("Senior, arts.");
    expect(headlinePrefix(2027, "Urban Studies", now)).toBe("Senior, social sciences.");
    expect(headlinePrefix(2027, "Cognitive Science", now)).toBe("Senior, social sciences.");
    expect(headlinePrefix(2027, "Applied Mathematics", now)).toBe("Senior, math and data.");
  });
});

describe("headline rules", () => {
  it("flags the school as a place, filler adjectives, and empty or class-year tails", () => {
    const bad = headlineHits("Built scalable software and AI agents while leading product teams at an Ivy League university.");
    expect(bad.map((p) => p.detail).join(" ")).toMatch(/Ivy League/);
    expect(bad.map((p) => p.detail).join(" ")).toMatch(/university/);
    expect(bad.map((p) => p.detail).join(" ")).toMatch(/scalable/);
    expect(headlineHits("").length).toBeGreaterThan(0);
    expect(headlineHits("Senior economics student who analyzed tipping data.").length).toBeGreaterThan(0);
    expect(headlineHits("Built and deployed multiple AI-driven applications for scheduling.").map((p) => p.detail).join(" ")).toMatch(/multiple.*AI-driven|AI-driven.*multiple/);
  });
  it("passes a plain headline that names the work", () => {
    expect(headlineHits("Built a billing SDK and an invoice-checking service at a fintech startup, and led product for a laptop maker's input features.")).toEqual([]);
    expect(checkHeadline("Junior, engineering.", "Built automated lab instruments and low-power research hardware.", [])).toEqual([]);
    expect(checkHeadline("Senior, quantitative.", "", []).length).toBeGreaterThan(0);
  });
});

describe("work summaries have no subject", () => {
  it("drops the student, candidate, he, she and they before a past-tense verb", () => {
    expect(dropSubject("A tool that parses syllabus PDFs into Google Calendar events. The student built the core extraction pipeline.")).toBe("A tool that parses syllabus PDFs into Google Calendar events. Built the core extraction pipeline.");
    expect(dropSubject("A voice agent. They also improved latency.")).toBe("A voice agent. Also improved latency.");
    expect(dropSubject("She has shipped two releases.")).toBe("Shipped two releases.");
    expect(dropSubject("The candidate led a team of four.")).toBe("Led a team of four.");
    expect(dropSubject("The student was responsible for the parser.")).toBe("Responsible for the parser.");
  });
  it("splits a mid-sentence 'where the student built'", () => {
    expect(dropSubject("An open-source evaluation framework for language models where the student built the core engine and managed CI.")).toBe("An open-source evaluation framework for language models. Built the core engine and managed CI.");
  });
  it("leaves everything else alone", () => {
    for (const t of [
      "A neural network built from scratch with custom backpropagation and He initialization.",
      "Wrote an article on onboarding patterns and their impact on activation.",
      "They are used by hundreds of students each term.",
      "",
    ])
      expect(dropSubject(t)).toBe(t);
  });
});

describe("plain hyphens", () => {
  it("turns long dashes into plain hyphens, keeping spacing", () => {
    expect(plainDashes("Billing SDK — Tabs AI")).toBe("Billing SDK - Tabs AI");
    expect(plainDashes("2019–2021")).toBe("2019-2021");
    expect(plainDashes("Built it—fast")).toBe("Built it-fast");
    expect(plainDashes("a−b ‐ c")).toBe("a-b - c");
    expect(plainDashes("no dashes here")).toBe("no dashes here");
  });
});

describe("majors as identifying terms", () => {
  it("bans a double major's phrase and pair, never a single major", () => {
    const t = majorTerms("Physics and Philosophy");
    expect(t).toEqual(expect.arrayContaining(["Physics and Philosophy", "Philosophy and Physics", "Physics & Philosophy"]));
    expect(majorTerms("Economics")).toEqual([]);
    expect(majorTerms("Computer Science")).toEqual([]);
    expect(majorTerms("Economics and Statistics & Data Science")).toEqual(expect.arrayContaining(["Economics and Statistics & Data Science", "Statistics & Data Science and Economics"]));
    expect(majorTerms("Economics and Statistics & Data Science")).not.toContain("Economics");
  });
  it("makes a headline that repeats a rare double major fail, and leaves a field word alone", () => {
    const terms = lintTerms({ name: "Jane Roe", email: "jane@example.edu", githubHandles: [], sourceHosts: [], workLabels: [], orgs: [], extra: majorTerms("Physics and Philosophy") });
    expect(checkHeadline("Senior, sciences.", "Completed a thesis for a double major in Physics and Philosophy.", terms).some((p) => p.kind === "identity")).toBe(true);
    const econ = lintTerms({ name: "Jane Roe", email: "jane@example.edu", githubHandles: [], sourceHosts: [], workLabels: [], orgs: [], extra: majorTerms("Economics and Statistics & Data Science") });
    expect(checkHeadline("Senior, economics.", "Built an economics model of tipping and interviewed café owners about invoicing.", econ)).toEqual([]);
  });
});
