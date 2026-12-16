import { describe, expect, it } from "vitest";
import { INITIAL_SAMPLE, SAMPLE_REQUIREMENT_DEFAULTS, SAMPLE_ROLE_ID, openToCovers, parseSampleState, type SampleState } from "@/core/patron-sample";
import { EVIDENCE, REQUIREMENTS } from "@/components/home/sample";
import {
  JANE, RESUME_LINES, RESUME_SOURCE, addResume, anonymous, answerIntro, canApprove, canRequest, editRequirement, founderGraph, founderSees,
  introOf, isJane, janeCard, janeListed, janeOff, janeStanding, ocsFigures, requestIntro, resumeImpact, saveDraft, searchOf, searchRole,
  setExcludedSources, setOpenTo, setPublished, setReviewed, setRoleType, toggleWork,
} from "@/components/sample/workflow";

const sampleRole = (state: SampleState) => state.roles[0];
const requested = () => requestIntro(INITIAL_SAMPLE, SAMPLE_ROLE_ID);
const approved = () => answerIntro(requested(), SAMPLE_ROLE_ID, "approved");

describe("sample workflow", () => {
  it("keeps the requirement defaults in step with the walkthrough", () => {
    expect(Object.keys(SAMPLE_REQUIREMENT_DEFAULTS)).toEqual(REQUIREMENTS.map((r) => r.id));
    for (const r of REQUIREMENTS) expect(SAMPLE_REQUIREMENT_DEFAULTS[r.id]).toEqual({ kind: r.kind, weight: r.weight });
  });

  it("starts idle, with Jane on the first shortlist for a role she's open to", () => {
    const state = INITIAL_SAMPLE;
    expect(state.intros).toEqual({});
    expect(introOf(state, SAMPLE_ROLE_ID)).toBe("idle");
    expect(founderSees(state, SAMPLE_ROLE_ID)).toBe("nothing");
    expect(openToCovers(state.openTo, sampleRole(state).roleType)).toBe(true);
    expect(janeListed(state, sampleRole(state))).toBe(true);
    expect(canRequest(state, SAMPLE_ROLE_ID)).toBe(true);
  });

  it("asks once per role, only for Candidate A, and ties the request to that role", () => {
    const once = requested();
    expect(once.intros).toEqual({ [SAMPLE_ROLE_ID]: "requested" });
    expect(requestIntro(once, SAMPLE_ROLE_ID)).toBe(once);
    const draft = saveDraft(once, { title: "Founding engineer", text: "We build things.", roleType: "internship" });
    expect(draft.id).toBe("draft-1");
    expect(canRequest(draft.state, draft.id!)).toBe(false);
    expect(introOf(draft.state, draft.id!)).toBe("idle");
    const others = searchOf(once, sampleRole(once))!.shortlist.filter((c) => !isJane(c));
    expect(others.length).toBeGreaterThan(0);
  });

  it("never gives a founder a name, contact, title or quote before a yes", () => {
    const state = requested();
    const card = searchOf(state, sampleRole(state))!.shortlist.find(isJane)!;
    const founder = JSON.stringify(anonymous(card));
    expect(founder).not.toContain(JANE.name);
    expect(founder).not.toContain(JANE.email);
    for (const line of card.why) for (const e of line.evidence) {
      if (e.quote) expect(founder).not.toContain(e.quote);
    }
    expect(founder).not.toContain("clinic-scheduler");
    expect(founderSees(state, SAMPLE_ROLE_ID)).toBe("anonymous");
  });

  it("shows Jane the same words before a yes that a founder reads, with her own card kept for after", () => {
    for (const state of [INITIAL_SAMPLE, setExcludedSources(INITIAL_SAMPLE, ["s1"])]) {
      const card = janeCard(state)!;
      const safe = anonymous(card);
      const words = JSON.stringify([safe.headline, ...safe.why.flatMap((line) => [line.text, ...line.evidence.map((e) => e.description)])]);
      for (const exact of ["three clinics", "six shifts", "18%", "300+", "a year"]) expect(words).not.toContain(exact);
      expect(safe.why.map((line) => line.evidence.length)).toEqual(card.why.map((line) => line.evidence.length));
      expect(card.why.some((line) => line.evidence.some((e) => e.quote))).toBe(true);
    }
  });

  it("lets Jane approve only while published, and reveals only what she shows now", () => {
    const hidden = setPublished(requested(), false);
    expect(canApprove(hidden, SAMPLE_ROLE_ID)).toBe(false);
    expect(answerIntro(hidden, SAMPLE_ROLE_ID, "approved")).toBe(hidden);

    const yes = approved();
    expect(founderSees(yes, SAMPLE_ROLE_ID)).toBe("revealed");
    const repoQuote = EVIDENCE.find((e) => e.id === "e1")!.quote!;
    expect(JSON.stringify(janeCard(yes))).toContain(repoQuote);

    const repoOff = setExcludedSources(yes, ["s1"]);
    expect(JSON.stringify(janeCard(repoOff))).not.toContain(repoQuote);
    expect(founderGraph(repoOff).sources.map((s) => s.id)).not.toContain("s1");
    expect(founderGraph(repoOff).evidence.some((e) => e.id === "e1")).toBe(false);

    const noScheduler = toggleWork(yes, "w1", false);
    expect(founderGraph(noScheduler).nodes.some((n) => n.id === "w1")).toBe(false);
    expect(founderSees(setPublished(yes, false), SAMPLE_ROLE_ID)).toBe("unavailable");
  });

  it("keeps a decline anonymous", () => {
    const no = answerIntro(requested(), SAMPLE_ROLE_ID, "declined");
    expect(founderSees(no, SAMPLE_ROLE_ID)).toBe("declined");
    expect(requestIntro(no, SAMPLE_ROLE_ID)).toBe(no);
  });

  it("counts the career office's figures from the sample itself", () => {
    const start = ocsFigures(INITIAL_SAMPLE);
    expect(start).toMatchObject({ students: 6, published: 6, roles: 1, shortlisted: 3, requested: 0, approved: 0, activity: [] });
    expect(ocsFigures(requested())).toMatchObject({ requested: 1, approved: 0 });
    const yes = ocsFigures(approved());
    expect(yes).toMatchObject({ requested: 1, approved: 1 });
    expect(yes.activity[0]).toMatch(/approved/);
    expect(yes.activity.join(" ")).not.toContain(JANE.name);
    expect(ocsFigures(setPublished(INITIAL_SAMPLE, false)).published).toBe(5);
  });

  it("adds the prepared resume with its exact lines, the work they link to and what changed", () => {
    expect(INITIAL_SAMPLE.resumeAdded).toBe(false);
    expect(janeOff(INITIAL_SAMPLE)).toContain(RESUME_SOURCE);
    const quotes = new Set(EVIDENCE.map((e) => e.quote));
    expect(RESUME_LINES).toHaveLength(3);
    for (const line of RESUME_LINES) {
      expect(quotes.has(line.quote)).toBe(true);
      expect(line.work.length).toBeGreaterThan(0);
    }
    const added = addResume(INITIAL_SAMPLE);
    expect(janeOff(added)).not.toContain(RESUME_SOURCE);
    expect(resumeImpact(added)).toEqual({ workBack: [], roles: [{ title: "Product Engineer", joined: false, left: false, changes: [] }] });

    const noteOff = setExcludedSources(INITIAL_SAMPLE, ["s4"]);
    expect(resumeImpact(addResume(noteOff)).workBack).toEqual(["Endowment office, summer analyst"]);
    // The resume can't be switched before it is added.
    expect(setExcludedSources(INITIAL_SAMPLE, [RESUME_SOURCE]).excludedSources).toEqual([]);
  });

  it("matches on the requirement controls and the role type, never on typed text", () => {
    const role = sampleRole(INITIAL_SAMPLE);
    const lastMust = editRequirement(editRequirement(INITIAL_SAMPLE, role.id, "r2", { kind: "nice" }), role.id, "r1", { kind: "nice" });
    expect(lastMust.roles[0].edits).toEqual({ r2: { kind: "nice" } });

    const strict = editRequirement(INITIAL_SAMPLE, role.id, "r4", { kind: "must" });
    expect(searchOf(strict, strict.roles[0])!.shortlist).toHaveLength(0);
    expect(searchOf(strict, strict.roles[0])!.shortfall).toBeTruthy();

    const fullTime = setRoleType(INITIAL_SAMPLE, role.id, "full_time");
    expect(janeListed(fullTime, fullTime.roles[0])).toBe(false);
    expect(janeStanding(fullTime, fullTime.roles[0])).toBe("not_open");
    expect(janeListed(setOpenTo(fullTime, "Either"), fullTime.roles[0])).toBe(true);

    const { state, id } = saveDraft(INITIAL_SAMPLE, { title: "Data engineer", text: "Must know Kubernetes and Rust.", roleType: "internship" });
    expect(state.roles[1].edits).toEqual({});
    expect(searchRole(state, id!)).toBe(state);
    const checked = searchRole(setReviewed(state, id!, true), id!);
    expect(searchOf(checked, checked.roles[1])!.shortlist.map((c) => c.alias)).toEqual(searchOf(checked, checked.roles[0])!.shortlist.map((c) => c.alias));
  });

  it("reads back what it saved, and drops requests for roles that were never searched", () => {
    const { state, id } = saveDraft(approved(), { title: "Draft", text: "Post", roleType: "full_time" });
    expect(parseSampleState(JSON.stringify(state))).toEqual(state);
    const forged = parseSampleState(JSON.stringify({ ...state, intros: { ...state.intros, [id!]: "approved", nope: "requested" } }));
    expect(forged.intros).toEqual({ [SAMPLE_ROLE_ID]: "approved" });
    expect(parseSampleState("not json")).toEqual(INITIAL_SAMPLE);
  });

  it("moves an older saved copy without inventing a request", () => {
    const old = { published: true, openTo: "Full-time role", intro: "requested", roleTitle: "Product Engineer", requirement: "Free text", noteOn: false, sources: [...INITIAL_SAMPLE.sources], excludedSources: ["s2"], excludedWork: [] };
    const moved = parseSampleState(JSON.stringify(old));
    expect(moved.intros).toEqual({});
    expect(moved.openTo).toBe("Full-time");
    expect(moved.roles[0].roleType).toBe("full_time");
    expect(moved.roles[0].edits).toEqual({});
    expect(moved.resumeAdded).toBe(true);
    expect(moved.noteOn).toBe(false);
    expect(moved.excludedSources).toEqual(["s2"]);
    expect("requirement" in moved).toBe(false);

    const yes = parseSampleState(JSON.stringify({ ...old, intro: "approved", roleTitle: "Founding engineer" }));
    expect(yes.intros).toEqual({ [SAMPLE_ROLE_ID]: "approved" });
    expect(yes.roles[0].title).toBe("Founding engineer");
    expect(yes.events.map((e) => e.status)).toEqual(["requested", "approved"]);
  });
});
