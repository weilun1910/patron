"use client";

/**
 * The homepage as a stack of bands. Each section sits in a band the full width of the window with its own ground,
 * paper or night, and each band comes up over the one before it as a sheet with round corners. home.css draws them
 * (the block marked "Bands").
 *
 * <Arrivals /> makes a section's heading, its supporting line and its panels arrive once as they scroll into view.
 * It marks the elements itself, so the sections' own files stay as they are, and it only hides anything after it
 * has run: with no script, or for a visitor who asks for less motion, everything is simply there.
 *
 * <BarTone /> tells the top bar what is under it, so it is never a paper strip across a dark band.
 *
 * <SectionSnap /> (snap.tsx) makes the scroll settle on the bands and on the steps.
 */
import { useEffect } from "react";
import { cx } from "../ui";
import { barPosition } from "./bar-position";

export function Band({ tone = "paper", id, children, className }: { tone?: "paper" | "night"; id?: string; children: React.ReactNode; className?: string }) {
  return (
    <div id={id} className={cx("hv2-band", tone === "night" && "hv2-band-night night", className)}>
      <div className="mx-auto w-full max-w-[1200px] px-6">{children}</div>
    </div>
  );
}

/** What arrives, and in what order within its section. Step headings and panels go last so a heading leads its section in. */
const ARRIVING: ReadonlyArray<readonly [selector: string, kind: string, order: number]> = [
  // A band's heading, and a step's: the steps are h3 under the journey's h2.
  [".hv2-band :is(h2, [data-step] header h3)", "lift", 0],
  [".hv2-band :is(h2, [data-step] header h3) + p", "rise", 1],
  [".hv2-band [data-panel]", "rise", 2],
  [".hv2-band-night a.group", "rise", 2],
];

export function Arrivals() {
  useEffect(() => {
    const page = document.querySelector<HTMLElement>(".hv2-page");
    if (!page || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const marked: HTMLElement[] = [];
    for (const [selector, kind, order] of ARRIVING) {
      for (const el of page.querySelectorAll<HTMLElement>(selector)) {
        // A panel inside a panel arrives with the outer one.
        if (el.dataset.arrive || (kind === "rise" && el.parentElement?.closest("[data-panel]"))) continue;
        el.dataset.arrive = kind;
        // Only what this page marked is held back. A reused inner component's own entrance marks are left alone (home.css).
        el.dataset.held = "";
        el.style.setProperty("--i", String(order));
        marked.push(el);
      }
    }
    const watch = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          (entry.target as HTMLElement).dataset.arrived = "in";
          watch.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.1 },
    );
    // Whatever is already on screen, or above it, is there from the start ("there") and never animates. The rest arrive ("in").
    const fold = window.innerHeight * 0.9;
    for (const el of marked) {
      if (el.getBoundingClientRect().top < fold) el.dataset.arrived = "there";
      else watch.observe(el);
    }
    // Keyboard focus can reach a control before its panel has arrived. Whatever holds the focus is there at once.
    const show = (event: FocusEvent) => {
      let el = (event.target as Element | null)?.closest<HTMLElement>("[data-arrive]") ?? null;
      while (el) {
        if (el.dataset.arrived !== "there") {
          el.dataset.arrived = "there";
          watch.unobserve(el);
        }
        el = el.parentElement?.closest<HTMLElement>("[data-arrive]") ?? null;
      }
    };
    page.addEventListener("focusin", show);
    page.dataset.armed = "true";
    return () => {
      watch.disconnect();
      page.removeEventListener("focusin", show);
      delete page.dataset.armed;
      for (const el of marked) {
        delete el.dataset.arrive;
        delete el.dataset.held;
        delete el.dataset.arrived;
      }
    };
  }, []);
  return null;
}

/** Measure the moving edge once per frame. A layout change can move it even when the scroll position stays put. */
export function BarTone() {
  useEffect(() => {
    const root = document.documentElement;
    const bands = [...document.querySelectorAll<HTMLElement>(".hv2-page > .hv2-band")];
    let frame = 0;
    let header: HTMLElement | null = null;
    let darkInk = false;
    function read() {
      frame = 0;
      const bar = document.querySelector<HTMLElement>("body > header");
      if (!bar) return;
      if (bar !== header) {
        mounted.disconnect();
        if (header) observer.unobserve(header);
        header = bar;
        observer.observe(bar);
      }
      const positions = bands.map((band) => ({
        top: band.getBoundingClientRect().top,
        night: band.classList.contains("night"),
      }));
      const position = barPosition(window.scrollY, bar.getBoundingClientRect().height, positions, darkInk);
      const { tone, fill, paper } = position;
      darkInk = position.darkInk;
      if (root.dataset.bar !== tone) {
        if (tone) root.dataset.bar = tone;
        else delete root.dataset.bar;
      }
      // The server's header can still be waiting for hydration in a separate Suspense boundary.
      // Keep all scroll state on the mounted root and let the header inherit the values.
      root.style.setProperty("--hv2-bar-fill", String(fill));
      root.toggleAttribute("data-bar-scrolled", fill > 0);
      if (paper === null) root.style.removeProperty("--hv2-paper");
      else root.style.setProperty("--hv2-paper", String(paper));
      root.toggleAttribute("data-bar-crossing", paper !== null);
      root.toggleAttribute("data-bar-dark-ink", paper !== null && darkInk);
    }
    function ask() {
      if (!frame) frame = requestAnimationFrame(read);
    }
    const mounted = new MutationObserver(ask);
    const observer = new ResizeObserver(ask);
    for (const band of bands) observer.observe(band);
    const film = document.querySelector(".hv2-full");
    if (film) observer.observe(film);
    read();
    // The demo header can mount after its Suspense boundary resolves.
    if (!header) mounted.observe(document.body, { childList: true });
    window.addEventListener("scroll", ask, { passive: true });
    window.addEventListener("resize", ask);
    window.addEventListener("pageshow", ask);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      mounted.disconnect();
      window.removeEventListener("scroll", ask);
      window.removeEventListener("resize", ask);
      window.removeEventListener("pageshow", ask);
      delete root.dataset.bar;
      root.style.removeProperty("--hv2-bar-fill");
      root.style.removeProperty("--hv2-paper");
      root.removeAttribute("data-bar-scrolled");
      root.removeAttribute("data-bar-dark-ink");
      root.removeAttribute("data-bar-crossing");
    };
  }, []);
  return null;
}
