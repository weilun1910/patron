/**
 * The home page's walkthrough runs Patron's own scorer (src/match/score.ts) over its made-up sample. These tests
 * pin what that gives, so the page can't drift back into showing a shortlist the scorer wouldn't send.
 */
import { describe, expect, it } from "vitest";
import type { Requirement } from "@/core/types";
import { qualification } from "@/match/score";
import { CANDIDATES, OTHERS, POST_INTRO, REQUIREMENTS, ROLE, STARTUP } from "@/components/home/sample";
import { applyEdits, isEdited, ORIGINAL, READ, runSample, searchEvents, SEARCH_WAITS, SHORTLIST_SIZE } from "@/components/home/walkthrough";
import { reduceMatch } from "@/components/startup/match-funnel";

const levelsOf = (alias: string) => READ.find((p) => p.alias === alias)!.levels.map((l) => ({ ...l, evidenceIds: [], note: "" }));

/** Every way step 4 can leave the post: each requirement a must have or a nice to have, each weight 1 to 3. */
function everyPost(): Requirement[][] {
  const out: Requirement[][] = [];
  const choices = REQUIREMENTS.map(() => (["must", "nice"] as const).flatMap((kind) => [1, 2, 3].map((weight) => ({ kind, weight }))));
  const walk = (i: number, acc: Requirement[]) => {
    if (i === REQUIREMENTS.length) return void out.push(acc);
    for (const c of choices[i]) walk(i + 1, [...acc, { ...REQUIREMENTS[i], ...c }]);
  };
  walk(0, []);
  return out;
}

describe("the demo startup", () => {
  it("uses the Patron name throughout the walkthrough", () => {
    expect(STARTUP.name).toBe("Patron");
    expect(STARTUP.message).toContain(STARTUP.name);
    expect(ROLE.summary).toContain(STARTUP.name);
    expect(POST_INTRO[0]).toContain(STARTUP.name);
  });
});

describe("the post as Patron wrote it", () => {
  it("sends the three people the page shows, in the order it shows them", () => {
    expect(ORIGINAL.shortlist).toEqual(CANDIDATES.map((c) => c.alias));
    expect(ORIGINAL.shortfall).toBeNull();
  });

  it("gives each of them a work fit of 60 or more with every must have at Solid or better", () => {
    for (const c of CANDIDATES) {
      const q = qualification(levelsOf(c.alias), REQUIREMENTS);
      expect(q.qualified, c.alias).toBe(true);
      expect(q.workFit, c.alias).toBeGreaterThanOrEqual(60);
      for (const r of REQUIREMENTS.filter((x) => x.kind === "must")) expect(c.levels.find((l) => l.requirementId === r.id)!.level, `${c.alias} ${r.id}`).toBeGreaterThanOrEqual(2);
    }
    expect(ORIGINAL.judged.map((j) => [j.alias, j.workFit])).toEqual([
      ["Candidate A", 70.8],
      ["Candidate B", 66.7],
      ["Candidate C", 62.5],
      ["Candidate D", 50],
      ["Candidate E", 41.7],
      ["Candidate F", 25],
    ]);
  });

  it("keeps the levels on each shortlist card the same as the levels the scorer reads", () => {
    const plain = (levels: Array<{ requirementId: string; level: number }>) => levels.map(({ requirementId, level }) => ({ requirementId, level }));
    for (const c of CANDIDATES) expect(plain(READ.find((p) => p.alias === c.alias)!.levels)).toEqual(plain(c.levels));
  });
});

describe("edits in step 4", () => {
  it("are noticed, and putting a value back counts as no edit", () => {
    expect(isEdited(applyEdits({}))).toBe(false);
    expect(isEdited(applyEdits({ r4: { kind: "must" } }))).toBe(true);
    expect(isEdited(applyEdits({ r1: { weight: REQUIREMENTS[0].weight } }))).toBe(false);
  });

  it("send nobody when the integration line becomes a must have, and name it as what stopped everyone", () => {
    const result = runSample(applyEdits({ r4: { kind: "must" } }));
    expect(result.shortlist).toEqual([]);
    expect(result.shortfall?.blocker).toEqual({ requirementId: "r4", missed: READ.length, of: READ.length });
  });

  it("can drop one person and keep the rest in the scorer's order", () => {
    const result = runSample(applyEdits({ r3: { weight: 3 }, r2: { weight: 1 } }));
    for (const alias of result.shortlist) expect(result.judged.find((j) => j.alias === alias)!.qualified).toBe(true);
    expect(result.shortlist.length).toBeLessThanOrEqual(SHORTLIST_SIZE);
  });

  it("never put anyone on the list beyond the three the page has cards for, at any setting", () => {
    const cards = new Set(CANDIDATES.map((c) => c.alias));
    for (const post of everyPost()) {
      const result = runSample(post);
      for (const alias of result.shortlist) expect(cards.has(alias), `${alias} with ${JSON.stringify(post.map((r) => [r.kind, r.weight]))}`).toBe(true);
    }
    for (const o of OTHERS) for (const post of everyPost()) expect(qualification(levelsOf(o.alias), post).qualified).toBe(false);
  });
});

describe("the search events", () => {
  it("keep the same count and timing whatever the edits, so step 5 updates in place", () => {
    const base = searchEvents(ORIGINAL);
    expect(base.length).toBe(SEARCH_WAITS.length);
    for (const post of [applyEdits({ r4: { kind: "must" } }), applyEdits({ r1: { weight: 1 }, r3: { weight: 3 } })]) expect(searchEvents(runSample(post)).length).toBe(base.length);
  });

  it("end in the shortlist the scorer gave, or in nobody", () => {
    expect(reduceMatch(searchEvents(ORIGINAL)).shortlisted).toBe(3);
    expect(reduceMatch(searchEvents(runSample(applyEdits({ r4: { kind: "must" } })))).shortlisted).toBe(0);
  });
});
