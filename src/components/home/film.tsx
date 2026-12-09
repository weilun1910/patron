"use client";

/**
 * The film in the hero. It is cut from the shots listed in public/film/clips.json: a few seconds of one file, then
 * a few of another, round and round. There is one video per file, stacked, and only the one whose shot is up is
 * shown and playing. While a shot plays, the next shot's video is wound to its start and framed, so the cut is a
 * matter of showing it. The look is one block in home.css (.hv2-film) and applies to whatever is in the list.
 *
 * Only the first file is fetched with the page. The others are fetched one at a time once the first is playing
 * and the page is idle, and a shot whose file hasn't arrived yet just waits while the one before it runs on.
 *
 * The film stops when it is off screen or the tab is hidden. With less motion asked for it doesn't start and
 * nothing but the still is fetched, until the visitor presses play. On a phone it is the first file alone, played
 * as one long take.
 */
import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useInView } from "motion/react";
import { cx } from "../ui";
import type { Film as FilmList, FilmShot } from "./film-manifest";
import { useCalm, useMediaQuery } from "./motion";

const LESS_MOTION = "(prefers-reduced-motion: reduce)";
/** How often the film checks whether a shot is over, in milliseconds. A cut lands within this of its mark. */
const TICK = 40;
/** A film of one file comes round to its start by letting the still show through for this long. */
const RETURN = 500;
const MIDDLE = [0.5, 0.5] as const;
const RISE = [{ opacity: 0 }, { opacity: 1 }];
const SINK = [{ opacity: 1 }, { opacity: 0 }];

type Picture = HTMLVideoElement | HTMLImageElement;
type Spot = readonly [number, number];

function useTabVisible(): boolean {
  const subscribe = useCallback((onChange: () => void) => {
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);
  return useSyncExternalStore(
    subscribe,
    () => document.visibilityState === "visible",
    () => true,
  );
}

/**
 * Places a picture in the panel so its focus point sits at `at` (across and down the panel, 0 to 1) as nearly as
 * the crop allows. The picture always covers the panel, so no edge of it ever shows. Zoom is counted from the whole
 * frame and not from the panel's crop: a panel much wider or taller than the footage has already pushed in by
 * cropping, and a shot is never taken closer than its zoom asks for.
 */
function aim(picture: Picture | null | undefined, at: Spot) {
  if (!picture) return;
  const fx = Number(picture.dataset.fx ?? 0.5);
  const fy = Number(picture.dataset.fy ?? 0.5);
  const asked = Number(picture.dataset.zoom ?? 1);
  let zoom = 1;
  const video = picture instanceof HTMLVideoElement;
  const width = video ? picture.videoWidth : picture.naturalWidth;
  const height = video ? picture.videoHeight : picture.naturalHeight;
  const box = { width: picture.clientWidth, height: picture.clientHeight };
  let x = fx * 100;
  let y = fy * 100;
  if (width && height && box.width && box.height) {
    const cover = Math.max(box.width / width, box.height / height);
    const whole = Math.min(box.width / width, box.height / height);
    const scale = Math.max(cover, whole * asked);
    zoom = scale / cover;
    const along = (focus: number, size: number, room: number, spot: number) => (size - room < 1 ? 50 : Math.min(100, Math.max(0, ((focus * size - spot * room) / (size - room)) * 100)));
    x = along(fx, width * scale, box.width, at[0]);
    y = along(fy, height * scale, box.height, at[1]);
    picture.dataset.aimed = "true";
  }
  picture.style.objectPosition = picture.style.transformOrigin = `${x.toFixed(2)}% ${y.toFixed(2)}%`;
  picture.style.transform = zoom > 1.001 ? `scale(${zoom.toFixed(4)})` : "";
}

/** Frames a picture for a shot. */
function frame(picture: Picture | null | undefined, shot: FilmShot | undefined, at: Spot) {
  if (!picture || !shot) return;
  picture.dataset.fx = String(shot.focus[0]);
  picture.dataset.fy = String(shot.focus[1]);
  picture.dataset.zoom = String(shot.zoom);
  aim(picture, at);
}

/** Starts fetching a video's file, once. The `#t=` start means the first frame it shows is the one the shot opens on. */
function fetchFile(video: HTMLVideoElement, how: "auto" | "metadata", start: number) {
  const asked = video.dataset.asked;
  if (asked === "auto" || asked === how) return;
  video.dataset.asked = how;
  video.preload = how;
  if (asked) return;
  video.src = `/film/${video.dataset.file}#t=${start}`;
  video.load();
}

const play = (video: HTMLVideoElement) => void video.play().catch(() => {});

function whenIdle(run: () => void): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(run, { timeout: 2000 });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(run, 400);
  return () => window.clearTimeout(id);
}

