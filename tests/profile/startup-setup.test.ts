import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { parseHTML } from "linkedom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { demoSearchRecording } from "@/components/demo/search-replay";
import { planSearch } from "@/components/live/search-graph-layout";
import { Recording } from "@/core/recording";
import { StartupSetup } from "@/components/demo/startup-setup";
import { formOf } from "@/components/demo/company";
import { demoHref } from "@/components/demo/links";
import { checkStartup } from "@/core/startup-form";
import { matchDemo } from "@/components/demo/matching";
import { founderShortlist, mayaVisible } from "@/components/demo/reveal";
import {
  INITIAL_DEMO, SAMPLE_ROLE_ID, answerIntro, demoOptions, founderSees,
  parseDemoState, requestIntro, saveDraft, setCompany, setPublished, updateFit, type DemoState,
} from "@/components/demo/state";
import { LEFT_OUT, POST_LINES, REQUIREMENTS, STARTUP, STUDENT } from "@/components/home/sample";

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/app/actions", () => ({}));

let root: Root;
let host: HTMLElement;
let saved: DemoState;
let reduce: boolean;
let width: number;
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
  vi.stubGlobal("Element", window.Element);
  Object.defineProperty(document, "visibilityState", { value: "visible" });
  vi.stubGlobal("location", { hash: "" });
  width = 1000;
  vi.stubGlobal("ResizeObserver", class {
    constructor(private callback: (entries: object[]) => void) {}
    observe() { this.callback([{ contentRect: { width } }]); }
    disconnect() {}
  });
  vi.stubGlobal("IntersectionObserver", class {
    constructor(private callback: (entries: object[]) => void) {}
    observe() { this.callback([{ isIntersecting: true, intersectionRatio: 1, intersectionRect: { height: 480 } }]); }
    disconnect() {}
  });
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => setTimeout(() => fn(performance.now()), 16));
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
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

const start = () => act(() => root.render(createElement(Workspace)));
/** Most of these start at the job post, which the step list opens directly. */
const open = async () => {
  await start();
  await click("3. The role");
};
const click = (text: string, index = 0) => act(() => {
  const buttons = [...host.querySelectorAll("button")].filter((b) => (b.querySelector("[data-label]") ?? b).textContent.trim() === text);
  buttons[index].click();
});
const tick = (ms = 30000) => act(() => { vi.advanceTimersByTime(ms); });

