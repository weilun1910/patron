/**
 * The demo's career office counts: made-up history that leaves out the visitor, with what they do in the demo added
 * on top. The tiles and the funnel must tell the same story, and nothing the visitor does may add a conversation,
 * interview, offer or hire. Pure numbers and a static render, no storage and no database.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DemoOcs } from "@/components/demo/ocs";
import { OCS_HISTORY, ocsCounts, visitLine, type DemoVisit } from "@/components/demo/ocs-counts";

const IDLE: DemoVisit = { published: true, requested: 0, approved: 0 };
const step = (visit: DemoVisit, label: string) => ocsCounts(visit).funnel.find((s) => s.label === label)!.value;
const VISITS: DemoVisit[] = [
  IDLE,
  { published: true, requested: 1, approved: 0 },
  { published: true, requested: 1, approved: 1 },
  { published: false, requested: 1, approved: 0 },
  { published: false, requested: 0, approved: 0 },
  { published: true, requested: 0, approved: 1 },
  { published: true, requested: 3, approved: 2 },
  { published: true, requested: 40, approved: 40 },
];

describe("demo career office counts", () => {
  it("starts from the history alone, with 13 requested and 9 approved", () => {
    const c = ocsCounts(IDLE);
    expect(c.requested).toBe(13);
    expect(c.approved).toBe(9);
    expect(c.published).toBe(26);
    expect(c.startups).toBe(OCS_HISTORY.startups);
    expect(step(IDLE, "Intros requested")).toBe(13);
    expect(step(IDLE, "Approved by the student")).toBe(9);
  });

  it("adds the first request, then the first approval", () => {
    const asked = ocsCounts({ published: true, requested: 1, approved: 0 });
    expect([asked.requested, asked.approved]).toEqual([14, 9]);
    const yes = ocsCounts({ published: true, requested: 1, approved: 1 });
    expect([yes.requested, yes.approved]).toEqual([14, 10]);
  });

  it("keeps a declined request as a request", () => {
    const c = ocsCounts({ published: true, requested: 1, approved: 0 });
    expect(c.requested).toBe(14);
    expect(c.approved).toBe(9);
  });

  it("counts a student who said yes once, in both steps", () => {
    for (const visit of [{ published: true, requested: 1, approved: 1 }, { published: true, requested: 0, approved: 1 }]) {
      const c = ocsCounts(visit);
      expect(c.requested).toBe(14);
      expect(c.approved).toBe(10);
    }
  });

  it("goes back to the history on reset", () => {
    ocsCounts({ published: false, requested: 2, approved: 1 });
    expect(ocsCounts({ published: true, requested: 0, approved: 0 })).toEqual(ocsCounts(IDLE));
  });

  it("leaves an unpublished student out of the published count and nothing else", () => {
    const off = ocsCounts({ published: false, requested: 1, approved: 0 });
    expect(off.published).toBe(25);
    expect(off.requested).toBe(14);
    expect(off.approved).toBe(9);
  });

  it("never adds a conversation, interview, offer or hire for the visitor", () => {
    for (const visit of VISITS) {
      expect(step(visit, "First conversations")).toBe(OCS_HISTORY.conversations);
      expect(step(visit, "Interviews")).toBe(OCS_HISTORY.interviews);
      expect(step(visit, "Offers")).toBe(OCS_HISTORY.offers);
      expect(step(visit, "Hires")).toBe(OCS_HISTORY.hires);
    }
  });

  it("tells the same story in the tiles and the funnel, and the funnel only narrows", () => {
    for (const visit of VISITS) {
      const c = ocsCounts(visit);
      expect(step(visit, "Intros requested")).toBe(c.requested);
      expect(step(visit, "Approved by the student")).toBe(c.approved);
      for (let i = 1; i < c.funnel.length; i++) expect(c.funnel[i].value).toBeLessThanOrEqual(c.funnel[i - 1].value);
    }
  });

  it("reads anything odd from saved state as a whole number of at least zero", () => {
    expect(ocsCounts({ published: true, requested: Number.NaN, approved: -2 }).requested).toBe(13);
    expect(ocsCounts({ published: true, requested: 1.9, approved: 0.5 })).toEqual(ocsCounts({ published: true, requested: 1, approved: 0 }));
    expect(ocsCounts({ published: true, requested: Number.POSITIVE_INFINITY, approved: 0 }).requested).toBe(13);
  });
});

describe("the line over the tiles", () => {
  it("says what the numbers are before the visitor does anything", () => {
    expect(visitLine(ocsCounts(IDLE))).toBe("These are sample counts from before your visit. When you request an intro as the startup, it's added here.");
  });

  it("says what the visit added", () => {
    expect(visitLine(ocsCounts({ published: true, requested: 1, approved: 0 }))).toBe("Your visit added 1 intro request to these sample counts.");
    expect(visitLine(ocsCounts({ published: true, requested: 1, approved: 1 }))).toBe("Your visit added 1 intro request and 1 approval to these sample counts.");
    expect(visitLine(ocsCounts({ published: true, requested: 2, approved: 2 }))).toBe("Your visit added 2 intro requests and 2 approvals to these sample counts.");
  });

  it("says why the published count dropped", () => {
    expect(visitLine(ocsCounts({ published: false, requested: 0, approved: 0 }))).toContain("isn't published right now");
  });

  it("follows the copy rules", () => {
    for (const visit of VISITS) {
      const line = visitLine(ocsCounts(visit));
      expect(line).toMatch(/^[\x20-\x7E]+$/);
      expect(line).not.toMatch(/[;:]/);
    }
  });
});

describe("DemoOcs", () => {
  const render = (props: Partial<Parameters<typeof DemoOcs>[0]>) =>
    renderToStaticMarkup(createElement(DemoOcs, { tab: "overview", published: true, requested: 0, approved: 0, activity: [], ...props }));
  const times = (html: string, n: number) => (html.match(new RegExp(`>${n}<`, "g")) ?? []).length;

  it("shows the same requested and approved counts in the tile and the funnel", () => {
    const idle = render({});
    expect(times(idle, 13)).toBeGreaterThanOrEqual(2);
    expect(times(idle, 14)).toBe(0);
    const asked = render({ requested: 1 });
    expect(times(asked, 14)).toBeGreaterThanOrEqual(2);
    expect(times(asked, 13)).toBe(0);
    const yes = render({ requested: 1, approved: 1 });
    expect(times(yes, 10)).toBeGreaterThanOrEqual(2);
    expect(yes).toContain("Intros requested");
    expect(yes).toContain("Approved by the student");
  });

  it("drops the unpublished student from the published tile", () => {
    expect(times(render({ published: false }), 25)).toBeGreaterThanOrEqual(1);
    expect(times(render({ published: false }), 26)).toBe(1);
  });

  it("keeps the how-to-read notes behind an (i) and the status line in view", () => {
    const html = render({});
    expect(html).toContain('aria-label="How to read the funnel"');
    expect(html).toContain('aria-label="About worth continuing"');
    expect(html).toContain("sample counts from before your visit");
  });

  it("lists the demo's activity newest first, and says so when there is none", () => {
    const empty = render({ tab: "activity" });
    expect(empty).toContain("Recent activity");
    expect(empty).toContain("Nothing yet.");
    expect(empty).not.toContain("Intros requested");
    const html = render({ tab: "activity", activity: ["A student approved an intro.", "Patron asked to meet a student."] });
    expect(html).not.toContain("Nothing yet.");
    expect(html.indexOf("A student approved an intro.")).toBeLessThan(html.indexOf("Patron asked to meet a student."));
  });
});
