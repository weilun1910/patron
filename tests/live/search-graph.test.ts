/**
 * The search graph's plan and layout (src/components/live/search-graph-layout.ts): the picture of a search on the
 * homepage. Pure, so these run without a browser. A small search and a large one, at the band's stage and a phone's.
 */
import { describe, expect, it } from "vitest";
import type { RecCited, Recording, Step } from "../../src/core/recording";
import { textWidth } from "../../src/components/live/layout";
import { GRAPH_WIDE, layoutGraph, paceSearchGraph, personBox, planSearch, searchGraphStages, type Box, type GraphLayout, type Level } from "../../src/components/live/search-graph-layout";

const QUOTES = [
  "It's now what our consulting club uses whenever a client hands us a folder of PDFs and wants a spreadsheet.",
  "Nine people in the lab use it now. As of 1 Dec 2026 it holds 14,212 captures going back to February.",
  "Weekly active users went from about 1,180 to 1,640. Some of that is midterms, so I'd call it suggestive.",
  "I tested it with 6 students in Figma prototypes, and had the same 6 try the current app's notification feature as a baseline.",
];
const REQS = [
  "Has built, tested, and shipped a functional software application that real users have interacted with",
  "Has built or integrated an AI model or agent into a software project to solve a specific problem",
  "Collaborated with others to refine a product idea from initial concept to a finished feature",
  "Designed or implemented interactive, complex interfaces such as infinite canvases or editors",
  "Written technical documentation or product explanations that helped others understand or use a system",
  "Ran a user study with real participants and changed the product because of what it found",
];

/** A finished search of `n` people against `r` requirements. Levels follow a fixed pattern, so nothing is random. */
function search(n: number, r: number, shortlist: number): Recording {
  const requirements = REQS.slice(0, r).map((text, i) => ({ id: `r${i + 1}`, text, kind: i < 2 ? ("must" as const) : ("nice" as const), weight: i < 2 ? 3 : 2 }));
  const aliases = Array.from({ length: n }, (_, i) => `Candidate ${String.fromCharCode(65 + i)}`);
  const left = Math.max(1, Math.round(n / 3));
  const steps: Step[] = [
    { kind: "role", at: 0, requirements, pool: n + left },
    { kind: "filter", at: 10, eligible: n, left: [{ reason: "Not open to this kind of role", count: left }] },
    { kind: "retrieval", at: 20, considered: n, kept: n },
  ];
  const cite = (i: number, k: number, priv = false): RecCited => ({ evidenceId: `ev_${i}_${k}`, quote: QUOTES[(i + k) % QUOTES.length], claim: "A claim", where: "Results", from: `work-${i}-${k % 2}`, trust: "verified", code: false, private: priv });
  aliases.forEach((a, i) => {
    steps.push({ kind: "judging", at: 30 + i, alias: a });
    requirements.forEach((req, k) => {
      const level = ((i * 7 + k * 3) % 4) as Level;
      const strong = i < shortlist ? (Math.max(level, 2) as Level) : level;
      steps.push({ kind: "level", at: 40 + i, alias: a, requirementId: req.id, level: strong, note: "A note", cited: strong >= 2 ? [cite(i, k, i === 1 && k === 0)] : [] });
    });
    steps.push({ kind: "judged", at: 50 + i, alias: a, clears: i < shortlist, shortOn: i < shortlist ? [] : ["r1"] });
  });
  steps.push({ kind: "shortlist", at: 90, aliases: aliases.slice(0, shortlist) }, { kind: "end", at: 100, ok: true, message: null });
  return {
    version: 1,
    kind: "search",
    runId: "public",
    status: "done",
    startedAt: "2026-12-09T15:00:00.000Z",
    finishedAt: "2026-12-09T15:00:01.000Z",
    ms: 1000,
    student: null,
    startup: { id: "startup", name: "Magic Patterns", isSample: true, copy: false },
    role: { id: "role", title: "Product Engineer" },
    people: aliases.map((alias, i) => ({ studentId: `person-${i + 1}`, name: alias, alias, isSample: true, terms: [] })),
    sources: [],
    pool: n + left,
    steps,
    notes: [],
  };
}

const plainLayout = (L: GraphLayout) => JSON.stringify(L, (_, v) => (v instanceof Map ? [...v.entries()] : v));
const onStage = (b: Box, w: number, h: number) => b.x >= -0.5 && b.y >= -0.5 && b.x + b.w <= w + 0.5 && b.y + b.h <= h + 0.5;
const meets = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const show = (name: string, b: Box) => `${name} ${Math.round(b.x)},${Math.round(b.y)} ${Math.round(b.w)}x${Math.round(b.h)}`;

