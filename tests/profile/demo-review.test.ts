/**
 * Fixes from the independent review of /demo. The career office's Shortlisted step follows the demo's own searches,
 * Maya's card keeps only reasons whose quotes she still shows, a request needs Candidate A on that role's list right
 * now, and a draft is saved against the newest state. Pure functions and a static render only.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DemoOcs } from "@/components/demo/ocs";
import { ocsCounts, shortlistPlaces } from "@/components/demo/ocs-counts";
import { matchDemo } from "@/components/demo/matching";
import { MAYA_CARD, founderShortlist, mayaVisible, onlyVisible } from "@/components/demo/reveal";
import {
  INITIAL_DEMO,
  MAX_DRAFTS,
  SAMPLE_ROLE_ID,
  canRequest,
  editRequirement,
  founderSees,
  introOf,
  mayaOptions,
  ocsFigures,
  requestIntro,
  roleOf,
  saveDraft,
  searchRole,
  setOpenTo,
  setReviewed,
  toggleSource,
  toggleWork,
  type DemoState,
} from "@/components/demo/state";
import { CANDIDATES, WORK_IDS } from "@/components/home/sample";

/** An internship draft, checked and searched. */
function searchedDraft(state: DemoState): { state: DemoState; id: string } {
  const saved = saveDraft(state, { title: "Growth Intern", text: "Help us grow.", roleType: "internship" });
  const id = saved.id!;
  return { state: searchRole(setReviewed(saved.state, id, true), id), id };
}

/** Each searched role's list as the founder sees it, the way the workspace builds it for the career office. */
function searchedRoles(state: DemoState) {
  const visible = mayaVisible(state.off.maya, state.excluded.maya);
  return state.roles
    .filter((r) => r.searched)
    .map((r) => ({
      listed: founderShortlist(matchDemo(mayaOptions(state, r)).shortlist, state.published.maya, visible, founderSees(state, r.id) === "revealed").map((c) => c.id),
      asked: introOf(state, r.id) === "idle" ? null : MAYA_CARD.id,
    }));
}

function overview(state: DemoState) {
  const roles = searchedRoles(state);
  const f = ocsFigures(state);
  return ocsCounts({ published: f.published, requested: f.requested, approved: f.approved, roles: roles.length, shortlisted: shortlistPlaces(roles) });
}

const shortlisted = (state: DemoState) => overview(state).funnel.find((s) => s.label === "Shortlisted")!.value;

describe("the career office's Shortlisted step", () => {
  it("opens at 23 history places plus the sample role's three, with 13 requested and 9 approved", () => {
    expect(shortlistPlaces(searchedRoles(INITIAL_DEMO))).toBe(3);
    const open = overview(INITIAL_DEMO);
    expect(open).toEqual(ocsCounts({ published: true, requested: 0, approved: 0 }));
    expect(shortlisted(INITIAL_DEMO)).toBe(26);
    expect([open.roles, open.requested, open.approved]).toEqual([9, 13, 9]);
  });

  it("grows with a newly searched draft, and not before it is searched", () => {
    const saved = saveDraft(INITIAL_DEMO, { title: "Designer", text: "Design things.", roleType: "full_time" });
    expect(overview(saved.state).roles).toBe(9);
    expect(shortlisted(saved.state)).toBe(26);

    const { state, id } = searchedDraft(INITIAL_DEMO);
    const draftList = searchedRoles(state).at(-1)!.listed;
    expect(draftList.length).toBeGreaterThan(0);
    expect(overview(state).roles).toBe(10);
    expect(shortlisted(state)).toBe(26 + draftList.length);
    expect(roleOf(state, id)!.searched).toBe(true);
  });

  it("shrinks when a role's list comes back empty", () => {
    const strict = editRequirement(INITIAL_DEMO, SAMPLE_ROLE_ID, "r4", { kind: "must" });
    expect(searchedRoles(strict)[0].listed).toEqual([]);
    expect(shortlisted(strict)).toBe(23);
    expect(overview(strict).roles).toBe(9);
  });

  it("keeps Candidate A's place on a role they were asked about after they leave its list", () => {
    const hidden = toggleWork(INITIAL_DEMO, "maya", WORK_IDS.scheduler, false);
    const asked = toggleWork(requestIntro(INITIAL_DEMO, SAMPLE_ROLE_ID), "maya", WORK_IDS.scheduler, false);
    expect(searchedRoles(asked)[0].listed).not.toContain(MAYA_CARD.id);
    expect(shortlisted(asked)).toBe(shortlisted(hidden) + 1);
    expect(overview(asked)).toMatchObject({ requested: 14, approved: 9 });
  });

  it("counts each person once per role", () => {
    expect(shortlistPlaces([{ listed: ["c1", "c1", "c2"], asked: "c1" }])).toBe(2);
    expect(shortlistPlaces([{ listed: ["c1"], asked: null }, { listed: ["c1"], asked: "c1" }])).toBe(2);
    expect(shortlistPlaces([])).toBe(0);
  });

  it("shows roles searched on the startups tile, and the funnel's first step from the searches", () => {
    const html = renderToStaticMarkup(createElement(DemoOcs, { tab: "overview", published: true, requested: 0, approved: 0, roles: 2, shortlisted: 6, activity: [] }));
    expect(html).toContain("Roles searched");
    expect(html).toContain(">10<");
    expect(html).toContain(">29<");
  });
});

