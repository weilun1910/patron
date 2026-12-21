/**
 * What a founder reads before a student says yes, in the demo and the sample dashboards. Every card handed over
 * before an approved intro uses lines written for that moment: no name, email, title, link, exact quote or exact
 * count. An approved intro opens the full card for the role that got the yes, and for no other role.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { INITIAL_SAMPLE, SAMPLE_EMAILS, SAMPLE_ROLE_ID as SAMPLE_ROLE, type SampleState } from "@/core/patron-sample";
import { anonymityIssues, buildIdentityTerms, numberIssues } from "@/match/lint";
import { founderCard, unwritten } from "@/components/demo/anonymous";
import { anonymousCard, candidateCard, matchDemo, type MatchOptions } from "@/components/demo/matching";
import { MAYA_CARD, founderShortlist, mayaVisible } from "@/components/demo/reveal";
import * as demo from "@/components/demo/state";
import * as sample from "@/components/sample/workflow";
import { ARTIFACTS, CANDIDATES, EVIDENCE, LINKED, NODES, SOURCES, STUDENT, WORK_IDS, type SampleCandidate } from "@/components/home/sample";
import type { Edits } from "@/components/home/walkthrough";

/** Taken before anything below runs, to show the fixtures are never changed. */
const PRISTINE = JSON.stringify(CANDIDATES);

const MAYA: MatchOptions = { published: true, excludedSources: [], excludedWork: [], openTo: "Either", noteOn: true, roleType: "full_time", edits: {} };
const ALL_SOURCES = SOURCES.map((s) => s.id);
const ALL_WORK: string[] = Object.values(WORK_IDS);
const D = "Candidate D";
const subsets = <T>(items: T[]): T[][] => items.reduce<T[][]>((sets, item) => sets.flatMap((set) => [set, [...set, item]]), [[]]);

/** Every card the shared search, the demo preview and the sample can produce, before anything is taken out. */
const WRITTEN = (() => {
  const all = new Map<string, SampleCandidate>();
  const add = (card: SampleCandidate | null | undefined) => {
    if (card) all.set(JSON.stringify(card), card);
  };
  CANDIDATES.forEach(add);
  const posts: Edits[] = [{}, { r2: { kind: "nice" } }];
  for (const sources of subsets(ALL_SOURCES))
    for (const work of subsets(ALL_WORK)) {
      add(candidateCard({ excludedSources: sources, excludedWork: work }));
      add(mayaVisible(sources, work).card);
      add(sample.janeCard(sample.setExcludedWork(sample.setExcludedSources(sample.addResume(INITIAL_SAMPLE), sources), work)));
      for (const noteOn of [true, false]) for (const edits of posts) matchDemo({ ...MAYA, excludedSources: sources, excludedWork: work, noteOn, edits }).shortlist.forEach(add);
    }
  return [...all.values()];
})();

/* ---------- what counts as safe ---------- */

const NAMES = /\b(Maya|Ferreira|Jane|Doe|Omar|Haddad)\b/;
const COUNT_WORDS =
  /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|both|dozen|dozens|twice|year|years)\b/i;
/** The one sentence with figures a founder may read. It counts requirements, never anything about the person. */
const AGGREGATE = /^Shows [0-4] of 4 requirements in work Patron read\.$/;
/** What QA found on anonymous cards, and the same kind of thing on the other cards. */
const QA = ["three clinics", "six shifts", "18%", "7%", "300+", "20 students", "900 students", "two sessions", "two lab sessions", "two semesters", "150+", "100+", "40 of", "60 hospital", "seven taps", "both sessions", "both semesters", "a year"];
const TITLES = [
  ...CANDIDATES.flatMap((c) => c.why.flatMap((w) => w.evidence.filter((e) => e.title !== e.sourceType).map((e) => e.title))),
  ...ARTIFACTS.flatMap((a) => (a.title ? [a.title] : [])),
  ...NODES.filter((n) => n.type === "project" || n.type === "course" || n.type === "experience").map((n) => n.label),
];
const BANNED = [STUDENT.email, SAMPLE_EMAILS.students, "@", "http", ".example", "clinic-scheduler", "swapbot", "dining", ".pdf", ".md", "endowment", "triage", ...TITLES];

