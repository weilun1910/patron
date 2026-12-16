/**
 * The public demo's rules, with no browser, database or model: an intro starts with a founder asking, a request
 * stays with its role, only Maya's own choices reach a search, a name shows only on an approved intro while she is
 * published, and a draft isn't searched before its requirements are checked.
 */
import { describe, expect, it } from "vitest";
import { founderCard } from "@/components/demo/anonymous";
import { demoHref, studentEntry } from "@/components/demo/links";
import { matchDemo } from "@/components/demo/matching";
import { MAYA_CARD, founderShortlist, mayaVisible, onlyVisible } from "@/components/demo/reveal";
import {
  INITIAL_DEMO,
  MAX_DRAFTS,
  SAMPLE_ROLE_ID,
  answerIntro,
  canApprove,
  canRequest,
  editRequirement,
  founderSees,
  introOf,
  introRoles,
  isLastMust,
  mayaOptions,
  ocsFigures,
  parseDemoState,
  reachLine,
  requestIntro,
  requirementsFor,
  resetRequirements,
  roleOf,
  saveDraft,
  searchRole,
  setNote,
  setOpenTo,
  setPublished,
  setReviewed,
  setRoleType,
  toggleSource,
  toggleWork,
  waitingOnMaya,
  type DemoState,
} from "@/components/demo/state";
import { CANDIDATES, REQUIREMENTS, ROLE, STUDENT, WORK_IDS } from "@/components/home/sample";

/** A draft that has been checked and searched, so it can carry a request. */
function searchedDraft(state: DemoState, title = "Growth Intern"): { state: DemoState; id: string } {
  const saved = saveDraft(state, { title, text: "Help us grow.", roleType: "internship" });
  const id = saved.id!;
  return { state: searchRole(setReviewed(saved.state, id, true), id), id };
}

const sampleRole = (state: DemoState) => roleOf(state, SAMPLE_ROLE_ID)!;

describe("how the demo opens", () => {
  it("has no request yet, so a founder has to ask first", () => {
    expect(introOf(INITIAL_DEMO, SAMPLE_ROLE_ID)).toBe("idle");
    expect(founderSees(INITIAL_DEMO, SAMPLE_ROLE_ID)).toBe("nothing");
    expect(waitingOnMaya(INITIAL_DEMO)).toEqual([]);
    expect(ocsFigures(INITIAL_DEMO)).toEqual({ published: true, requested: 0, approved: 0, activity: [] });
  });

  it("starts Maya published and open to either kind of role, with a full-time sample role", () => {
    expect(sampleRole(INITIAL_DEMO)).toMatchObject({ title: ROLE.title, roleType: "full_time", reviewed: true, searched: true });
    expect(mayaOptions(INITIAL_DEMO, sampleRole(INITIAL_DEMO))).toEqual({ published: true, excludedSources: [], excludedWork: [], openTo: "Either", noteOn: true, roleType: "full_time", edits: {} });
  });
});

describe("an intro, from the request to the answer", () => {
  const asked = requestIntro(INITIAL_DEMO, SAMPLE_ROLE_ID);

  it("waits on Maya with no name on the founder's side", () => {
    expect(introOf(asked, SAMPLE_ROLE_ID)).toBe("requested");
    expect(founderSees(asked, SAMPLE_ROLE_ID)).toBe("anonymous");
    expect(waitingOnMaya(asked).map((r) => r.id)).toEqual([SAMPLE_ROLE_ID]);
  });

  it("shows her name only after she approves", () => {
    const approved = answerIntro(asked, SAMPLE_ROLE_ID, "approved");
    expect(introOf(approved, SAMPLE_ROLE_ID)).toBe("approved");
    expect(founderSees(approved, SAMPLE_ROLE_ID)).toBe("revealed");
    expect(waitingOnMaya(approved)).toEqual([]);
  });

  it("stays anonymous after a decline, and the founder can't ask again for that role", () => {
    const declined = answerIntro(asked, SAMPLE_ROLE_ID, "declined");
    expect(founderSees(declined, SAMPLE_ROLE_ID)).toBe("declined");
    expect(canRequest(declined, SAMPLE_ROLE_ID)).toBe(false);
    expect(requestIntro(declined, SAMPLE_ROLE_ID)).toBe(declined);
  });

  it("takes one request and one answer", () => {
    expect(requestIntro(asked, SAMPLE_ROLE_ID)).toBe(asked);
    const approved = answerIntro(asked, SAMPLE_ROLE_ID, "approved");
    expect(answerIntro(approved, SAMPLE_ROLE_ID, "declined")).toBe(approved);
    expect(answerIntro(INITIAL_DEMO, SAMPLE_ROLE_ID, "approved")).toBe(INITIAL_DEMO);
  });
});

