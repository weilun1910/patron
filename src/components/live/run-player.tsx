"use client";

/**
 * RunPlayer plays a recording (src/core/recording.ts): a profile build, a re-check or a search, with the real quotes,
 * work, requirements and evidence in it. It takes a recording and a few options and nothing else, so the same
 * component plays a run on the admin page and a saved recording on the homepage, with no database.
 *
 * Two shapes:
 * - the room (default): the picture, with what Patron is doing now beside it, a few finished steps and quiet counts,
 *   and play, pause, speed and a scrub bar underneath. Fills its container, so it can go full screen.
 * - compact: a band that fills its container's width and has only play and pause. With `autoplay` it starts by itself
 *   once about half of it is on screen, plays once and rests on the finished picture with a small "Watch again". It
 *   pauses when it scrolls away or the browser tab is hidden, and carries on when it is back. Until it starts it holds
 *   its opening frame, like a video's first frame. Without `autoplay` it opens at rest on the finished picture, with
 *   a button to watch it build. It loops only when `loop` is set. On a phone a profile ends on a short list instead of
 *   the picture, and the band is as tall as what it shows.
 *
 * A replay is paced to last 40 to 60 seconds whatever the real run took, and the band's profile about 22. A
 * recording of a run still going plays at its natural pace and waits at the newest step for more. A finished profile
 * comes to rest on one complete path in ink, with the sentence behind it.
 *
 * With reduced motion nothing eases: the picture cuts from one step to the next, in time with the clock and the
 * caption, and the band never starts on its own: it waits at rest on the finished picture, with its button.
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { beatAt, isWorkNode, pace, personName, type Recording, type Timeline } from "@/core/recording";
import { Button, cx } from "../ui";
import { IconPause, IconPlay } from "../icons";
import { type Frame, Masked, part, prog } from "./frame";
import { bandOnScreen } from "./on-screen";
import { useReduce } from "./use-reduce";
import { BAND, PHONE, ROOM, keptProof, layoutProfile, layoutSearch, type ProfileLayout, type SearchLayout, type Stage } from "./layout";
import { ProfileEnding, ProfileWeb, type NodeFocus } from "./profile-web";
import { SearchWeb } from "./search-web";
import { buildScript, headline, linesUpTo, type Line, type Script } from "./script";

/**
 * What a search view receives. `SearchWeb` is the admin picture; a page can pass another view through `searchView`.
 * It lays itself out on a stage of `stage` units, scaled to fit the same way, or with no stage it flows like any
 * other text in the `width` it is given. `rest` is true when the replay sits finished and a visitor can explore it.
 */
export interface SearchViewProps {
  rec: Recording;
  frame: Frame;
  script: Script;
  hideNames: boolean;
  stage: { w: number; h: number } | null;
  width: number;
  rest: boolean;
}

export interface RunPlayerProps {
  recording: Recording;
  /** A guided replay goes straight to the next screen instead of offering another play. */
  onFinish?: () => void;
  /** Students show as "Student A" or "Candidate A". On by default. Startups always keep their names. */
  hideNames?: boolean;
  /** Start playing on its own: at once in the room, once about half of it is on screen in the band. */
  autoplay?: boolean;
  /** The band was asked for (its tab was picked), so it starts as soon as a little of it shows, not at half. */
  eager?: boolean;
  /** Start again after a pause on the finished picture. */
  loop?: boolean;
  /** The band: full width, play and pause only. */
  compact?: boolean;
  /** Draws a search with this view in place of SearchWeb, on the stage `searchStage` gives for the player's width. No stage: the view flows. */
  searchView?: React.ComponentType<SearchViewProps>;
  searchStage?: (width: number) => Stage | null;
  /** The band at rest: what its button says before the first play, and one line beside it. */
  watchLabel?: string;
  restLine?: string;
  /** The timeline a custom search view was drawn for. Without it a search keeps the room's pace. Never used for a live run. */
  searchPace?: (rec: Recording) => Timeline;
}

/** How long a loop holds the finished picture before it starts again. The band's end beat already holds it. */
const LOOP_PAUSE = 3200;
const BAND_LOOP_PAUSE = 2500;
const SPEEDS = [0.5, 1, 2];

