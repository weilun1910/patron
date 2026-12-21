/**
 * The demo and the sample dashboards share one search (src/components/demo/matching.ts). These tests pin what it
 * promises: the walkthrough's shortlist by default, a card for Candidate A that only ever stands on work the
 * student still shows, no padding, and a founder's note that changes how one project is read.
 */
import { describe, expect, it } from "vitest";
import { INITIAL_SAMPLE, SAMPLE_EMAILS } from "@/core/patron-sample";
import { ungroundedNumbers } from "@/match/ground";
import { evidenceCeiling } from "@/match/levels";
import { anonymityIssues, buildIdentityTerms, lintFounderText, numberIssues } from "@/match/lint";
import { qualification } from "@/match/score";
import { anonymousCard, availability, candidateCard, compatibleRoleType, INTERACTIVE_ALIAS, isInteractive, matchDemo, NOTE, noteEffect, openToTypes, type MatchOptions, type MatchResult } from "@/components/demo/matching";
import { ARTIFACTS, CANDIDATES, EDGES, EVIDENCE, LINKED, NODES, OTHERS, REQUIREMENTS, SOURCES, STUDENT, WORK_IDS, type SampleCandidate } from "@/components/home/sample";
import { sampleHidden, sampleProfile } from "@/components/home/sample-profile-model";
import { applyEdits, runSample, type Edits } from "@/components/home/walkthrough";

/** Maya in the demo, as the demo starts. */
const MAYA: MatchOptions = { published: true, excludedSources: [], excludedWork: [], openTo: "Either", noteOn: true, roleType: "full_time", edits: {} };

const [A, B, C] = CANDIDATES;
const D = "Candidate D";
const ALL_SOURCES = SOURCES.map((s) => s.id);
const ALL_WORK: string[] = Object.values(WORK_IDS);
const SUMMER_GAP = A.gaps.find((gap) => /endowment/.test(gap))!;

const run = (patch: Partial<MatchOptions> = {}) => matchDemo({ ...MAYA, ...patch });
const aliases = (result: MatchResult) => result.shortlist.map((c) => c.alias);
const listed = (patch: Partial<MatchOptions> = {}) => aliases(run(patch));
const cardA = (patch: Partial<MatchOptions> = {}) => run(patch).shortlist.find(isInteractive);
const preview = (excludedSources: string[], excludedWork: string[] = []) => candidateCard({ excludedSources, excludedWork });
const levels = (card: SampleCandidate) => card.levels.map((l) => l.level);
const subsets = <T>(items: T[]): T[][] => items.reduce<T[][]>((sets, item) => sets.flatMap((set) => [set, [...set, item]]), [[]]);

/** Every way a dashboard can leave the post: each requirement a must have or a nice to have, each weight 1 to 3. */
function everyEdit(): Edits[] {
  const choices = (["must", "nice"] as const).flatMap((kind) => ([1, 2, 3] as const).map((weight) => ({ kind, weight })));
  return REQUIREMENTS.reduce<Edits[]>((all, r) => all.flatMap((edits) => choices.map((choice) => ({ ...edits, [r.id]: choice }))), [{}]);
}

/** The evidence the student's own graph shows as included, worked out the way the sample dashboard does. */
function shownByTheGraph(excludedSources: string[], excludedWork: string[]): Set<string> {
  const off = new Set(excludedSources);
  const hidden = sampleHidden(off, new Set(excludedWork));
  const model = sampleProfile(off, hidden);
  return new Set(model.edges.filter((edge) => !hidden.has(edge.from)).flatMap((edge) => edge.evidenceIds));
}