describe("an unpublished profile", () => {
  it("can't be asked", () => {
    const hidden = setPublished(INITIAL_DEMO, "maya", false);
    expect(canRequest(hidden, SAMPLE_ROLE_ID)).toBe(false);
    expect(requestIntro(hidden, SAMPLE_ROLE_ID)).toBe(hidden);
  });

  it("can decline an open request but can't approve it", () => {
    const hidden = setPublished(requestIntro(INITIAL_DEMO, SAMPLE_ROLE_ID), "maya", false);
    expect(founderSees(hidden, SAMPLE_ROLE_ID)).toBe("unavailable");
    expect(canApprove(hidden, SAMPLE_ROLE_ID)).toBe(false);
    expect(answerIntro(hidden, SAMPLE_ROLE_ID, "approved")).toBe(hidden);
    expect(introOf(answerIntro(hidden, SAMPLE_ROLE_ID, "declined"), SAMPLE_ROLE_ID)).toBe("declined");
  });

  it("takes the name back from an approved intro until she publishes again", () => {
    const approved = answerIntro(requestIntro(INITIAL_DEMO, SAMPLE_ROLE_ID), SAMPLE_ROLE_ID, "approved");
    const hidden = setPublished(approved, "maya", false);
    expect(founderSees(hidden, SAMPLE_ROLE_ID)).toBe("unavailable");
    expect(founderSees(setPublished(hidden, "maya", true), SAMPLE_ROLE_ID)).toBe("revealed");
  });

  it("is Maya's alone to decide", () => {
    const omarHidden = setPublished(INITIAL_DEMO, "omar", false);
    expect(canRequest(omarHidden, SAMPLE_ROLE_ID)).toBe(true);
    expect(founderSees(answerIntro(requestIntro(omarHidden, SAMPLE_ROLE_ID), SAMPLE_ROLE_ID, "approved"), SAMPLE_ROLE_ID)).toBe("revealed");
  });
});

describe("a request stays with its role", () => {
  it("keeps the sample role and a draft apart", () => {
    const { state, id } = searchedDraft(INITIAL_DEMO);
    const asked = requestIntro(state, id);
    expect(introOf(asked, id)).toBe("requested");
    expect(introOf(asked, SAMPLE_ROLE_ID)).toBe("idle");
    expect(canRequest(asked, SAMPLE_ROLE_ID)).toBe(true);

    const both = answerIntro(requestIntro(asked, SAMPLE_ROLE_ID), id, "declined");
    expect(introOf(both, id)).toBe("declined");
    expect(introOf(both, SAMPLE_ROLE_ID)).toBe("requested");
    expect(founderSees(answerIntro(both, SAMPLE_ROLE_ID, "approved"), id)).toBe("declined");
  });

  it("lists the request still waiting first, then the latest answer", () => {
    const { state, id } = searchedDraft(INITIAL_DEMO);
    const approved = answerIntro(requestIntro(state, SAMPLE_ROLE_ID), SAMPLE_ROLE_ID, "approved");
    expect(introRoles(requestIntro(approved, id)).map((row) => [row.role.id, row.status])).toEqual([
      [id, "requested"],
      [SAMPLE_ROLE_ID, "approved"],
    ]);
  });

  it("refuses a draft that hasn't been searched, and a role that isn't there", () => {
    const saved = saveDraft(INITIAL_DEMO, { title: "Designer", text: "Design things.", roleType: "full_time" });
    expect(canRequest(saved.state, saved.id!)).toBe(false);
    expect(requestIntro(saved.state, saved.id!)).toBe(saved.state);
    expect(requestIntro(INITIAL_DEMO, "draft-404")).toBe(INITIAL_DEMO);
    expect(requestIntro(INITIAL_DEMO, "constructor")).toBe(INITIAL_DEMO);
  });
});

