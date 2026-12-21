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
const RESET_KEY = "patron-fictional-sample-resets";
const RESET_EVENT = "patron-sample-reset";
const initial = JSON.stringify(INITIAL_SAMPLE);
/** Used when the browser won't give us local storage, so the sample still works until the tab closes. */
let fallback = initial;
let resets = "0";
let storageBlocked = false;

function snapshot(): string {
  if (storageBlocked) return fallback;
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
    storageBlocked = false;
  } catch {
    // A full storage area can still return the old value. Prefer this tab's latest copy.
    storageBlocked = true;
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

/** How many times the sample was reset in this browser. A change that waits can check it before it lands. */
export function sampleResets(): string {
  try {
    return window.localStorage.getItem(RESET_KEY) ?? resets;
  } catch {
    return resets;
  }
}

/** Calls back when the sample is reset, in this tab or another one in the same browser. */
export function onSampleReset(notify: () => void) {
  const fromOtherTab = (event: StorageEvent) => {
    if (event.key === RESET_KEY || event.key === null) notify();
  };
  window.addEventListener("storage", fromOtherTab);
  window.addEventListener(RESET_EVENT, notify);
  return () => {
    window.removeEventListener("storage", fromOtherTab);
    window.removeEventListener(RESET_EVENT, notify);
  };
}

/** Reset unsaved form fields and selections too, even when the persisted data was already at its defaults. */
export function useSampleResets() {
  return useSyncExternalStore(onSampleReset, sampleResets, () => "0");
}

export function resetSample() {
  // The count moves before the state, so a change still waiting in any tab sees the reset and stops.
  resets = String((Number(sampleResets()) || 0) + 1);
  try {
    window.localStorage.setItem(RESET_KEY, resets);
  } catch {
    /* Other tabs can't follow without local storage. */
  }
  window.dispatchEvent(new Event(RESET_EVENT));
  write(INITIAL_SAMPLE);
}

/** The sample's state, read again whenever it changes here or in another tab. The server and the first paint use the start. */
export function useSampleState(): SampleState {
  const stored = useSyncExternalStore(subscribe, snapshot, () => initial);
  return useMemo(() => parseSampleState(stored), [stored]);
}