describe("Maya's card against what she shows now", () => {
  const scored = matchDemo(mayaOptions(INITIAL_DEMO, roleOf(INITIAL_DEMO, SAMPLE_ROLE_ID)!)).shortlist.find((c) => c.id === MAYA_CARD.id)!;
  const quoteOf = (i: number) => MAYA_CARD.why[i].evidence[0].quote!;

  it("drops a reason whose source she switched off after the card was scored", () => {
    const card = onlyVisible(scored, mayaVisible(["s1"], []));
    expect(card.why.map((line) => line.evidence[0].quote)).toEqual([quoteOf(1)]);
    expect(card.headline).toBe(MAYA_CARD.why[1].text);
  });

  it("never brings back the old headline once every reason is gone, and gives a founder no card", () => {
    const seen = mayaVisible(["s1", "s2"], []);
    const card = onlyVisible(scored, seen);
    expect(card.why).toEqual([]);
    expect(card.headline).not.toBe(scored.headline);
    expect(card.headline).toMatch(/^Shows [0-4] of 4 requirements in work Patron read\.$/);
    expect(founderShortlist([scored, ...CANDIDATES.slice(1)], true, seen).map((c) => c.id)).not.toContain(MAYA_CARD.id);
    expect(seen.anonymous).toBeNull();
  });

  it("needs each piece of evidence to carry a quote she still shows, and never looks one up by its description", () => {
    const all = mayaVisible([], []);
    const swapped = { ...scored, why: scored.why.map((line) => ({ ...line, evidence: line.evidence.map((e) => ({ ...e, quote: `${e.quote} (edited)` })) })) };
    expect(onlyVisible(swapped, all).why).toEqual([]);
    const half = { ...scored, why: [{ ...scored.why[0], evidence: [...scored.why[0].evidence, { ...scored.why[0].evidence[0], quote: null }] }] };
    expect(onlyVisible(half, all).why).toEqual([]);
  });

  it("keeps the card she sees for work with no reasons, with its own headline", () => {
    const visible = mayaVisible([], [WORK_IDS.scheduler]);
    expect(visible.card).not.toBeNull();
    expect(visible.reasons).toEqual([]);
    expect(visible.headline).toBe(visible.card!.headline);
    expect(visible.anonymous).toBeNull();
  });
});

describe("a request needs Candidate A on that role's list right now", () => {
  it("refuses a request from a tab opened before Maya left the list", () => {
    expect(canRequest(INITIAL_DEMO, SAMPLE_ROLE_ID)).toBe(true);
    for (const now of [toggleWork(INITIAL_DEMO, "maya", WORK_IDS.scheduler, false), toggleSource(toggleSource(INITIAL_DEMO, "maya", "s1", false), "maya", "s2", false)]) {
      expect(canRequest(now, SAMPLE_ROLE_ID)).toBe(false);
      expect(requestIntro(now, SAMPLE_ROLE_ID)).toBe(now);
    }
  });

  it("follows each role's own list when the kind of role doesn't match", () => {
    const { state, id } = searchedDraft(setOpenTo(INITIAL_DEMO, "maya", "Internship"));
    expect(canRequest(state, SAMPLE_ROLE_ID)).toBe(false);
    expect(requestIntro(state, SAMPLE_ROLE_ID)).toBe(state);
    expect(canRequest(state, id)).toBe(true);
    expect(introOf(requestIntro(state, id), id)).toBe("requested");
  });
});

describe("saving a draft from a tab that is behind", () => {
  const input = { title: "Ops Lead", text: "Run the front desk.", roleType: "full_time" as const };

  it("takes the id and the problem from the newest state", () => {
    const other = saveDraft(INITIAL_DEMO, { ...input, title: "From another tab" }).state;
    const mine = saveDraft(other, input);
    expect(mine.id).toBe("draft-2");
    expect(roleOf(mine.state, mine.id!)!.title).toBe("Ops Lead");

    let full = INITIAL_DEMO;
    for (let i = 0; i < MAX_DRAFTS; i++) full = saveDraft(full, { ...input, title: `Role ${i}` }).state;
    const refused = saveDraft(full, input);
    expect(refused).toMatchObject({ id: null, state: full });
    expect(refused.problem).toContain("five drafts");
  });
});
