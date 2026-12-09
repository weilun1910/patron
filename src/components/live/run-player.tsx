"use client";

/**
 * RunPlayer plays a recording (src/core/recording.ts): a profile build, a re-check or a search, with the real quotes,
 * work, requirements and evidence in it. It takes a recording and a few options and nothing else, so the same
 * component plays a run on the admin page and a saved recording on the homepage, with no database.
 *
 * Two shapes:
 * - the room (default): the picture with a column of thinking steps and counts beside it, and play, pause, speed and
 *   a scrub bar underneath. Fills its container, so it can go full screen.
 * - compact: a band that fills its container's width at a little over 16:9, starts when it scrolls into view, loops
 *   with a quiet pause at the end when `loop` is set, and has only play and pause. It stacks on a phone.
 *
 * A replay is paced to last 40 to 60 seconds whatever the real run took. A recording of a run still going plays at
 * its natural pace and waits at the newest step for more. With reduced motion the finished picture shows at once and
 * the steps go by without anything moving.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import { beatAt, pace, personName, type Recording } from "@/core/recording";
import { cx } from "../ui";
import { Segmented } from "../ui-client";
import { IconPause, IconPlay } from "../icons";
import { type Frame, Masked } from "./frame";
import { BAND, PHONE, ROOM, layoutProfile, layoutSearch, type ProfileLayout, type SearchLayout, type Stage } from "./layout";
import { ProfileWeb } from "./profile-web";
import { SearchWeb } from "./search-web";
import { buildScript, headline, linesUpTo, type Line, type Script } from "./script";

/**
 * What a search view receives. `SearchWeb` is the admin picture; a page can pass another view through `searchView`,
 * which lays itself out on a stage of `stage` units, scaled to fit the same way.
 */
export interface SearchViewProps {
  rec: Recording;
  frame: Frame;
  script: Script;
  hideNames: boolean;
  stage: { w: number; h: number };
}

export interface RunPlayerProps {
  recording: Recording;
  /** Students show as "Student A" or "Candidate A". On by default. Startups always keep their names. */
  hideNames?: boolean;
  /** Start playing on its own: at once in the room, when it scrolls into view in the band. */
  autoplay?: boolean;
  /** Start again after a quiet pause at the end. */
  loop?: boolean;
  /** The band: full width, play and pause only. */
  compact?: boolean;
  /** Draws a search with this view in place of SearchWeb, on a stage of `searchStage` (tall below the narrow breakpoint). */
  searchView?: React.ComponentType<SearchViewProps>;
  searchStage?: { wide: Stage; tall: Stage };
}

/** How long a loop holds the finished picture before it starts again. */
const LOOP_PAUSE = 3200;

