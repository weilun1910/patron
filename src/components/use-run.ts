"use client";

import { useEffect, useRef, useState } from "react";
import type { RunEvent } from "@/core/types";

const LOST = "Lost the connection to Patron. Reload the page to see where this got to.";
const STOPPED = "This stopped before it finished. Nothing was lost, so you can start it again.";

const isEnding = (e: RunEvent) => e.type === "run.finished" || e.type === "run.failed";

/**
 * Adds a polled batch to the events waiting to be played. A `run.resumed` means the job was cut off and the server
 * started it again from the beginning, so everything waiting from before the last one is dropped and the screen plays
 * the new pass instead. `ended` is true when the batch carries the run's ending, counting only what comes after its
 * last `run.resumed`.
 */
export function enqueue(queue: RunEvent[], batch: RunEvent[]): { queue: RunEvent[]; ended: boolean } {
  let at = -1;
  for (let i = batch.length - 1; i >= 0 && at < 0; i--) if (batch[i].type === "run.resumed") at = i;
  if (at < 0) return { queue: [...queue, ...batch], ended: batch.some(isEnding) };
  const fresh = batch.slice(at);
  return { queue: fresh, ended: fresh.some(isEnding) };
}

/**
 * Follows a long job (a profile build or a match) and hands its events to the UI at a readable pace.
 *
 * Two clocks on purpose. Polling fetches whatever the server has. Playback releases those events one at a
 * time, so a run that finishes in a second (everything cached) still reads as a sequence, and a slow run
 * shows each event as soon as it exists.
 *
 * `owner` is the student (profile runs) or the role (match runs) on screen; the server only answers for
 * runs that belong to it. A run that is missing, stalled or unreachable ends with a `run.failed` event
 * made here, so the screen following it always gets an ending.
 *
 * A job the host cut off is started again by the server under the same run id, which writes `run.resumed` before
 * the new pass (src/server/resume.ts). The hook then empties `events`, so the screen replays the new pass from the
 * start, and counts it in `resumes`.
 */
export function useRun(runId: string | null, opts: { owner: string; pace?: (e: RunEvent) => number; /** `gone` is true when the run no longer exists, as opposed to one that failed. */ onDone?: (failed: boolean, gone: boolean) => void }) {
  const [events, setEvents] = useState<RunEvent[]>([]);
  const [done, setDone] = useState(false);
  // How many times the server started this run again after it was cut off.
  const [resumes, setResumes] = useState(0);
  const onDone = useRef(opts.onDone);
  const pace = useRef(opts.pace);
  useEffect(() => {
    onDone.current = opts.onDone;
    pace.current = opts.pace;
  });
  const owner = opts.owner;

  // A different run starts from nothing.
  const [tracked, setTracked] = useState(runId);
  if (tracked !== runId) {
    setTracked(runId);
    setEvents([]);
    setDone(false);
    setResumes(0);
  }

  useEffect(() => {
    if (!runId) return;
    // Everything below belongs to this run alone, so a late answer for an earlier run has nowhere to land.
    let queue: RunEvent[] = [];
    const abort = new AbortController();
    let cancelled = false;
    let lastSeq = 0;
    let serverDone = false;
    let pollTimer: ReturnType<typeof setTimeout> | undefined;
    let playTimer: ReturnType<typeof setTimeout> | undefined;
    let misses = 0;
    let missing = 0;
    let endedWithoutEvent = 0;

    const fail = (message: string, gone = false) => {
      serverDone = true;
      queue.push({ runId, seq: lastSeq + 1, at: new Date().toISOString(), type: "run.failed", data: { message, gone } });
    };

    const poll = async () => {
      if (cancelled || serverDone) return;
      // One request that never answers must not hold the whole poll, so each one gets its own deadline.
      const request = new AbortController();
      const timeout = setTimeout(() => request.abort(), 12000);
      const stop = () => request.abort();
      abort.signal.addEventListener("abort", stop);
      try {
        const res = await fetch(`/api/runs/${runId}?after=${lastSeq}&owner=${encodeURIComponent(owner)}`, { cache: "no-store", signal: request.signal });
        const body = (await res.json()) as { events?: RunEvent[]; status?: string; stalled?: boolean };
        if (cancelled) return;
        // Anything that is not a well-formed answer about this run (an error page, a proxy, a status this
        // code does not know) is a miss, the same as no answer. "missing" only counts with its 404.
        const known = body?.status === "running" || body?.status === "done" || body?.status === "failed" || (body?.status === "missing" && res.status === 404);
        const list = body?.events ?? [];
        if (!known || (!res.ok && body.status !== "missing") || !Array.isArray(list) || list.some((e) => typeof e?.seq !== "number" || typeof e?.type !== "string")) throw new Error("bad answer");
        misses = 0;
        for (const e of list) lastSeq = Math.max(lastSeq, e.seq);
        const next = enqueue(queue, list);
        queue = next.queue;
        if (next.ended) serverDone = true;
        if (!serverDone) {
          if (body.status === "missing") {
            // A run that was only just started may not be written yet, so one "missing" is not the end.
            missing += 1;
            if (missing >= 4) fail(STOPPED, true);
          } else if (body.stalled) fail(STOPPED);
          // The run is over on the server but its last event never arrived: give it a moment, then end it here.
          else if (body.status === "failed" || body.status === "done") {
            endedWithoutEvent += 1;
            if (endedWithoutEvent > 3) {
              if (body.status === "failed") fail(STOPPED);
              else {
                serverDone = true;
                queue.push({ runId, seq: lastSeq + 1, at: new Date().toISOString(), type: "run.finished", data: {} });
              }
            }
          }
        }
      } catch {
        if (cancelled) return;
        misses += 1;
        if (misses >= 20) fail(LOST);
      } finally {
        clearTimeout(timeout);
        abort.signal.removeEventListener("abort", stop);
      }
      if (!cancelled && !serverDone) pollTimer = setTimeout(poll, 600);
    };

    const play = () => {
      if (cancelled) return;
      const next = queue.shift();
      if (!next) {
        playTimer = setTimeout(play, 80);
        return;
      }
      // The job started over: the screen does too, and replays the new pass from nothing. The marker itself isn't shown.
      if (next.type === "run.resumed") {
        setEvents([]);
        setResumes((n) => n + 1);
        playTimer = setTimeout(play, 80);
        return;
      }
      setEvents((prev) => [...prev, next]);
      if (next.type === "run.finished" || next.type === "run.failed") {
        setDone(true);
        onDone.current?.(next.type === "run.failed", next.type === "run.failed" && next.data?.gone === true);
        return;
      }
      // Catch up faster when a lot is waiting, so a long run never falls far behind.
      const base = pace.current?.(next) ?? 120;
      const backlog = queue.length;
      playTimer = setTimeout(play, backlog > 40 ? Math.min(base, 30) : backlog > 15 ? base * 0.5 : base);
    };

    void poll();
    play();
    return () => {
      cancelled = true;
      abort.abort();
      clearTimeout(pollTimer);
      clearTimeout(playTimer);
    };
  }, [runId, owner]);

  return { events, done, last: events[events.length - 1] ?? null, resumes };
}
