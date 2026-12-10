"use client";

/**
 * The admin page's Live section. It plays the run that is going now, or else replays the latest one that finished,
 * and lists recent runs to pick from. A run going now is followed as it goes: its recording is rebuilt from its rows
 * every second and a half, and when it finishes it replays from the start. Full screen hides everything but the run,
 * for projecting.
 *
 * "Hide names" is on by default, so a student shows as "Student A" or "Candidate A". Startups keep their names.
 */
import { useEffect, useRef, useState } from "react";
import { personName, startupName, type Recording } from "@/core/recording";
import type { RunListItem } from "@/server/recorder";
import { Panel } from "../kit/tool";
import { RunPlayer } from "../live/run-player";
import { buttonClass, cx, EmptyState } from "../ui";
import { Toggle } from "../ui-client";
import { IconExpand, IconShrink } from "../icons";
import { playerKey, runToOpen } from "./live-follow";

const KIND_WORD: Record<RunListItem["kind"], string> = { profile: "Profile build", recheck: "Re-check", search: "Search" };

/** "2:14 PM" today, "Dec 8, 2:14 PM" before. */
function when(iso: string): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}, ${time}`;
}

function whoOf(run: RunListItem, hideNames: boolean): string {
  if (run.kind === "search") return `${run.role?.title ?? "A role"} at ${startupName(run.startup)}`;
  return hideNames ? (run.student?.alias ?? "A student") : (run.student?.name ?? "A student");
}

/** "Replay of Student A's profile build, 2:14 PM", "Live: the search for Product Designer at Magic Patterns". */
function titleOf(rec: Recording, hideNames: boolean): { lead: string; time: string } {
  const what = rec.kind === "search" ? `the search for ${rec.role?.title ?? "a role"}${rec.startup ? ` at ${startupName(rec.startup)}` : ""}` : `${personName(rec.student, hideNames, true)}'s ${rec.kind === "recheck" ? "re-check" : "profile build"}`;
  return rec.status === "running" ? { lead: `Live: ${what}`, time: `started ${when(rec.startedAt)}` } : { lead: `Replay of ${what}`, time: when(rec.startedAt) };
}