export function RunPlayer({ recording: rec, hideNames = true, autoplay = true, loop = false, compact = false, searchView: SearchView, searchStage }: RunPlayerProps) {
  const reduce = useReducedMotion() ?? false;
  // A run that was still going when the player opened keeps its natural pace for as long as this player is up.
  const [live] = useState(() => rec.status === "running");
  const tl = useMemo(() => pace(rec, { live }), [rec, live]);
  const script = useMemo(() => buildScript(rec), [rec]);
  const spoken = useMemo(() => new Set(tl.beats.filter((b) => b.spoken).map((b) => b.index)), [tl]);

  const [t, setT] = useState(0);
  const tRef = useRef(0);
  const [playing, setPlaying] = useState(autoplay);
  const [speed, setSpeed] = useState(1);
  const [inView, setInView] = useState(!compact);
  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);

  // The clock. It reads its settings from a ref so a recording that grows while it plays doesn't restart it.
  const cfg = useRef({ total: tl.total, live, loop, speed });
  useEffect(() => {
    cfg.current = { total: tl.total, live, loop, speed };
  });
  const running = playing && inView;
  useEffect(() => {
    if (!running) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(120, now - last);
      last = now;
      const c = cfg.current;
      let next = tRef.current;
      if (c.live) {
        // Catch up gently when a burst of steps arrives, then wait at the newest one.
        const lag = c.total - next;
        next = Math.min(c.total, next + dt * c.speed * Math.max(1, lag / 5000));
      } else {
        next += dt * c.speed;
        if (next >= c.total) {
          if (!c.loop) {
            tRef.current = c.total;
            setT(c.total);
            setPlaying(false);
            return;
          }
          if (next >= c.total + LOOP_PAUSE) next = 0;
        }
      }
      tRef.current = next;
      setT(next);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running]);

  // The band starts when it scrolls into view and pauses when it leaves.
  useEffect(() => {
    if (!compact) return;
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting && e.intersectionRatio >= 0.3), { threshold: [0, 0.3, 0.6] });
    io.observe(el);
    return () => io.disconnect();
  }, [compact]);

  // The stage scales to fit its box.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const r = e.contentRect;
      setSize((prev) => (prev && Math.abs(prev.w - r.width) < 0.5 && Math.abs(prev.h - r.height) < 0.5 ? prev : { w: r.width, h: r.height }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const narrow = (size?.w ?? 1000) < (compact ? 640 : 560);
  const custom = rec.kind === "search" && !!SearchView && !!searchStage;
  const stage: Stage = custom && searchStage ? (narrow ? searchStage.tall : searchStage.wide) : narrow ? PHONE : compact ? BAND : ROOM;
  const layout = useMemo<{ search?: SearchLayout; profile?: ProfileLayout }>(() => (custom ? {} : rec.kind === "search" ? { search: layoutSearch(rec, stage) } : { profile: layoutProfile(rec, stage) }), [rec, stage, custom]);

  const shown = Math.min(t, tl.total);
  const cur = beatAt(tl, shown);
  const frame: Frame = { t: shown, cur, beats: tl.beats, calm: reduce };
  const lines = useMemo(() => linesUpTo(rec, cur, hideNames), [rec, cur, hideNames]);
  const head = headline(rec, hideNames);
  const atEnd = !live && t >= tl.total;

  const seek = (v: number) => {
    const next = Math.max(0, Math.min(tl.total, v));
    tRef.current = next;
    setT(next);
  };
  const toggle = () => {
    if (!playing && atEnd) seek(0);
    setPlaying(!playing);
  };

  const k = size ? Math.min(size.w / stage.w, size.h / stage.h) : 0;
  const picture = (
    <div ref={box} className={cx("relative min-w-0", compact ? "w-full" : "flex-1")} style={compact ? { aspectRatio: `${stage.w} / ${stage.h}` } : undefined}>
      {k > 0 ? (
        <div className="absolute left-0 top-0 origin-top-left" style={{ width: stage.w, height: stage.h, transform: `translate(${(size!.w - stage.w * k) / 2}px, ${(size!.h - stage.h * k) / 2}px) scale(${k})` }}>
          {custom && SearchView ? <SearchView rec={rec} frame={frame} script={script} hideNames={hideNames} stage={{ w: stage.w, h: stage.h }} /> : null}
          {layout.search ? <SearchWeb rec={rec} frame={frame} layout={layout.search} script={script} hideNames={hideNames} /> : null}
          {layout.profile ? <ProfileWeb rec={rec} frame={frame} layout={layout.profile} script={script} hideNames={hideNames} spoken={spoken} /> : null}
        </div>
      ) : null}
    </div>
  );

  const label = `${rec.kind === "search" ? `A search for ${rec.role?.title ?? "a role"}` : `${personName(rec.student, hideNames)}'s ${rec.kind === "recheck" ? "re-check" : "profile build"}`}${live ? ", live" : ", replay"}`;
  const keys = (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === " ") {
      e.preventDefault();
      toggle();
    } else if (e.key === "ArrowRight" && !live) seek(t + 5000);
    else if (e.key === "ArrowLeft" && !live) seek(t - 5000);
  };

  if (compact) {
    const now = lines[lines.length - 1];
    return (
      <div ref={root} role="region" aria-label={label} tabIndex={0} onKeyDown={keys} className="w-full outline-none">
        {picture}
        <div className="mt-3 flex items-center gap-3">
          <PlayButton playing={running || (playing && !inView)} onClick={toggle} small />
          <p className="min-w-0 flex-1 truncate text-small text-ink-2" aria-live="off">
            {now ? <Masked text={now.text} terms={script.terms} hide={hideNames} /> : ""}
          </p>
          <p className="hidden shrink-0 text-label text-ink-3 sm:block">
            <Masked text={head.title} terms={script.terms} hide={hideNames} />
          </p>
        </div>
        <div className="mt-2.5 h-px w-full bg-hairline">
          <div className="h-px bg-ink-3" style={{ width: `${tl.total ? (shown / tl.total) * 100 : 0}%` }} />
        </div>
      </div>
    );
  }

  return (
    <div ref={root} role="region" aria-label={label} tabIndex={0} onKeyDown={keys} className="flex h-full min-h-0 w-full flex-col outline-none">
      <div className={cx("flex min-h-0 flex-1", narrow ? "flex-col gap-4" : "gap-7")}>
        <aside className={cx("flex min-h-0 shrink-0 flex-col", narrow ? "w-full" : "w-[264px]")}>
          <p className="text-label text-ink-3">{head.sub}</p>
          <p className="mt-1 font-serif text-[28px] leading-[1.15] tracking-[-0.01em] text-ink">
            <Masked text={head.title} terms={script.terms} hide={hideNames} />
          </p>
          <Counts rec={rec} cur={reduce ? rec.steps.length - 1 : cur} script={script} />
          {!narrow ? <Steps lines={lines} terms={script.terms} hideNames={hideNames} live={live && rec.status === "running"} /> : null}
        </aside>
        {picture}
      </div>
      <div className="mt-4 flex items-center gap-3 border-t border-hairline pt-3.5">
        <PlayButton playing={playing} onClick={toggle} />
        <span className="w-[84px] shrink-0 text-label tabular-nums text-ink-3">
          {clock(shown)} / {clock(tl.total)}
        </span>
        <input type="range" min={0} max={Math.max(1, tl.total)} step={50} value={shown} onChange={(e) => seek(Number(e.target.value))} aria-label="Move through the run" className="h-1 min-w-0 flex-1 cursor-pointer accent-ink" />
        {live && rec.status === "running" ? (
          <span className="inline-flex shrink-0 items-center gap-2 rounded-full bg-ember-soft px-3 py-1 text-label font-medium text-ember-ink">
            <span className="pulse-dot size-1.5 rounded-full bg-ember" />
            Live
          </span>
        ) : (
          <Segmented
            size="sm"
            value={String(speed)}
            onChange={(v) => setSpeed(Number(v))}
            options={[
              { value: "0.5", label: "0.5x" },
              { value: "1", label: "1x" },
              { value: "2", label: "2x" },
            ]}
          />
        )}
      </div>
    </div>
  );
}

