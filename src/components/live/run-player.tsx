"use client";

/**
 * RunPlayer plays a recording (src/core/recording.ts): a profile build, a re-check or a search, with the real quotes,
 * work, requirements and evidence in it. It takes a recording and a few options and nothing else, so the same
 * component plays a run on the admin page and a saved recording on the homepage, with no database.
 *
 * Two shapes:
 * - the room (default): the picture, with what Patron is doing now beside it, a few finished steps and quiet counts,
 *   and play, pause, speed and a scrub bar underneath. Fills its container, so it can go full screen.
 * - compact: a band that fills its container's width, starts when it scrolls into view, loops when `loop` is set, and
 *   has only play and pause. On a phone a profile ends on a short list instead of the picture, and the band is as
 *   tall as what it shows.
 *
 * A replay is paced to last 40 to 60 seconds whatever the real run took, and the band's profile loop about 25. A
 * recording of a run still going plays at its natural pace and waits at the newest step for more. A finished profile
 * comes to rest on one complete path in ink, with the sentence behind it.
 *
 * With reduced motion nothing in the player moves. The room still steps through, showing the finished picture with
 * the current step marked. The band doesn't play on its own: it shows the finished picture with a Play button.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import { beatAt, isWorkNode, pace, personName, type Recording, type Timeline } from "@/core/recording";
import { cx } from "../ui";
import { IconPause, IconPlay } from "../icons";
import { type Frame, Masked, part, prog } from "./frame";
import { BAND, PHONE, ROOM, keptProof, layoutProfile, layoutSearch, type ProfileLayout, type SearchLayout, type Stage } from "./layout";
import { ProfileEnding, ProfileWeb, type NodeFocus } from "./profile-web";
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
  /** Start again after a pause on the finished picture. */
  loop?: boolean;
  /** The band: full width, play and pause only. */
  compact?: boolean;
  /** Draws a search with this view in place of SearchWeb, on a stage of `searchStage` (tall below the narrow breakpoint). */
  searchView?: React.ComponentType<SearchViewProps>;
  searchStage?: { wide: Stage; tall: Stage };
  /** The timeline a custom search view was drawn for. Without it a search keeps the room's pace. Never used for a live run. */
  searchPace?: (rec: Recording) => Timeline;
}

/** How long a loop holds the finished picture before it starts again. The band's end beat already holds it. */
const LOOP_PAUSE = 3200;
const BAND_LOOP_PAUSE = 2500;
const SPEEDS = [0.5, 1, 2];

