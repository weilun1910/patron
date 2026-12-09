/**
 * The recording format's pure parts: aliases, hiding names, and pacing a replay into 40 to 60 seconds. No database.
 */
import { describe, expect, it } from "vitest";
import { QUOTES_READ_ALOUD, REPLAY_MAX_MS, REPLAY_MIN_MS, Recording, beatAt, maskParts, maskPlain, nameTerms, pace, spokenDuration, studentAlias, type RecQuote, type Step } from "../../src/core/recording";

const quote = (i: number, text = `Quote number ${i} about the build.`): RecQuote => ({
  id: `ev_${i}`,
  artifactId: "art_1",
  sourceId: "src_1",
  claim: `Claim ${i}`,
  quote: text,
  where: "README",
  kind: "built",
  trust: "verified",
  status: "done",
  actor: "student",
  workId: null,
  code: false,
});

function profile(quotes: number): Recording {
  const steps: Step[] = [{ kind: "start", at: 0 }, { kind: "source", at: null, sourceId: "src_1" }];
  for (let i = 0; i < quotes; i++) steps.push({ kind: "quote", at: null, quote: quote(i) });
  steps.push({ kind: "source.done", at: null, sourceId: "src_1", quotes, unchanged: false, failed: null }, { kind: "grouping", at: null, quotes }, { kind: "end", at: 1400, ok: true, message: null });
  return {
    version: 1,
    kind: "profile",
    runId: "run_x",
    status: "done",
    startedAt: "2026-12-09T14:14:00.000Z",
    finishedAt: "2026-12-09T14:14:01.400Z",
    ms: 1400,
    student: { studentId: "stu_x", name: "Quinn Zephyrine", alias: "Student A", isSample: true, terms: ["Quinn Zephyrine", "Zephyrine", "Quinn"] },
    startup: null,
    role: null,
    people: [],
    sources: [{ id: "src_1", kind: "github_repo", title: "ledger", private: false }],
    pool: 0,
    steps,
    notes: [],
  };
}

describe("aliases and names", () => {
  it("gives students letters in order, past Z", () => {
    expect([0, 1, 25, 26, 27].map(studentAlias)).toEqual(["Student A", "Student B", "Student Z", "Student AA", "Student AB"]);
  });

  it("collects the words that name someone, longest first", () => {
    const t = nameTerms({ name: "Lena Fischbach", email: "lena.fischbach@yale.edu", handles: ["lfischbach"] });
    expect(t[0]).toBe("Lena Fischbach");
    expect(t).toEqual(expect.arrayContaining(["Lena", "Fischbach", "lfischbach", "lena.fischbach"]));
    // Two-letter parts would mask too much, so only the whole name counts.
    expect(nameTerms({ name: "Al Wu" })).toEqual(["Al Wu"]);
  });

  it("masks whole words only, in any case", () => {
    const terms = nameTerms({ name: "Lena Fischbach", handles: ["lfischbach"] });
    const parts = maskParts("lena wrote lfischbach/pagoda, not Helena or Lenard.", terms);
    expect(parts.filter((p) => p.masked).map((p) => p.text)).toEqual(["lena", "lfischbach"]);
    expect(maskPlain("Lena Fischbach built it", terms)).toBe("someone built it");
    expect(maskParts("Nothing here", terms)).toEqual([{ text: "Nothing here", masked: false }]);
  });

  it("validates a recording and rejects one that isn't", () => {
    expect(Recording.safeParse(profile(3)).success).toBe(true);
    expect(Recording.safeParse({ ...profile(3), version: 2 }).success).toBe(false);
    expect(Recording.safeParse({ ...profile(3), steps: [{ kind: "nonsense", at: 0 }] }).success).toBe(false);
  });
});

describe("pacing", () => {
  it("stretches a short run to at least 40 seconds and holds a long one to 60", () => {
    for (const n of [0, 2, 10, 40, 120, 400]) {
      const tl = pace(profile(n));
      expect(tl.total).toBeGreaterThanOrEqual(REPLAY_MIN_MS - tl.beats.length);
      expect(tl.total).toBeLessThanOrEqual(REPLAY_MAX_MS + tl.beats.length);
    }
  });

  it("shows the words of every quote in a small profile and of an even spread in a big one", () => {
    expect(pace(profile(12)).beats.filter((b) => b.spoken)).toHaveLength(12);
    const big = pace(profile(230));
    const spoken = big.beats.filter((b) => b.spoken);
    expect(spoken).toHaveLength(QUOTES_READ_ALOUD);
    // Spread across the whole build, not bunched at the start.
    const idx = spoken.map((b) => b.index);
    expect(idx[0]).toBeLessThan(10);
    expect(idx[idx.length - 1]).toBeGreaterThan(220);
  });

  it("is the same every time", () => {
    expect(pace(profile(77))).toEqual(pace(profile(77)));
  });

  it("keeps a live run at its natural pace, so later steps never move earlier ones", () => {
    const a = pace(profile(5), { live: true });
    const b = pace(profile(9), { live: true });
    expect(b.beats[3].start).toBe(a.beats[3].start);
  });

  it("finds the step playing at a time", () => {
    const tl = pace(profile(4));
    expect(beatAt(tl, -1)).toBe(-1);
    expect(beatAt(tl, 0)).toBe(0);
    expect(beatAt(tl, tl.beats[3].start + 1)).toBe(3);
    expect(beatAt(tl, tl.total + 10)).toBe(tl.beats.length - 1);
  });

  it("says durations in words", () => {
    expect(spokenDuration(1400)).toBe("1 second");
    expect(spokenDuration(4200)).toBe("4 seconds");
    expect(spokenDuration(98_000)).toBe("1 minute 38 seconds");
    expect(spokenDuration(120_000)).toBe("2 minutes");
  });
});

describe("plain", () => {
  it("drops Markdown marks from a prose quote and keeps the words", async () => {
    const { plain } = await import("../../src/components/live/frame");
    expect(plain("5. **Jan 2026, Hack the Stacks (24h).** `syllabot`, syllabus PDFs into your calendar.")).toBe("5. Jan 2026, Hack the Stacks (24h). syllabot, syllabus PDFs into your calendar.");
    expect(plain("## Results\n- cut p95 from 2.3 ms to 1.4 ms, see [the PR](https://example.com/pr/1)")).toBe("Results\ncut p95 from 2.3 ms to 1.4 ms, see the PR");
    expect(plain("a * b ** c stays as it is")).toBe("a * b ** c stays as it is");
  });
});
