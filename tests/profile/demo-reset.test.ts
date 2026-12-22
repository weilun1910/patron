import { parseHTML } from "linkedom";
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { INITIAL_DEMO, setNote } from "@/components/demo/state";
import { changeDemo } from "@/components/demo/store";
import { DemoWorkspace } from "@/components/demo/workspace";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/app/actions", () => ({}));

const key = "patron-independent-demo-v2";
const storage = new Map<string, string>();
let root: Root;
let host: HTMLElement;
const click = (label: string) => act(() => {
  [...host.querySelectorAll("button")].find((b) => b.textContent.trim() === label)!.click();
});
const title = () => host.querySelector<HTMLInputElement>('input[name="title"]')!.value;
const post = () => host.querySelector<HTMLTextAreaElement>('textarea[name="text"]')!.value;
const open = (tab: string) => act(() => root.render(createElement(DemoWorkspace, { role: "startup", tab, person: "maya" })));

beforeEach(() => {
  storage.clear();
  const { window, document } = parseHTML("<html><body><main></main></body></html>");
  vi.stubGlobal("window", window);
  vi.stubGlobal("document", document);
  vi.stubGlobal("Event", window.Event);
  vi.stubGlobal("Element", window.Element);
  vi.stubGlobal("SVGElement", window.SVGElement);
  vi.stubGlobal("HTMLElement", window.HTMLElement);
  vi.stubGlobal("requestAnimationFrame", () => 1);
  vi.stubGlobal("cancelAnimationFrame", () => {});
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("localStorage", {
    getItem: (name: string) => storage.get(name) ?? null,
    setItem: (name: string, value: string) => storage.set(name, value),
    removeItem: (name: string) => storage.delete(name),
  });
  host = document.querySelector("main")!;
  root = createRoot(host);
});

afterEach(async () => {
  await act(() => root.unmount());
  vi.unstubAllGlobals();
});

it("clears unsaved fields and the last draft link on reset, even at the initial state", async () => {
  await open("post");
  await click("Use the sample posting");
  expect(title()).toBeTruthy();
  expect(post()).toBeTruthy();
  await click("Reset demo");
  expect(title()).toBe("");
  expect(post()).toBe("");
  expect(storage.size).toBe(0);
  await click("Use the sample posting");
  await act(() => { host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true })); });
  expect(host.textContent).toContain("Open the draft");
  await click("Reset demo");
  expect(host.textContent).not.toContain("Open the draft");
});

it("keeps the post through ordinary edits and clears it on a reset from another tab without writing back", async () => {
  await open("post");
  await click("Use the sample posting");
  const draft = title();
  await act(() => { changeDemo((s) => setNote(s, false)); });
  expect(title()).toBe(draft);
  const fromTab = (newValue: string | null) => act(() => {
    window.dispatchEvent(Object.assign(new Event("storage"), { key, newValue }));
  });
  storage.set(key, JSON.stringify(INITIAL_DEMO));
  await fromTab(storage.get(key)!);
  expect(title()).toBe(draft);
  storage.delete(key);
  await fromTab(null);
  expect(title()).toBe("");
  expect(storage.size).toBe(0);
  expect(changeDemo((s) => s).noteOn).toBe(true);

  // The other tab can edit again before the browser delivers the reset.
  const latest = JSON.stringify(setNote(INITIAL_DEMO, false));
  storage.set(key, latest);
  await fromTab(null);
  expect(storage.get(key)).toBe(latest);
  expect(changeDemo((s) => s).noteOn).toBe(false);
});

it("returns to the first candidate on reset", async () => {
  await open("role");
  const tabs = () => host.querySelectorAll<HTMLElement>('[role="tab"]');
  await act(() => tabs()[1].click());
  expect(tabs()[1].getAttribute("aria-selected")).toBe("true");
  await click("Reset demo");
  expect(tabs()[0].getAttribute("aria-selected")).toBe("true");
});

it("returns startup setup to the first step on reset", async () => {
  await open("setup");
  await click("4. Review4. Requirements");
  expect(host.textContent).toContain("Check the requirements");
  await click("Reset demo");
  expect(host.textContent).toContain("Tell students who you are");
});

it("closes an evidence drawer and returns student setup to the first step", async () => {
  const student = (tab: string) => act(() => root.render(createElement(DemoWorkspace, { role: "student", tab, person: "maya" })));
  await student("work");
  await click("View evidence");
  expect(document.querySelector('[role="dialog"]')).toBeTruthy();
  await click("Reset demo");
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  await student("setup");
  await click("Continue to linking your work");
  expect(host.textContent).toContain("Link your work");
  await click("Reset demo");
  expect(host.textContent).toContain("Create your profile");
  expect(host.textContent).toContain("If you leave setup before you publish");
});