/** Everything that is Candidate A's alone. None of it may reach a founder once the student is off the list. */
function nothingOfA(result: unknown) {
  const text = JSON.stringify(result);
  const own = [
    A.alias,
    A.headline,
    ...A.why.flatMap((w) => [w.text, ...w.evidence.flatMap((e) => [e.description, e.title, e.quote ?? ""])]),
    ...A.levels.filter((l) => l.level > 0).map((l) => l.note),
    SUMMER_GAP,
    ...EVIDENCE.flatMap((e) => [e.claim, e.quote ?? ""]),
    STUDENT.name,
    STUDENT.first,
    STUDENT.email,
  ].filter(Boolean);
  for (const words of own) expect(text, words).not.toContain(words);
}

describe("the search as the walkthrough left it", () => {
  it("sends the walkthrough's three people for Maya's defaults", () => {
    const result = run();
    expect(aliases(result)).toEqual([A.alias, B.alias, C.alias]);
    expect(aliases(result)).toEqual(runSample(REQUIREMENTS).shortlist);
    expect(result.requirements).toEqual(REQUIREMENTS);
    expect(result.shortfall).toBeNull();
  });

  it("keeps Candidate A's card word for word", () => {
    expect(run().shortlist[0]).toEqual(A);
    expect(preview([])).toEqual(A);
  });

  it("keeps what a founder reads about the other two, with nothing that would open after a yes", () => {
    expect(run().shortlist.slice(1)).toEqual([anonymousCard(B), anonymousCard(C)]);
    for (const card of run().shortlist.slice(1))
      for (const item of card.why.flatMap((w) => w.evidence)) {
        expect(item.quote).toBeNull();
        expect(item.title).toBe(item.sourceType);
      }
  });

  it("gives the walkthrough's list for every way the requirements can be set", () => {
    for (const edits of everyEdit()) expect(listed({ edits }), JSON.stringify(edits)).toEqual(runSample(applyEdits(edits)).shortlist);
  });

  it("starts Jane on a role she is open to, with the same three people", () => {
    const saved = INITIAL_SAMPLE as typeof INITIAL_SAMPLE & { roleType?: MatchOptions["roleType"] };
    const roleType = saved.roleType ?? compatibleRoleType(saved.openTo);
    expect(openToTypes(saved.openTo)).toContain(roleType);
    const result = matchDemo({ published: saved.published, excludedSources: saved.excludedSources, excludedWork: saved.excludedWork, openTo: saved.openTo, noteOn: saved.noteOn, roleType, edits: {} });
    expect(aliases(result)).toEqual([A.alias, B.alias, C.alias]);
    expect(listed({ openTo: "Internship", roleType: "internship" })).toEqual([A.alias, B.alias, C.alias]);
  });

  it("has one card an intro can be asked from", () => {
    expect(INTERACTIVE_ALIAS).toBe(A.alias);
    for (const noteOn of [true, false]) expect(run({ noteOn }).shortlist.filter(isInteractive).map((c) => c.id)).toEqual([A.id]);
  });
});

