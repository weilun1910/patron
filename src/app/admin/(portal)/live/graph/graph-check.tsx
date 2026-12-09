"use client";

/**
 * What the check page draws: the search graph as the homepage band will play it (RunPlayer, compact, looping), at
 * band width and at phone width. RunPlayer paces every replay to 40 to 60 seconds, so there is also a second player
 * here with the graph's own pacing (`paceSearchGraph`), about half a minute, to judge the rhythm the band is meant to
 * have until RunPlayer can take a view's pacing.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import { beatAt, type Recording } from "@/core/recording";
import { RunPlayer } from "@/components/live/run-player";
import { SearchGraph } from "@/components/live/search-graph";
import { paceSearchGraph, searchGraphStages } from "@/components/live/search-graph-layout";
import { buildScript } from "@/components/live/script";
import { Segmented } from "@/components/ui-client";

const LOOP_PAUSE = 3200;

export function GraphCheck({ recording }: { recording: Recording }) {
  const [pacing, setPacing] = useState<"own" | "player">("own");
  const stages = useMemo(() => searchGraphStages(recording), [recording]);
  const key = pacing;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          size="sm"
          value={pacing}
          onChange={setPacing}
          options={[
            { value: "own", label: "Its own pacing" },
            { value: "player", label: "RunPlayer's pacing" },
          ]}
        />
      </div>
      <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div data-graph-wide className="rounded-[14px] border border-hairline bg-sunken/45 p-6">
          {pacing === "player" ? <RunPlayer key={key} recording={recording} hideNames autoplay loop compact searchView={SearchGraph} searchStage={stages} /> : <OwnPacing key={key} recording={recording} />}
        </div>
        <div data-graph-phone className="w-[340px] rounded-[14px] border border-hairline bg-sunken/45 p-4">
          {pacing === "player" ? <RunPlayer key={`${key}-phone`} recording={recording} hideNames autoplay loop compact searchView={SearchGraph} searchStage={stages} /> : <OwnPacing key={`${key}-phone`} recording={recording} />}
        </div>
      </div>
    </div>
  );
}

/** A bare player on the graph's own timeline: play, pause, a scrub bar and a loop with a pause at the end. */
function OwnPacing({ recording: rec }: { recording: Recording }) {
  const reduce = useReducedMotion() ?? false;
  const tl = useMemo(() => paceSearchGraph(rec), [rec]);
  const script = useMemo(() => buildScript(rec), [rec]);
  const stages = useMemo(() => searchGraphStages(rec), [rec]);
  const [t, setT] = useState(0);
  const tRef = useRef(0);
  const [playing, setPlaying] = useState(!reduce);
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(120, now - last);
      last = now;
      let next = tRef.current + dt;
      if (next >= tl.total + LOOP_PAUSE) next = 0;
      tRef.current = next;
      setT(next);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, tl.total]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const stage = w < 640 ? stages.tall : stages.wide;
  const k = w ? w / stage.w : 0;
  const shown = Math.min(t, tl.total);
  const seek = (v: number) => {
    tRef.current = v;
    setT(v);
  };
  return (
    <div>
      <div ref={box} className="relative w-full" style={{ aspectRatio: `${stage.w} / ${stage.h}` }}>
        {k > 0 ? (
          <div className="absolute left-0 top-0 origin-top-left" style={{ width: stage.w, height: stage.h, transform: `scale(${k})` }}>
            <SearchGraph rec={rec} frame={{ t: shown, cur: beatAt(tl, shown), beats: tl.beats, calm: reduce && !playing }} script={script} hideNames stage={{ w: stage.w, h: stage.h }} />
          </div>
        ) : null}
      </div>
      <div className="mt-3 flex items-center gap-3">
        <button type="button" onClick={() => setPlaying(!playing)} className="h-8 shrink-0 rounded-full bg-ink px-3 text-label font-medium text-paper">
          {playing ? "Pause" : "Play"}
        </button>
        <input type="range" min={0} max={tl.total} step={50} value={shown} onChange={(e) => seek(Number(e.target.value))} aria-label="Move through the search" className="h-1 min-w-0 flex-1 accent-ink" data-graph-scrub />
        <span className="w-[92px] shrink-0 text-right text-label tabular-nums text-ink-3">
          {(shown / 1000).toFixed(1)} / {(tl.total / 1000).toFixed(1)} s
        </span>
      </div>
    </div>
  );
}
