"use client";

/** What the homepage needs from the page around it. For now that is the top bar's tone. */
import { useEffect } from "react";

/**
 * Marks <html> with what is under the top bar: nothing for the film hero, "night" for a dark band, "page" for
 * paper. home.css restyles the bar from that mark, so top-bar.tsx is untouched. The page opens on the film, which
 * is why the film is the unmarked case: the bar is right before any script has run.
 */
export function BarTone() {
  useEffect(() => {
    const root = document.documentElement;
    const bar = document.querySelector("body > header");
    const grounds = [...document.querySelectorAll<HTMLElement>(".hv2-page > .hv2-full, .hv2-page > .hv2-band")];
    let frame = 0;
    const read = () => {
      frame = 0;
      // The ground that crosses the middle of the bar. A band lies over the one before it, so the last match wins.
      const line = (bar?.getBoundingClientRect().height ?? 57) / 2;
      let under: HTMLElement | undefined;
      for (const ground of grounds) {
        const box = ground.getBoundingClientRect();
        if (box.top <= line && box.bottom > line) under = ground;
      }
      const tone = !under ? "page" : under.classList.contains("hv2-full") ? "" : under.classList.contains("night") ? "night" : "page";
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
    };
  }, []);
  return null;
}