describe("the kind of role and what the student is open to", () => {
  it("leaves Candidate A out of a role they aren't open to", () => {
    expect(listed({ openTo: "Internship", roleType: "full_time" })).toEqual([B.alias, C.alias]);
    expect(listed({ openTo: "Full-time", roleType: "internship" })).toEqual([B.alias, C.alias]);
    expect(listed({ openTo: "Full-time role", roleType: "internship" })).toEqual([B.alias, C.alias]);
    nothingOfA(run({ openTo: "Internship", roleType: "full_time" }));
  });

  it("keeps them in for a role they are open to", () => {
    for (const openTo of ["Full-time", "Full-time role", "Either"]) expect(listed({ openTo, roleType: "full_time" }), openTo).toEqual([A.alias, B.alias, C.alias]);
    for (const openTo of ["Internship", "Either"]) expect(listed({ openTo, roleType: "internship" }), openTo).toEqual([A.alias, B.alias, C.alias]);
  });

  it("reads the preference as each dashboard words it, and matches nobody on words it can't read", () => {
    expect(openToTypes("Internship")).toEqual(["internship"]);
    expect(openToTypes("Full-time")).toEqual(["full_time"]);
    expect(openToTypes("Full-time role")).toEqual(["full_time"]);
    expect(openToTypes("Either")).toEqual(["internship", "full_time"]);
    for (const unreadable of ["", "Remote", "42", undefined as unknown as string]) {
      expect(openToTypes(unreadable)).toEqual([]);
      expect(listed({ openTo: unreadable })).toEqual([B.alias, C.alias]);
    }
  });

  it("picks a role type that fits a preference", () => {
    expect(compatibleRoleType("Internship")).toBe("internship");
    expect(compatibleRoleType("Either")).toBe("full_time");
    expect(compatibleRoleType("Full-time role")).toBe("full_time");
  });

  it("says why the student isn't read, in Patron's own order of reasons", () => {
    expect(availability(MAYA)).toEqual({ ok: true });
    expect(availability({ ...MAYA, published: false })).toEqual({ ok: false, reason: "not_published" });
    expect(availability({ ...MAYA, published: false, openTo: "Internship" })).toEqual({ ok: false, reason: "not_published" });
    expect(availability({ ...MAYA, openTo: "Internship" })).toEqual({ ok: false, reason: "not_open_to_type" });
    expect(availability({ ...MAYA, openTo: "Internship", excludedWork: ALL_WORK })).toEqual({ ok: false, reason: "not_open_to_type" });
    expect(availability({ ...MAYA, excludedWork: ALL_WORK })).toEqual({ ok: false, reason: "no_visible_work" });
    expect(availability({ ...MAYA, excludedSources: ALL_SOURCES })).toEqual({ ok: false, reason: "no_visible_work" });
  });
});

describe("unpublishing", () => {
  it("takes Candidate A off without filling the place", () => {
    const result = run({ published: false });
    expect(aliases(result)).toEqual([B.alias, C.alias]);
    nothingOfA(result);
  });

  it("says the list is short without saying who left or why", () => {
    expect(run({ published: false }).shortfall).toBe(
      `Only 2 of the 5 people Patron read closely cleared the bar, so this shortlist is shorter than three. Of those 5, 2 didn't show the must have "${REQUIREMENTS[0].text}" in work Patron could check.`,
    );
  });
});

describe("hiding work", () => {
  it("drops Candidate A when the scheduling project is hidden, and shows a founder nothing of it", () => {
    const result = run({ excludedWork: [WORK_IDS.scheduler] });
    expect(aliases(result)).toEqual([B.alias, C.alias]);
    nothingOfA(result);
    // They are still read, on the work that is left, and none of it shows what this role asks for.
    expect(result.shortfall).toContain("Only 2 of the 6 people");
    const left = preview([], [WORK_IDS.scheduler])!;
    expect(levels(left)).toEqual([0, 0, 0, 0]);
    expect(left.why).toEqual([]);
    expect(left.headline).toBe("Shows 0 of 4 requirements in work Patron read.");
  });

  it("keeps the card as written when the hidden work isn't behind anything on it", () => {
    expect(cardA({ excludedWork: [WORK_IDS.study] })).toEqual(A);
  });

  it("stops mentioning the summer job once that job is hidden or has no source left", () => {
    const without = A.gaps.filter((gap) => gap !== SUMMER_GAP);
    expect(without).toHaveLength(A.gaps.length - 1);
    expect(cardA({ excludedWork: [WORK_IDS.endowment] })).toEqual({ ...A, gaps: without });
    expect(cardA({ excludedSources: ["s3", "s4"] })).toEqual({ ...A, gaps: without });
    // Either source alone still describes it.
    expect(cardA({ excludedSources: ["s4"] })).toEqual(A);
    expect(cardA({ excludedSources: ["s3"] })).toEqual(A);
  });

  it("doesn't read a student who hid everything", () => {
    const result = run({ excludedWork: ALL_WORK });
    expect(aliases(result)).toEqual([B.alias, C.alias]);
    expect(result.shortfall).toContain("Only 2 of the 5 people");
    expect(preview([], ALL_WORK)).toBeNull();
    nothingOfA(result);
  });
});

