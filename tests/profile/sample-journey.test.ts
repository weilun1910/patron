import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  INITIAL_SAMPLE, SAMPLE_ROLE_ID, decisionKey, parseSampleState, sampleLoginRole, sampleRole, type SampleState,
} from "@/core/patron-sample";
import { SampleDashboard } from "@/components/sample-dashboard";
import { FounderIntros } from "@/components/sample/founder";
import { StudentIntros } from "@/components/sample/student";
import { SampleStartupWorkspace } from "@/components/sample-startup/workspace";
import { INITIAL_DESCRIPTION, INITIAL_QUALITIES, roleQualities } from "@/components/sample-startup/model";
import {
  JANE, acceptTime, answerIntro, candidateLink, founderSees, giveVerdict, introOf, introRoles, ocsFigures, proposeTime, requestIntro,
  resetRequirements, sampleTarget, saveDraft, saveRoleDescription, searchOf, searchRole, setExcludedSources, setNote, setOpenTo,
  setPublished, setQualities, setReviewed, toggleWork,
} from "@/components/sample/workflow";

// Next replaces the action module with server references in the client bundle.
// A sample screen must never invoke any of them, including in the read-only evidence drawer.
vi.mock("@/app/actions", () => ({}));

const id = SAMPLE_ROLE_ID;
const start = INITIAL_SAMPLE;
const now = Date.parse("2030-06-01T12:00:00.000Z");
const slot = { status: "proposed" as const, startsAt: "2030-06-02T12:00:00.000Z", timeZone: "America/New_York" };
const restore = (data: unknown) => parseSampleState(JSON.stringify(data));
const names = (state: SampleState, index = 0) => searchOf(state, state.roles[index])?.shortlist.map((person) => person.id);
const founder = (state: SampleState, candidateId: string) => renderToStaticMarkup(createElement(SampleStartupWorkspace, { state, candidateId }));
const inbox = (state: SampleState, candidateId: string) => renderToStaticMarkup(createElement(StudentIntros, { state, candidateId }));

describe("sample links and consent", () => {
  it("keeps usernames on the sample entry form and email-only matching in authentication", () => {
    expect(sampleLoginRole("  jane.DOE  ")).toBe("students");
    expect(sampleLoginRole("john.doe")).toBe("startups");
    expect(sampleLoginRole("jack.doe")).toBe("ocs");
    expect(sampleLoginRole("jane.doe@example.com")).toBeNull();
    expect(sampleRole("jane.doe")).toBeNull();
  });

  it("opens a candidate link on the right role without putting Jane's contact on someone else's screen", () => {
    expect(candidateLink(id, "c2")).toBe("&candidate=c2");
    expect(candidateLink("draft-2", "c3")).toBe("&candidate=draft-2.c3");
    expect(sampleTarget("draft-2.c3")).toEqual({ roleId: "draft-2", candidateId: "c3" });
    const student = renderToStaticMarkup(createElement(SampleDashboard, { role: "students", tab: "intros", candidateId: "c2" }));
    expect(student).toContain("Candidate B");
    expect(student).not.toContain(JANE.email);
    expect(student).not.toContain(JANE.name);
  });

  it("keeps a founder verdict private and distinct from an intro", () => {
    const marked = giveVerdict(start, id, "c2", "pass");
    expect(ocsFigures(marked)).toEqual(ocsFigures(start));
    expect(inbox(marked, "c2")).toEqual(inbox(start, "c2"));
    expect(introRoles(marked)).toEqual([]);
    expect(founder(marked, "c2")).toContain("You passed");
    const pending = requestIntro(marked, id, "c2");
    expect(introOf(pending, id, "c1")).toBe("idle");
    expect(founder(pending, "c2")).not.toContain("Propose time");
    expect(inbox(pending, "c2")).toContain("Approve intro");
    expect(inbox(pending, "c2")).toContain("shares its name with the Patron platform");
    expect(inbox(pending, "c1")).not.toContain("Approve intro");
    expect(answerIntro(pending, id, "approved", "c1")).toBe(pending);
    const declined = answerIntro(pending, id, "declined", "c2");
    expect(answerIntro(declined, id, "approved", "c2")).toBe(declined);
    expect(requestIntro(declined, id, "c2")).toBe(declined);
    expect(proposeTime(declined, id, "c2", slot, now)).toBe(declined);
  });

  it("reveals only Jane's included evidence after her own approval and hides it on unpublish", () => {
    const pending = requestIntro(start, id);
    const safe = founder(pending, "c1");
    for (const text of [JANE.name, JANE.email, "three clinics", "300+", "clinic-scheduler", "18%"]) expect(safe).not.toContain(text);
    for (const text of ["900 students", "20 students", "seven taps"]) expect(founder(start, "c2")).not.toContain(text);
    expect(founder(start, "c3")).not.toContain("60 hospital");
    const yes = answerIntro(pending, id, "approved");
    expect(founder(yes, "c1")).toContain(JANE.email);
    expect(founder(yes, "c2")).not.toContain(JANE.email);
    const hidden = setPublished(yes, false);
    expect(founder(hidden, "c1")).not.toContain(JANE.email);
    expect(proposeTime(hidden, id, "c1", slot, now)).toBe(hidden);
    const withoutRepo = setExcludedSources(yes, ["s1"]);
    const html = renderToStaticMarkup(createElement(FounderIntros, { state: withoutRepo }));
    expect(html).toContain(JANE.email);
    expect(html).not.toContain("Three clinics have run every shift on it");
  });
});

