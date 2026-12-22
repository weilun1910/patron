"use client";

/**
 * The hero film plays the manifest in order, with just the current and upcoming file attached. A phone holds on
 * the opening take. The still is also the whole film for visitors who ask for less data or motion.
 */
import Image from "next/image";
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { cx } from "../ui";
import { nextPlayableShot, type Film as FilmList, type FilmShot } from "./film-manifest";
import { useMediaQuery } from "./motion";

const STILL_ONLY = "(prefers-reduced-motion: reduce), (prefers-reduced-data: reduce)";
/** How often the film checks whether a shot is over, in milliseconds. A cut lands within this of its mark. */
const TICK = 40;
/** A film of one file comes round to its start by letting the still show through for this long. */
const RETURN = 500;
/** Stop waiting for a requested file if the network never reports an error. */
const LOAD_TIMEOUT = 12000;
const MIDDLE = [0.5, 0.5] as const;
const RISE = [{ opacity: 0 }, { opacity: 1 }];
const SINK = [{ opacity: 1 }, { opacity: 0 }];

type Picture = HTMLVideoElement | HTMLImageElement;
type Spot = readonly [number, number];

function connection() {
  return (navigator as Navigator & { connection?: EventTarget & { saveData?: boolean } }).connection;
}

function wantsStill() {
  return window.matchMedia(STILL_ONLY).matches || connection()?.saveData === true;
}