describe("switching sources off", () => {
  it("takes Candidate A off when the repo is off, because the post alone doesn't clear the bar", () => {
    const result = run({ excludedSources: ["s1"] });
    expect(aliases(result)).toEqual([B.alias, C.alias]);
    expect(result.shortfall).toContain("Only 2 of the 6 people");
    nothingOfA(result);
  });

  it("reads the role again from the post when the repo is off", () => {
    const card = preview(["s1"])!;
    expect(levels(card)).toEqual([2, 2, 1, 0]);
    expect(card.why.map((w) => w.text)).toEqual([A.why[1].text]);
    expect(card.headline).toBe("Watched volunteers use a scheduling tool for six shifts and wrote down every place they got stuck.");
    expect(card.levels[1].note).toBe(A.levels[1].note);
    for (const i of [0, 2]) expect(card.levels[i].note, card.levels[i].requirementId).not.toBe(A.levels[i].note);
    for (const line of [A.why[0], A.why[2]]) expect(JSON.stringify(card)).not.toContain(line.evidence[0].quote);
  });

  it("takes Candidate A off when the site is off, because the must have about watching people rests on the post", () => {
    expect(listed({ excludedSources: ["s2"] })).toEqual([B.alias, C.alias]);
    expect(levels(preview(["s2"])!)).toEqual([3, 1, 2, 0]);
  });

  it("brings them back without the post's reason once that requirement is a nice to have", () => {
    const result = run({ excludedSources: ["s2"], edits: { r2: { kind: "nice" } } });
    expect(aliases(result)).toEqual([B.alias, A.alias, C.alias]);
    const card = result.shortlist.find(isInteractive)!;
    expect(card.why).toEqual([A.why[0], A.why[2]]);
    expect(card.headline).toBe(A.headline);
    expect(levels(card)).toEqual([3, 1, 2, 0]);
    expect(card.levels[1].note).not.toBe(A.levels[1].note);
    const post = A.why[1];
    for (const words of [post.text, post.evidence[0].description, post.evidence[0].title, post.evidence[0].quote!]) expect(JSON.stringify(result), words).not.toContain(words);
  });

  it("leaves the card alone when a source with nothing on the card goes off", () => {
    expect(cardA({ excludedSources: ["s3"] })).toEqual(A);
    expect(cardA({ excludedSources: ["s4"] })).toEqual(A);
    expect(cardA({ excludedSources: ["extra-4", "not-a-source"] })).toEqual(A);
  });

  it("never lets a self-described line stand in for work Patron read", () => {
    const card = preview(["s1", "s2"])!;
    expect(levels(card)).toEqual([1, 0, 0, 0]);
    expect(card.why).toEqual([]);
    expect(card.headline).toBe("Shows 0 of 4 requirements in work Patron read.");
    expect(listed({ excludedSources: ["s1", "s2"] })).toEqual([B.alias, C.alias]);
  });

  it("doesn't read a student with every source off", () => {
    const result = run({ excludedSources: ALL_SOURCES });
    expect(aliases(result)).toEqual([B.alias, C.alias]);
    expect(result.shortfall).toContain("Only 2 of the 5 people");
    expect(preview(ALL_SOURCES)).toBeNull();
  });
});

