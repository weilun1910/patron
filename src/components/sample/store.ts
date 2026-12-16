"use client";

/**
 * Where the /sample dashboards keep their state: this browser's local storage, under the key the sample has always
 * used, so a copy saved by an older sample is read back and moved to the current shape. It is separate from the
 * /demo pages and from anything signed in, and nothing here calls a server. A reload reads it back, a second tab
 * follows it, and Reset puts it back to how the sample starts.
 */
import { useMemo, useSyncExternalStore } from "react";
import { INITIAL_SAMPLE, parseSampleState, type SampleState } from "@/core/patron-sample";

const KEY = "patron-fictional-sample-v2";
const EVENT = "patron-sample-change";
const initial = JSON.stringify(INITIAL_SAMPLE);
/** Used when the browser won't give us local storage, so the sample still works until the tab closes. */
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

function write(state: SampleState) {
  fallback = JSON.stringify(state);
  try {
    window.localStorage.setItem(KEY, fallback);
  } catch {
    /* Keep the sample in memory. */
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Applies a change to the newest saved state, so two quick changes never overwrite each other. */
export function changeSample(change: (state: SampleState) => SampleState): SampleState {
  const current = parseSampleState(snapshot());
  const next = change(current);
  if (next !== current) write(next);
  return next;
}

export function resetSample() {
  write(INITIAL_SAMPLE);
}

/** The sample's state, read again whenever it changes here or in another tab. The server and the first paint use the start. */
export function useSampleState(): SampleState {
  const stored = useSyncExternalStore(subscribe, snapshot, () => initial);
  return useMemo(() => parseSampleState(stored), [stored]);
}