export function Film({
  film,
  className,
  graded = true,
  paused = false,
  at = MIDDLE,
  control = "bottom",
  children,
}: {
  film: FilmList;
  className?: string;
  /** Off shows the footage as it was shot, for comparing against the look. */
  graded?: boolean;
  /** Starts on the still, as if the visitor had pressed pause. */
  paused?: boolean;
  /** Where in the panel each shot's focus point sits, across and down, 0 to 1. */
  at?: Spot;
  /** Which right-hand corner the pause button sits in. */
  control?: "top" | "bottom";
  /** Anything laid over the picture, above the look. */
  children?: React.ReactNode;
}) {
  const calm = useCalm();
  const phone = useMediaQuery("(max-width: 639px)");
  const visible = useTabVisible();
  const root = useRef<HTMLDivElement>(null);
  const still = useRef<HTMLImageElement>(null);
  const videos = useRef(new Map<string, HTMLVideoElement>());
  const near = useInView(root, { margin: "120px 0px" });
  // The visitor's own choice wins. Until they make one, the film plays unless they asked for less motion.
  const [choice, setChoice] = useState<boolean | null>(paused ? false : null);
  const playing = choice ?? !calm;
  const running = playing && near && visible;
  const shots = useMemo(() => (phone ? film.shots.slice(0, 1).map((shot) => ({ ...shot, length: 3600 })) : film.shots), [film, phone]);
  const files = useMemo(() => [...new Set(shots.map((shot) => shot.file))], [shots]);
  // Which shot is up, which is lined up behind it, and the dissolve between them while one is under way.
  const turn = useRef<{ at: number; cued: number | null; fade: Animation | null; busy: boolean }>({ at: 0, cued: null, fade: null, busy: false });

  // Keeps every picture framed as the panel changes size and as each file reports its own.
  useEffect(() => {
    const panel = root.current;
    if (!panel) return;
    const pictures: Picture[] = [...videos.current.values()];
    if (still.current) pictures.push(still.current);
    frame(still.current, shots[0], at);
    const all = () => pictures.forEach((picture) => aim(picture, at));
    all();
    const watch = new ResizeObserver(all);
    watch.observe(panel);
    pictures.forEach((picture) => picture.addEventListener(picture instanceof HTMLVideoElement ? "loadedmetadata" : "load", all));
    return () => {
      watch.disconnect();
      pictures.forEach((picture) => picture.removeEventListener(picture instanceof HTMLVideoElement ? "loadedmetadata" : "load", all));
    };
  }, [at, shots, files]);

  useEffect(() => {
    const t = turn.current;
    const reel = videos.current;
    if (shots.length === 0) return;
    if (t.at >= shots.length) t.at = 0;
    const of = (shot: FilmShot) => reel.get(shot.file);
    const current = of(shots[t.at]);
    if (!current) return;

    // With no still to show, park the first shot on its opening frame so the panel isn't empty.
    if (!film.poster && !current.dataset.asked) {
      frame(current, shots[t.at], at);
      fetchFile(current, "metadata", shots[t.at].start);
      current.dataset.on = "true";
    }
    if (!running) return;
    // On the first pass after the page loads, useCalm hasn't yet read the visitor's setting. Ask it directly, so
    // a visitor who wants less motion never has a file start, or start loading, behind the still.
    if (choice === null && !calm && window.matchMedia(LESS_MOTION).matches) return;

    const ms = calm ? 0 : film.dissolve;
    let live = true;

    // The other files, one at a time and in the order the edit needs them.
    const fetchRest = () => {
      if (!live) return;
      const next = shots.find((shot) => !of(shot)?.dataset.asked);
      const video = next && of(next);
      if (!next || !video) return;
      fetchFile(video, "auto", next.start);
      const on = () => {
        video.removeEventListener("canplaythrough", on);
        video.removeEventListener("error", on);
        fetchRest();
      };
      video.addEventListener("canplaythrough", on);
      video.addEventListener("error", on);
    };
    let dropIdle = () => {};
    const afterFirst = () => {
      dropIdle = whenIdle(fetchRest);
    };

    const settle = (old: HTMLVideoElement, next: number) => {
      old.pause();
      old.dataset.on = "false";
      old.style.zIndex = "";
      t.at = next;
      t.cued = null;
      t.fade = null;
    };

    /** The next shot is in the file that is already up: wind it to the shot's start and frame it there. */
    const rewind = (video: HTMLVideoElement, shot: FilmShot, next: number) => {
      t.busy = true;
      const land = () => {
        frame(video, shot, at);
        t.fade?.cancel();
        t.fade = null;
        t.at = next;
        t.cued = null;
        t.busy = false;
        if (live) play(video);
      };
      const seek = () => {
        video.addEventListener("seeked", land, { once: true });
        video.currentTime = shot.start;
      };
      // Coming round to the opening shot, the still underneath is that shot's first frame: let it show through.
      if (ms > 0 && film.poster && next === 0 && shot.zoom === shots[0].zoom) {
        t.fade = video.animate(SINK, { duration: RETURN, easing: "ease-in-out", fill: "forwards" });
        t.fade.onfinish = seek;
      } else seek();
    };

    const tick = () => {
      if (t.fade || t.busy) return;
      const shot = shots[t.at];
      const video = of(shot);
      const nextAt = (t.at + 1) % shots.length;
      const next = shots[nextAt];
      const nextVideo = of(next);
      if (!video || !nextVideo) return;
      const now = video.currentTime;
      // Line the next shot up once this one is moving.
      if (nextVideo !== video && t.cued !== nextAt && !video.paused && now > shot.start + 0.3) {
        fetchFile(nextVideo, "auto", next.start);
        if (nextVideo.readyState >= 1) {
          frame(nextVideo, next, at);
          if (Math.abs(nextVideo.currentTime - next.start) > 0.04) nextVideo.currentTime = next.start;
          t.cued = nextAt;
        }
      }
      const end = Number.isFinite(video.duration) ? Math.min(shot.start + shot.length, video.duration - 0.06) : shot.start + shot.length;
      if (now < end - ms / 2000 && !video.ended) return;
      if (nextVideo === video) {
        rewind(video, next, nextAt);
        return;
      }
      // Not there yet: this shot runs on, or rests on its last frame, until the next one can play.
      if (t.cued !== nextAt || nextVideo.seeking || nextVideo.readyState < 3) return;
      video.style.zIndex = "1";
      nextVideo.style.zIndex = "2";
      nextVideo.dataset.on = "true";
      play(nextVideo);
      if (ms <= 0) {
        settle(video, nextAt);
        return;
      }
      // The dissolve is an animation so that it holds when the film is held.
      t.fade = nextVideo.animate(RISE, { duration: ms, easing: "linear" });
      t.fade.onfinish = () => settle(video, nextAt);
    };

    const up = () => {
      if (current.dataset.on === "true") return;
      current.dataset.on = "true";
      current.animate(RISE, { duration: calm ? 1 : 400, easing: "ease-out" });
    };
    if (t.fade?.playState === "paused") t.fade.play();
    if (t.fade) {
      // Held part way through a dissolve: both of its shots carry on.
      const next = of(shots[(t.at + 1) % shots.length]);
      if (next && next !== current) play(next);
    } else if (!t.busy) {
      frame(current, shots[t.at], at);
      fetchFile(current, "auto", shots[t.at].start);
      current.style.zIndex = "2";
      current.addEventListener("playing", up, { once: true });
    }
    if (current.paused) current.addEventListener("playing", afterFirst, { once: true });
    else afterFirst();
    play(current);
    const timer = setInterval(tick, TICK);

    return () => {
      live = false;
      clearInterval(timer);
      dropIdle();
      current.removeEventListener("playing", up);
      current.removeEventListener("playing", afterFirst);
      if (t.fade?.playState === "running") t.fade.pause();
      reel.forEach((video) => video.pause());
    };
  }, [film, shots, running, calm, choice, at]);

  if (film.shots.length === 0 && !film.poster) return null;

  return (
    <div ref={root} className={cx("hv2-film", className)} data-graded={graded} data-playing={running}>
      <div className="hv2-film-reel">
        {film.poster ? <Image ref={still} src={`/film/${film.poster}`} alt="" fill unoptimized loading="eager" className="hv2-film-shot hv2-film-still" /> : null}
        {files.map((file, i) => (
          <video
            key={file}
            ref={(video) => {
              if (video) videos.current.set(file, video);
              return () => void videos.current.delete(file);
            }}
            data-file={file}
            data-on="false"
            className="hv2-film-shot hv2-film-clip"
            muted
            playsInline
            preload={i === 0 ? "metadata" : "none"}
            tabIndex={-1}
            aria-hidden
          />
        ))}
      </div>
      <span aria-hidden className="hv2-film-lift" />
      <span aria-hidden className="hv2-film-veil" />
      <span aria-hidden className="hv2-film-grain" />
      {children ? <div className="relative z-[5] h-full">{children}</div> : null}
      {film.shots.length > 0 ? (
        <button
          type="button"
          onClick={() => setChoice(!playing)}
          aria-label={playing ? "Pause the film" : "Play the film"}
          title={playing ? "Pause the film" : "Play the film"}
          className={cx("hv2-film-control absolute right-3 z-[6] grid size-7 place-items-center rounded-full", control === "top" ? "top-3" : "bottom-3")}
        >
          {playing ? <PauseMark /> : <PlayMark />}
        </button>
      ) : null}
    </div>
  );
}

/* Two marks in the weight of Patron's icon set (24 grid, round ends). They live here because nothing else uses them. */
function PauseMark() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" className="size-3" aria-hidden>
      <path d="M9 6.5v11M15 6.5v11" />
    </svg>
  );
}

function PlayMark() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" className="size-3" aria-hidden>
      <path d="M9 6.8v10.4l8.4-5.2L9 6.8Z" />
    </svg>
  );
}