describe("Omar's controls", () => {
  it("never change what a search is told about Maya", () => {
    let state = setPublished(INITIAL_DEMO, "omar", false);
    state = setOpenTo(state, "omar", "Internship");
    state = toggleSource(state, "omar", "s1", false);
    state = toggleWork(state, "omar", WORK_IDS.scheduler, false);
    expect(mayaOptions(state, sampleRole(state))).toEqual(mayaOptions(INITIAL_DEMO, sampleRole(INITIAL_DEMO)));
    expect(state.off.maya).toEqual([]);
    expect(state.excluded.maya).toEqual([]);
    expect(ocsFigures(state).published).toBe(true);
  });

  it("are kept apart from Maya's, which do reach the search", () => {
    let state = toggleSource(INITIAL_DEMO, "maya", "s1", false);
    state = toggleWork(state, "maya", WORK_IDS.endowment, false);
    state = setOpenTo(state, "maya", "Internship");
    state = setNote(state, false);
    expect(mayaOptions(state, sampleRole(state))).toMatchObject({ excludedSources: ["s1"], excludedWork: [WORK_IDS.endowment], openTo: "Internship", noteOn: false });
    expect(state.off.omar).toEqual([]);
    expect(state.openTo.omar).toBe("Either");
    // Switching back on takes it out again.
    expect(toggleSource(state, "maya", "s1", true).off.maya).toEqual([]);
  });
});

describe("posting a draft", () => {
  it("keeps the text as typed and reads no requirements from it", () => {
    const saved = saveDraft(INITIAL_DEMO, { title: "  Growth Intern  ", text: "  Must know SQL. 5 years of React.  ", roleType: "internship" });
    expect(saved.problem).toBeNull();
    expect(saved.id).toBe("draft-1");
    const role = roleOf(saved.state, "draft-1")!;
    expect(role).toMatchObject({ title: "Growth Intern", text: "Must know SQL. 5 years of React.", roleType: "internship", edits: {}, reviewed: false, searched: false });
    expect(requirementsFor(role.edits)).toEqual(REQUIREMENTS);
    expect(saveDraft(saved.state, { title: "Second", text: "Another post.", roleType: "full_time" }).id).toBe("draft-2");
  });

  it("says what is missing and saves nothing", () => {
    for (const input of [{ title: " ", text: "A post." }, { title: "Engineer", text: "   " }]) {
      const result = saveDraft(INITIAL_DEMO, { ...input, roleType: "full_time" });
      expect(result.id).toBeNull();
      expect(result.problem).toBeTruthy();
      expect(result.state).toBe(INITIAL_DEMO);
    }
  });

  it("stops at five drafts", () => {
    let state = INITIAL_DEMO;
    for (let i = 0; i < MAX_DRAFTS; i++) state = saveDraft(state, { title: `Role ${i}`, text: "A post.", roleType: "full_time" }).state;
    expect(state.roles).toHaveLength(MAX_DRAFTS + 1);
    const extra = saveDraft(state, { title: "One more", text: "A post.", roleType: "full_time" });
    expect(extra.id).toBeNull();
    expect(extra.state).toBe(state);
  });

  it("isn't searched until the founder has checked the requirements", () => {
    const saved = saveDraft(INITIAL_DEMO, { title: "Designer", text: "Design things.", roleType: "full_time" });
    const id = saved.id!;
    expect(searchRole(saved.state, id)).toBe(saved.state);
    const checked = setReviewed(saved.state, id, true);
    expect(roleOf(setReviewed(checked, id, false), id)!.reviewed).toBe(false);
    const searched = searchRole(checked, id);
    expect(roleOf(searched, id)).toMatchObject({ reviewed: true, searched: true });
    // Once it has been searched the check can't be taken back.
    expect(setReviewed(searched, id, false)).toBe(searched);
  });

  it("has its own kind of role and its own requirements", () => {
    const { state, id } = searchedDraft(INITIAL_DEMO);
    const edited = setRoleType(editRequirement(state, id, "r3", { kind: "must", weight: 3 }), id, "full_time");
    expect(roleOf(edited, id)).toMatchObject({ roleType: "full_time", edits: { r3: { kind: "must", weight: 3 } } });
    expect(sampleRole(edited)).toEqual(sampleRole(INITIAL_DEMO));
    expect(mayaOptions(edited, roleOf(edited, id)!).edits).toEqual({ r3: { kind: "must", weight: 3 } });
    expect(mayaOptions(edited, sampleRole(edited)).edits).toEqual({});
  });
});