function watchPreference(change: () => void) {
  const media = window.matchMedia(STILL_ONLY);
  const network = connection();
  media.addEventListener("change", change);
  network?.addEventListener?.("change", change);
  return () => {
    media.removeEventListener("change", change);
    network?.removeEventListener?.("change", change);
  };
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

interface Take {
  index: number;
  video: HTMLVideoElement;
  events: AbortController;
  moving: boolean;
  request: number;
  wanted: boolean;
  deadline?: number;
}

/** Each edit owns its media listeners and animations. Hiding the tab holds this edit in place. */
function runFilm(panel: HTMLDivElement, shots: FilmShot[], film: FilmList, at: Spot) {
  const clips = panel.querySelectorAll<HTMLVideoElement>(".hv2-film-clip");
  const reel = new Map(Array.from(clips, (video) => [video.dataset.file!, video]));
  const failed = new Set<string>();
  let current: Take | null = null;
  let queued: Take | null = null;
  let fade: Animation | null = null;
  let entrance: Animation | null = null;
  let timer: number | undefined;
  let cutting = false;
  let near = false;
  let active = false;
  let closed = false;

  function clock() {
    const moving = active && (current?.moving || queued?.moving);
    panel.dataset.playing = String(Boolean(moving));
    if (active && current?.moving && !cutting) {
      timer ??= window.setInterval(checkCut, TICK);
    } else {
      window.clearInterval(timer);
      timer = undefined;
    }
  }

  function hold(take: Take) {
    // pause() can reject an earlier play() after this same shot has already resumed.
    take.request++;
    take.wanted = false;
    take.moving = false;
    window.clearTimeout(take.deadline);
    take.video.pause();
  }

  function drop(take: Take, keepFile = false) {
    take.events.abort();
    hold(take);
    if (take === current) {
      entrance?.cancel();
      entrance = null;
    }
    take.video.dataset.on = "false";
    take.video.style.zIndex = "";
    if (!keepFile) {
      take.video.removeAttribute("src");
      take.video.load();
    }
  }

  function cancelFade() {
    if (!fade) return;
    fade.onfinish = null;
    fade.cancel();
    fade = null;
  }

  function reset() {
    cancelFade();
    if (current) drop(current);
    if (queued) drop(queued);
    current = queued = null;
    cutting = false;
    clock();
  }

  function reject(take: Take) {
    if (take.events.signal.aborted) return;
    failed.add(shots[take.index].file);
    if (take === queued) {
      cancelFade();
      drop(take);
      queued = null;
      lineUp();
      clock();
    } else {
      reset();
      startAfter(take.index);
    }
  }

  function waitForPlayback(take: Take) {
    window.clearTimeout(take.deadline);
    take.deadline = window.setTimeout(() => reject(take), LOAD_TIMEOUT);
  }

  async function play(take: Take) {
    if (!active || take.wanted) return;
    take.wanted = true;
    const request = ++take.request;
    waitForPlayback(take);
    try {
      await take.video.play();
    } catch {
      if (take.request === request) reject(take);
    }
  }

  function dissolve(video: HTMLVideoElement, frames: Keyframe[], duration: number, finish: () => void) {
    const animation = video.animate(frames, { duration, easing: "linear", fill: "forwards" });
    fade = animation;
    animation.onfinish = () => {
      if (fade !== animation) return;
      cancelFade();
      finish();
    };
  }

  function playing(take: Take) {
    if (!active || !take.wanted || take.video.paused) return;
    window.clearTimeout(take.deadline);
    take.moving = true;
    if (take === queued && cutting && !fade) {
      const arrived = () => {
        if (current) drop(current);
        current = take;
        queued = null;
        cutting = false;
        lineUp();
        clock();
        checkCut();
      };
      take.video.style.zIndex = "2";
      take.video.dataset.on = "true";
      if (current) current.video.style.zIndex = "1";
      if (film.dissolve) dissolve(take.video, RISE, film.dissolve, arrived);
      else arrived();
    } else if (take === current && take.video.dataset.on !== "true") {
      take.video.style.zIndex = "2";
      take.video.dataset.on = "true";
      entrance?.cancel();
      entrance = take.video.animate(RISE, { duration: 400, easing: "ease-out" });
      lineUp();
    }
    // A held dissolve resumes once its incoming picture is moving again.
    if (fade?.playState === "paused" && (queued ?? current) === take) fade.play();
    if (entrance?.playState === "paused" && take === current) entrance.play();
    clock();
  }

  function prepare(index: number, reuse = false): Take {
    const shot = shots[index];
    const video = reel.get(shot.file)!;
    const take: Take = { index, video, events: new AbortController(), moving: false, wanted: false, request: 0 };
    const options = { signal: take.events.signal };
    frame(video, shot, at);
    video.addEventListener("loadedmetadata", () => {
      frame(video, shot, at);
      if (Math.abs(video.currentTime - shot.start) > 0.04) video.currentTime = shot.start;
    }, options);
    video.addEventListener("error", () => reject(take), options);
    video.addEventListener("playing", () => playing(take), options);
    const stalled = () => {
      if (!take.wanted || video.ended) return;
      take.moving = false;
      waitForPlayback(take);
      clock();
    };
    video.addEventListener("waiting", stalled, options);
    // Some browsers pause offscreen media before the intersection observer gets its turn.
    video.addEventListener("pause", () => {
      if (video.paused) stalled();
    }, options);
    video.addEventListener("ended", () => {
      take.moving = false;
      window.clearTimeout(take.deadline);
      clock();
      checkCut();
    }, options);
    if (reuse) {
      video.currentTime = shot.start;
    } else {
      // A media fragment cues this take while it is still underneath the outgoing picture.
      video.preload = "auto";
      video.src = `/film/${shot.file}#t=${shot.start}`;
      video.load();
    }
    return take;
  }

  function lineUp() {
    if (!current || !active || fade) return;
    const index = nextPlayableShot(shots, current.index, failed);
    if (index === null) return;
    if (shots[index].file === shots[current.index].file) {
      if (!cutting) return;
      const previous = current;
      const rewind = () => {
        drop(previous, true);
        current = prepare(index, true);
        cutting = false;
        play(current);
        clock();
      };
      // The still is the first frame of the take we are winding back to.
      if (film.dissolve && film.poster && index === 0) dissolve(previous.video, SINK, RETURN, rewind);
      else rewind();
      return;
    }
    queued ??= prepare(index);
    if (cutting) play(queued);
  }

  function checkCut() {
    if (!active || !current || cutting) return;
    const { video, index } = current;
    const shot = shots[index];
    const end = Math.min(shot.start + shot.length, Number.isFinite(video.duration) ? video.duration - 0.06 : Infinity);
    if (!video.ended && video.currentTime < end - film.dissolve / 2000) return;
    cutting = true;
    clock();
    lineUp();
  }

  function startAfter(index: number) {
    if (!active) return;
    const next = nextPlayableShot(shots, index, failed);
    if (next === null) return;
    current = prepare(next);
    play(current);
  }

  function visibility() {
    const run = !closed && near && document.visibilityState === "visible" && !wantsStill();
    if (active === run) return;
    active = run;
    if (!active) {
      if (current) hold(current);
      if (queued) hold(queued);
      if (fade?.playState === "running") fade.pause();
      if (entrance?.playState === "running") entrance.pause();
    } else if (!current) {
      startAfter(-1);
    } else {
      if (!current.video.ended) play(current);
      if (cutting && queued) play(queued);
      // A single take can finish just before the tab hides, part way through its return to the still.
      if (fade && !queued && current.video.ended) fade.play();
      if (!fade) {
        lineUp();
        checkCut();
      }
    }
    clock();
  }

  const observer = new IntersectionObserver(([entry]) => {
    near = entry.isIntersecting;
    visibility();
  }, { rootMargin: "120px 0px" });
  observer.observe(panel);
  document.addEventListener("visibilitychange", visibility);
  return () => {
    closed = true;
    active = false;
    observer.disconnect();
    document.removeEventListener("visibilitychange", visibility);
    reset();
  };
}

export function Film({
  film,
  className,
  graded = true,
  paused = false,
  at = MIDDLE,
  children,
}: {
  film: FilmList;
  className?: string;
  /** Off shows the footage as it was shot, for comparing against the look. */
  graded?: boolean;
  /** Holds the film on its opening still. */
  paused?: boolean;
  /** Where in the panel each shot's focus point sits, across and down, 0 to 1. */
  at?: Spot;
  /** Anything laid over the picture, above the look. */
  children?: React.ReactNode;
}) {
  const stillOnly = useSyncExternalStore(watchPreference, wantsStill, () => true);
  const phone = useMediaQuery("(max-width: 639px)");
  const root = useRef<HTMLDivElement>(null);
  const still = useRef<HTMLImageElement>(null);
  // A length past the end of the file plays the opening take right through before it comes round.
  const shots = useMemo(() => (phone ? film.shots.slice(0, 1).map((shot) => ({ ...shot, length: 3600 })) : film.shots), [film, phone]);
  const files = useMemo(() => [...new Set(shots.map((shot) => shot.file))], [shots]);
  const [fx, fy] = film.shots[0]?.focus ?? MIDDLE;
  const objectPosition = `${fx * 100}% ${fy * 100}%`;

  useEffect(() => {
    const panel = root.current;
    if (!panel) return;
    const poster = still.current;
    frame(poster, shots[0], at);
    const resize = () => {
      aim(poster, at);
      panel.querySelectorAll<HTMLVideoElement>("video[src]").forEach((video) => aim(video, at));
    };
    const watch = new ResizeObserver(resize);
    watch.observe(panel);
    poster?.addEventListener("load", resize);
    return () => {
      watch.disconnect();
      poster?.removeEventListener("load", resize);
    };
  }, [at, shots]);

  useEffect(() => {
    if (root.current && shots.length && !paused && !stillOnly && !wantsStill()) {
      return runFilm(root.current, shots, film, at);
    }
  }, [at, film, paused, shots, stillOnly]);

  if (film.shots.length === 0 && !film.poster) return null;

  return (
    <div ref={root} className={cx("hv2-film", className)} data-graded={graded} data-playing="false">
      <div className="hv2-film-reel">
        {film.poster ? (
          <Image
            ref={still}
            src={`/film/${film.poster}`}
            alt=""
            fill
            unoptimized
            loading="eager"
            className="hv2-film-shot hv2-film-still"
            data-aimed="true"
            style={{ objectPosition }}
          />
        ) : null}
        {files.map((file) => (
          <video
            key={file}
            data-file={file}
            data-on="false"
            className="hv2-film-shot hv2-film-clip"
            muted
            playsInline
            preload="none"
            tabIndex={-1}
            aria-hidden
          />
        ))}
      </div>
      <span aria-hidden className="hv2-film-lift" />
      <span aria-hidden className="hv2-film-veil" />
      <span aria-hidden className="hv2-film-grain" />
      {children ? <div className="relative z-[5] h-full">{children}</div> : null}
    </div>
  );
}