const maya = buildIdentityTerms({
  name: STUDENT.name,
  email: STUDENT.email,
  handles: ["maya-f"],
  hosts: LINKED.filter((l) => l.kind === "link").map((l) => l.typed),
  workLabels: NODES.filter((n) => n.type === "project" || n.type === "course" || n.type === "experience").map((n) => n.label),
  artifactTitles: [...MAYA_CARD.why.flatMap((w) => w.evidence.map((e) => e.title)), ...ARTIFACTS.flatMap((a) => (a.title ? [a.title] : []))],
  extra: ["clinic-scheduler"],
});
const named = (name: string, email: string) => buildIdentityTerms({ name, email, handles: [], hosts: [], workLabels: [], artifactTitles: [], extra: [] });
const EVERYONE = [maya, named("Jane Doe", SAMPLE_EMAILS.students), named("Omar Haddad", "")];

/** Five words in a row from any quote count as quoting it. */
const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9'%+-]+/g, " ").trim().split(/\s+/).filter(Boolean);
const runs = (s: string) => {
  const w = words(s);
  return w.slice(0, Math.max(0, w.length - 4)).map((_, i) => w.slice(i, i + 5).join(" "));
};
const QUOTES = [...EVIDENCE.flatMap((e) => (e.quote ? [e.quote] : [])), ...CANDIDATES.flatMap((c) => c.why.flatMap((w) => w.evidence.flatMap((e) => (e.quote ? [e.quote] : []))))];
const QUOTED = new Set(QUOTES.flatMap(runs));

const lines = (card: SampleCandidate) =>
  [card.alias, card.headline, ...card.why.flatMap((w) => [w.text, ...w.evidence.flatMap((e) => [e.sourceType, e.description, e.title, e.quote ?? ""])]), ...card.levels.map((l) => l.note), ...card.gaps].filter(Boolean);

function expectSafe(card: SampleCandidate, at = card.alias) {
  for (const e of card.why.flatMap((w) => w.evidence)) {
    expect(e.quote, at).toBeNull();
    expect(e.title, at).toBe(e.sourceType);
  }
  const text = JSON.stringify(card);
  for (const word of BANNED) expect(text.toLowerCase(), `${at} ${word}`).not.toContain(word.toLowerCase());
  for (const phrase of QA) expect(text, `${at} ${phrase}`).not.toContain(phrase);
  for (const quote of QUOTES) expect(text, `${at} ${quote}`).not.toContain(quote);
  for (const line of lines(card)) {
    const where = `${at}: ${line}`;
    expect(line, where).not.toMatch(NAMES);
    if (!AGGREGATE.test(line)) {
      expect(line, where).not.toMatch(/\d/);
      expect(line, where).not.toMatch(COUNT_WORDS);
    }
    expect(line, where).toMatch(/^[\x20-\x7E’]+$/);
    expect(line, where).not.toMatch(/[;:]/);
    expect(numberIssues(line), where).toEqual([]);
    for (const terms of EVERYONE) expect(anonymityIssues(line, terms), where).toEqual([]);
    expect(runs(line).filter((run) => QUOTED.has(run)), where).toEqual([]);
  }
}

/* ---------- the helper ---------- */