describe("every combination of switches", () => {
  const scheduler = new Set(EDGES.filter((edge) => edge.from === WORK_IDS.scheduler).flatMap((edge) => edge.evidenceIds));
  const ceiling = (id: string) => {
    const e = EVIDENCE.find((x) => x.id === id)!;
    return evidenceCeiling({ id: e.id, trust: e.trust, status: e.status ?? "unclear", actor: e.actor ?? "unclear", kind: e.kind, claim: e.claim, quote: e.quote ?? "", commitShare: null }).max;
  };
  const combinations = subsets(ALL_SOURCES).flatMap((sources) => subsets(ALL_WORK).map((work) => ({ sources, work })));

  it("ties every quote on the sample card to one piece of the profile's evidence", () => {
    for (const item of A.why.flatMap((w) => w.evidence)) expect(EVIDENCE.filter((e) => e.quote === item.quote), item.title).toHaveLength(1);
  });

  it("builds Candidate A's card only from what the student's own graph shows as included", () => {
    expect(combinations).toHaveLength(128);
    for (const { sources, work } of combinations) {
      const at = JSON.stringify({ sources, work });
      const visible = shownByTheGraph(sources, work);
      const card = preview(sources, work);
      expect(card === null, at).toBe(visible.size === 0);
      if (!card) continue;
      const text = JSON.stringify(card);
      for (const e of EVIDENCE) if (!visible.has(e.id)) expect(text, `${at} ${e.id}`).not.toContain(e.quote);
      for (const line of card.why) {
        expect(line.evidence.length, at).toBeGreaterThan(0);
        for (const item of line.evidence) expect(visible.has(EVIDENCE.find((e) => e.quote === item.quote)!.id), at).toBe(true);
      }
      // No level stands higher than the visible evidence of the project could back by Patron's level rules.
      const most = Math.max(0, ...[...visible].filter((id) => scheduler.has(id)).map(ceiling));
      for (const l of card.levels) expect(l.level, `${at} ${l.requirementId}`).toBeLessThanOrEqual(most);
      expect(card.gaps.includes(SUMMER_GAP), at).toBe(EDGES.some((edge) => edge.from === WORK_IDS.endowment && edge.evidenceIds.some((id) => visible.has(id))));
    }
  });

  it("never pads the list, never sends anyone under the bar, and leaves nothing of a student who is off it", () => {
    const posts: Edits[] = [{}, { r2: { kind: "nice" } }, { r1: { weight: 1 }, r3: { kind: "must" } }];
    for (const { sources, work } of combinations)
      for (const noteOn of [true, false])
        for (const edits of posts) {
          const at = JSON.stringify({ sources, work, noteOn, edits });
          const result = matchDemo({ ...MAYA, excludedSources: sources, excludedWork: work, noteOn, edits });
          expect(result.shortlist.length, at).toBeLessThanOrEqual(3);
          expect(new Set(aliases(result)).size, at).toBe(result.shortlist.length);
          expect(result.shortfall === null, at).toBe(result.shortlist.length === 3);
          for (const card of result.shortlist) {
            const results = card.levels.map((l) => ({ requirementId: l.requirementId, level: l.level, evidenceIds: [], note: "" }));
            expect(qualification(results, result.requirements).qualified, `${at} ${card.alias}`).toBe(true);
            expect(card.why.length, `${at} ${card.alias}`).toBeGreaterThan(0);
            if (!isInteractive(card)) for (const item of card.why.flatMap((w) => w.evidence)) expect(item.quote, `${at} ${card.alias}`).toBeNull();
          }
          const a = result.shortlist.find(isInteractive);
          if (a) expect(a, at).toEqual(preview(sources, work));
          else nothingOfA(result);
        }
  });
});