it("shows the post first, then maps each line to an editable requirement or an exclusion", async () => {
  await start();
  expect(host.textContent).toContain(STARTUP.oneLiner);
  await click("3. The role");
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

it("holds a blank startup on the first step until its details pass, then keeps them with the answers", async () => {
  await start();
  await click("Use my startup");
  await click("2. What it’s like here");
  expect(host.textContent).toContain("Add your company’s name.");
  expect(host.textContent).toContain("Tell students who you are");
  expect(saved).toBe(INITIAL_DEMO);
  await click("Use the sample");
  await click("Pre-seed");
  // Saved already, so leaving now keeps it.
  expect(saved.company.stage).toBe("pre_seed");
  await click("2. What it’s like here");
  expect(saved.company).toEqual({ ...INITIAL_DEMO.company, stage: "pre_seed" });
  await click("Clear answers");
  await click("In person");
  await click("3. The role");
  expect(saved.company.workStyle).toEqual({ practices: [{ id: "in_person", status: "now", example: "" }], notFor: "" });
  expect(host.textContent).toContain("Pre-seed, 14 people, New York");
});

it("starts Maya's answers over for a startup with another name, and keeps them for any other change", () => {
  const approved = answerIntro(requestIntro(INITIAL_DEMO, SAMPLE_ROLE_ID), SAMPLE_ROLE_ID, "approved");
  expect(founderSees(setCompany(approved, { headcount: 20 }), SAMPLE_ROLE_ID)).toBe("revealed");
  const other = setCompany(approved, { name: "Bright Ledger" });
  expect(founderSees(other, SAMPLE_ROLE_ID)).toBe("nothing");
  expect(other).toMatchObject({ interviews: {}, feedback: {}, events: [] });
});

it("won't take a sign-in or an email address as a website, and never shortens one into another", () => {
  const website = (value: string) => checkStartup({ ...formOf(INITIAL_DEMO.company), website: value });
  expect(website("www.acme.com/").details?.website).toBe("https://www.acme.com");
  for (const bad of ["https://user:pass@acme.com", "you@acme.com", "not a site"]) expect(website(bad).problems.website).toBeTruthy();
  const long = `https://${"a".repeat(63)}.${"b".repeat(63)}.${"c".repeat(60)}.com.au`;
  expect(parseDemoState(JSON.stringify(setCompany(INITIAL_DEMO, { website: long }))).company.website).toBe(long);
});

it("carries the role's day-to-day work into a post the visitor writes", () => {
  const { state, id } = saveDraft(INITIAL_DEMO, { title: "Researcher", text: "Study things", roleType: "internship", activities: ["research"] });
  expect(state.roles.find((r) => r.id === id)).toMatchObject({ roleType: "internship", activities: ["research"] });
});

it("leaves Maya out when the startup does something she ruled out", () => {
  const ruledOut = updateFit(INITIAL_DEMO, { dealbreakers: ["in_person"] });
  const onList = (state: DemoState) => matchDemo(demoOptions(state, state.roles[0])).shortlist.some((c) => c.id === "c1");
  const style = (status: "now" | "intended") => setCompany(ruledOut, { workStyle: { practices: [{ id: "in_person", status, example: "" }], notFor: "" } });
  expect(onList(ruledOut)).toBe(true);
  expect(onList(style("now"))).toBe(false);
  expect(onList(style("intended"))).toBe(true);
});

it("reads a saved startup back, and returns to the sample when the copy is broken or from before setup had one", () => {
  const own = setCompany(INITIAL_DEMO, { name: "Bright Ledger", website: "https://brightledger.example" });
  expect(parseDemoState(JSON.stringify(own))).toEqual(own);
  expect(parseDemoState(JSON.stringify({ ...own, company: { ...own.company, website: "javascript:alert(1)" } })).company.website).toBeNull();
  expect(parseDemoState(JSON.stringify({ ...own, company: { name: "" } })).company).toEqual(INITIAL_DEMO.company);
  expect(parseDemoState(JSON.stringify({ ...own, company: undefined })).company).toEqual(INITIAL_DEMO.company);
});

it("keeps tabs above a short replay and scrolls to the heading for taller content", async () => {
  vi.stubGlobal("scrollY", 100);
  vi.stubGlobal("innerHeight", 900);
  const top = vi.fn();
  vi.stubGlobal("scrollTo", top);
  const bounds = vi.spyOn(host, "getBoundingClientRect");
  bounds.mockReturnValue({ bottom: 1300 } as DOMRect);
  await open();
  await click("Read the posting");
  const scroll = vi.fn();
  host.querySelector<HTMLElement>("h1 span")!.scrollIntoView = scroll;
  await tick(48);
  expect(scroll).toHaveBeenCalledWith({ block: "start", behavior: "instant" });
  expect(top).not.toHaveBeenCalled();
  bounds.mockReturnValue({ bottom: 740 } as DOMRect);
  await click("Find people");
  await tick(48);
  expect(top).toHaveBeenCalledWith({ top: 0, behavior: "instant" });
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
  await tick(4000);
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
  const graph = host.querySelector('[role="region"]')!;
  expect(graph.getAttribute("aria-label")).toContain("Product Engineer, replay");
  expect(graph.querySelectorAll("svg path").length).toBeGreaterThanOrEqual(REQUIREMENTS.length);
  expect(graph.textContent).toContain("6 students");
  await tick(4600);
  expect(graph.querySelector("figure")?.textContent).toContain("several clinics");
  await click("Pause");
  const paused = graph.innerHTML;
  await tick();
  expect(graph.innerHTML).toBe(paused);
  expect(router.push).not.toHaveBeenCalled();
  await click("Resume");
  await tick(5000);
  expect(graph.querySelector("figure")?.textContent).toContain("Candidate B");
  expect(graph.textContent).not.toContain(STUDENT.name);
  expect(graph.textContent).not.toMatch(/three clinics|six shifts|clinic-scheduler|@yale|Candidate [DEF]/);
  await tick();
  expect(graph.textContent).toContain("3 shortlisted");
  expect(router.push).toHaveBeenCalledExactlyOnceWith(href);
});

it("skips the remaining checks and excludes unpublished work", async () => {
  width = 320;
  saved = setPublished(saved, "maya", false);
  await open();
  await click("Read the posting");
  await click("Find people");
  expect(host.textContent).not.toContain("Candidate A");
  expect(host.textContent).toContain("Candidate B");
  expect(host.textContent).toContain("5 students");
  await tick(5000);
  expect(host.querySelector("figure")?.textContent).toContain("Candidate B");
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
  await tick(4600);
  expect(host.querySelector("figure")?.textContent).toContain("Candidate B");
  expect(host.querySelector("figure")?.textContent).toContain("Test notes");
  await tick();
  expect(host.textContent).toContain("shortlisted Candidate B, Candidate A");
});

it("builds paths only from visible evidence and never sends source quotes to the player", () => {
  const role = saved.roles[0];
  const options = demoOptions(saved, role);
  const search = matchDemo({ ...options, excludedSources: ["s2"], edits: { r2: { kind: "nice" } } });
  const recording = Recording.parse(demoSearchRecording(role, search));
  const plan = planSearch(recording);
  expect(plan.pool).toBe(6);
  expect(plan.shortlist).toEqual(search.shortlist.map((card) => card.alias));
  expect(plan.people.map((p) => p.alias)).toEqual(plan.shortlist);
  expect(plan.reqs.map((r) => [r.id, r.must, r.weight])).toEqual(search.requirements.map((r) => [r.id, r.kind === "must", r.weight]));
  const research = plan.levels.find((l) => l.alias === "Candidate A" && l.reqId === "r2");
  expect(research).toMatchObject({ level: 1, workId: null });
  expect(plan.works.some((w) => w.alias === "Candidate A" && w.reqs.includes("r2"))).toBe(false);
  expect(plan.levels.every((l) => l.cite === null)).toBe(true);
  expect(JSON.stringify(recording)).not.toMatch(/clinic-scheduler|@yale|Maya|three clinics|six shifts|watching volunteers|Candidate [DEF]/i);
});