export function LiveRoom({ initialRuns, initialRecording, pinned: startPinned = false }: { initialRuns: RunListItem[]; initialRecording: Recording | null; pinned?: boolean }) {
  const [runs, setRuns] = useState(initialRuns);
  const [rec, setRec] = useState(initialRecording);
  const [playKey, setPlayKey] = useState(0);
  const [pinned, setPinned] = useState(startPinned);
  const [hideNames, setHideNames] = useState(true);
  const room = useRef<HTMLDivElement>(null);
  const [native, setNative] = useState(false);
  const [fallback, setFallback] = useState(false);
  const full = native || fallback;
  const pinnedRef = useRef(startPinned);
  const recRef = useRef(initialRecording);
  const runsRef = useRef(initialRuns);
  useEffect(() => {
    pinnedRef.current = pinned;
    recRef.current = rec;
  });

  async function open(runId: string, byHand: boolean) {
    if (byHand) setPinned(true);
    const r = await fetch(`/api/admin/live/${encodeURIComponent(runId)}`, { cache: "no-store" });
    if (!r.ok) return;
    setRec((await r.json()) as Recording);
    setPlayKey((k) => k + 1);
  }

  // The list, every few seconds. A run that starts is played at once, and one that finished between two looks is
  // replayed, unless the admin picked one by hand (live-follow.ts).
  useEffect(() => {
    const id = setInterval(async () => {
      const r = await fetch("/api/admin/live", { cache: "no-store" }).catch(() => null);
      if (!r?.ok) return;
      const next = ((await r.json()) as { runs: RunListItem[] }).runs;
      const cur = recRef.current;
      const pick = runToOpen(runsRef.current, next, cur ? { runId: cur.runId, running: cur.status === "running" } : null, pinnedRef.current);
      runsRef.current = next;
      setRuns(next);
      if (pick) void open(pick, false);
    }, 4000);
    return () => clearInterval(id);
  }, []);

  // A run going now: rebuild its recording as it goes. When it finishes, the player's key changes (playerKey), so a
  // fresh player replays the finished run from the start, with the ranks and the shortlist a search only saves then.
  const followId = rec?.status === "running" ? rec.runId : null;
  useEffect(() => {
    if (!followId) return;
    let stopped = false;
    const id = setInterval(async () => {
      const r = await fetch(`/api/admin/live/${encodeURIComponent(followId)}`, { cache: "no-store" }).catch(() => null);
      if (!r?.ok || stopped) return;
      setRec((await r.json()) as Recording);
    }, 1500);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [followId]);

  // Full screen: the browser's own when it allows it, otherwise a layer over the whole page.
  useEffect(() => {
    const on = () => setNative(!!room.current && document.fullscreenElement === room.current);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  useEffect(() => {
    if (!fallback) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setFallback(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [fallback]);
  async function enterFull() {
    const el = room.current;
    if (el?.requestFullscreen) {
      try {
        await el.requestFullscreen();
        return;
      } catch {
        // Some browsers refuse; the layer below does the same job.
      }
    }
    setFallback(true);
  }
  function leaveFull() {
    if (document.fullscreenElement) void document.exitFullscreen();
    setFallback(false);
  }

  const title = rec ? titleOf(rec, hideNames) : null;

  return (
    <>
      <div ref={room} className={cx("flex flex-col bg-paper", full ? "h-dvh w-full px-10 pb-8 pt-7" : "", fallback && "fixed inset-0 z-[60]")}>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          {/* On a phone the line that says what is playing has the row to itself, with the controls under it. */}
          <div className="min-w-0 basis-full sm:flex-1 sm:basis-0">
            {title ? (
              <p className="text-small text-ink-2 sm:truncate">
                <span className="font-medium text-ink">{title.lead}</span>
                <span suppressHydrationWarning>, {title.time}</span>
              </p>
            ) : null}
          </div>
          <label className="flex items-center gap-2.5 text-small text-ink-2">
            <Toggle size="sm" on={hideNames} onChange={setHideNames} label="Hide names" />
            Hide names
          </label>
          {full ? (
            <button type="button" onClick={leaveFull} className={buttonClass("secondary", "sm")}>
              <IconShrink className="size-3.5" />
              Leave full screen
            </button>
          ) : (
            <button type="button" onClick={enterFull} disabled={!rec} className={buttonClass("secondary", "sm")}>
              <IconExpand className="size-3.5" />
              Full screen
            </button>
          )}
        </div>
        {/* The height leaves room for the bar, the admin strip and the lines above it, so the player's controls stay on screen. */}
        <div className={cx("mt-4", full ? "min-h-0 flex-1" : "h-[clamp(440px,calc(100dvh-372px),640px)]")}>
          {rec ? (
            <RunPlayer key={playerKey(rec, playKey)} recording={rec} hideNames={hideNames} autoplay />
          ) : (
            <EmptyState title="Nothing to play yet">When a student builds a profile or a startup runs a search, it shows here as it happens.</EmptyState>
          )}
        </div>
      </div>

      {!full ? (
        <Panel flush className="mt-6" title="Recent runs" hint="Pick one to play it. A run going now is at the top.">
          <ul className="divide-y divide-hairline border-t border-hairline">
            {runs.map((r) => {
              const on = rec?.runId === r.runId;
              return (
                <li key={r.runId}>
                  {/* One line from a tablet up. On a phone the name comes first and keeps the width, with the kind and the time under it. */}
                  <button
                    type="button"
                    onClick={() => void open(r.runId, true)}
                    aria-current={on ? "true" : undefined}
                    className={cx(
                      "grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 px-5 py-3 text-left transition-colors hover:bg-sunken/50 focus-visible:-outline-offset-2! sm:grid-cols-[104px_minmax(0,1fr)_auto_76px] sm:px-6 sm:py-2.5",
                      on && "bg-sunken/60",
                    )}
                  >
                    <span className="min-w-0 text-small font-medium text-ink sm:col-start-2 sm:row-start-1 sm:truncate">{whoOf(r, hideNames)}</span>
                    <span className="col-start-1 row-start-2 flex gap-x-3 text-label text-ink-3 sm:contents">
                      <span className="sm:col-start-1 sm:row-start-1">{KIND_WORD[r.kind]}</span>
                      <span className="tabular-nums sm:col-start-3 sm:row-start-1" suppressHydrationWarning>
                        {when(r.startedAt)}
                      </span>
                    </span>
                    <span
                      className={cx(
                        "col-start-2 row-span-2 row-start-1 inline-flex items-center justify-end gap-1.5 text-label sm:col-start-4 sm:row-span-1",
                        r.status === "running" ? "text-ember-ink" : r.status === "failed" ? "text-ink-3" : "text-ink-2",
                      )}
                    >
                      {r.status === "running" ? <span className="pulse-dot size-1.5 rounded-full bg-ember" /> : null}
                      {r.status === "running" ? "Going now" : r.status === "failed" ? "Stopped" : "Done"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Panel>
      ) : null}
    </>
  );
}