describe("requirement controls", () => {
  it("change a requirement, and forget the change when it is set back", () => {
    const changed = editRequirement(INITIAL_DEMO, SAMPLE_ROLE_ID, "r4", { weight: 3 });
    expect(requirementsFor(sampleRole(changed).edits).find((r) => r.id === "r4")).toMatchObject({ kind: "nice", weight: 3 });
    const back = editRequirement(changed, SAMPLE_ROLE_ID, "r4", { weight: 1 });
    expect(sampleRole(back).edits).toEqual({});
    expect(sampleRole(resetRequirements(changed, SAMPLE_ROLE_ID)).edits).toEqual({});
  });

  it("always leave one must have", () => {
    const one = editRequirement(INITIAL_DEMO, SAMPLE_ROLE_ID, "r1", { kind: "nice" });
    expect(requirementsFor(sampleRole(one).edits).filter((r) => r.kind === "must").map((r) => r.id)).toEqual(["r2"]);
    expect(isLastMust(sampleRole(one), "r2")).toBe(true);
    expect(isLastMust(sampleRole(one), "r1")).toBe(false);
    expect(editRequirement(one, SAMPLE_ROLE_ID, "r2", { kind: "nice" })).toBe(one);
  });

  it("ignore a requirement that doesn't exist and a weight the controls don't offer", () => {
    expect(editRequirement(INITIAL_DEMO, SAMPLE_ROLE_ID, "r99", { kind: "must" })).toBe(INITIAL_DEMO);
    expect(sampleRole(editRequirement(INITIAL_DEMO, SAMPLE_ROLE_ID, "r1", { weight: 7 })).edits).toEqual({});
    expect(editRequirement(INITIAL_DEMO, "draft-404", "r1", { weight: 1 })).toBe(INITIAL_DEMO);
  });
});

describe("a saved copy", () => {
  it("comes back as it was after a reload", () => {
    const { state, id } = searchedDraft(INITIAL_DEMO);
    let full = editRequirement(state, id, "r1", { weight: 1 });
    full = answerIntro(requestIntro(full, SAMPLE_ROLE_ID), SAMPLE_ROLE_ID, "approved");
    full = requestIntro(full, id);
    full = toggleSource(setOpenTo(setNote(full, false), "omar", "Full-time"), "maya", "s2", false);
    expect(parseDemoState(JSON.stringify(full))).toEqual(full);
  });

  it("falls back to the start when it can't be read", () => {
    for (const raw of [null, undefined, "", "not json", "[]", "42", "null"]) expect(parseDemoState(raw)).toEqual(INITIAL_DEMO);
  });

  it("never brings back a request from an older shape of the demo", () => {
    const old = { intro: "requested", openTo: "Internship", postedRoles: [{ id: "draft-1700000000000", title: "Old draft", text: "Old text" }], published: { maya: false } };
    const state = parseDemoState(JSON.stringify(old));
    expect(state.intros).toEqual({});
    expect(state.events).toEqual([]);
    expect(state.roles.map((r) => r.id)).toEqual([SAMPLE_ROLE_ID]);
    expect(state.openTo).toEqual({ omar: "Either", maya: "Either" });
    expect(state.published).toEqual({ omar: true, maya: false });
  });

  it("drops a request whose role is gone, unsearched or not a real status", () => {
    const { state, id } = searchedDraft(INITIAL_DEMO);
    const unsearched = saveDraft(state, { title: "Not searched", text: "A post.", roleType: "full_time" });
    const tampered = {
      ...unsearched.state,
      intros: { [id]: "approved", [unsearched.id!]: "requested", "draft-999": "approved", [SAMPLE_ROLE_ID]: "idle", constructor: "approved" },
      events: [{ roleId: id, status: "approved" }, { roleId: "draft-999", status: "approved" }, { roleId: SAMPLE_ROLE_ID, status: "requested" }, "junk"],
    };
    const read = parseDemoState(JSON.stringify(tampered));
    expect(read.intros).toEqual({ [id]: "approved" });
    expect(read.events).toEqual([{ roleId: id, status: "approved" }]);
  });

  it("puts a role with no must have back to the post as written", () => {
    const broken = { ...INITIAL_DEMO, roles: [{ ...sampleRole(INITIAL_DEMO), edits: { r1: { kind: "nice" }, r2: { kind: "nice" }, r9: { kind: "must" } } }] };
    expect(sampleRole(parseDemoState(JSON.stringify(broken))).edits).toEqual({});
  });

  it("never lets a draft skip the check", () => {
    const sneaky = { ...INITIAL_DEMO, roles: [...INITIAL_DEMO.roles, { id: "draft-3", title: "Sneaky", text: "A post.", roleType: "internship", edits: {}, reviewed: false, searched: true }], drafts: 0 };
    const read = parseDemoState(JSON.stringify(sneaky));
    expect(roleOf(read, "draft-3")).toMatchObject({ reviewed: false, searched: false });
    // The next draft still gets an id of its own.
    expect(saveDraft(read, { title: "Next", text: "A post.", roleType: "full_time" }).id).toBe("draft-4");
  });
});

