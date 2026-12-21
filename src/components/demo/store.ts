"use client";

/**
 * Where the public demo keeps its state: this browser's local storage, under a key of its own. It is separate from
 * the /sample pages and from anything signed in, and nothing here calls a server. A reload reads it back, a second
 * tab follows it, and Reset puts it back to how the demo starts.
 */
import { useMemo, useSyncExternalStore } from "react";
import { INITIAL_DEMO, parseDemoState, type DemoState } from "./state";

const KEY = "patron-independent-demo-v2";
/** Earlier shapes of the demo. They opened with a request already made, so they are never read. */
const OLD_KEYS = ["patron-independent-demo-v1"];
const EVENT = "patron-independent-demo-change";
const initial = JSON.stringify(INITIAL_DEMO);
/** Used when the browser won't give us local storage, so the demo still works until the tab closes. */
let fallback = initial;

function snapshot(): string {
  try {
    return window.localStorage.getItem(KEY) ?? fallback;
  } catch {
    return fallback;
  }
}

function subscribe(notify: () => void) {
  window.addEventListener("storage", notify);
  window.addEventListener(EVENT, notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(EVENT, notify);
  };
}

function write(state: DemoState) {
  fallback = JSON.stringify(state);
  try {
    window.localStorage.setItem(KEY, fallback);
  } catch {
    /* Keep this demo in memory. */
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Applies a change to the newest saved state, so two quick changes never overwrite each other. Returns the result. */
export function changeDemo(change: (state: DemoState) => DemoState): DemoState {
  const current = parseDemoState(snapshot());
  const next = change(current);
  if (next !== current) write(next);
  return next;
}

/** Puts every view of the demo back to the start and clears what earlier versions left behind. */
export function resetDemo() {
  try {
    for (const key of OLD_KEYS) window.localStorage.removeItem(key);
  } catch {
    /* Nothing to clear. */
  }
  write(INITIAL_DEMO);
}

/** The demo's state, re-read whenever it changes here or in another tab. The server and the first paint use the start. */
export function useDemoState(): DemoState {
  const stored = useSyncExternalStore(subscribe, snapshot, () => initial);
  return useMemo(() => parseDemoState(stored), [stored]);
}

const never = () => () => {};

/**
 * False on the server and in the first pass after it, then true. Until then the state is the start and not what
 * this browser saved, so a screen shouldn't yet say that something saved is missing.
 */
export function useDemoReady(): boolean {
  return useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
}
