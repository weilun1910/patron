/**
 * The column of thinking steps (src/components/live/script.ts) for a build that reads several sources at once, and
 * the note on a replay of an older build. Pure: no database, no browser.
 */
import { describe, expect, it } from "vitest";
import { linesUpTo } from "../../src/components/live/script";
import { REWRITTEN_NOTE, type RecQuote, type Recording, type Step } from "../../src/core/recording";

const quote = (id: string, sourceId: string): RecQuote => ({ id, artifactId: `art_${sourceId}`, sourceId, claim: "c", quote: `Words ${id}.`, where: "README", kind: "built", trust: "verified", status: "done", actor: "student", workId: null, code: false });

function rec(steps: Step[], notes: string[] = []): Recording {
  return {
    version: 1,
    kind: "profile",
    runId: "run_x",
    status: "done",
    startedAt: "2026-12-09T14:00:00.000Z",
    finishedAt: "2026-12-09T14:01:00.000Z",
    ms: 60_000,
    student: { studentId: "stu_x", name: "Quinn Zephyrine", alias: "Student A", isSample: true, terms: [] },
    startup: null,
    role: null,
    people: [],
    sources: [
      { id: "a", kind: "github_repo", title: "ledger", private: false },
      { id: "b", kind: "url", title: "Bookkeeping notes", private: false },
    ],
    pool: 0,
    steps,
    notes,
  };
}

// Two sources read at once, the way a build's events interleave them.
const together: Step[] = [
  { kind: "start", at: 0 },
  { kind: "source", at: 10, sourceId: "a" },
  { kind: "source", at: 20, sourceId: "b" },
  { kind: "artifact", at: 30, artifact: { id: "art_a2", sourceId: "a", kind: "repo", title: "importer.ts", trust: "verified" } },
  { kind: "quote", at: 40, quote: quote("q1", "a") },
  { kind: "quote", at: 50, quote: quote("q2", "b") },
  { kind: "quote", at: 60, quote: quote("q3", "a") },
  { kind: "source.done", at: 70, sourceId: "a", quotes: 2, unchanged: false, failed: null },
  { kind: "quote", at: 80, quote: quote("q4", "b") },
  { kind: "quote", at: 90, quote: quote("q5", "b") },
  { kind: "source.done", at: 100, sourceId: "b", quotes: 3, unchanged: false, failed: null },
  { kind: "grouping", at: 110, quotes: 5 },
];

describe("sources read at once", () => {
  it("keeps one line per source, so one finishing can't clear another's count", () => {
    // After the first source is done, the second is still counting.
    const mid = linesUpTo(rec(together), 8, false);
    expect(mid.map((l) => [l.text, l.sub ?? null, l.state])).toEqual([
      ["Starting Quinn's profile", "2 sources", "done"],
      ["Found 2 quotes in ledger", null, "done"],
      ["Reading the page Bookkeeping notes", "2 quotes so far", "now"],
    ]);
    const end = linesUpTo(rec(together), together.length - 1, false);
    expect(end.map((l) => [l.text, l.state])).toEqual([
      ["Starting Quinn's profile", "done"],
      ["Found 2 quotes in ledger", "done"],
      ["Found 3 quotes in Bookkeeping notes", "done"],
      ["Sorting 5 quotes into pieces of work", "now"],
    ]);
  });

  it("puts what was read under the source it came from", () => {
    const lines = linesUpTo(rec(together), 3, false);
    expect(lines.find((l) => l.text === "Reading the repo ledger")?.sub).toBe("importer.ts");
    expect(lines.find((l) => l.text === "Reading the page Bookkeeping notes")?.sub).toBeUndefined();
  });

  it("closes a source line that never said it was done once grouping starts", () => {
    const steps: Step[] = [{ kind: "start", at: 0 }, { kind: "source", at: 10, sourceId: "a" }, { kind: "quote", at: 20, quote: quote("q1", "a") }, { kind: "grouping", at: 30, quotes: 1 }];
    const lines = linesUpTo(rec(steps), 3, false);
    expect(lines.map((l) => l.state)).toEqual(["done", "done", "now"]);
  });
});

describe("a replay of an older build", () => {
  it("says first that it shows the profile as it is now", () => {
    const lines = linesUpTo(rec(together, [REWRITTEN_NOTE]), 1, false);
    expect(lines[0]).toEqual({ at: -1, state: "done", text: REWRITTEN_NOTE, tone: "quiet" });
    // Every line keeps its own place, so the list can key on it.
    const all = linesUpTo(rec(together, [REWRITTEN_NOTE]), together.length - 1, false);
    expect(new Set(all.map((l) => l.at)).size).toBe(all.length);
  });

  it("says nothing when the build is the latest", () => {
    expect(linesUpTo(rec(together, ["This run kept no step-by-step timings, so the steps follow the order Patron reads in."]), 1, false).some((l) => l.at === -1)).toBe(false);
  });
});

describe("a search's captions", () => {
  const search = (pool: number, eligible: number): Recording => ({
    ...rec([
      { kind: "role", at: 0, requirements: [{ id: "r1", text: "Has shipped an app", kind: "must", weight: 3 }], pool },
      { kind: "filter", at: 10, eligible, left: [{ reason: "Not open to this kind of role", count: pool - eligible }] },
    ]),
    kind: "search",
    student: null,
    pool,
  });

  it("calls the pool students", () => {
    expect(linesUpTo(search(11, 7), 1, true).at(-1)?.text).toBe("7 of 11 students can be considered");
    expect(linesUpTo(search(1, 1), 1, true).at(-1)?.text).toBe("1 of 1 student can be considered");
  });
});
