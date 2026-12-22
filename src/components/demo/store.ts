"use client";

/**
 * Where the public demo keeps its state: this browser's local storage, under a key of its own. It is separate from
 * the /sample pages and from anything signed in, and nothing here calls a server. A reload reads it back, a second
 * tab follows it, and Reset puts it back to how the demo starts.
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { INITIAL_DEMO, parseDemoState, type DemoState } from "./state";

const KEY = "patron-independent-demo-v2";
/** Earlier shapes of the demo. They opened with a request already made, so they are never read. */
const OLD_KEYS = ["patron-independent-demo-v1"];
const EVENT = "patron-independent-demo-change";
const RESET = "patron-independent-demo-reset";
const initial = JSON.stringify(INITIAL_DEMO);
/** Used when the browser won't give us local storage, so the demo still works until the tab closes. */
let fallback: string | null = null;

function snapshot(): string {
  if (fallback !== null) return fallback;
  try {
    return window.localStorage.getItem(KEY) ?? initial;
  } catch {
    return initial;
  }
}

function subscribe(notify: () => void) {
  const fromTab = (event: StorageEvent) => {
    if (event.key !== KEY && event.key !== null) return;
    // A reset or a newer edit elsewhere takes precedence over this tab's in-memory copy.
    fallback = null;
    notify();
  };
  window.addEventListener("storage", fromTab);
  window.addEventListener(EVENT, notify);
  return () => {
    window.removeEventListener("storage", fromTab);
    window.removeEventListener(EVENT, notify);
  };
}

function write(state: DemoState) {
  const next = JSON.stringify(state);
  try {
    window.localStorage.setItem(KEY, next);
    fallback = null;
  } catch {
    fallback = next;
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
    const storage = window.localStorage;
    for (const key of OLD_KEYS) storage.removeItem(key);
    // Removing an absent key sends no event. Other tabs can have unsaved forms even on a fresh visit.
    if (storage.getItem(KEY) === null) storage.setItem(KEY, initial);
    storage.removeItem(KEY);
    fallback = null;
  } catch {
    fallback = initial;
  }
  window.dispatchEvent(new Event(EVENT));
  window.dispatchEvent(new Event(RESET));
}

/** Only a reset should close a drawer or discard the open form. Ordinary edits keep the same view. */
export function useDemoResetKey() {
  const [key, setKey] = useState(0);
  useEffect(() => {
    const reset = () => setKey((n) => n + 1);
    const fromTab = (event: StorageEvent) => {
      if ((event.key === KEY || event.key === null) && event.newValue === null) reset();
    };
    window.addEventListener(RESET, reset);
    window.addEventListener("storage", fromTab);
    return () => {
      window.removeEventListener(RESET, reset);
      window.removeEventListener("storage", fromTab);
    };
  }, []);
  return key;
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