describe("the founder's note", () => {
  const written = OTHERS.find((o) => o.alias === D)!.levels;

  it("is the note both dashboards show, under the requirement about shipping", () => {
    expect(NOTE.text).toBe("A shipped project has people using it outside a course.");
    expect(REQUIREMENTS.find((r) => r.id === NOTE.requirementId)!.text).toContain("shipped");
  });

  it("while on, keeps the course project off the list and leaves the walkthrough's own reading as it was", () => {
    expect(written.map((l) => l.level)).toEqual([2, 2, 1, 0]);
    expect(listed()).not.toContain(D);
  });

  it("while on, reads use inside a course as some sign of shipping, short of the must have", () => {
    const edits: Edits = { r1: { weight: 1 }, r2: { kind: "nice", weight: 1 }, r3: { kind: "nice", weight: 1 }, r4: { kind: "nice", weight: 1 } };
    const on = run({ published: false, noteOn: true, edits });
    expect(on.requirements.map((r) => [r.id, r.kind, r.weight])).toEqual([["r1", "must", 1], ["r2", "nice", 1], ["r3", "nice", 1], ["r4", "nice", 1]]);
    expect(on.shortlist).toEqual([]);
    expect(on.shortfall).toBe(`Nobody cleared the bar this time. 2 of the 5 people Patron read closely didn't show the must have "${REQUIREMENTS[0].text}" in work Patron could check.`);
    // With the note off, the course project meets the must have, so one fewer person misses it.
    const off = run({ published: false, noteOn: false, edits });
    expect(off.shortlist).toEqual([]);
    expect(off.shortfall).toBe(`Nobody cleared the bar this time. 1 of the 5 people Patron read closely didn't show the must have "${REQUIREMENTS[0].text}" in work Patron could check.`);
  });

  it("once off, reads the course project as shipped and sends that person", () => {
    const result = run({ noteOn: false });
    expect(aliases(result)).toEqual([A.alias, B.alias, D]);
    expect(result.shortfall).toBeNull();
    const card = result.shortlist[2];
    expect(levels(card)).toEqual([3, 2, 1, 0]);
    // Only the requirement the note sits under is read differently.
    expect(card.levels.filter((l, i) => l.level !== written[i].level).map((l) => l.requirementId)).toEqual([NOTE.requirementId]);
    expect(card.levels[0].note).toContain("course");
    expect(card.gaps[0]).toContain("course");
    // Everyone else is read the same either way.
    expect(result.shortlist.slice(0, 2)).toEqual(run().shortlist.slice(0, 2));
  });

  it("changes a reading, so it can't carry anyone past a must have", () => {
    expect(listed({ noteOn: false, edits: { r4: { kind: "must" } } })).toEqual([]);
    expect(listed({ noteOn: false, edits: { r3: { kind: "must" } } })).toEqual([A.alias, B.alias, C.alias]);
  });

  it("fills an open place before it takes anyone's", () => {
    expect(listed({ noteOn: false, published: false })).toEqual([B.alias, D, C.alias]);
  });

  it("stays on unless it is plainly switched off", () => {
    expect(listed({ noteOn: undefined as unknown as boolean })).toEqual([A.alias, B.alias, C.alias]);
  });

  it("says in words what it is doing to this search", () => {
    const on = "With this note on, Patron doesn't count a project as shipped when only people inside a course used it.";
    const off = "With this note off, Patron counts people inside a course as people using a project.";
    expect(noteEffect(MAYA)).toBe(`${on} One person Patron read closely stays off your shortlist because of it.`);
    expect(noteEffect({ ...MAYA, noteOn: false })).toBe(`${off} ${D} now clears the bar and joins your shortlist. Patron sends three people at most, so ${C.alias} comes off it.`);
    expect(noteEffect({ ...MAYA, noteOn: false, published: false })).toBe(`${off} ${D} now clears the bar and joins your shortlist.`);
    expect(noteEffect({ ...MAYA, edits: { r4: { kind: "must" } } })).toBe(`${on} For this role as it's set now, your shortlist is the same with the note on or off.`);
    expect(noteEffect({ ...MAYA, noteOn: false, edits: { r4: { kind: "must" } } })).toBe(`${off} For this role as it's set now, your shortlist is the same with the note on or off.`);
  });
});

