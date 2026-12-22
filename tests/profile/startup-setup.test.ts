import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { parseHTML } from "linkedom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { StartupSetup } from "@/components/demo/startup-setup";
import { demoHref } from "@/components/demo/links";
import { matchDemo } from "@/components/demo/matching";
import { founderShortlist, mayaVisible } from "@/components/demo/reveal";
import {
  INITIAL_DEMO, SAMPLE_ROLE_ID, answerIntro, demoOptions, founderSees,
  requestIntro, saveDraft, setPublished, type DemoState,
} from "@/components/demo/state";
import { LEFT_OUT, POST_LINES, REQUIREMENTS, STARTUP, STUDENT } from "@/components/home/sample";

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/app/actions", () => ({}));

let root: Root;
let host: HTMLElement;
let saved: DemoState;
let reduce: boolean;
const href = demoHref("startup", "role", "maya") + "#shortlist";

function save(next: DemoState) {
  saved = next;
}

function Workspace() {
  const [state, update] = useState(saved);
  const result = matchDemo(demoOptions(state, state.roles[0]));
  const visible = mayaVisible(state.off.maya, state.excluded.maya);
  const shortlist = founderShortlist(result.shortlist, state.published.maya, visible, founderSees(state, SAMPLE_ROLE_ID) === "revealed");
  return createElement(StartupSetup, {
    state, person: "maya", search: { ...result, shortlist },
    act(change) {
      save(change(saved));
      update(saved);
      return saved;
    },
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  const { window, document } = parseHTML("<html><body><main></main></body></html>");
  vi.stubGlobal("window", window);
  vi.stubGlobal("self", window);
  vi.stubGlobal("document", document);
  vi.stubGlobal("matchMedia", () => ({ matches: reduce, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.querySelector("main")!;
  root = createRoot(host);
  saved = INITIAL_DEMO;
  reduce = false;
  router.push.mockClear();
});

afterEach(async () => {
  await act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const open = () => act(() => root.render(createElement(Workspace)));
const click = (text: string, index = 0) => act(() => {
  const buttons = [...host.querySelectorAll("button")].filter((b) => b.textContent.trim() === text);
  buttons[index].click();
});
const tick = () => act(() => { vi.advanceTimersByTime(3200); });

it("shows the post first, then maps each line to an editable requirement or an exclusion", async () => {
  await open();
  expect(host.textContent).toContain(STARTUP.oneLiner);
  POST_LINES.forEach(({ text }) => expect(host.textContent).toContain(text));
  expect(host.textContent).not.toContain("Candidate A");
  expect(host.textContent).not.toContain(LEFT_OUT[0].why);
  await click("Read the posting");
  for (const { text, to } of POST_LINES) {
    if ("out" in to) expect(host.textContent).toContain(LEFT_OUT[to.out].why);
    else {
      const row = [...host.querySelectorAll("li")].find((li) => li.textContent.includes(text))!;
      const requirement = REQUIREMENTS.find((r) => r.id === to.req)!;
      expect(row.textContent).toContain(requirement.text);
      const select = row.querySelector("select")!;
      expect(select.getAttribute("aria-label")).toBe(`How much it matters for ${requirement.text}`);
      expect([...select.options].map((option) => option.value)).toEqual(["1", "2", "3"]);
    }
  }
  await click("Nice to have", 0);
  await click("Nice to have", 1);
  expect(host.textContent).toContain("Mark at least one requirement");
  await click("Back");
  expect(saved).toBe(INITIAL_DEMO);
});

it("stages changes until Find people and keeps an existing intro and a separate draft when nobody qualifies", async () => {
  const approved = answerIntro(requestIntro(saved, SAMPLE_ROLE_ID), SAMPLE_ROLE_ID, "approved");
  saved = saveDraft(approved, { title: "Other role", text: "A different role", roleType: "full_time" }).state;
  const before = saved;
  await open();
  await click("Internship");
  await click("Read the posting");
  await click("Must have", 3);
  expect(saved).toBe(before);
  await click("Find people");
  expect(saved.roles[0]).toMatchObject({ roleType: "internship", edits: { r4: { kind: "must" } } });
  expect(saved.roles.slice(1)).toEqual(before.roles.slice(1));
  expect(saved.intros).toEqual(before.intros);
  expect(host.textContent).toContain("No matches");
  expect(host.textContent).toContain(REQUIREMENTS[3].text);
  expect(host.textContent).not.toContain("Candidate A");
  await tick();
  expect(router.push).toHaveBeenCalledExactlyOnceWith(href);
});

it("replays anonymous evidence from the current results and opens the same shortlist", async () => {
  saved = answerIntro(requestIntro(saved, SAMPLE_ROLE_ID), SAMPLE_ROLE_ID, "approved");
  await open();
  await click("Read the posting");
  await click("Find people");
  expect(host.textContent).toContain("several clinics");
  await click("Pause");
  await tick();
  expect(host.textContent).toContain(REQUIREMENTS[0].text);
  await click("Resume");
  for (const requirement of REQUIREMENTS) {
    expect(host.textContent).toContain(requirement.text);
    expect(host.textContent).toContain("Candidate A");
    expect(host.textContent).not.toContain(STUDENT.name);
    expect(host.textContent).not.toMatch(/three clinics|six shifts|clinic-scheduler|@yale/);
    await tick();
  }
  expect(router.push).toHaveBeenCalledExactlyOnceWith(href);
});

it("skips the remaining checks and excludes unpublished work", async () => {
  saved = setPublished(saved, "maya", false);
  await open();
  await click("Read the posting");
  await click("Find people");
  expect(host.textContent).not.toContain("Candidate A");
  expect(host.textContent).toContain("Candidate B");
  await click("Skip to shortlist");
  await tick();
  expect(router.push).toHaveBeenCalledExactlyOnceWith(href);
});

it("opens results directly with reduced motion", async () => {
  reduce = true;
  await open();
  await click("Read the posting");
  await click("Find people");
  expect(host.textContent).not.toContain("Matching the work");
  expect(router.push).toHaveBeenCalledExactlyOnceWith(href);
});

it("reorders real matches when the founder weights user research above shipping", async () => {
  await open();
  await click("Read the posting", 1);
  const selects = host.querySelectorAll("select");
  for (const [i, value] of [[0, "1"], [1, "3"]] as const) {
    const select = selects[i];
    await act(() => {
      Object.defineProperty(select, "value", { value });
      select.dispatchEvent(new window.Event("change", { bubbles: true }));
    });
  }
  expect(saved).toBe(INITIAL_DEMO);
  await click("Find people", 1);
  expect(saved.roles[0].edits).toEqual({ r1: { weight: 1 }, r2: { weight: 3 } });
  expect(host.querySelector("li")?.textContent).toContain("Candidate B");
});
