import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { INITIAL_SAMPLE } from "@/core/patron-sample";
import { RoleQualities } from "@/components/sample-startup/role-qualities";
import { SampleStartupWorkspace } from "@/components/sample-startup/workspace";

describe("sample startup workspace", () => {
  it("renders a selectable shortlist and role controls", () => {
    const html = renderToStaticMarkup(createElement(SampleStartupWorkspace, { state: INITIAL_SAMPLE, save: () => {} }));
    expect(html).toContain("Candidate A");
    expect(html).toContain("Candidate B");
    expect(html).toContain("Candidate C");
    expect(html).not.toContain("What Patron learned from your role");
    const learned = renderToStaticMarkup(createElement(RoleQualities, { state: INITIAL_SAMPLE, save: () => {} }));
    expect(learned).toContain("Not required");
    expect(learned).toContain("Must have");
    expect(learned).toContain("Importance");
  });
  it("opens a linked profile without revealing an unapproved identity", () => {
    const html = renderToStaticMarkup(createElement(SampleStartupWorkspace, { state: INITIAL_SAMPLE, save: () => {}, candidateId: "c2" }));
    expect(html).toContain('aria-label="Candidate B profile"');
    expect(html).toContain("Request intro");
    expect(html).toContain("Approve for interview");
    expect(html).toContain("Back to shortlist");
    expect(html).not.toContain("jane.doe@yale.edu");
  });
});
