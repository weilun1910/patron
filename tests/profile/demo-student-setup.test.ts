import { parseHTML } from "linkedom";
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StudentSetup } from "@/components/demo/choices";
import { demoGraph } from "@/components/demo/graph";
import { INITIAL_DEMO, SAMPLE_ROLE_ID, founderSees, requestIntro, setPublished, toggleSource, toggleWork, updateFit, type DemoState } from "@/components/demo/state";
import { MAYA_ITEMS, applyMayaDraft, buildFrame, readableItems } from "@/components/demo/student-rehearsal";
import { EVIDENCE, STUDENT } from "@/components/home/sample";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("next/link", () => ({ default: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/app/actions", () => ({}));
// The graph's measurements and the animated drawer need a browser.
vi.mock("@/components/student/profile-flow", () => ({ ProfileFlow: () => null }));
vi.mock("@/components/ui-client", async (orig) => ({
  ...await orig<typeof import("@/components/ui-client")>(),
  Drawer: ({ open, children, onClose }: { open: boolean; children: ReactNode; onClose: () => void }) =>
    open ? createElement("aside", null, children, createElement("button", { onClick: onClose }, "Close")) : null,
}));

it("reveals each quote only with its own item and ends on the saved graph", () => {
  const { model } = demoGraph("maya", new Set(), new Set());
  expect(MAYA_ITEMS.map((item) => item.id)).toEqual(["a1", "a5", "a2", "a3", "a4"]);
  for (const [i, item] of MAYA_ITEMS.entries()) {
    const { frame, active, example, shows, work } = buildFrame(model, i);
    expect(active.id).toBe(item.id);
    expect(example?.artifactId).toBe(item.id);
    expect(example?.quote).toBeTruthy();
    expect(frame.edges.some((e) => e.from === work?.id && e.to === shows?.id && e.evidenceIds.includes(example!.id))).toBe(true);
    const seen = new Set(MAYA_ITEMS.slice(0, i + 1).map((a) => a.id));
    expect([...frame.evidence.values()]).toEqual(EVIDENCE.filter((e) => seen.has(e.artifactId)));
  }
  expect(buildFrame(model, 4).frame.edges).toEqual(model.edges);
});

it("excludes both site pages when Maya switches off her site", () => {
  const { model } = demoGraph("maya", new Set(["s2"]), new Set());
  expect(readableItems(model).map((item) => item.id)).toEqual(["a1", "a5", "a4"]);
  expect(buildFrame(model, 2).frame.evidenceCount).toBe(7);
});

it("merges only the edited fields with the latest choices across tabs", () => {
  const state = updateFit(toggleSource(toggleWork(INITIAL_DEMO, "maya", "w2", false), "omar", "other", false), { pins: ["w1"] });
  const after = applyMayaDraft(state, { sources: { s3: false }, work: { w3: false }, openTo: "Internship", activities: [] });
  expect(after.off).toEqual({ omar: ["other"], maya: ["s3"] });
  expect(after.excluded.maya).toEqual(["w2", "w3"]);
  expect(after.openTo).toEqual({ omar: "Either", maya: "Internship" });
  expect(after.fit).toEqual({ ...state.fit, activities: [] });
  expect(state.off.maya).toEqual([]);
});

describe("Maya’s browser rehearsal", () => {
  let host: HTMLElement;
  let root: Root;
  let saved: DemoState;
  let reduced = false;
  const save = vi.fn((change: (state: DemoState) => DemoState) => (saved = change(saved)));
  const button = (label: string) => [...host.querySelectorAll("button")].find((b) => b.textContent.trim() === label);
  const click = async (label: string) => act(() => button(label)!.click());

  beforeEach(() => {
    vi.clearAllMocks();
    const { window, document } = parseHTML("<html><body><main></main></body></html>");
    window.matchMedia = () => ({ matches: reduced, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList;
    vi.stubGlobal("window", window);
    vi.stubGlobal("document", document);
    vi.stubGlobal("Element", window.Element);
    vi.stubGlobal("HTMLElement", window.HTMLElement);
    vi.stubGlobal("SVGElement", window.SVGElement);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    host = document.querySelector("main")!;
    root = createRoot(host);
    saved = setPublished(requestIntro(INITIAL_DEMO, SAMPLE_ROLE_ID), "maya", false);
  });
  afterEach(async () => {
    await act(() => root.unmount());
    vi.unstubAllGlobals();
  });

  it("starts empty, adds each item in order and shares one permission across the two pages", async () => {
    await act(() => root.render(createElement(StudentSetup, { state: saved, act: save })));
    await click("Continue to linking your work");
    const switches = () => [...host.querySelectorAll<HTMLElement>('[role="switch"]')];
    const list = () => host.querySelector('[aria-label="Source permissions"]');
    expect(host.textContent).toContain("0 items added");
    expect(switches()).toHaveLength(0);
    expect(list()).toBeNull();
    for (const [i, count] of [1, 2, 3, 3, 4].entries()) {
      await click("Add");
      expect(switches()).toHaveLength(count);
      expect(host.textContent.includes("share a switch")).toBe(i >= 3);
      const labels = [...list()!.querySelectorAll("li")].flatMap((row) => [...row.querySelectorAll("p")].slice(0, -1).map((p) => p.textContent));
      expect(labels).toEqual(MAYA_ITEMS.slice(0, i + 1).map((item) => item.label));
      if (i === 2) await act(() => switches()[2].click());
      if (i >= 2) expect(switches()[2].getAttribute("aria-checked")).toBe("false");
    }
    expect(host.textContent).toContain("5 items added");
    await click("Back");
    await click("Back");
    expect(list()?.textContent).not.toContain(MAYA_ITEMS[3].label);
    expect(host.textContent).not.toContain("share a switch");
    expect(switches()).toHaveLength(3);
    expect(save).not.toHaveBeenCalled();
  });

  it.each([false, true])("requires five Add clicks and an explicit Publish with reduced motion %s", async (reduce) => {
    reduced = reduce;
    await act(() => root.render(createElement(StudentSetup, { state: saved, act: save })));
    expect([...host.querySelectorAll("input")].map((el) => el.value)).toEqual([STUDENT.name, STUDENT.email, "2027", STUDENT.major]);
    await click("Continue to linking your work");
    await click("Add");
    await click("Back");
    for (const item of MAYA_ITEMS) {
      const field = host.querySelector<HTMLInputElement>("input, textarea");
      expect(field?.value || field?.defaultValue).toBe(item.value);
      expect(host.textContent).toContain(item.label);
      expect(button("Read my work")).toBeUndefined();
      await click("Add");
    }
    await click("Read my work");
    if (reduce) {
      expect(button("Skip to profile")).toBeUndefined();
      await click("Replay build");
      expect(button("Next")).toBeDefined();
    }
    expect(host.textContent).toContain(EVIDENCE[0].quote);
    await click("Inspect evidence");
    expect(host.querySelector("aside")?.textContent).toContain(EVIDENCE[0].quote);
    await click("Close");
    await click("Skip to profile");
    expect(save).not.toHaveBeenCalled();
    expect(saved.published.maya).toBe(false);
    await click("Publish to startups");
    expect(save).toHaveBeenCalledTimes(1);
    expect(saved.published.maya).toBe(true);
    expect(founderSees(saved, SAMPLE_ROLE_ID)).not.toBe("revealed");
    expect(saved.intros[SAMPLE_ROLE_ID]).toBe("requested");
    expect(push).toHaveBeenCalledWith("/demo/student?tab=preview&person=maya");
  });
});