function clock(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function PlayButton({ playing, onClick, small }: { playing: boolean; onClick: () => void; small?: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-label={playing ? "Pause" : "Play"} className={cx("grid shrink-0 place-items-center rounded-full bg-ink text-paper transition-opacity hover:opacity-85", small ? "size-8" : "size-9")}>
      {playing ? <IconPause className={small ? "size-3.5" : "size-4"} strokeWidth={2.2} /> : <IconPlay className={cx(small ? "size-3.5" : "size-4", "translate-x-px")} strokeWidth={1.4} />}
    </button>
  );
}

/** The running counts under the title, in the large face. */
function Counts({ rec, cur, script }: { rec: Recording; cur: number; script: ReturnType<typeof buildScript> }) {
  const upto = rec.steps.slice(0, cur + 1);
  let items: Array<[string, number | string]>;
  if (rec.kind === "search") {
    const filter = upto.findLast((s) => s.kind === "filter");
    const shortlist = upto.findLast((s) => s.kind === "shortlist");
    items = [
      ["People", rec.pool],
      ["Considered", filter?.kind === "filter" ? filter.eligible : "-"],
      ["Judged", upto.filter((s) => s.kind === "judged").length],
      ["Shortlisted", shortlist?.kind === "shortlist" ? shortlist.aliases.length : "-"],
    ];
  } else {
    const nodes = upto.filter((s) => s.kind === "node");
    items = [
      ["Sources read", `${upto.filter((s) => s.kind === "source.done").length} of ${rec.sources.length}`],
      ["Quotes", upto.filter((s) => s.kind === "quote").length],
      ["Pieces of work", nodes.filter((s) => s.kind === "node" && ["project", "experience", "writing", "course"].includes(s.node.type)).length],
      ["Things it shows", nodes.filter((s) => s.kind === "node" && ["signal", "skill", "interest"].includes(s.node.type)).length],
    ];
  }
  void script;
  return (
    <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 border-y border-hairline py-3.5">
      {items.map(([k, v]) => (
        <div key={k}>
          <dd className="font-serif text-[24px] leading-none tabular-nums text-ink">{v}</dd>
          <dt className="mt-1 text-label text-ink-3">{k}</dt>
        </div>
      ))}
    </dl>
  );
}

/** The column of thinking steps: the newest at the bottom, older ones fading as they rise. */
function Steps({ lines, terms, hideNames, live }: { lines: Line[]; terms: string[]; hideNames: boolean; live: boolean }) {
  const shown = lines.slice(-10);
  return (
    <ol className="mt-4 flex min-h-0 flex-1 flex-col justify-end gap-2.5 overflow-hidden" aria-label="What Patron is doing">
      {shown.map((l, i) => {
        const last = i === shown.length - 1;
        const fade = Math.max(0.28, 1 - (shown.length - 1 - i) * 0.09);
        return (
          <li key={l.at} className="flex gap-2.5 transition-opacity duration-500" style={{ opacity: fade }}>
            <span className={cx("mt-[7px] size-1.5 shrink-0 rounded-full", last && (l.state === "now" || live) ? "pulse-dot bg-ember" : l.tone === "good" ? "bg-moss" : l.tone === "warn" ? "bg-ember-ink" : "bg-ink-4")} />
            <div className="min-w-0">
              <p className={cx("text-small leading-snug", last ? "text-ink" : l.tone === "quiet" ? "text-ink-3" : "text-ink-2")}>
                <Masked text={l.text} terms={terms} hide={hideNames} />
              </p>
              {l.sub ? (
                <p className="truncate text-label text-ink-3">
                  <Masked text={l.sub} terms={terms} hide={hideNames} />
                </p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