describe("what the career office is given", () => {
  const { state: withDraft, id } = searchedDraft(INITIAL_DEMO, "Growth Intern");
  let state = answerIntro(requestIntro(withDraft, SAMPLE_ROLE_ID), SAMPLE_ROLE_ID, "approved");
  state = answerIntro(requestIntro(state, id), id, "declined");
  const figures = ocsFigures(state);

  it("counts every request, answered or not, and the approvals", () => {
    expect(figures.requested).toBe(2);
    expect(figures.approved).toBe(1);
    expect(ocsFigures(requestIntro(INITIAL_DEMO, SAMPLE_ROLE_ID))).toMatchObject({ requested: 1, approved: 0 });
  });

  it("lists what happened newest first, with the role's title and the status", () => {
    expect(figures.activity).toHaveLength(4);
    expect(figures.activity[0]).toContain("Growth Intern");
    expect(figures.activity[0]).toContain("declined");
    expect(figures.activity[1]).toContain("Growth Intern");
    expect(figures.activity[1]).toContain("requested");
    expect(figures.activity[2]).toContain(ROLE.title);
    expect(figures.activity[2]).toContain("approved");
    expect(figures.activity[3]).toContain("requested");
  });

  it("carries no student's name or email", () => {
    const sent = JSON.stringify(figures);
    for (const word of [STUDENT.name, STUDENT.first, STUDENT.email, "Ferreira", "Omar", "Haddad", "@"]) expect(sent).not.toContain(word);
  });

  it("follows Maya's published switch", () => {
    expect(ocsFigures(setPublished(state, "maya", false)).published).toBe(false);
  });
});