export function RunPlayer({ recording: rec, hideNames = true, autoplay = true, loop = false, compact = false, searchView: SearchView, searchStage, searchPace }: RunPlayerProps) {
  const reduce = useReducedMotion() ?? false;
  // A run that was still going when the player opened keeps its natural pace for as long as this player is up.
  const [live] = useState(() => rec.status === "running");
  const isProfile = rec.kind !== "search";
  // The path the picture keeps in ink at rest. Its sentence is read aloud on the way too, so it's familiar at the end.
  const rested = useMemo(() => (isProfile ? keptProof(rec) : null), [rec, isProfile]);
  const tl = useMemo(
    () => (searchPace && !live && rec.kind === "search" ? searchPace(rec) : pace(rec, { live, compact, read: rested ? [rested.quote.id] : [] })),
    [rec, live, compact, rested, searchPace],
  );
  const script = useMemo(() => buildScript(rec), [rec]);
  const spoken = useMemo(() => new Set(tl.beats.filter((b) => b.spoken).map((b) => b.index)), [tl]);

  // Under reduced motion the band holds still on the finished picture until someone presses Play, and never loops.
  const still = compact && reduce;
  const [started, setStarted] = useState(false);
  const looping = loop && !reduce;
  const loopPause = compact && isProfile ? BAND_LOOP_PAUSE : LOOP_PAUSE;

  const [t, setT] = useState(0);
  const tRef = useRef(0);
  const [playing, setPlaying] = useState(autoplay);
  const [speed, setSpeed] = useState(1);
  const [inView, setInView] = useState(!compact);
  const [focus, setFocus] = useState<NodeFocus>(null);
  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);

  // The clock. It reads its settings from a ref so a recording that grows while it plays doesn't restart it.
  const cfg = useRef({ total: tl.total, live, loop: looping, speed, pause: loopPause });
  useEffect(() => {
    cfg.current = { total: tl.total, live, loop: looping, speed, pause: loopPause };
  });
  const isPlaying = playing && (!still || started);
  const running = isPlaying && inView;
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
          if (next >= c.total + c.pause) next = 0;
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
  // A phone's profile picture is as tall as what it holds.
  const drawn: Stage = layout.profile?.stage ?? stage;

  const shown = still && !started ? tl.total : Math.min(t, tl.total);
  const cur = beatAt(tl, shown);
  const frame: Frame = { t: shown, cur, beats: tl.beats, calm: reduce };
  const lines = linesUpTo(rec, cur, hideNames);
  const head = headline(rec, hideNames);
  const atEnd = !live && shown >= tl.total;

  // At rest: the run's last step, a finished end, has started. The kept path comes in over the first part of it.
  const last = rec.steps.length - 1;
  const endStep = rec.steps[last];
  const resting = cur === last && endStep?.kind === "end" && endStep.ok;
  const restP = resting ? (reduce ? 1 : part(prog(frame, last), compact ? 0.16 : 0.3)) : 0;
  const hovered = useMemo(() => (focus && isProfile ? keptProof(rec, focus) : null), [rec, focus, isProfile]);
  const proof = hovered ?? (restP > 0 ? rested : null);
  const proofP = hovered ? 1 : restP;
  // A phone tells the finished profile as a short list in place of the picture.
  const ending = isProfile && drawn.tall && rested ? restP : 0;

  const seek = (v: number) => {
    const next = Math.max(0, Math.min(tl.total, v));
    tRef.current = next;
    setT(next);
  };
  const toggle = () => {
    if (still && !started) {
      setStarted(true);
      seek(0);
      setPlaying(true);
      return;
    }
    if (!isPlaying && atEnd) seek(0);
    setPlaying(!isPlaying);
  };

  const k = size ? (compact ? size.w / drawn.w : Math.min(size.w / drawn.w, size.h / drawn.h)) : 0;
  const scaled =
    k > 0 && size ? (
      <div className="absolute left-0 top-0 origin-top-left" style={{ width: drawn.w, height: drawn.h, transform: `translate(${(size.w - drawn.w * k) / 2}px, ${compact ? 0 : (size.h - drawn.h * k) / 2}px) scale(${k})` }}>
        {custom && SearchView ? <SearchView rec={rec} frame={frame} script={script} hideNames={hideNames} stage={{ w: stage.w, h: stage.h }} /> : null}
        {layout.search ? <SearchWeb rec={rec} frame={frame} layout={layout.search} script={script} hideNames={hideNames} rest={restP} /> : null}
        {layout.profile ? <ProfileWeb rec={rec} frame={frame} layout={layout.profile} script={script} hideNames={hideNames} spoken={spoken} proof={proof} proofP={proofP} onFocusNode={compact ? undefined : setFocus} /> : null}
      </div>
    ) : null;
  const endingList = isProfile && drawn.tall && rested ? <ProfileEnding rec={rec} proof={rested} terms={script.terms} hideNames={hideNames} /> : null;

  const picture = compact ? (
    // The picture and the phone's ending share one cell, so the band is as tall as the taller of the two and never jumps.
    <div className="grid w-full grid-cols-[minmax(0,1fr)]">
      <div ref={box} className="relative w-full self-center transition-opacity duration-500 [grid-area:1/1]" style={{ aspectRatio: `${drawn.w} / ${drawn.h}`, opacity: 1 - ending, visibility: ending >= 1 ? "hidden" : undefined }}>
        {scaled}
      </div>
      {endingList ? (
        <div className="self-start transition-opacity duration-500 [grid-area:1/1]" style={{ opacity: ending, visibility: ending > 0 ? undefined : "hidden" }}>
          {endingList}
        </div>
      ) : null}
    </div>
  ) : (
    <div ref={box} className="relative min-w-0 flex-1">
      <div className="absolute inset-0" style={{ opacity: 1 - ending, visibility: ending >= 1 ? "hidden" : undefined }}>
        {scaled}
      </div>
      {endingList && ending > 0 ? (
        <div className="absolute inset-0 overflow-y-auto" style={{ opacity: ending }}>
          {endingList}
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
    } else if (e.key === "ArrowRight" && !live) seek(shown + 5000);
    else if (e.key === "ArrowLeft" && !live) seek(shown - 5000);
  };
  // Under reduced motion nothing in the player moves, not even the small fades between steps.
  const calm = reduce ? "[&_*]:!transition-none" : undefined;

  if (compact) {
    const now = lines[lines.length - 1];
    // A sample student is made up, so the corner says so instead of giving them a name. A real student keeps theirs.
    const corner = rec.kind !== "search" && rec.student?.isSample ? "A sample student" : head.title;
    return (
      <div ref={root} role="region" aria-label={label} tabIndex={0} onKeyDown={keys} className={cx("w-full outline-none", calm)}>
        {picture}
        <div className="mt-3 flex items-center gap-3">
          <PlayButton playing={running || (isPlaying && !inView)} onClick={toggle} small />
          <p className="min-w-0 flex-1 truncate text-small text-ink-2" aria-live="off">
            {still && !started ? "Press play to watch it build" : now ? <Masked text={now.text} terms={script.terms} hide={hideNames} /> : ""}
          </p>
          <p className="hidden shrink-0 text-label text-ink-3 sm:block">
            <Masked text={corner} terms={script.terms} hide={hideNames} />
          </p>
        </div>
        <div className="mt-2.5 h-px w-full bg-hairline">
          <div className="h-px bg-ink-3" style={{ width: `${tl.total && !(still && !started) ? (shown / tl.total) * 100 : 0}%` }} />
        </div>
      </div>
    );
  }

  return (
    <div ref={root} role="region" aria-label={label} tabIndex={0} onKeyDown={keys} className={cx("flex h-full min-h-0 w-full flex-col outline-none", calm)}>
      <div className={cx("flex min-h-0 flex-1", narrow ? "flex-col gap-4" : "gap-7")}>
        <aside className={cx("flex min-h-0 shrink-0 flex-col", narrow ? "w-full" : "w-[264px]")}>
          <p className="text-label text-ink-3">{head.sub}</p>
          <p className="mt-1 font-serif text-[28px] leading-[1.15] tracking-[-0.01em] text-ink">
            <Masked text={head.title} terms={script.terms} hide={hideNames} />
          </p>
          {!narrow ? <Steps lines={lines} terms={script.terms} hideNames={hideNames} live={live && rec.status === "running"} /> : null}
          <Counts rec={rec} cur={reduce ? last : cur} className={narrow ? "mt-3" : "mt-4"} />
        </aside>
        {picture}
      </div>
      <div className="mt-4 flex items-center gap-3 border-t border-hairline pt-3.5">
        <PlayButton playing={isPlaying} onClick={toggle} />
        <span className="w-[84px] shrink-0 text-label tabular-nums text-ink-3" aria-hidden>
          {clock(shown)} / {clock(tl.total)}
        </span>
        <input
          type="range"
          min={0}
          max={Math.max(1, tl.total)}
          step={50}
          value={shown}
          onChange={(e) => seek(Number(e.target.value))}
          aria-label="Move through the run"
          aria-valuetext={`${seconds(shown)} of ${Math.round(tl.total / 1000)}`}
          className="h-1 min-w-0 flex-1 cursor-pointer accent-ink"
        />
        {live && rec.status === "running" ? (
          <span className="inline-flex shrink-0 items-center gap-2 rounded-full bg-ember-soft px-3 py-1 text-label font-medium text-ember-ink">
            <span className="pulse-dot size-1.5 rounded-full bg-ember" />
            Live
          </span>
        ) : (
          <div role="group" aria-label="Playback speed" className="inline-flex h-8 shrink-0 rounded-full bg-sunken p-0.5">
            {SPEEDS.map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={speed === v}
                onClick={() => setSpeed(v)}
                className={cx("rounded-full px-3 text-small font-medium tabular-nums transition-colors", speed === v ? "bg-raised text-ink shadow-lift" : "text-ink-3 hover:text-ink-2")}
              >
                {v}x
              </button>
            ))}
          </div>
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

/** "22 seconds", "1 second". */
function seconds(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${s} ${s === 1 ? "second" : "seconds"}`;
}

/** The running counts, small and quiet at the foot of the column. */
function Counts({ rec, cur, className }: { rec: Recording; cur: number; className?: string }) {
  const upto = rec.steps.slice(0, cur + 1);
  let items: Array<[string, string]>;
  if (rec.kind === "search") {
    const filter = upto.findLast((s) => s.kind === "filter");
    const shortlist = upto.findLast((s) => s.kind === "shortlist");
    const judged = upto.filter((s) => s.kind === "judged").length;
    items = [
      [String(rec.pool), rec.pool === 1 ? "person" : "people"],
      [filter?.kind === "filter" ? String(filter.eligible) : "-", "considered"],
      [String(judged), "judged"],
      [shortlist?.kind === "shortlist" ? String(shortlist.aliases.length) : "-", "shortlisted"],
    ];
  } else {
    const nodes = upto.flatMap((s) => (s.kind === "node" ? [s.node] : []));
    // A source Patron couldn't read doesn't count as read.
    const read = upto.filter((s) => s.kind === "source.done" && !s.failed).length;
    const quotes = upto.filter((s) => s.kind === "quote").length;
    const works = nodes.filter(isWorkNode).length;
    const shows = nodes.filter((n) => !isWorkNode(n)).length;
    items = [
      [`${read} of ${rec.sources.length}`, "sources read"],
      [String(quotes), quotes === 1 ? "quote" : "quotes"],
      [String(works), works === 1 ? "piece of work" : "pieces of work"],
      [String(shows), shows === 1 ? "thing it shows" : "things it shows"],
    ];
  }
  return (
    <dl className={cx("grid shrink-0 grid-cols-2 gap-x-4 gap-y-1.5 border-t border-hairline pt-3", className)}>
      {items.map(([v, k]) => (
        <div key={k} className="flex items-baseline gap-1.5 text-label">
          <dd className="font-medium tabular-nums text-ink-2">{v}</dd>
          <dt className="text-ink-3">{k}</dt>
        </div>
      ))}
    </dl>
  );
}

/** What Patron is doing now, right under the title, and a few finished steps below it, newest first and fading. */
function Steps({ lines, terms, hideNames, live }: { lines: Line[]; terms: string[]; hideNames: boolean; live: boolean }) {
  const now = lines[lines.length - 1];
  const done = lines.slice(0, -1).reverse().slice(0, 5);
  return (
    <div className="mt-5 flex min-h-0 flex-1 flex-col overflow-hidden border-t border-hairline pt-3.5">
      {now ? (
        <div className="flex gap-2.5">
          <span className={cx("mt-[8px] size-1.5 shrink-0 rounded-full", now.state === "now" || live ? "pulse-dot bg-ember" : now.tone === "good" ? "bg-moss" : now.tone === "warn" ? "bg-ember-ink" : "bg-ink-4")} />
          <div className="min-w-0">
            <p className="text-body leading-snug text-ink">
              <Masked text={now.text} terms={terms} hide={hideNames} />
            </p>
            {now.sub ? (
              <p className="mt-0.5 line-clamp-2 text-small text-ink-3">
                <Masked text={now.sub} terms={terms} hide={hideNames} />
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
      {done.length ? (
        <ol className="mt-4 flex min-h-0 flex-col gap-2 overflow-hidden" aria-label="What Patron has done so far">
          {done.map((l, i) => (
            <li key={l.at} className="flex gap-2.5" style={{ opacity: Math.max(0.3, 0.85 - i * 0.13) }}>
              <span className={cx("mt-[6px] size-1 shrink-0 rounded-full", l.tone === "good" ? "bg-moss" : l.tone === "warn" ? "bg-ember-ink" : "bg-ink-4")} />
              <p className={cx("min-w-0 text-small leading-snug", l.tone === "quiet" ? "text-ink-3" : "text-ink-2")}>
                <Masked text={l.text} terms={terms} hide={hideNames} />
              </p>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}
