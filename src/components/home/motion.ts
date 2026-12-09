"use client";

/** Small hooks the homepage shares: one for media queries, one for playing a vignette step by step. */
import { type RefObject, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useInView } from "motion/react";

/** Reads a media query without a mismatch on first paint: the server and the first client pass both say no. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** True when the visitor asked for less motion. Every vignette then shows its finished state. */
export function useCalm(): boolean {
  return useMediaQuery("(prefers-reduced-motion: reduce)");
}

/** The window is wide and tall enough for the reading step to pin. Matches the rule in home.css. */
export function usePinned(): boolean {
  return useMediaQuery("(min-width: 1180px) and (min-height: 760px) and (prefers-reduced-motion: no-preference)");
}

/**
 * True once the top of a vignette has come a good way into the window. It is measured from the window and not from
 * a share of the element, because on a phone some panels are taller than the screen.
 */
export function useSeen(ref: RefObject<Element | null>): boolean {
  return useInView(ref, { once: true, margin: "0px 0px -28% 0px" });
}

/**
 * Counts up through a vignette's steps once it is on screen. `delays[i]` is how long to wait before step i + 1.
 * Changing `run` plays it again from the start. With less motion asked for, it reports the last step at once.
 */
export function useSequence(active: boolean, delays: readonly number[], calm: boolean, run = 0): number {
  const [at, setAt] = useState({ run, step: 0 });
  useEffect(() => {
    if (!active || calm) return;
    let total = 0;
    const timers = delays.map((d, i) => {
      total += d;
      return setTimeout(() => setAt({ run, step: i + 1 }), total);
    });
    return () => timers.forEach(clearTimeout);
  }, [active, calm, delays, run]);
  if (calm) return delays.length;
  return at.run === run ? at.step : 0;
}

/** How long a piece's contents take to leave before they play again. home.css fades them out over the same time (hv2-leave). */
const LEAVE = 140;

export interface Replay {
  /** Counts the plays. Key the contents on it and pass it to `useSequence`, so both start over together. */
  run: number;
  /** True for the moment the contents are on their way out. */
  leaving: boolean;
  again: () => void;
}

/** Plays a piece again from the top: its contents leave, then come back and play as they did the first time. */
export function useReplay(): Replay {
  const [run, setRun] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const again = useCallback(() => {
    clearTimeout(timer.current);
    setLeaving(true);
    timer.current = setTimeout(() => {
      setLeaving(false);
      setRun((r) => r + 1);
    }, LEAVE);
  }, []);
  return { run, leaving, again };
}

/**
 * True once `when` has held for `wait` ms in this play, which is long enough for the last transition to finish.
 * The replay button waits on it. With less motion asked for nothing played, so it never turns true.
 */
export function useSettled(when: boolean, wait: number, calm: boolean, run = 0): boolean {
  const [at, setAt] = useState({ run, ok: false });
  useEffect(() => {
    if (!when || calm) return;
    const timer = setTimeout(() => setAt({ run, ok: true }), wait);
    return () => clearTimeout(timer);
  }, [when, wait, calm, run]);
  return !calm && when && at.run === run && at.ok;
}