/** Every word on screen in the settled picture, named, with the box it takes. */
function settledWords(rec: Recording, L: GraphLayout, tall: boolean): Array<[string, Box]> {
  const plan = planSearch(rec);
  const words: Array<[string, Box]> = [
    ["startup", L.post.startup],
    ["title", L.post.title],
    ...L.groups.map((g, i): [string, Box] => [`group ${i}`, g]),
    ...[...L.reqs.entries()].map(([id, r]): [string, Box] => [`requirement ${id}`, r.label]),
  ];
  for (const [alias, p] of L.people) {
    if (tall) {
      // On a phone each person is a letter under their dot.
      const w = textWidth(alias.replace(/^Candidate /, ""), 11);
      words.push([alias, { x: p.node.x - w / 2, y: p.node.y + 10, w, h: 14 }]);
    } else words.push([alias, personBox(p.node)]);
  }
  const hero = plan.hero ? L.reading.get(plan.hero.at) : undefined;
  if (hero) words.push(["the held sentence", hero]);
  return words;
}

const CASES = [
  { name: "a small search, 3 people and 2 requirements", rec: () => search(3, 2, 1) },
  { name: "a large search, 12 people and 6 requirements", rec: () => search(12, 6, 3) },
];

describe("the search graph", () => {
  for (const c of CASES) {
    describe(c.name, () => {
      const stages = searchGraphStages(c.rec());
      for (const stage of [stages.wide, stages.tall]) {
        const where = `${stage.w} by ${stage.h}`;
        it(`lays the same recording out the same way every time, at ${where}`, () => {
          const a = layoutGraph(planSearch(c.rec()), stage);
          const b = layoutGraph(planSearch(structuredClone(c.rec())), stage);
          expect(plainLayout(a)).toBe(plainLayout(b));
        });

        it(`keeps every node and every word on the stage, at ${where}`, () => {
          const rec = c.rec();
          const L = layoutGraph(planSearch(rec), stage);
          const { w, h } = L.stage;
          const pts: Array<[string, { x: number; y: number }]> = [
            ["post", L.post.node],
            ...[...L.reqs.entries()].flatMap(([id, r]): Array<[string, { x: number; y: number }]> => [
              [`requirement ${id}`, r.node],
              [`port ${id}`, r.port],
            ]),
            ...[...L.people.entries()].map(([id, p]): [string, { x: number; y: number }] => [id, p.node]),
            ...[...L.works.entries()].map(([id, p]): [string, { x: number; y: number }] => [id, p.node]),
            ...L.pool.map((p, i): [string, { x: number; y: number }] => [`pool ${i}`, p]),
          ];
          expect(pts.filter(([, p]) => !(p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h)).map(([n]) => n)).toEqual([]);
          const words = [...settledWords(rec, L, stage.tall), ...[...L.reading.entries()].map(([at, b]): [string, Box] => [`sentence at ${at}`, b])];
          expect(words.filter(([, b]) => !onStage(b, w, h)).map(([n, b]) => show(n, b))).toEqual([]);
        });

        it(`never sets one word over another in the settled picture, at ${where}`, () => {
          const rec = c.rec();
          const L = layoutGraph(planSearch(rec), stage);
          const words = settledWords(rec, L, stage.tall);
          const clash: string[] = [];
          for (let i = 0; i < words.length; i++) for (let j = i + 1; j < words.length; j++) if (meets(words[i][1], words[j][1])) clash.push(`${show(...words[i])} meets ${show(...words[j])}`);
          expect(clash).toEqual([]);
        });
      }

      it("keeps the held sentence clear of every dot", () => {
        const rec = c.rec();
        const plan = planSearch(rec);
        const L = layoutGraph(plan, GRAPH_WIDE);
        const hero = plan.hero ? L.reading.get(plan.hero.at) : undefined;
        expect(hero).toBeDefined();
        const dots = [...L.people.values()].map((p) => p.node);
        expect(dots.filter((d) => meets(hero!, { x: d.x - 6, y: d.y - 6, w: 12, h: 12 }))).toEqual([]);
      });

      it("shows its first line within eight seconds and loops in about half a minute", () => {
        const tl = paceSearchGraph(c.rec());
        const first = tl.beats.find((b) => b.step.kind === "level" && b.step.level >= 1);
        expect(first!.start).toBeLessThanOrEqual(8000);
        expect(tl.total).toBeLessThanOrEqual(36_000);
        expect(tl.beats.map((b) => b.index)).toEqual(c.rec().steps.map((_, i) => i));
      });
    });
  }

  it("never reads out a sentence marked private, and holds a path from the top of the shortlist", () => {
    const rec = search(12, 6, 3);
    const plan = planSearch(rec);
    for (const l of plan.levels) if (plan.spoken.has(l.at)) expect(l.cite?.private).toBe(false);
    expect(plan.hero?.alias).toBe("Candidate A");
    expect(plan.featured.size).toBeLessThanOrEqual(3);
  });

  it("still holds the closest path when nobody makes the shortlist", () => {
    const rec = search(5, 5, 0);
    const plan = planSearch(rec);
    expect(plan.shortlist).toEqual([]);
    expect(plan.hero).not.toBeNull();
  });
});