describe("editing the requirements", () => {
  it("sends nobody when the integration line becomes a must have, and names it", () => {
    const result = run({ edits: { r4: { kind: "must" } } });
    expect(result.shortlist).toEqual([]);
    expect(result.requirements.find((r) => r.id === "r4")!.kind).toBe("must");
    expect(result.shortfall).toBe(`Nobody cleared the bar this time. None of the 6 people Patron read closely showed the must have "${REQUIREMENTS[3].text}" in work Patron could check.`);
  });

  it("orders the list by what the founder says matters most", () => {
    const edits: Edits = { r1: { weight: 1 }, r2: { weight: 3 } };
    const result = run({ edits });
    expect(result.requirements.map((r) => r.weight)).toEqual([1, 3, 2, 1]);
    expect(result.shortlist[0].alias).toBe(B.alias);
    expect(aliases(result)).toEqual(runSample(applyEdits(edits)).shortlist);
  });

  it("names the most common gap when weights and a must have stop everyone", () => {
    const result = run({ edits: { r1: { weight: 1 }, r2: { weight: 1 }, r3: { weight: 1 }, r4: { weight: 3 } } });
    expect(result.shortlist).toEqual([]);
    expect(result.shortfall).toBe(`Nobody cleared the bar this time. 2 of the 6 people Patron read closely didn't show the must have "${REQUIREMENTS[0].text}" in work Patron could check.`);
  });

  it("puts it down to the weights when there is no must have to name", () => {
    const nobody = run({ edits: { r1: { kind: "nice", weight: 1 }, r2: { kind: "nice", weight: 1 }, r3: { weight: 1 }, r4: { weight: 3 } } });
    expect(nobody.shortlist).toEqual([]);
    expect(nobody.shortfall).toBe("Nobody cleared the bar this time. With these weights, nobody's levels came out nearly Solid on average.");
    const one = run({ edits: { r1: { kind: "nice" }, r2: { kind: "nice", weight: 1 }, r3: { weight: 1 }, r4: { weight: 2 } } });
    expect(aliases(one)).toEqual([A.alias]);
    expect(one.shortfall).toBe("Only 1 of the 6 people Patron read closely cleared the bar, so this shortlist is shorter than three. With these weights, nobody else's levels came out nearly Solid on average.");
  });

  it("ignores anything that isn't a kind or a weight Patron offers", () => {
    const edits = { r1: { weight: 9, kind: "maybe" }, r2: { weight: 0 }, r3: null, r4: "must", r9: { kind: "must" } } as unknown as Edits;
    expect(run({ edits }).requirements).toEqual(REQUIREMENTS);
    expect(run({ edits: null as unknown as Edits }).requirements).toEqual(REQUIREMENTS);
    expect(listed({ edits })).toEqual([A.alias, B.alias, C.alias]);
  });
});

describe("state it can't read", () => {
  it("treats unreadable switches as everything hidden, without throwing", () => {
    const noSources: MatchOptions = { ...MAYA, excludedSources: null as unknown as string[] };
    const noWork: MatchOptions = { ...MAYA, excludedWork: "w2" as unknown as string[] };
    for (const broken of [noSources, noWork]) {
      expect(aliases(matchDemo(broken))).toEqual([B.alias, C.alias]);
      expect(availability(broken)).toEqual({ ok: false, reason: "no_visible_work" });
      expect(candidateCard(broken)).toBeNull();
    }
  });

  it("matches the student only when published and the role type are plainly set", () => {
    expect(listed({ published: "yes" as unknown as boolean })).toEqual([B.alias, C.alias]);
    expect(listed({ roleType: "contract" as unknown as MatchOptions["roleType"] })).toEqual([B.alias, C.alias]);
  });
});

