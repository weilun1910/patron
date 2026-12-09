/**
 * The search graph's plan and layout (src/components/live/search-graph-layout.ts): the picture of a search on the
 * homepage. Pure, so these run without a browser. A small search and a large one, at the band's stage and a phone's.
 */
import { describe, expect, it } from "vitest";
import { LEVEL_WORDS, type RecCited, type Recording, type Step } from "../../src/core/recording";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { publicRecording } from "../../src/core/public-recording";
import { GRAPH_MAX_W, GRAPH_MIN_W, READ_MAX, describeSearch, fitWords, forGraph, layoutGraph, paceSearchGraph, planSearch, readingAt, readingOf, readingText, searchGraphStage, shortLabel, type GraphLayout, type Level } from "../../src/components/live/search-graph-layout";
import savedSearch from "../../src/components/home/replay/sample-search.json";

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

const CASES = [
  { name: "a small search, 3 people and 2 requirements", rec: () => search(3, 2, 1) },
  { name: "a large search, 12 people and 6 requirements", rec: () => search(12, 6, 3) },
];

describe("the search graph", () => {
  for (const c of CASES) {
    describe(c.name, () => {
      for (const width of [GRAPH_MIN_W, 900, GRAPH_MAX_W]) {
        it(`lays the same recording out the same way every time, at ${width} wide`, () => {
          const a = layoutGraph(planSearch(c.rec()), width);
          const b = layoutGraph(planSearch(structuredClone(c.rec())), width);
          expect(plainLayout(a)).toBe(plainLayout(b));
        });

        it(`keeps everything on the stage, in its own column, at a size that reads, at ${width} wide`, () => {
          const plan = planSearch(c.rec());
          const L = layoutGraph(plan, width);
          // Drawn at the width it is given, so a pixel of type is a pixel on screen.
          expect(L.stage.w).toBe(width);
          expect(L.band.px).toBeGreaterThanOrEqual(19);
          expect(L.namePx).toBeGreaterThanOrEqual(14);
          const workX = Math.min(...[...L.works.values()].map((w) => w.x));
          const personX = Math.min(...[...L.people.values()].map((p) => p.slot.x));
          expect(L.post.title.x + L.post.title.w).toBeLessThan(L.post.node.x);
          for (const [id, r] of L.reqs) {
            expect(r.label.px, id).toBeGreaterThanOrEqual(13.5);
            expect(r.label.lines.length, id).toBeLessThanOrEqual(2);
            expect(r.label.x, id).toBeGreaterThan(L.post.node.x);
            expect(r.port.x, id).toBeLessThan(workX - 10);
            expect(r.label.y, id).toBeGreaterThanOrEqual(L.top);
            expect(r.label.y + r.label.h, id).toBeLessThanOrEqual(L.bottom);
          }
          expect(workX).toBeLessThan(personX - 20);
          for (const [alias, p] of L.people) {
            for (const at of [p.slot, p.rest]) {
              expect(at.y, alias).toBeGreaterThan(L.top + 20);
              expect(at.y, alias).toBeLessThanOrEqual(L.bottom);
              expect(at.x + 14 + L.nameW, alias).toBeLessThanOrEqual(width);
            }
          }
          // The shortlist comes to rest above everyone else, in order.
          const rest = (alias: string) => L.people.get(alias)!.rest.y;
          const listed = plan.people.filter((p) => p.rank > 0).sort((x, y) => x.rank - y.rank);
          const others = plan.people.filter((p) => p.rank === 0);
          listed.forEach((p, i) => i > 0 && expect(rest(p.alias)).toBeGreaterThan(rest(listed[i - 1].alias) + 40));
          if (listed.length) for (const o of others) expect(rest(o.alias)).toBeGreaterThan(rest(listed[listed.length - 1].alias) + 40);
          for (const w of L.works.values()) {
            expect(w.y).toBeGreaterThan(L.top);
            expect(w.y).toBeLessThan(L.bottom);
          }
          expect(L.band.y).toBeGreaterThan(L.bottom);
          expect(L.band.y + L.band.h).toBeLessThanOrEqual(L.stage.h);
          expect(L.band.textX + L.band.textW).toBeLessThanOrEqual(width);
        });
      }
    });
  }

  it("changes to a column where the wide graph's type would shrink, with no jump in size either side", () => {
    const stage = searchGraphStage(search(7, 5, 2));
    // Player widths at 390, 600, 680 and 760 pixel viewports: the column, which flows at the page's own type sizes.
    for (const w of [310, 520, 584, 664, GRAPH_MIN_W - 1]) expect(stage(w), String(w)).toBeNull();
    // From there up the graph is laid out for the width it gets, never scaled down to fit.
    for (const w of [GRAPH_MIN_W, 804, 1000, GRAPH_MAX_W]) expect(stage(w)?.w, String(w)).toBe(w);
    expect(stage(1600)?.w).toBe(GRAPH_MAX_W);
  });

  it("cuts a requirement to a line or two at a clause, never inside a word", () => {
    for (const text of REQS) {
      const short = shortLabel(text);
      const whole = text.replace(/^Has /, "");
      expect(short.length).toBeLessThanOrEqual(62);
      expect(whole.toLowerCase().startsWith(short.replace(/\.\.\.$/, "").toLowerCase())).toBe(true);
      const next = whole[short.replace(/\.\.\.$/, "").length];
      expect(next === undefined || /[\s,;(]/.test(next), short).toBe(true);
    }
    expect(shortLabel(REQS[1])).toBe("Built or integrated an AI model or agent");
  });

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

/* ---- what a visitor's browser is sent ---- */

/** The plan with everything a trim may rename taken out: evidence ids and the names of pieces of work. */
function shape(rec: Recording) {
  const plan = planSearch(rec);
  const workNo = new Map<string, number>();
  const work = (id: string | null) => (id === null ? null : (workNo.get(id) ?? workNo.set(id, workNo.size).get(id)!));
  return {
    reqs: plan.reqs,
    people: plan.people.map((p) => ({ ...p, final: [...p.final] })),
    levels: plan.levels.map((l) => ({ at: l.at, alias: l.alias, reqId: l.reqId, level: l.level, lifted: l.lifted, work: work(l.workId), hasCite: !!l.cite })),
    works: plan.works.map((w) => ({ work: work(w.id), alias: w.alias, at: w.at, reqs: w.reqs })),
    shortlist: plan.shortlist,
    featured: [...plan.featured].sort(),
    spoken: [...plan.spoken].sort((a, b) => a - b),
    gaps: [...plan.gaps].sort((a, b) => a - b),
    read: plan.levels.filter((l) => plan.spoken.has(l.at) || l === plan.hero || plan.best.get(l.alias) === l).map((l) => (l.cite && !l.cite.private ? l.cite.quote : "")),
    best: [...plan.best].map(([alias, l]) => [alias, l.at, l.reqId]),
    hero: plan.hero ? { at: plan.hero.at, alias: plan.hero.alias, reqId: plan.hero.reqId, quote: plan.hero.cite?.quote ?? "" } : null,
    pace: paceSearchGraph(rec).total,
  };
}

/** Every string anywhere in a value. */
function strings(v: unknown, out: string[] = []): string[] {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) for (const x of v) strings(x, out);
  else if (v && typeof v === "object") for (const x of Object.values(v)) strings(x, out);
  return out;
}

describe("what the homepage sends for the search graph", () => {
  const full = publicRecording(savedSearch);
  const sent = forGraph(full);

  it("draws the same graph as the whole recording", () => {
    expect(shape(sent)).toEqual(shape(full));
    for (const c of [search(3, 2, 1), search(12, 6, 3), search(5, 3, 0)]) expect(shape(forGraph(c))).toEqual(shape(c));
  });

  it("trimming twice changes nothing more", () => {
    expect(forGraph(sent)).toEqual(sent);
  });

  it("keeps the words of only the sentences it reads out", () => {
    const plan = planSearch(sent);
    // What it reads: the sentences it plays, and the best one of each person a visitor can pick at rest.
    const read = new Set(plan.spoken);
    if (plan.hero) read.add(plan.hero.at);
    for (const l of plan.best.values()) read.add(l.at);
    expect(plan.best.size).toBeLessThanOrEqual(3);
    for (const alias of plan.shortlist.slice(0, 3)) expect(readingOf(plan, alias)?.kind, alias).toBe("quote");
    let withWords = 0;
    sent.steps.forEach((s, i) => {
      const cited = s.kind === "level" ? [s.cited] : s.kind === "second_look" ? s.lifted.map((l) => l.cited) : [];
      for (const list of cited) {
        expect(list.length).toBeLessThanOrEqual(1);
        for (const c of list) {
          expect(c.claim).toBe("");
          expect(c.where).toBe("");
          expect(c.from).toMatch(/^work-\d+$/);
          expect(c.evidenceId).toMatch(/^e\d+$/);
          if (c.quote) {
            withWords++;
            expect(read.has(i)).toBe(true);
          }
        }
      }
      if (s.kind === "level") expect(s.note).toBe("");
      if (s.kind === "second_look") for (const l of s.lifted) expect(l.passage).toBe("");
      if (s.kind === "filter") expect(s.left).toEqual([]);
    });
    expect(withWords).toBeGreaterThan(0);
    expect(withWords).toBeLessThanOrEqual(4);
    expect(sent.sources).toEqual([]);
  });

  it("names no sample student, by name or by handle", () => {
    const dir = join(__dirname, "../../fixtures/students");
    const words = new Set<string>();
    // The real student's folder is never opened. The public form refuses a search with a real student in it anyway.
    for (const d of readdirSync(dir, { withFileTypes: true })) {
      if (!d.isDirectory() || d.name === "felix") continue;
      const student = JSON.parse(readFileSync(join(dir, d.name, "student.json"), "utf8")) as { name: string; email?: string; sources?: Array<{ url?: string }> };
      const parts = student.name.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
      for (const w of parts) words.add(w);
      if (parts.length > 1) {
        words.add(parts[0][0] + parts[parts.length - 1]);
        words.add(parts.join(""));
        words.add(parts.join("-"));
      }
      if (student.email) words.add(student.email.split("@")[0].toLowerCase());
      for (const s of student.sources ?? []) {
        const handle = /github\.com\/([^/?#]+)/i.exec(s.url ?? "")?.[1];
        if (handle) words.add(handle.toLowerCase());
      }
    }
    expect(words.size).toBeGreaterThan(20);
    const text = strings(sent).join("\n").toLowerCase();
    const found = [...words].filter((w) => new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`).test(text));
    expect(found).toEqual([]);
  });
});

/* ---- the review's High findings ---- */

describe("which sentence a requirement shows", () => {
  const cited = (id: string, quote: string, claim: string): RecCited => ({ evidenceId: id, quote, claim, where: "README", from: "A repo", trust: "verified", code: false, private: false });
  const usage = cited("ev_usage", "Since the fall launch 97 people have access, and about 60 people used it in a typical week in September.", "97 people have access to the app");
  const agent = cited("ev_agent", "Wrench, a voice agent for apartment maintenance calls. 2nd overall and Best Use of Voice AI.", "Built a voice agent on an AI model");

  it("picks the passage that fits the requirement, where the judge cited the same strong one first under both", () => {
    const rec = search(1, 2, 1);
    rec.steps = rec.steps.map((s): Step => (s.kind !== "level" ? s : { ...s, level: 3, cited: s.requirementId === "r1" ? [usage] : [usage, agent] }));
    const plan = planSearch(rec);
    const shown = (req: string) => plan.levels.find((l) => l.reqId === req)?.cite?.evidenceId;
    expect(shown("r1")).toBe("ev_usage");
    expect(shown("r2")).toBe("ev_agent");
    // The judge's levels stay as recorded.
    expect(plan.levels.map((l) => l.level)).toEqual([3, 3]);
  });

  it("never picks a passage it can't read out over one it can", () => {
    const rec = search(1, 2, 1);
    const hidden = { ...agent, evidenceId: "ev_private", private: true };
    rec.steps = rec.steps.map((s): Step => (s.kind !== "level" ? s : { ...s, level: 3, cited: [hidden, usage] }));
    for (const l of planSearch(rec).levels) expect(l.cite?.evidenceId).toBe("ev_usage");
  });

  it("on the shipped search, reads a sentence about the requirement it sits under", () => {
    const plan = planSearch(publicRecording(savedSearch));
    const ai = plan.reqs.find((r) => /AI model or agent/.test(r.text));
    const shipped = plan.reqs.find((r) => /real users/.test(r.text));
    expect(ai && shipped).toBeTruthy();
    const a = (req: string) => plan.levels.find((l) => l.alias === "Candidate A" && l.reqId === req)?.cite;
    // The same person, two must-haves, two different passages: usage under the one about users, the agent under AI.
    expect(a(ai!.id)?.quote).toMatch(/voice agent/i);
    expect(a(shipped!.id)?.quote).toMatch(/people (have access|used it)/i);
    expect(a(ai!.id)?.evidenceId).not.toBe(a(shipped!.id)?.evidenceId);
  });
});

describe("a must-have with nothing behind it", () => {
  const plan = planSearch(publicRecording(savedSearch));
  const gap = [...plan.gaps][0];

  it("takes over from the sentence before it, in what is read and in the words under it", () => {
    expect(gap).toBeDefined();
    const before = readingAt(plan, gap - 1);
    const at = readingAt(plan, gap);
    expect(before?.kind).toBe("quote");
    expect(at?.kind).toBe("gap");
    expect(at?.level.at).toBe(gap);
    expect(at?.level.alias).toBe(before?.level.alias);
    expect(at?.level.reqId).not.toBe(before?.level.reqId);
    expect(fitWords(plan, at!.level)).toBe("Not shown for this must-have");
    // It holds until that person is judged, so "Strong" never comes back over the gap.
    const person = plan.people.find((p) => p.alias === at!.level.alias)!;
    for (let i = gap; i <= person.judgedAt; i++) expect(readingAt(plan, i)?.kind, String(i)).toBe("gap");
  });

  it("names the kind of requirement from the requirement itself", () => {
    const nice = plan.levels.find((l) => l.level >= 2 && !plan.reqs.find((r) => r.id === l.reqId)?.must)!;
    const must = plan.levels.find((l) => l.level >= 2 && plan.reqs.find((r) => r.id === l.reqId)?.must)!;
    expect(fitWords(plan, nice)).toBe(`${LEVEL_WORDS[nice.level]} on this nice-to-have`);
    expect(fitWords(plan, must)).toBe(`${LEVEL_WORDS[must.level]} on this must-have`);
  });

  it("reads the top person's proof once the shortlist is in", () => {
    expect(readingAt(plan, plan.shortlistAt)).toEqual(readingOf(plan, plan.shortlist[0]));
    expect(readingAt(plan, plan.endAt)?.level.alias).toBe(plan.shortlist[0]);
  });
});

describe("the search in words, for a screen reader", () => {
  it("says each path in a sentence: the requirement, the level, the sentence and whose it is", () => {
    const plan = planSearch(forGraph(publicRecording(savedSearch)));
    const said = describeSearch(plan);
    expect(said[0]).toBe("Patron read the work of 7 of 11 students for Product Engineer at Magic Patterns and shortlisted Candidate C and Candidate A.");
    expect(plan.best.size).toBe(2);
    for (const [alias, l] of plan.best) {
      const line = said.find((s) => s.startsWith(`${alias} is shortlisted.`));
      const req = plan.reqs.find((r) => r.id === l.reqId)!;
      expect(line, alias).toBeDefined();
      expect(line).toContain(`For the ${req.must ? "must-have" : "nice-to-have"} "${req.label}"`);
      expect(line).toContain(`rated them ${LEVEL_WORDS[l.level]}`);
      expect(line).toContain(readingText(l.cite?.quote ?? "", READ_MAX));
    }
    expect(said.filter((s) => /Patron found nothing in their work for the must-have/.test(s))).toHaveLength(plan.gaps.size);
  });
});