describe("what a founder may read about Maya", () => {
  const quoteOf = (i: number) => MAYA_CARD.why[i].evidence[0].quote!;

  it("is every reason, each with its quote, while all her work is on", () => {
    const visible = mayaVisible([], []);
    expect(visible.reasons).toEqual(MAYA_CARD.why);
    expect(visible.headline).toBe(MAYA_CARD.headline);
    expect(visible.gaps).toEqual(MAYA_CARD.gaps);
    for (const line of visible.reasons) for (const e of line.evidence) expect(visible.quotes.has(e.quote!)).toBe(true);
    expect(visible.work.map((w) => w.id).sort()).toEqual(Object.values(WORK_IDS).sort());
  });

  it("loses the reasons that quote a source she switched off", () => {
    const visible = mayaVisible(["s1"], []);
    expect(visible.reasons.map((line) => line.evidence[0].quote)).toEqual([quoteOf(1)]);
    // The headline leaned on the repo, so it is written again from what is left.
    expect(visible.headline).not.toBe(MAYA_CARD.headline);
    expect(visible.headline.length).toBeGreaterThan(20);
    expect(visible.quotes.has(quoteOf(0))).toBe(false);
  });

  it("has no reason left once the work itself is left out", () => {
    const visible = mayaVisible([], [WORK_IDS.scheduler]);
    expect(visible.reasons).toEqual([]);
    expect(visible.work.map((w) => w.id)).not.toContain(WORK_IDS.scheduler);
    const nothing = mayaVisible(["s1", "s2", "s3", "s4"], []);
    expect(nothing).toMatchObject({ card: null, anonymous: null, reasons: [], work: [] });
  });

  it("gives a founder nothing to open before her yes", () => {
    const visible = mayaVisible([], []);
    const before = JSON.stringify(visible.anonymous);
    for (const line of MAYA_CARD.why) for (const e of line.evidence) expect(before).not.toContain(e.quote!);
    for (const word of [STUDENT.name, STUDENT.first, STUDENT.email, "clinic-scheduler"]) expect(before).not.toContain(word);
    // The same reasons in the same order, each in the words written for before a yes, so the founder still reads why.
    expect(visible.anonymous!.why).toHaveLength(MAYA_CARD.why.length);
    expect(visible.anonymous!.why.map((line) => line.text)).toEqual(founderCard(MAYA_CARD).why.map((line) => line.text));

    const listed = (revealed: boolean) => founderShortlist(CANDIDATES, true, visible, revealed)[0].why.flatMap((line) => line.evidence.map((e) => e.quote));
    expect(listed(false)).toEqual([null, null, null]);
    expect(listed(true)).toEqual([quoteOf(0), quoteOf(1), quoteOf(2)]);
  });

  it("stops mentioning work she has hidden", () => {
    const about = (gaps: string[]) => gaps.filter((gap) => /endowment/i.test(gap));
    expect(about(mayaVisible([], []).gaps)).toHaveLength(1);
    expect(about(mayaVisible([], [WORK_IDS.endowment]).gaps)).toHaveLength(0);
    expect(about(mayaVisible(["s3", "s4"], []).gaps)).toHaveLength(0);
  });

  it("is checked again on her shortlist card, and a card that arrives without its quotes keeps no reason", () => {
    const visible = mayaVisible(["s1"], []);
    const card = onlyVisible(MAYA_CARD, visible);
    expect(card.why.map((line) => line.text)).toEqual([MAYA_CARD.why[1].text]);
    expect(card.headline).toBe(MAYA_CARD.why[1].text);

    const stripped = { ...MAYA_CARD, why: MAYA_CARD.why.map((line) => ({ ...line, evidence: line.evidence.map((e) => ({ ...e, quote: null })) })) };
    expect(onlyVisible(stripped, visible).why).toEqual([]);
    expect(onlyVisible(stripped, mayaVisible([], [])).why).toEqual([]);
    expect(onlyVisible(MAYA_CARD, mayaVisible([], []))).toEqual(MAYA_CARD);
  });

  it("leaves the other candidates' cards alone", () => {
    const visible = mayaVisible(["s1", "s2", "s3", "s4"], []);
    expect(onlyVisible(CANDIDATES[1], visible)).toBe(CANDIDATES[1]);
    expect(onlyVisible(CANDIDATES[2], visible)).toBe(CANDIDATES[2]);
  });

  it("takes her off the shortlist while she is unpublished or has nothing visible, and keeps the order", () => {
    const all = mayaVisible([], []);
    expect(founderShortlist(CANDIDATES, true, all).map((c) => c.id)).toEqual(CANDIDATES.map((c) => c.id));
    expect(founderShortlist(CANDIDATES, false, all).map((c) => c.id)).toEqual([CANDIDATES[1].id, CANDIDATES[2].id]);
    expect(founderShortlist(CANDIDATES, true, mayaVisible([], [WORK_IDS.scheduler])).map((c) => c.id)).toEqual([CANDIDATES[1].id, CANDIDATES[2].id]);
  });
});

