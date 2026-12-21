import { describe, expect, it } from "vitest";
import { companyCard } from "@/core/company-card";
import { SAMPLE_STYLE, pinnedLines, sharedWork } from "@/components/demo/fit";
import { matchDemo } from "@/components/demo/matching";
import { mayaVisible } from "@/components/demo/reveal";
import {
  INITIAL_DEMO, SAMPLE_ROLE_ID, canRequest, demoOptions, parseDemoState, requestIntro,
  setRoleWork, updateFit,
} from "@/components/demo/state";
import { REQUIREMENTS, WORK_IDS } from "@/components/home/sample";

const role = INITIAL_DEMO.roles[0];

describe("Maya's work and the startup's role", () => {
  it("keeps sample choices on reload and drops unknown work and conflicting picks", () => {
    const edited = updateFit(INITIAL_DEMO, {
      activities: ["research", "design", "research"],
      priorities: ["regular_hours", "in_person"],
      dealbreakers: ["in_person"],
      pins: ["not-a-project", WORK_IDS.study],
    });
    expect(edited.fit).toEqual({ activities: ["research", "design"], priorities: ["regular_hours"], dealbreakers: ["in_person"], pins: [WORK_IDS.study] });
    expect(parseDemoState(JSON.stringify(edited))).toEqual(edited);
    expect(parseDemoState('{"fit":{"priorities":"wrong","pins":null}}').fit.pins).toEqual([]);
  });

  it("keeps an edited role from exposing extra student picks", () => {
    const edited = setRoleWork(INITIAL_DEMO, role.id, ["writing", "customers"]);
    expect(sharedWork(["writing", "building", "customers"], edited.roles[0])).toEqual(["customers"]);
    expect(sharedWork(["writing"], edited.roles[0])).toEqual([]);
  });

  it("shows intended practices privately but filters only current dealbreakers", () => {
    const card = companyCard({ preferences: INITIAL_DEMO.fit, roleActivities: role.activities, workStyle: SAMPLE_STYLE, industries: [] });
    expect(card.interest.join(" ")).toContain("building products");
    expect(card.mismatches.join(" ")).toContain("intended");
    expect(canRequest(updateFit(INITIAL_DEMO, { dealbreakers: ["regular_mentoring"] }), role.id)).toBe(true);
    const excluded = updateFit(INITIAL_DEMO, { dealbreakers: ["hybrid"] });
    expect(requestIntro(excluded, SAMPLE_ROLE_ID)).toBe(excluded);
    expect(JSON.stringify(matchDemo(demoOptions(excluded, role)))).not.toContain("hybrid");
  });

  it("honors the sample's active and required requirements even with matching interests", () => {
    const options = demoOptions(INITIAL_DEMO, role);
    const requirements = REQUIREMENTS.filter((r) => r.id !== "r4");
    expect(matchDemo({ ...options, requirements }).requirements).toEqual(requirements);
    expect(matchDemo({ ...options, requirements, requiredIds: ["r4"] }).shortlist).toEqual([]);
    expect(matchDemo({ ...options, requiredIds: ["r4"] }).shortlist.map((c) => c.alias)).not.toContain("Candidate A");
  });

  it("can only highlight visible work and only reveals its exact quotes after approval", () => {
    const pins = [WORK_IDS.study];
    const visible = mayaVisible([], []);
    expect(pinnedLines(pins, visible, false)).toMatchObject([{ title: null, quote: null }]);
    const [line] = pinnedLines(pins, visible, true);
    expect(visible.quotes.has(line.quote!)).toBe(true);
    expect(pinnedLines(pins, mayaVisible([], pins), true)).toEqual([]);
    expect(pinnedLines(pins, mayaVisible(["s2", "s3"], []), true)).toEqual([]);
  });
});
