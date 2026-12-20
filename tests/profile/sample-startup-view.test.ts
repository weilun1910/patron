import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { INITIAL_SAMPLE } from "@/core/patron-sample";
import { SampleStartupWorkspace } from "@/components/sample-startup/workspace";

describe("sample startup workspace", () => {
  it("renders a selectable shortlist and role controls", () => {
    const html = renderToStaticMarkup(createElement(SampleStartupWorkspace, { state: INITIAL_SAMPLE, save: () => {} }));
    expect(html).toContain("Candidate A");
    expect(html).toContain("Candidate B");
    expect(html).toContain("Candidate C");
    expect(html).toContain("Not required");
    expect(html).toContain("Must have");
    expect(html).toContain("Importance");
  });
  it("opens a linked profile without revealing an unapproved identity", () => {
    const html = renderToStaticMarkup(createElement(SampleStartupWorkspace, { state: INITIAL_SAMPLE, save: () => {}, candidateId: "c2" }));
    expect(html).toContain("<dialog");
    expect(html).toContain("Request intro");
    expect(html).toContain("Approve for interview");
    expect(html).not.toContain("jane.doe@yale.edu");
  });
});