describe("getting to Maya", () => {
  it("keeps the student the visitor had open while nothing is waiting", () => {
    expect(studentEntry(INITIAL_DEMO, "omar")).toBe("/demo/student?person=omar");
    expect(studentEntry(INITIAL_DEMO, "maya")).toBe("/demo/student?person=maya");
  });

  it("opens Maya's intros while a request is waiting, whoever was open", () => {
    const asked = requestIntro(INITIAL_DEMO, SAMPLE_ROLE_ID);
    expect(studentEntry(asked, "omar")).toBe("/demo/student?tab=intros&person=maya");
    expect(studentEntry(answerIntro(asked, SAMPLE_ROLE_ID, "declined"), "omar")).toBe("/demo/student?person=omar");
  });

  it("builds links that stay inside the demo", () => {
    expect(demoHref("startup", "role", "maya", "draft-2")).toBe("/demo/startup?tab=role&person=maya&item=draft-2");
    expect(demoHref("ocs", "activity", "omar")).toBe("/demo/ocs?tab=activity&person=omar");
  });

  it("tells her in one sentence where her choices put her", () => {
    const role = { id: SAMPLE_ROLE_ID, title: ROLE.title, roleType: "full_time" as const };
    expect(reachLine(true, [{ ...role, on: true }])).toContain(`on the shortlist for ${ROLE.title}`);
    expect(reachLine(true, [{ ...role, on: false }])).toContain("not on the shortlist");
    expect(reachLine(false, [{ ...role, on: true }])).toContain("not matching");
    expect(reachLine(true, [{ ...role, on: true }, { ...role, id: "draft-1", on: false }])).toContain("1 of the 2 roles");
  });
});

describe("with the sample scorer", () => {
  /** Who a founder is shown for one role, the way the workspace works it out. */
  const sent = (state: DemoState, roleId = SAMPLE_ROLE_ID) => {
    const found = matchDemo(mayaOptions(state, roleOf(state, roleId)!));
    return founderShortlist(found.shortlist, state.published.maya, mayaVisible(state.off.maya, state.excluded.maya), founderSees(state, roleId) === "revealed").map((c) => c.id);
  };

  it("sends Candidate A for the sample role as the demo opens, and Omar's switches change nothing", () => {
    const open = matchDemo(mayaOptions(INITIAL_DEMO, sampleRole(INITIAL_DEMO)));
    expect(open.shortlist.map((c) => c.id)).toContain(MAYA_CARD.id);
    expect(open.requirements.map((r) => r.id)).toEqual(REQUIREMENTS.map((r) => r.id));

    const omar = toggleSource(setOpenTo(setPublished(INITIAL_DEMO, "omar", false), "omar", "Internship"), "omar", "s1", false);
    expect(matchDemo(mayaOptions(omar, sampleRole(omar)))).toEqual(open);
    expect(sent(omar)).toEqual(sent(INITIAL_DEMO));
  });

  it("never shows a founder Candidate A while Maya is unpublished or has switched everything off", () => {
    expect(sent(setPublished(INITIAL_DEMO, "maya", false))).not.toContain(MAYA_CARD.id);
    let off = INITIAL_DEMO;
    for (const source of ["s1", "s2", "s3", "s4"]) off = toggleSource(off, "maya", source, false);
    expect(sent(off)).not.toContain(MAYA_CARD.id);
    expect(sent(toggleWork(INITIAL_DEMO, "maya", WORK_IDS.scheduler, false))).not.toContain(MAYA_CARD.id);
  });

  it("follows the kind of role she is open to", () => {
    const interning = setOpenTo(INITIAL_DEMO, "maya", "Internship");
    expect(sent(interning)).not.toContain(MAYA_CARD.id);
    expect(sent(setRoleType(interning, SAMPLE_ROLE_ID, "internship"))).toContain(MAYA_CARD.id);
    expect(sent(setOpenTo(INITIAL_DEMO, "maya", "Full-time"))).toContain(MAYA_CARD.id);
  });

  it("searches a draft on its own requirements and leaves the sample role's search alone", () => {
    const { state, id } = searchedDraft(setOpenTo(INITIAL_DEMO, "maya", "Either"));
    expect(sent(state, id)).toContain(MAYA_CARD.id);
    // Nobody in the sample has connected a product to an outside system, so making that a must have empties the draft's list.
    const strict = editRequirement(state, id, "r4", { kind: "must" });
    expect(sent(strict, id)).toEqual([]);
    expect(matchDemo(mayaOptions(strict, roleOf(strict, id)!)).shortfall).toBeTruthy();
    expect(sent(strict)).toEqual(sent(INITIAL_DEMO));
  });
});
