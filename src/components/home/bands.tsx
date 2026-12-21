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

/**
 * Marks <html> with what is under the top bar: nothing for the film hero, "night" for a dark band, "page" for
 * paper. home.css restyles the bar from that mark, so top-bar.tsx is untouched. The page opens on the film, which
 * is why the film is the unmarked case: the bar is right before any script has run.
 */
export function BarTone() {
  useEffect(() => {
    const root = document.documentElement;
    const grounds = [...document.querySelectorAll<HTMLElement>(".hv2-page > .hv2-full, .hv2-page > .hv2-band")];
    let frame = 0;
    const read = () => {
      frame = 0;
      // The ground at the foot of the bar, so the bar has changed before the next ground is under its words. Halfway
      // down the bar was too late: light labels sat on paper while a sheet came up. A band lies over the one before
      // it, so the last match wins.
      const bar = document.querySelector("body > header");
      const line = Math.max(0, (bar?.getBoundingClientRect().height ?? 57) - 4);
      let under: HTMLElement | undefined;
      for (const ground of grounds) {
        const box = ground.getBoundingClientRect();
        if (box.top <= line && box.bottom > line) under = ground;
      }
      const tone = !under ? "page" : under.classList.contains("hv2-full") ? "" : under.classList.contains("night") ? "night" : "page";
      root.toggleAttribute("data-film-scrolled", !tone && window.scrollY > 8);
      if (tone) root.dataset.bar = tone;
      else delete root.dataset.bar;
    };
    const ask = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    read();
    window.addEventListener("scroll", ask, { passive: true });
    window.addEventListener("resize", ask);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", ask);
      window.removeEventListener("resize", ask);
      delete root.dataset.bar;
      root.removeAttribute("data-film-scrolled");
    };
  }, []);
  return null;
}
