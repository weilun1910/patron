import { describe, expect, it } from "vitest";
import { makeProposal, proposalLabel, schedulingEmail } from "../../src/components/scheduling/proposal";

describe("interview proposals", () => {
  it("rejects invalid and past times", () => {
    expect(makeProposal("", 0, "UTC")).toBeNull();
    expect(makeProposal("invalid", 0, "UTC")).toBeNull();
    expect(makeProposal("2020-01-01T12:00:00Z", Date.parse("2026-01-01"), "UTC")).toBeNull();
  });
  it("includes the time zone and role in a draft for the approved contact", () => {
    const p = makeProposal("2030-01-02T15:00:00Z", 0, "America/New_York")!;
    expect(p).toMatchObject({ startsAt: "2030-01-02T15:00:00.000Z", status: "proposed" });
    expect(proposalLabel(p)).toContain("America/New_York");
    const draft = schedulingEmail("student@yale.edu", "Engineer", p);
    expect(decodeURIComponent(draft)).toContain("student@yale.edu");
    expect(decodeURIComponent(draft)).toContain("Engineer");
    expect(decodeURIComponent(draft)).toContain("America/New_York");
  });
});