describe("what a founder reads", () => {
  /** Before a yes: everything on a card but the title and the quote behind each reason. */
  const founderLines = (card: SampleCandidate) => {
    const safe = anonymousCard(card);
    return [safe.alias, safe.headline, ...safe.why.flatMap((w) => [w.text, ...w.evidence.flatMap((e) => [e.sourceType, e.description, e.title])]), ...safe.levels.map((l) => l.note), ...safe.gaps];
  };
  const maya = buildIdentityTerms({
    name: STUDENT.name,
    email: STUDENT.email,
    handles: ["maya-f"],
    hosts: LINKED.filter((l) => l.kind === "link").map((l) => l.typed),
    workLabels: NODES.filter((n) => n.type === "project" || n.type === "course" || n.type === "experience").map((n) => n.label),
    artifactTitles: [...A.why.flatMap((w) => w.evidence.map((e) => e.title)), ...ARTIFACTS.flatMap((a) => (a.title ? [a.title] : []))],
    extra: ["clinic-scheduler"],
  });
  const named = (name: string, email: string) => buildIdentityTerms({ name, email, handles: [], hosts: [], workLabels: [], artifactTitles: [], extra: [] });
  const everyone = [maya, named("Jane Doe", SAMPLE_EMAILS.students), named("Omar Haddad", "")];

  /** Every card the search can hand over, and every card the student's preview can show. */
  const cards = (() => {
    const all = new Map<string, SampleCandidate>();
    const add = (card: SampleCandidate | null) => card && all.set(JSON.stringify(card), card);
    for (const sources of subsets(ALL_SOURCES)) for (const work of subsets(ALL_WORK)) add(preview(sources, work));
    for (const noteOn of [true, false]) for (const card of run({ noteOn }).shortlist) add(card);
    return [...all.values()];
  })();

  it("covers Candidate A's readings and the other three cards", () => {
    expect(new Set(cards.map((c) => c.alias))).toEqual(new Set([A.alias, B.alias, C.alias, D]));
    expect(cards.filter(isInteractive).length).toBeGreaterThan(4);
  });

  it("is checked against terms that would catch a name, a site or a project title", () => {
    for (const leak of ["Maya built it", "See maya-ferreira.example", "The clinic-scheduler repo", "A year of clinic-scheduler"]) expect(anonymityIssues(leak, maya), leak).not.toEqual([]);
    expect(anonymityIssues("Omar wrote it", everyone[2])).not.toEqual([]);
  });

  it("names nobody and nothing that could identify them, on any card", () => {
    for (const card of cards) for (const line of founderLines(card)) for (const terms of everyone) expect(anonymityIssues(line, terms), `${card.alias}: ${line}`).toEqual([]);
  });

  it("keeps every number broad", () => {
    for (const card of cards) for (const line of founderLines(card)) expect(numberIssues(line), `${card.alias}: ${line}`).toEqual([]);
  });

  it("passes the check Patron runs on each reason and headline", () => {
    for (const card of cards) for (const text of [card.headline, ...card.why.map((w) => w.text)]) expect(lintFounderText(text, maya), `${card.alias}: ${text}`).toEqual([]);
  });

  it("backs every figure in Candidate A's reasons with the evidence still behind them", () => {
    for (const card of cards.filter(isInteractive)) for (const w of card.why) expect(ungroundedNumbers(w.text, w.evidence.flatMap((e) => [e.quote ?? "", e.description])), w.text).toEqual([]);
  });

  it("writes plain sentences with plain punctuation", () => {
    const patches: Array<Partial<MatchOptions>> = [{}, { published: false }, { excludedSources: ["s1"] }, { edits: { r4: { kind: "must" } } }, { edits: { r1: { kind: "nice" }, r2: { kind: "nice", weight: 1 }, r3: { weight: 1 }, r4: { weight: 2 } } }];
    const sentences = [
      ...cards.flatMap(founderLines),
      ...patches.flatMap((patch) => [run(patch).shortfall ?? "", noteEffect({ ...MAYA, ...patch }), noteEffect({ ...MAYA, ...patch, noteOn: false })]),
    ].filter(Boolean);
    for (const sentence of sentences) {
      expect(sentence, sentence).toMatch(/^[\x20-\x7E’]+$/);
      expect(sentence, sentence).not.toMatch(/[;:]/);
    }
  });

  it("is about the sample student's work only, whoever else has a profile in the demo", () => {
    const quotes = new Set(EVIDENCE.map((e) => e.quote));
    for (const card of cards.filter(isInteractive)) for (const item of card.why.flatMap((w) => w.evidence)) expect(quotes.has(item.quote ?? undefined)).toBe(true);
    expect(JSON.stringify([cards, run(), run({ noteOn: false })])).not.toMatch(/Omar|Haddad|Jane|\bDoe\b/);
  });
});
