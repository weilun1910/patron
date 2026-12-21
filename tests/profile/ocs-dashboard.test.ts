import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parseHTML } from "linkedom";
import { describe, expect, it, vi } from "vitest";
import type { OcsStats } from "@/core/types";
import { INITIAL_SAMPLE, SAMPLE_ROLE_ID as id, type SampleState } from "@/core/patron-sample";
import { acceptTime, answerIntro, proposeTime, requestIntro, saveRoleDescription } from "@/components/sample/workflow";
import { SampleOcs } from "@/components/sample/ocs";
import OcsDashboard from "@/app/ocs/page";

const mock = vi.hoisted(() => ({ role: vi.fn(), stats: vi.fn() }));
vi.mock("@/server/ocs", () => ({ getOcsStats: mock.stats }));
vi.mock("@/server/pilot-auth", () => ({ pageRole: mock.role }));
vi.mock("@/server/ownership", () => ({ introSeer: async () => null }));
vi.mock("@/server/startups", () => ({ listStartups: async () => [] }));

function sample(state: SampleState, tab = "overview") {
  return renderToStaticMarkup(createElement(SampleOcs, { state, tab }));
}

function stages(html: string) {
  const { document } = parseHTML(html);
  return [...document.querySelectorAll("ol > li")].map((item) => item.textContent);
}

describe("the sample career office", () => {
  it("starts with no requests and links to the sample shortlist even when a search found nobody", () => {
    const start = sample(INITIAL_SAMPLE);
    expect(start).toContain('href="/sample/startups?tab=roles"');
    expect(start).toContain("Try requesting an intro");
    expect(stages(start)).toEqual(["Shortlisted3", "Intros requested0", "Approved by the student0", "Interviews scheduled0", "Hires recorded0"]);
    const empty = sample(saveRoleDescription(INITIAL_SAMPLE, id, "New role", "Operate an underwater robot"));
    expect(empty).toContain("Try another search");
    expect(stages(empty)[0]).toBe("Shortlisted0");
    expect(empty).not.toMatch(/NaN|Infinity/);
  });

  it("counts a confirmed time once, labels it scheduled in both tabs and never reports attendance", () => {
    const now = Date.parse("2030-06-01T12:00:00.000Z");
    const slot = { status: "proposed" as const, startsAt: "2030-06-02T12:00:00.000Z", timeZone: "America/New_York" };
    const approved = answerIntro(requestIntro(INITIAL_SAMPLE, id), id, "approved");
    const proposed = proposeTime(approved, id, "c1", slot, now);
    expect(stages(sample(proposed))[3]).toBe("Interviews scheduled0");
    const accepted = acceptTime(proposed, id, "c1", slot.startsAt, now);
    const html = sample(accepted);
    expect(stages(html)).toEqual(["Shortlisted3", "Intros requested1", "Approved by the student1", "Interviews scheduled1", "Hires recorded0"]);
    expect(html).toContain("track attendance or hires");
    expect(html).not.toContain("Try requesting an intro");
    const activity = sample(accepted, "activity");
    expect(activity).toContain(">Scheduled<");
    expect(activity).not.toContain(">Interviews<");
    expect(html + activity).not.toMatch(/Jane Doe|jane\.doe|Fictional history only/);
  });
});

const empty: OcsStats = {
  students: { signedUp: 0, connectedWork: 0, published: 0 },
  startups: { active: 0, verified: 0 },
  roles: { open: 0, matched: 0 },
  funnel: { shortlisted: 0, introsRequested: 0, approved: 0, declined: 0, conversations: 0, interviews: 0, offers: 0, hires: 0 },
  worthContinuing: { yes: 0, no: 0 },
  ended: { none: 0, conversation: 0, interviewed: 0, offer: 0 },
  byStartup: [],
  recent: [],
};

describe("the pilot career office with synthetic data", () => {
  it("keeps the access check and gives an empty pilot no sample results", async () => {
    mock.stats.mockResolvedValueOnce(empty);
    const html = renderToStaticMarkup(await OcsDashboard());
    expect(mock.role).toHaveBeenCalledWith("ocs");
    expect(html).toContain("No students shortlisted yet");
    expect(html).not.toMatch(/Try requesting|sample intro requests|NaN|Infinity/);
    expect(stages(html)).toEqual([]);
  });

  it("compares approvals to historical requests even if the current shortlists are smaller", async () => {
    mock.stats.mockResolvedValueOnce({
      ...empty,
      funnel: { shortlisted: 4, introsRequested: 10, approved: 8, declined: 1, conversations: 6, interviews: 4, offers: 2, hires: 1 },
    });
    const html = renderToStaticMarkup(await OcsDashboard());
    expect(html).toContain(">8 of 10<");
    expect(stages(html)).toEqual(["Shortlisted4", "Intros requested10", "Approved by the student8", "First conversations6", "Interviews4", "Offers2", "Hires1"]);
    expect(html).toContain("width:40%");
    expect(html).not.toMatch(/sample intro requests|Fictional history|Try requesting/);
  });
});
