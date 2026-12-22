import { parseHTML } from "linkedom";
import { StudentIntros } from "@/components/demo/student";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { reasonsFor } from "@/learning/reasons";
import { DemoGuide } from "@/components/demo/conversation";
import { mayaVisible } from "@/components/demo/reveal";
import { nextWeekday } from "@/components/demo/interviews";
import { studentEntry } from "@/components/demo/links";
import { Schedule } from "@/components/demo/schedule";
import {
  INITIAL_DEMO, SAMPLE_ROLE_ID as id, acceptInterview, answerIntro, founderSees, introRoles, ocsFigures,
  parseDemoState, proposeInterview, requestIntro, saveDraft, searchRole, setPublished, setReviewed,
  setReason, toggleSource, type DemoState,
} from "@/components/demo/state";

vi.mock("@/app/actions", () => ({}));

const now = Date.parse("2027-01-08T13:00:00.000Z");
const time = nextWeekday(now);
const next = nextWeekday(Date.parse(time.startsAt));
const pending = requestIntro(INITIAL_DEMO, id);
const approved = answerIntro(pending, id, "approved");
const declined = answerIntro(pending, id, "declined");
const proposed = proposeInterview(approved, id, "startup", time, undefined, now);
const accepted = acceptInterview(proposed, id, "student", time.startsAt, now);

function schedule(state: DemoState, side: "student" | "startup") {
  return renderToStaticMarkup(createElement(Schedule, { state, side, role: state.roles[0], act: () => state }));
}

describe("the sample interview", () => {
  it("announces the interview time without reading out its controls", () => {
    const visible = mayaVisible(proposed.off.maya, proposed.excluded.maya);
    const markup = renderToStaticMarkup(createElement(StudentIntros, { state: proposed, person: "maya", visible, act: () => proposed }));
    const { document } = parseHTML(markup);
    const interview = document.querySelector('[aria-label="Interview"]')!;
    expect(interview.querySelector('[role="status"]')?.textContent).toContain("Does this time work for you?");
    expect(interview.closest('[role="status"]')).toBeNull();
    expect(interview.querySelector('[role="status"] button')).toBeNull();
  });

  it("keeps scheduling off the screen until a student says yes to this role", () => {
    for (const state of [INITIAL_DEMO, pending, declined, setPublished(approved, "maya", false)]) {
      expect(proposeInterview(state, id, "startup", time, undefined, now)).toBe(state);
      expect(schedule(state, "startup")).toBe("");
    }
    expect(schedule(approved, "startup")).toContain("Propose time");
    expect(proposeInterview(approved, id, "student", time, undefined, now)).toBe(approved);
  });

  it("keeps requests, names and times with the right role", () => {
    const draft = saveDraft(proposed, { title: "Another role", roleType: "full_time", text: "Build a product." });
    const searched = searchRole(setReviewed(draft.state, draft.id!, true), draft.id!);
    const waiting = requestIntro(searched, draft.id!);
    expect(founderSees(waiting, draft.id!)).toBe("anonymous");
    expect(acceptInterview(waiting, draft.id!, "student", time.startsAt, now)).toBe(waiting);
    expect(introRoles(waiting, id)[0].role.id).toBe(id);
    expect(introRoles(waiting, draft.id!)[0].role.id).toBe(draft.id);
  });

  it("shows the proposal to the student, persists the confirmation and sends no mail", () => {
    expect(studentEntry(proposed, "omar")).toBe("/demo/student?tab=intros&person=maya");
    expect(schedule(proposed, "startup")).toContain("Respond as the student");
    expect(schedule(proposed, "student")).toContain("Accept time");
    expect(parseDemoState(JSON.stringify(accepted))).toEqual(accepted);
    expect(schedule(accepted, "startup")).toContain("Interview confirmed");
    expect(schedule(accepted, "student")).not.toContain("mailto:");
    expect(ocsFigures(accepted)).toEqual(ocsFigures(approved));
    expect(proposeInterview(accepted, id, "startup", next, time.startsAt, now)).toBe(accepted);
  });

  it("lets the student suggest a different time and only the startup confirm it", () => {
    const alternative = proposeInterview(proposed, id, "student", next, time.startsAt, now);
    expect(acceptInterview(alternative, id, "student", next.startsAt, now)).toBe(alternative);
    expect(acceptInterview(alternative, id, "startup", time.startsAt, now)).toBe(alternative);
    expect(acceptInterview(alternative, id, "startup", next.startsAt, now).interviews[id].status).toBe("accepted");
    expect(proposeInterview(alternative, id, "startup", time, time.startsAt, now)).toBe(alternative);
  });

  it("refuses past times, invalid zones and saved proposals without consent", () => {
    expect(proposeInterview(approved, id, "startup", time, undefined, Date.parse(next.startsAt))).toBe(approved);
    expect(acceptInterview(proposed, id, "student", time.startsAt, Date.parse(next.startsAt))).toBe(proposed);
    expect(parseDemoState(JSON.stringify({ ...declined, interviews: proposed.interviews })).interviews).toEqual({});
    for (const value of [{ startsAt: "bad" }, { timeZone: "not-a-zone" }, { from: "other" }, { status: "wrong" }]) {
      const interviews = { [id]: { ...proposed.interviews[id], ...value } };
      expect(parseDemoState(JSON.stringify({ ...proposed, interviews })).interviews).toEqual({});
    }
  });
});

describe("the founder’s sample notes", () => {
  it("keeps feedback with one role and out of the career office", () => {
    const answer = reasonsFor("yes")[0];
    const saved = setReason(INITIAL_DEMO, id, "c1", answer);
    expect(parseDemoState(JSON.stringify(saved)).feedback).toEqual({ [id]: { c1: answer } });
    expect(ocsFigures(saved)).toEqual(ocsFigures(INITIAL_DEMO));
    expect(setReason(saved, id, "c1", "").feedback).toEqual({});
    expect(setReason(saved, id, "c1", "free text")).toBe(saved);
    expect(setReason(saved, id, "c4", answer)).toBe(saved);
  });

  it("releases prompts only with consent and the evidence they refer to", () => {
    function guide(state: DemoState) {
      const visible = mayaVisible(state.off.maya, state.excluded.maya);
      return renderToStaticMarkup(createElement(DemoGuide, { state, roleId: id, visible }));
    }
    expect(guide(pending)).toBe("");
    expect(guide(declined)).toBe("");
    expect(guide(approved)).toContain("reminders");
    const noRepo = toggleSource(approved, "maya", "s1", false);
    expect(guide(noRepo)).not.toContain("reminders");
    expect(guide(noRepo)).toContain("front desk");
    expect(guide(toggleSource(noRepo, "maya", "s2", false))).toBe("");
  });
});
