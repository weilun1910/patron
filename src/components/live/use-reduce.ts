"use client";

import { useSyncExternalStore } from "react";

const REDUCE = "(prefers-reduced-motion: reduce)";
const watchReduce = (cb: () => void) => {
  const m = window.matchMedia(REDUCE);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};
/**
 * Whether the visitor asked for reduced motion. The server can't know, so it renders as if not and the browser
 * corrects itself after hydration, which keeps the two from disagreeing about the first frame.
 */
export function useReduce(): boolean {
  return useSyncExternalStore(
    watchReduce,
    () => window.matchMedia(REDUCE).matches,
    () => false,
  );
}