describe("sample roles and interviews", () => {
  it("keeps a draft's own description through priority changes, reloads, edits and reset", () => {
    const text = "Design underwater robots";
    const { state, id } = saveDraft(start, { title: "Engineer", text, roleType: "internship" });
    const editor = (s: SampleState, index = 1) =>
      renderToStaticMarkup(createElement(SampleStartupWorkspace, { state: s, role: s.roles[index] }))
        .match(/<textarea[^>]*name="description"[^>]*>([^<]*)<\/textarea>/)?.[1];
    expect(editor(state, 0)).toEqual(INITIAL_DESCRIPTION);
    expect(editor(state)).toEqual(text);
    const changed = restore(setQualities(state, id!, INITIAL_QUALITIES.map(q => ({ ...q, weight: 1 }))));
    expect(editor(changed)).toEqual(text);
    const edited = restore(saveRoleDescription(changed, id!, "Engineer", "Build underwater robots"));
    expect(editor(edited)).toEqual("Build underwater robots");
    expect(editor(resetRequirements(edited, id!))).toEqual(text);
    expect(editor(edited, 0)).toEqual(INITIAL_DESCRIPTION);
  });

  it("uses the same priorities and visible evidence in the shortlist, preview and request checks", () => {
    expect(names(start)).toEqual(["c1", "c2", "c3"]);
    const strict = setQualities(start, id, INITIAL_QUALITIES.map((q) => q.id === "r4" ? { ...q, priority: "required" } : q));
    expect(names(restore(strict))).toEqual(["c3"]);
    expect(requestIntro(strict, id, "c1")).toBe(strict);
    expect(names(resetRequirements(strict, id))).toEqual(names(start));
    expect(names(setOpenTo(start, "Full-time"))).not.toContain("c1");
    expect(names(toggleWork(start, "w1", false))).not.toContain("c1");
    const off = setNote(start, false);
    expect(names(off)).toContain("c4");
    const requested = requestIntro(off, id, "c4");
    expect(introOf(requested, id, "c4")).toBe("requested");
    expect(introOf(requested, id)).toBe("idle");
    const renamed = saveRoleDescription(start, id, "Web engineer", "Ship production features in TypeScript");
    expect(roleQualities(restore(renamed).roles[0])[0].id).toBe("r1");
    const rewritten = saveRoleDescription(renamed, id, "New role", "Operate an underwater robot");
    expect(names(rewritten)).toEqual([]);
  });

  it("keeps each interview with its candidate and role, including after a reload and a change of shortlist", () => {
    const draft = saveDraft(start, { title: "Jane Doe", text: "Our post", roleType: "internship" });
    const other = draft.id!;
    expect(requestIntro(draft.state, other, "c2")).toBe(draft.state);
    const both = searchRole(setReviewed(draft.state, other, true), other);
    const pending = requestIntro(requestIntro(requestIntro(both, id, "c2"), id, "c1"), other, "c2");
    const approved = answerIntro(pending, other, "approved", "c2");
    expect(founderSees(approved, id, "c2")).toBe("anonymous");
    expect(founderSees(approved, id, "c1")).toBe("anonymous");
    expect(founderSees(approved, other, "c2")).toBe("revealed");
    expect(proposeTime(approved, id, "c2", slot, now)).toBe(approved);
    expect(proposeTime(approved, other, "c2", slot, Date.parse(slot.startsAt))).toBe(approved);
    const proposal = restore(proposeTime(approved, other, "c2", slot, now));
    expect(inbox(proposal, "c2")).toContain("Accept time");
    expect(inbox(proposal, "c2")).not.toContain("can now propose");
    expect(inbox(approved, "c2")).toContain("can now propose");
    expect(inbox(proposal, "c1")).not.toContain("Accept time");
    expect(acceptTime(proposal, id, "c2", slot.startsAt, now)).toBe(proposal);
    expect(acceptTime(proposal, other, "c2", slot.startsAt, Date.parse(slot.startsAt))).toBe(proposal);
    const revised = { ...slot, startsAt: "2030-06-03T12:00:00.000Z" };
    const changed = proposeTime(proposal, other, "c2", revised, now);
    expect(acceptTime(changed, other, "c2", slot.startsAt, now)).toBe(changed);
    const yes = restore(acceptTime(changed, other, "c2", revised.startsAt, now));
    expect(yes.decisions[decisionKey(other, "c2")].schedule?.status).toBe("accepted");
    expect(proposeTime(yes, other, "c2", slot, now)).toBe(yes);
    expect(ocsFigures(yes)).toMatchObject({ requested: 3, approved: 1, scheduled: 1, shortlisted: 6 });
    expect(ocsFigures(yes).activity.join(" ")).not.toContain("Jane Doe");
    const edited = saveRoleDescription(yes, other, "New role", "Build a rocket");
    expect(names(edited, 1)).toEqual([]);
    expect(ocsFigures(edited)).toMatchObject({ requested: 3, approved: 1, scheduled: 1, shortlisted: 4 });
    expect(inbox(edited, "c2")).toContain("Interview confirmed");
    expect(inbox(edited, "c2")).not.toContain("can now propose");
    const startup = renderToStaticMarkup(createElement(FounderIntros, { state: edited }));
    expect(startup).toContain("Interview confirmed");
    expect(startup).not.toContain("Propose time");
  });

  it("migrates both earlier sample formats and drops broken schedules without inventing requests", () => {
    const old = restore({ intro: "requested", startupEdits: {
      description: INITIAL_DESCRIPTION, qualities: INITIAL_QUALITIES,
      decisions: { c1: { intro: "requested" }, c2: { intro: "approved", schedule: slot }, c3: { intro: "requested", schedule: slot } },
    } });
    expect(introOf(old, id, "c1")).toBe("idle");
    expect(introOf(old, id, "c2")).toBe("approved");
    expect(introOf(old, id, "c3")).toBe("requested");
    expect(old.decisions[decisionKey(id, "c2")].schedule).toEqual(slot);
    expect(old.decisions[decisionKey(id, "c3")]).toBeUndefined();
    expect(restore(old)).toEqual(old);
    const legacy = restore({ ...start, version: 3, intros: { [id]: "requested" }, events: [{ roleId: id, status: "requested" }] });
    expect(introRoles(legacy)).toHaveLength(1);
    expect(legacy.events[0].candidateId).toBe("c1");
    const invalid = restore({ ...old, decisions: { [decisionKey(id, "c2")]: { schedule: { ...slot, timeZone: "invalid" } } } });
    expect(invalid.decisions).toEqual({});
    expect(founder(invalid, "c2")).toContain("Propose time");
  });
});