describe("the anonymous card", () => {
  it("covers Candidate A's readings and B, C and D", () => {
    expect(new Set(WRITTEN.map((c) => c.alias))).toEqual(new Set(["Candidate A", "Candidate B", "Candidate C", D]));
    expect(WRITTEN.filter((c) => c.id === MAYA_CARD.id).length).toBeGreaterThan(4);
  });

  it("has a written version of every line on every card the sample can produce", () => {
    for (const card of WRITTEN) expect(unwritten(card), `${card.alias} ${card.headline}`).toEqual([]);
  });

  it("names nobody and carries no title, link, quote or exact count, on any card", () => {
    for (const card of WRITTEN) expectSafe(founderCard(card), `${card.alias} ${card.headline}`);
  });

  it("keeps which requirements and claims are still grounded", () => {
    for (const card of WRITTEN) {
      const safe = founderCard(card);
      expect(safe.id).toBe(card.id);
      expect(safe.alias).toBe(card.alias);
      expect(safe.levels.map((l) => [l.requirementId, l.level])).toEqual(card.levels.map((l) => [l.requirementId, l.level]));
      expect(safe.why.map((w) => w.evidence.map((e) => [e.trust, e.sourceType]))).toEqual(card.why.map((w) => w.evidence.map((e) => [e.trust, e.sourceType])));
      expect(safe.gaps).toHaveLength(card.gaps.length);
    }
  });

  it("keeps the search's count of requirements as the headline when nothing else stands", () => {
    const empty = candidateCard({ excludedSources: [], excludedWork: [WORK_IDS.scheduler] })!;
    expect(founderCard(empty).headline).toBe("Shows 0 of 4 requirements in work Patron read.");
  });

  it("gives the same card twice and never changes the one it is given", () => {
    for (const card of WRITTEN) {
      const before = JSON.stringify(card);
      const safe = founderCard(card);
      expect(JSON.stringify(card)).toBe(before);
      expect(founderCard(safe)).toEqual(safe);
      expect(anonymousCard(card)).toEqual(safe);
      expect(sample.anonymous(card)).toEqual(safe);
    }
    expect(JSON.stringify(CANDIDATES)).toBe(PRISTINE);
  });

  it("leaves the search with Candidate A's full card for after a yes", () => {
    expect(matchDemo(MAYA).shortlist[0]).toEqual(MAYA_CARD);
    expect(MAYA_CARD.why.every((w) => w.evidence.every((e) => e.quote !== null && e.title !== e.sourceType))).toBe(true);
  });

  it("never passes a line nobody wrote, and falls back to plain sentences from the card's fields", () => {
    const odd: SampleCandidate = {
      id: MAYA_CARD.id,
      alias: "Candidate A",
      headline: "Maya Ferreira built 42 things at maya-ferreira.example.",
      why: [{ text: "Maya ran 3 clinics.", evidence: [{ trust: "verified", sourceType: "GitHub repo", description: "maya-f/clinic-scheduler with 312 commits", title: "clinic-scheduler", quote: "Exact words she wrote." }] }],
      levels: [
        { requirementId: "r1", level: 2, note: "Seen at 3 clinics by Maya." },
        { requirementId: "r2", level: 0, note: "Maya" },
      ],
      gaps: ["Ask Maya about 7 things."],
    };
    expect(unwritten(odd).length).toBeGreaterThan(4);
    for (const card of [odd, { ...odd, id: "unknown" }]) {
      const safe = founderCard(card);
      expect(safe.headline).toBe("Shows 1 of 2 requirements in work Patron read.");
      expect(safe.why).toHaveLength(1);
      expect(safe.why[0].evidence[0]).toEqual({ trust: "verified", sourceType: "GitHub repo", description: "Work Patron read at the source", title: "GitHub repo", quote: null });
      expect(safe.levels.map((l) => l.level)).toEqual([2, 0]);
      expect(safe.gaps).toEqual([]);
      expect(JSON.stringify(safe)).not.toMatch(/Maya|Ferreira|clinic|Exact words|42|312|3 clinics|7 things/);
    }
  });
});

/* ---------- the demo ---------- */

describe("the demo founder, before and after a yes", () => {
  const visibleOf = (s: demo.DemoState) => mayaVisible(s.off.maya, s.excluded.maya);
  /** Who a founder is shown for one role, the way the workspace works it out. */
  const sent = (s: demo.DemoState, roleId = demo.SAMPLE_ROLE_ID) => {
    const found = matchDemo(demo.mayaOptions(s, demo.roleOf(s, roleId)!));
    return founderShortlist(found.shortlist, s.published.maya, visibleOf(s), demo.founderSees(s, roleId) === "revealed");
  };
  const asked = demo.requestIntro(demo.INITIAL_DEMO, demo.SAMPLE_ROLE_ID);
  const yes = demo.answerIntro(asked, demo.SAMPLE_ROLE_ID, "approved");

  it("gives every card the written lines before anyone asks, while a request waits, after a decline and when she is off the list", () => {
    const states: Array<[string, demo.DemoState]> = [
      ["idle", demo.INITIAL_DEMO],
      ["pending", asked],
      ["declined", demo.answerIntro(asked, demo.SAMPLE_ROLE_ID, "declined")],
      ["note off", demo.setNote(asked, false)],
      ["off the list", demo.toggleWork(asked, "maya", WORK_IDS.scheduler, false)],
      ["repo off", demo.toggleSource(asked, "maya", "s1", false)],
    ];
    for (const [at, s] of states) {
      const list = sent(s);
      expect(list.length, at).toBeGreaterThan(0);
      for (const card of list) {
        expect(card, `${at} ${card.alias}`).toEqual(founderCard(card));
        expectSafe(card, `${at} ${card.alias}`);
      }
    }
  });

  it("rewrites Candidate D, who joins once the note is off", () => {
    const card = sent(demo.setNote(demo.INITIAL_DEMO, false)).find((c) => c.alias === D)!;
    expectSafe(card, D);
    expect(card.why).toHaveLength(2);
    expect(card.gaps).toHaveLength(2);
    expect(card.levels.map((l) => l.level)).toEqual([3, 2, 1, 0]);
  });

  it("gives the intros tab and the student's preview the same anonymous card", () => {
    for (const s of [asked, demo.toggleSource(asked, "maya", "s1", false)]) {
      const visible = visibleOf(s);
      expect(visible.anonymous).toEqual(founderCard(visible.card!));
      expectSafe(visible.anonymous!);
      // The preview reads the anonymous headline and reasons, one for one with hers.
      expect(visible.anonymous!.why).toHaveLength(visible.reasons.length);
    }
  });

  it("opens titles and quotes after a yes, for that role only", () => {
    const open = sent(yes).find((c) => c.id === MAYA_CARD.id)!;
    expect(open).toEqual(MAYA_CARD);
    for (const card of sent(yes).filter((c) => c.id !== MAYA_CARD.id)) expectSafe(card);

    const draft = demo.saveDraft(yes, { title: "Founding engineer", text: "We build scheduling software for clinics.", roleType: "full_time" });
    const searched = demo.searchRole(demo.setReviewed(draft.state, draft.id!, true), draft.id!);
    expect(demo.founderSees(searched, draft.id!)).toBe("nothing");
    const there = sent(searched, draft.id!).find((c) => c.id === MAYA_CARD.id)!;
    expect(there).toEqual(founderCard(MAYA_CARD));
    expectSafe(there);
    // The yes still holds on the role that got it.
    expect(sent(searched).find((c) => c.id === MAYA_CARD.id)).toEqual(MAYA_CARD);
  });

  it("shows nothing of her again once she unpublishes", () => {
    expect(sent(demo.setPublished(yes, "maya", false)).some((c) => c.id === MAYA_CARD.id)).toBe(false);
  });
});

