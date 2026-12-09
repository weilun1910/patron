"use client";

/**
 * Holds a block's entrances back until it scrolls into view, then lets them go, once.
 *
 * Everything marked data-arrive inside it (the kit's <Arrive>, <SectionHeading>, <Numeral> and <Rule>) comes in on its
 * own when it is first drawn, which is right for the top of a page. A block further down would have arrived before
 * anyone saw it, so this holds it. It only ever holds a block that is below the fold when the script runs: with no
 * script, or for someone who asks for less motion, nothing is hidden. globals.css has the rules.
 */
import { useLayoutEffect, useRef } from "react";

type SeenTag = "div" | "section" | "header" | "ul" | "ol" | "li" | "article";

export function Seen({ children, className, as: As = "div", id, mark }: { children: React.ReactNode; className?: string; as?: SeenTag; id?: string; /** Set by <Section>: its ground, written as data-section. */ mark?: string }) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // On screen already, or above it: it is simply there, and arrives with the rest of the page.
    if (el.getBoundingClientRect().top < window.innerHeight * 0.92) return;
    el.dataset.seen = "wait";
    // Let go once a strip of it shows: 80px, or a good part of a short block. The last block on a page is fully in
    // view when the page is scrolled to its end, so nothing can stay held.
    const watch = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting && (e.intersectionRect.height >= 80 || e.intersectionRatio >= 0.25))) return;
        el.dataset.seen = "in";
        watch.disconnect();
      },
      { threshold: [0, 0.02, 0.05, 0.1, 0.15, 0.25, 0.5] },
    );
    watch.observe(el);
    return () => {
      watch.disconnect();
      delete el.dataset.seen;
    };
  }, []);
  const Tag = As as "div";
  return (
    <Tag ref={ref as React.Ref<HTMLDivElement>} id={id} data-section={mark} className={className}>
      {children}
    </Tag>
  );
}
