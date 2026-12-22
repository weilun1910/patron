import { parseHTML } from "linkedom";
import { StrictMode, act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { BarTone } from "@/components/home/bands";

afterEach(() => vi.unstubAllGlobals());

it("keeps the server-rendered header intact through a restored scroll and clears the bar state on exit", async () => {
  const { window, document } = parseHTML(
    '<html><body><header data-tone="page"></header><main class="hv2-page"><div class="hv2-band"></div><div id="mount"></div></main></body></html>',
  );
  const html = document.documentElement;
  const bar = document.querySelector("header")!;
  const serverMarkup = bar.outerHTML;
  let top = 500;
  bar.getBoundingClientRect = () => ({ height: 60 } as DOMRect);
  document.querySelector(".hv2-band")!.getBoundingClientRect = () => ({ top } as DOMRect);
  vi.stubGlobal("window", window);
  vi.stubGlobal("document", document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("MutationObserver", window.MutationObserver);
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  const raf = vi.fn<typeof requestAnimationFrame>(() => 1);
  vi.stubGlobal("requestAnimationFrame", raf);
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  vi.stubGlobal("scrollY", 0);
  const root = createRoot(document.getElementById("mount")!);
  try {
    await act(() => root.render(createElement(StrictMode, null, createElement(BarTone))));
    expect(bar.outerHTML).toBe(serverMarkup);
    expect(html.style.getPropertyValue("--hv2-bar-fill")).toBe("0");
    top = 30;
    vi.stubGlobal("scrollY", 300);
    window.dispatchEvent(new window.Event("pageshow"));
    raf.mock.calls.at(-1)![0](0);
    expect(bar.outerHTML).toBe(serverMarkup);
    expect(html.style.getPropertyValue("--hv2-bar-fill")).toBe("1");
    expect(html.style.getPropertyValue("--hv2-paper")).toBe("0.5");
    expect(html.matches("[data-bar-scrolled][data-bar-crossing][data-bar-dark-ink]")).toBe(true);
  } finally {
    await act(() => root.unmount());
  }
  expect(html.matches("[data-bar-scrolled], [data-bar-crossing], [data-bar-dark-ink], [data-bar]")).toBe(false);
  expect(html.style.cssText).not.toContain("--hv2");
  expect(bar.outerHTML).toBe(serverMarkup);
  raf.mockClear();
  window.dispatchEvent(new window.Event("scroll"));
  expect(raf).not.toHaveBeenCalled();
});