/* ---------- the sample dashboards ---------- */

describe("the sample founder, before and after a yes", () => {
  const role = INITIAL_SAMPLE.roles[0];
  const asked = sample.requestIntro(INITIAL_SAMPLE, SAMPLE_ROLE);
  const yes = sample.answerIntro(asked, SAMPLE_ROLE, "approved");

  it("gives every shortlist card the written lines before a yes", () => {
    const states: Array<[string, SampleState]> = [
      ["idle", INITIAL_SAMPLE],
      ["pending", asked],
      ["declined", sample.answerIntro(asked, SAMPLE_ROLE, "declined")],
      ["note off", sample.setNote(asked, false)],
      ["off the list", sample.toggleWork(asked, WORK_IDS.scheduler, false)],
    ];
    for (const [at, s] of states) {
      const list = sample.searchOf(s, sample.roleOf(s, role.id)!)!.shortlist;
      expect(list.length, at).toBeGreaterThan(0);
      for (const card of list) expectSafe(sample.anonymous(card), `${at} ${card.alias}`);
    }
    // The waiting card falls back to Jane's own card when she has left the list.
    expectSafe(sample.anonymous(sample.janeCard(asked)!));
  });

  it("opens titles and quotes after a yes, for that role only", () => {
    expect(sample.founderSees(yes, SAMPLE_ROLE)).toBe("revealed");
    const open = sample.janeCard(yes)!;
    expect(open.why.flatMap((w) => w.evidence.map((e) => [e.title, e.quote]))).toEqual(MAYA_CARD.why.flatMap((w) => w.evidence.map((e) => [e.title, e.quote])));

    const draft = sample.saveDraft(yes, { title: "Founding engineer", text: "We build scheduling software for clinics.", roleType: role.roleType });
    const searched = sample.searchRole(sample.setReviewed(draft.state, draft.id!, true), draft.id!);
    expect(sample.founderSees(searched, draft.id!)).toBe("nothing");
    const listed = sample.searchOf(searched, sample.roleOf(searched, draft.id!)!)!.shortlist.find(sample.isJane)!;
    expect(sample.anonymous(listed)).toEqual(founderCard(MAYA_CARD));
  });
});

/* ---------- the demo header ---------- */

describe("the demo header", () => {
  it("doesn't name the student in its screen reader text", () => {
    const source = fs.readFileSync(path.resolve(__dirname, "../../src/components/demo-header.tsx"), "utf8");
    const hidden = [...source.matchAll(/className="sr-only">([^<]*)</g)].map((m) => m[1]);
    expect(hidden.length).toBeGreaterThan(0);
    for (const text of hidden) expect(text).not.toMatch(/Maya|Ferreira/);
  });
});