/** How far into its first step a band waits before it starts: far enough that its opening frame has something in it. */
const POSTER_SHARE = 0.3;
const POSTER_MAX = 900;

const watchDocument = (onChange: () => void) => {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
};
/** False while the browser tab is hidden, so a replay nobody can see doesn't run. */
const useDocumentVisible = () => useSyncExternalStore(watchDocument, () => document.visibilityState === "visible", () => true);

/** Under this width the band tells its story as a column. Above it the wide pictures keep their type readable. */
const BAND_NARROW = 760;
/** The most a band's stage is scaled up: a phone's on a tablet, the wide one on a very wide page. */
const BAND_MAX_SCALE = 1.2;

export function RunPlayer({ recording: rec, onFinish, hideNames = true, autoplay = true, eager = false, loop = false, compact = false, searchView: SearchView, searchStage, searchPace, watchLabel = "Watch it build", restLine }: RunPlayerProps) {
  const reduce = useReduce();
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

  // The band waits at rest on the finished picture until someone presses play, unless it was asked to start on its
  // own. Under reduced motion it always waits, and never loops.
  const [started, setStarted] = useState(false);
  const waiting = compact && !started && (!autoplay || reduce);
  const looping = loop && !reduce;
  const loopPause = compact && isProfile ? BAND_LOOP_PAUSE : LOOP_PAUSE;

  // A band that starts by itself waits a little way into its first step, so what scrolls into view is a composed
  // opening frame, and playing carries on from there with no cut.
  const poster = compact && autoplay && !live ? Math.min(POSTER_MAX, (tl.beats[0]?.dur ?? 0) * POSTER_SHARE) : 0;
  const [t, setT] = useState(poster);
  const tRef = useRef(poster);
  const [playing, setPlaying] = useState(autoplay);
  const onScreen = useDocumentVisible();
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
  const isPlaying = playing && !waiting;
  const running = isPlaying && inView && onScreen;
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

  // The band starts once enough of it is on screen and pauses when it has all but left.
  useEffect(() => {
    if (!compact) return;
    const el = root.current;
    if (!el) return;
    // A jump to an anchor around this band (a "watch a run" link, or a page opened on that anchor) asks for it too.
    let asked = eager;
    const around = (hash: string) => {
      if (hash.length < 2) return false;
      let target: HTMLElement | null = null;
      try {
        target = document.getElementById(decodeURIComponent(hash.slice(1)));
      } catch {
        return false;
      }
      return !!target && target.contains(el);
    };
    const onHash = () => {
      if (around(window.location.hash)) asked = true;
    };
    const onClick = (e: MouseEvent) => {
      const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href*='#']") : null;
      if (a && a.origin === window.location.origin && a.pathname === window.location.pathname && around(a.hash)) asked = true;
    };
    onHash();
    const io = new IntersectionObserver(
      ([e]) => {
        const win = e.rootBounds?.height ?? window.innerHeight;
        const shows = e.isIntersecting ? e.intersectionRect.height : 0;
        const share = e.isIntersecting ? e.intersectionRatio : 0;
        const next = bandOnScreen({ share, shows, window: win }, asked);
        if (next === null) return;
        if (next) asked = false;
        setInView(next);
      },
      { threshold: Array.from({ length: 21 }, (_, i) => i / 20) },
    );
    io.observe(el);
    window.addEventListener("hashchange", onHash);
    document.addEventListener("click", onClick);
    return () => {
      io.disconnect();
      window.removeEventListener("hashchange", onHash);
      document.removeEventListener("click", onClick);
    };
  }, [compact, eager]);

  // The stage scales to fit its box.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const r = e.contentRect;
      // A band is as tall as what it holds, so only its width matters. A box with no width is hidden: keep the last size.
      const h = compact ? 0 : r.height;
      if (r.width <= 0) return;
      setSize((prev) => (prev && Math.abs(prev.w - r.width) < 0.5 && Math.abs(prev.h - h) < 0.5 ? prev : { w: r.width, h }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [compact]);

  const width = size?.w ?? 0;
  const narrow = (size?.w ?? 1000) < (compact ? BAND_NARROW : 560);
  const custom = rec.kind === "search" && !!SearchView && !!searchStage;
  const customStage = custom && width > 0 ? (searchStage?.(width) ?? null) : null;
  // A custom view with no stage at this width flows like text, at the size the page sets.
  const flow = custom && width > 0 && !customStage;
  const stage: Stage = customStage ?? (narrow ? PHONE : compact ? BAND : ROOM);
  const layout = useMemo<{ search?: SearchLayout; profile?: ProfileLayout }>(() => (custom ? {} : rec.kind === "search" ? { search: layoutSearch(rec, stage) } : { profile: layoutProfile(rec, stage) }), [rec, stage, custom]);
  // A phone's profile picture is as tall as what it holds.
  const drawn: Stage = layout.profile?.stage ?? stage;

  const shown = waiting ? tl.total : Math.min(t, tl.total);
  const cur = beatAt(tl, shown);
  const frame: Frame = { t: shown, cur, beats: tl.beats, snap: reduce };
  const lines = linesUpTo(rec, cur, hideNames);
  const head = headline(rec, hideNames);
  const atEnd = !live && shown >= tl.total;
  // At rest: finished and not playing. The picture is whole, and a view can let a visitor explore it.
  const idle = atEnd && !isPlaying;
  useEffect(() => {
    if (atEnd && !waiting) onFinish?.();
  }, [atEnd, waiting, onFinish]);

  // At rest: the run's last step, a finished end, has started. The kept path comes in over the first part of it.
  const last = rec.steps.length - 1;
  const endStep = rec.steps[last];
  const resting = cur === last && endStep?.kind === "end" && endStep.ok;
  const restP = resting ? (idle ? 1 : part(prog(frame, last), compact ? 0.16 : 0.3)) : 0;
  const hovered = useMemo(() => (focus && isProfile ? keptProof(rec, focus) : null), [rec, focus, isProfile]);
  const proof = hovered ?? (restP > 0 ? rested : null);
  const proofP = hovered ? 1 : restP;
  // A phone tells the finished profile as a short list in place of the picture.
  const ending = isProfile && drawn.tall && rested ? restP : 0;

  const seek = (v: number) => {
    const next = Math.max(0, Math.min(tl.total, v));
    tRef.current = next;
    setT(next);
    setStarted(true);
  };
  const toggle = () => {
    // Whoever presses play can see the player, whatever the observer last said.
    if (!isPlaying) setInView(true);
    if (waiting) {
      seek(0);
      setPlaying(true);
      return;
    }
    if (!isPlaying && atEnd) seek(0);
    setPlaying(!isPlaying);
  };

  const k = size ? (compact ? Math.min(size.w / drawn.w, BAND_MAX_SCALE) : Math.min(size.w / drawn.w, size.h / drawn.h)) : 0;
  const searchView = custom && SearchView ? <SearchView rec={rec} frame={frame} script={script} hideNames={hideNames} stage={customStage ? { w: customStage.w, h: customStage.h } : null} width={width} rest={idle} /> : null;
  const scaled =
    k > 0 && size && !flow ? (
      <div className="absolute left-0 top-0 origin-top-left" style={{ width: drawn.w, height: drawn.h, transform: `translate(${(size.w - drawn.w * k) / 2}px, ${compact ? 0 : (size.h - drawn.h * k) / 2}px) scale(${k})` }}>
        {searchView}
        {layout.search ? <SearchWeb rec={rec} frame={frame} layout={layout.search} script={script} hideNames={hideNames} rest={restP} /> : null}
        {layout.profile ? <ProfileWeb rec={rec} frame={frame} layout={layout.profile} script={script} hideNames={hideNames} spoken={spoken} proof={proof} proofP={proofP} onFocusNode={compact ? undefined : setFocus} /> : null}
      </div>
    ) : null;
  const endingList = isProfile && drawn.tall && rested ? <ProfileEnding rec={rec} proof={rested} terms={script.terms} hideNames={hideNames} /> : null;

  const picture = compact ? (
    // The picture and the phone's ending share one cell, so the band is as tall as the taller of the two and never jumps.
    <div ref={box} className="grid w-full grid-cols-[minmax(0,1fr)]">
      {flow ? (
        <div className="[grid-area:1/1]">{searchView}</div>
      ) : (
        <div className="relative w-full self-center transition-opacity duration-500 [grid-area:1/1]" style={{ height: k > 0 ? drawn.h * k : undefined, aspectRatio: k > 0 ? undefined : `${drawn.w} / ${drawn.h}`, opacity: 1 - ending, visibility: ending >= 1 ? "hidden" : undefined }}>
          {scaled}
        </div>
      )}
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

  const label = `${rec.kind === "search" ? `A search for ${rec.role?.title ?? "a role"}` : `${personName(rec.student, hideNames)}’s ${rec.kind === "recheck" ? "re-check" : "profile build"}`}${live ? ", live" : ", replay"}`;
  const keys = (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === " ") {
      e.preventDefault();
      toggle();
    } else if (e.key === "ArrowRight" && !live) seek(shown + 5000);
    else if (e.key === "ArrowLeft" && !live) seek(shown - 5000);
  };
  // Under reduced motion nothing in the player eases, not even the small fades between steps.
  const calm = reduce ? "[&_*]:!transition-none" : undefined;

  if (compact) {
    const now = lines[lines.length - 1];
    // A sample student is made up, so the corner says so instead of giving them a name. A real student keeps theirs.
    const corner = rec.kind !== "search" && rec.student?.isSample ? "A sample student" : head.title;
    return (
      <div ref={root} role="region" aria-label={label} tabIndex={0} onKeyDown={keys} className={cx("w-full outline-none", onFinish && "flex flex-col", calm)}>
        {picture}
        {/*
          On a phone the words sit over the control and always have two lines of room, so the band is the same height
          playing and at rest. Wider, they share one row.
        */}
        <div className={cx("flex flex-wrap items-center gap-x-3 gap-y-2", onFinish ? "order-first mb-3" : "mt-4")}>
          <span className="flex h-9 shrink-0 items-center">
            {onFinish ? (
              <Button className="max-sm:min-h-11" onClick={toggle}>{isPlaying ? "Pause" : "Resume"}</Button>
            ) : idle ? (
              <button type="button" onClick={toggle} className="inline-flex h-9 shrink-0 items-center gap-2 rounded-full bg-ink pl-3 pr-4 text-small font-medium text-on-ink transition-opacity hover:opacity-85">
                <IconPlay className="size-3.5 translate-x-px" strokeWidth={1.4} />
                {waiting ? watchLabel : "Watch again"}
              </button>
            ) : (
              <PlayButton playing={isPlaying} onClick={toggle} small />
            )}
          </span>
          <p className={cx("min-w-0 flex-1 text-small text-ink-2", onFinish ? "truncate" : "max-sm:order-first max-sm:line-clamp-2 max-sm:min-h-10 max-sm:basis-full", !idle && "sm:truncate")} aria-live="off">
            {idle ? (restLine ?? "") : now ? <Masked text={now.text} terms={script.terms} hide={hideNames} /> : ""}
          </p>
          <p className="hidden shrink-0 text-label text-ink-2 sm:block">
            <Masked text={corner} terms={script.terms} hide={hideNames} />
          </p>
        </div>
        <div className="mt-2.5 h-px w-full bg-hairline">
          <div className="h-px bg-ink-3" style={{ width: `${tl.total && !idle ? ((reduce ? (tl.beats[cur]?.start ?? shown) : shown) / tl.total) * 100 : 0}%` }} />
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
          <Counts rec={rec} cur={cur} className={narrow ? "mt-3" : "mt-4"} />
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
          className="h-1 min-w-0 flex-1 cursor-pointer accent-ember"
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
    <button type="button" onClick={onClick} aria-label={playing ? "Pause" : "Play"} className={cx("grid shrink-0 place-items-center rounded-full bg-ink text-on-ink transition-opacity hover:opacity-85", small ? "size-8" : "size-9")}>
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
      [String(rec.pool), rec.pool === 1 ? "student" : "students"],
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
