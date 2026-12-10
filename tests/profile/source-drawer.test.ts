import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { parseHTML } from "linkedom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { EvidenceDrawer } from "../../src/components/student/evidence-drawer";
import { buildModel } from "../../src/components/student/profile-model";
import type { Source } from "../../src/core/types";

const save = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("../../src/app/actions", () => ({ updateSourceAction: save }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }));
// Keep the source controls and their real form. The animated portal normally needs a browser.
vi.mock("../../src/components/ui-client", async (orig) => ({
  ...await orig<typeof import("../../src/components/ui-client")>(),
  Drawer: ({ children }: { children: ReactNode }) => children,
}));

let host: HTMLElement;
let root: Root;
const read = vi.fn();
const source: Source = { id: "src_one", studentId: "stu_one", kind: "url", label: "Demo", locator: "https://example.org", status: "changed", readAllowed: true, error: null, lastReadAt: null, contentHash: null };
async function open(item: Source, readOnly = false) {
  const model = buildModel({ sources: [item], nodes: [], artifacts: [], evidence: [], edges: [] });
  await act(() => root.render(createElement(EvidenceDrawer, {
    target: { kind: "source", id: item.id }, model, hidden: new Set<string>(), readOnly, onClose() {}, onRereadSource: read,
  })));
}
const button = (label: string) => [...host.querySelectorAll("button")].find((b) => b.textContent.trim() === label);

beforeEach(() => {
  const { window, document } = parseHTML("<html><body><main></main></body></html>");
  // React constructs browser FormData from the submitted HTML form. Node's version only accepts zero arguments.
  vi.stubGlobal("FormData", class extends FormData { constructor() { super(); } });
  vi.stubGlobal("window", window);
  vi.stubGlobal("document", document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.querySelector("main")!;
  root = createRoot(host);
  read.mockClear();
  save.mockClear();
});
afterEach(async () => {
  await act(() => root.unmount());
  vi.unstubAllGlobals();
});

it("opens the saved fields, cancels without saving, and rereads just the selected source", async () => {
  await open(source);
  expect(host.textContent).toContain("Changed, not read yet");
  await act(() => button("Edit")!.click());
  expect(host.querySelector<HTMLInputElement>('[aria-label="Link"]')?.value).toBe(source.locator);
  expect(host.querySelector<HTMLInputElement>('[aria-label="Source name"]')?.value).toBe(source.label);
  await act(() => button("Cancel")!.click());
  expect(save).not.toHaveBeenCalled();
  await act(() => button("Read it again")!.click());
  expect(read).toHaveBeenCalledExactlyOnceWith(source.id);
});

it.each(["url", "github_repo", "text", "pdf"] as const)("opens and saves the %s form without forcing a content change", async (kind) => {
  await open({ ...source, kind });
  await act(() => button("Edit")!.click());
  if (kind === "pdf") expect(button("Choose a replacement PDF")).toBeDefined();
  await act(() => { host.querySelector("form")!.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true })); });
  expect(save).toHaveBeenCalledExactlyOnceWith(source.id, {});
  expect(button("Edit")).toBeDefined();
});

it("hides both actions for a visitor and a private repo, and disables reading when permission is off", async () => {
  await open(source, true);
  expect(button("Edit")).toBeUndefined();
  expect(button("Read it again")).toBeUndefined();
  await open({ ...source, kind: "github_repo", access: "private" });
  expect(button("Edit")).toBeUndefined();
  expect(button("Read it again")).toBeUndefined();
  await open({ ...source, readAllowed: false });
  expect(button("Read it again")?.hasAttribute("disabled")).toBe(true);
});
