"use client";

/**
 * Makes the home page's scroll settle on its sections, with some weight to it. Put <SectionSnap /> inside the page.
 *
 * What a visitor feels:
 * - Resting at the end of a band and pushing on, the page gives a little and pushes back. Let go and it springs
 *   back. Push on (or push a second time) and the seam lets go: the next band comes up as one move and stops with
 *   its top at the top of the window. The same happens going up from the start of a band.
 * - A scroll that is already moving when it reaches a seam is never taken over. When it stops between two bands it
 *   is sent on to the next one or back to the last one, whichever the visitor was closer to choosing.
 * - Inside a band nothing is taken over at all. A scroll that stops close to the start of a step settles on it.
 *
 * How: the rules are in snap-rules.ts. This file listens and moves the page.
 * - A wheel or trackpad gesture is ours only if it starts while the page rests on the edge of a seam. Then every
 *   event of that gesture is cancelled and the page is moved by a spring, so the momentum a trackpad keeps sending
 *   after the fingers lift cannot carry the page past where it lands. Any other gesture is the browser's.
 * - Everything else is decided after the scroll has stopped by itself, and only when a wheel or a scroll key
 *   started it. The scroll bar, find in page, a link to an anchor, a script and a finger on a screen never do.
 * - Whatever the visitor does next wins: a wheel the other way, a key, a press or a drag stops any move of ours.
 * - A gesture we have cancelled the start of may be ignored by the browser to its end, so once it is ours we scroll
 *   the rest of it ourselves, and we check that the browser has picked up again afterwards (see `doubt`).
 *
 * It is switched off for now (SNAP_ON below). Felix: "roll back the opinionated scrolling for now but keep the code
 * in case i want an instant switch back". Set SNAP_ON to true to bring it back for everyone; ?snap=1 in the address
 * turns it on for one visit and ?snap=0 turns it off. It never runs on a touch screen or for a visitor who asks for
 * less motion.
 */
import { useEffect } from "react";
import { type Layout, type Primed, readLayout, rubber, settle, type Spring, spring, step } from "./snap-rules";

/** With no wheel or scroll event for this long, a gesture is over. */
const IDLE = 120;
/** How much pushing a seam takes before it lets go, in px of wheel. Two notches of a mouse wheel is 200. */
const GIVE = 190;
/** Follows the fingers while a seam is being pushed, and stands in for the browser's own scroll after it. */
const FOLLOW = spring(1400, 1);
/** Carries the page across a seam. It lands about 10px past and comes back, which is the only bounce on the page. */
const TRAVEL = spring(170, 0.82);
/** Sends the page back to the edge it was pushed from. */
const BOUNCE = spring(260, 0.72);
/** Settles on a step or the end of a band. */
const PARK = spring(210, 0.92);
const KEYS = new Set(["ArrowDown", "ArrowUp", "PageDown", "PageUp", " ", "Spacebar", "Home", "End"]);

type Phase = "resist" | "travel" | "hold" | "follow" | "park" | null;

/** The one switch for the page's resist-and-spring scroll. False: the page scrolls like any other. */
const SNAP_ON = false;

export function SectionSnap() {
  useEffect(() => {
    const page = document.querySelector<HTMLElement>(".hv2-page");
    if (!page) return;
    const asked = new URLSearchParams(window.location.search).get("snap");
    if (asked === "0" || (!SNAP_ON && asked !== "1")) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (window.matchMedia("(hover: none) and (pointer: coarse)").matches) return;

    const root = document.documentElement;
    const bar = document.querySelector<HTMLElement>("body > header");

    // The spring that moves the page, and what it is doing.
    const at = { x: window.scrollY, v: 0 };
    let target = at.x;
    let active: Spring = PARK;
    let phase: Phase = null;
    let frame = 0;
    let last = 0;
    /** Where we last put the page. If it is somewhere else, someone else moved it. */
    let wrote = at.x;

    // The gesture, when it is ours.
    let owned = false;
    let layout: Layout | null = null;
    let seam = -1;
    let down = true;
    let edge = 0;
    let far = 0;
    let push = 0;
    let bouncing = false;
    let primed: Primed | null = null;
    let lastWheel = -1e9;
    /** The size of the last wheel event of the gesture, and of its largest. */
    let lastSize = 0;
    let peak = 0;
    let landed = 0;
    let followFrom = 0;

    // After a gesture of ours, until the browser is seen scrolling by itself again (see `doubt`).
    let suspect = false;
    let probe: { y: number; sum: number; at: number; frames: number } | null = null;
    let probing = 0;

    // An ordinary scroll, the browser's, and how it started.
    let idle = 0;
    let rest = window.scrollY;
    let burst: { from: number; at: number } | null = null;
    let armed: { how: "wheel" | "key"; at: number } | null = null;

    const measure = () => {
      const y = window.scrollY;
      const vh = window.innerHeight;
      const box = (el: Element) => {
        const r = el.getBoundingClientRect();
        return { top: r.top + y, bottom: r.bottom + y };
      };
      const grounds = [...page.querySelectorAll<HTMLElement>(":scope > .hv2-full, :scope > .hv2-band")].map(box);
      const steps = [...page.querySelectorAll<HTMLElement>("[data-step]")].map((el) => {
        const stage = el.querySelector<HTMLElement>(".hv2-read-stage");
        const style = stage ? getComputedStyle(stage) : null;
        return { top: box(el).top, pinnedAt: style?.position === "sticky" ? parseFloat(style.top) || 0 : undefined };
      });
      layout = readLayout(grounds, steps, vh, Math.max(0, root.scrollHeight - vh), bar?.getBoundingClientRect().height ?? 57);
      return layout;
    };
    const inside = (y: number) => Math.min(Math.max(y, 0), layout?.max ?? Math.max(0, root.scrollHeight - window.innerHeight));

    const write = (y: number) => {
      window.scrollTo({ top: y, behavior: "instant" });
      wrote = window.scrollY;
    };
    const halt = () => {
      cancelAnimationFrame(frame);
      frame = 0;
    };
    /** Stop moving the page and leave it where it is. The visitor, or the browser, has it from here. */
    const release = () => {
      halt();
      phase = null;
      if (owned) suspect = true;
      owned = false;
      bouncing = false;
      at.v = 0;
      at.x = rest = window.scrollY;
      burst = null;
    };
    const tick = (now: number) => {
      frame = 0;
      // The scroll bar, a key or find in page moved the page while we were moving it. They win.
      if (Math.abs(window.scrollY - wrote) > 3) return release();
      step(at, target, active, Math.min(now - last, 34) / 1000);
      last = now;
      const held = inside(at.x);
      if (held !== at.x) {
        at.x = held;
        at.v = 0;
      }
      const there = Math.abs(at.x - target) < 0.4 && Math.abs(at.v) < 6;
      if (there) {
        at.x = target;
        at.v = 0;
      }
      write(at.x);
      if (!there) {
        frame = requestAnimationFrame(tick);
        return;
      }
      // "resist" and "follow" stay as they are: they wait for the next wheel event, or for the gesture to end.
      if (phase === "travel" && owned) {
        phase = "hold";
        landed = now;
      } else if (phase === "travel" || phase === "park") {
        phase = null;
        bouncing = false;
        rest = at.x;
      }
    };
    const run = (how: Spring) => {
      active = how;
      if (frame) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };
    /** Start a move of ours from where the page is now. */
    const from = (y: number) => {
      at.x = wrote = y;
      at.v = 0;
    };
    const aim = (index: number, goingDown: boolean) => {
      const s = layout!.seams[index];
      seam = index;
      down = goingDown;
      edge = goingDown ? s.back : s.forward;
      far = goingDown ? s.forward : s.back;
    };
    /** The seam lets go: on to the other side, as one move. */
    const commit = () => {
      phase = "travel";
      primed = null;
      bouncing = false;
      target = far;
      run(TRAVEL);
    };
    /** The rest of this gesture scrolls the page the way the browser would, because we cancelled its events. */
    const follow = (to: number) => {
      phase = "follow";
      bouncing = false;
      followFrom = at.x;
      target = inside(to);
      run(FOLLOW);
    };
    /** A bounce is forgotten once the page rests anywhere but the edge it bounced back to. */
    const forget = () => {
      if (!primed || !layout) return;
      const s = layout.seams[primed.seam];
      if (!s || Math.abs(window.scrollY - (primed.down ? s.back : s.forward)) > 4) primed = null;
    };
    /** A scroll has stopped by itself at `to`. Send it on to where it should rest, if anywhere. */
    const park = (start: number, to: number, how: "wheel" | "key") => {
      const s = settle(measure(), start, to, how, primed);
      if (!s || s.seam === undefined) forget();
      if (!s) return;
      from(to);
      target = s.to;
      if (s.seam === undefined) {
        phase = "park";
        return run(PARK);
      }
      aim(s.seam, s.down ?? true);
      if (s.bounced) {
        primed = { seam, down };
        bouncing = true;
        phase = "park";
        return run(BOUNCE);
      }
      commit();
    };

    /** One event of a gesture that is ours. */
    const feed = (dy: number, now: number) => {
      const size = Math.abs(dy);
      const toward = dy > 0 === far > edge;
      if (phase === "resist") {
        push += down ? dy : -dy;
        if (push <= 0) follow(edge + (down ? push : -push));
        else if (push >= GIVE || (primed !== null && primed.seam === seam && primed.down === down && push >= 16)) commit();
        else {
          target = edge + (down ? 1 : -1) * rubber(push, (layout?.vh ?? window.innerHeight) * 0.28);
          run(FOLLOW);
        }
      } else if (phase === "travel") {
        // Pushing the same way changes nothing: it is already going there. Pushing back takes the page back.
        if (!toward && size >= 3) follow(at.x + dy);
      } else if (phase === "hold") {
        // It has landed. What still arrives is the momentum a trackpad keeps sending, and that only ever fades. A push
        // that grows, or a wheel that keeps turning notch after notch, is the visitor asking for more.
        const since = now - landed;
        const fading = toward && (since < 180 || size < 8 || (size <= lastSize + 1 && size < peak * 0.8));
        if (!fading) follow(at.x + dy);
      } else if (phase === "follow") {
        target = inside(target + dy);
        run(FOLLOW);
      }
      lastSize = size;
      peak = Math.max(peak, size);
    };

    /** True when the wheel is over something that scrolls by itself and still has room to. */
    const inScroller = (start: EventTarget | null, dy: number) => {
      for (let el = start instanceof Element ? start : null; el && el !== document.body && el !== root; el = el.parentElement) {
        if (el.scrollHeight <= el.clientHeight + 1) continue;
        const overflow = getComputedStyle(el).overflowY;
        if (overflow !== "auto" && overflow !== "scroll") continue;
        if (dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0) return true;
      }
      return false;
    };

    /**
     * A browser can go on ignoring a gesture whose start we cancelled after we have stopped cancelling it: fingers
     * that pause on a trackpad and then carry on are one gesture to the browser and two to us. So after a gesture of
     * ours, until the browser is seen scrolling by itself again, a wheel that moves nothing is scrolled by us.
     */
    const check = (now: number) => {
      probing = 0;
      if (!probe) return;
      if (owned || phase) {
        probe = null;
        return;
      }
      if (Math.abs(window.scrollY - probe.y) > 0.5) {
        probe = null;
        suspect = false;
        return;
      }
      probe.frames += 1;
      if (probe.frames < 4 || now - probe.at < 90) {
        probing = requestAnimationFrame(check);
        return;
      }
      const sum = probe.sum;
      probe = null;
      measure();
      owned = true;
      lastSize = peak = 0;
      from(window.scrollY);
      follow(at.x + sum);
      wait();
    };
    const doubt = (event: WheelEvent, dy: number, now: number) => {
      if (!suspect || event.defaultPrevented || inScroller(event.target, dy)) return;
      const y = window.scrollY;
      if (dy > 0 ? y >= Math.max(0, root.scrollHeight - window.innerHeight) - 1 : y <= 0) return;
      if (!probe) {
        probe = { y, sum: 0, at: now, frames: 0 };
        probing = requestAnimationFrame(check);
      }
      probe.sum += dy;
    };

    /** The gesture is over: no wheel and no scroll for a moment. */
    const done = () => {
      idle = 0;
      if (owned) {
        // Still catching up with the last push. The gesture ends when the page has arrived.
        if (phase === "follow" && frame) return wait();
        owned = false;
        suspect = true;
        armed = null;
        burst = null;
        if (phase === "resist") {
          // Let go before the seam gave. Back to the edge, and the next push the same way goes through.
          primed = { seam, down };
          bouncing = true;
          phase = "park";
          target = edge;
          run(BOUNCE);
        } else if (phase === "hold") {
          phase = null;
          rest = at.x;
        } else if (phase === "follow") {
          halt();
          phase = null;
          rest = window.scrollY;
          park(followFrom, rest, "wheel");
        }
        // "travel" is still on its way and finishes by itself.
        return;
      }
      if (phase) return;
      const to = window.scrollY;
      const start = burst?.from ?? rest;
      const how = armed !== null && burst !== null && armed.at >= burst.at - 250 ? armed.how : null;
      burst = null;
      armed = null;
      rest = to;
      if (how) park(start, to, how);
    };
    const wait = () => {
      window.clearTimeout(idle);
      idle = window.setTimeout(done, IDLE);
    };

    const onWheel = (event: WheelEvent) => {
      // Zoom, sideways scrolling, and a wheel something on the page has already taken, are not ours.
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const dy = event.deltaMode === 1 ? event.deltaY * 40 : event.deltaMode === 2 ? event.deltaY * window.innerHeight : event.deltaY;
      if (!dy || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      const now = performance.now();
      const fresh = now - lastWheel > IDLE;
      lastWheel = now;
      armed = { how: "wheel", at: now };
      wait();

      if (owned) {
        // The browser is scrolling this one itself, so the gesture is no longer ours.
        if (!event.cancelable) return release();
        event.preventDefault();
        return feed(dy, now);
      }
      if (phase === "travel") {
        // The page is on its way across a seam and a new gesture starts. The same way: it is already going.
        if (dy > 0 !== far > edge || !event.cancelable) {
          release();
          return doubt(event, dy, now);
        }
        event.preventDefault();
        owned = true;
        lastSize = peak = Math.abs(dy);
        return;
      }
      if (phase === "park") {
        // The page is springing back from a seam and is pushed the same way again: that is the second push.
        if (!bouncing || dy > 0 !== down || !event.cancelable) {
          release();
          return doubt(event, dy, now);
        }
        event.preventDefault();
        owned = true;
        phase = "resist";
        push = 0;
        lastSize = peak = 0;
        return feed(dy, now);
      }
      // At rest. A gesture is ours only from its first event, and only when the page rests on the edge of a seam.
      const y = window.scrollY;
      const ours = fresh && event.cancelable && !inScroller(event.target, dy);
      const index = ours ? measure().seams.findIndex((s) => (dy > 0 ? Math.abs(y - s.back) <= 3 : Math.abs(y - s.forward) <= 3)) : -1;
      if (index < 0) return doubt(event, dy, now);
      event.preventDefault();
      owned = true;
      phase = "resist";
      aim(index, dy > 0);
      from(y);
      push = 0;
      lastSize = peak = 0;
      burst = null;
      feed(dy, now);
    };
    const onScroll = () => {
      if (phase || owned) return;
      if (!burst) burst = { from: rest, at: performance.now() };
      wait();
    };
    const onKey = (event: KeyboardEvent) => {
      if (!KEYS.has(event.key) || event.defaultPrevented) return;
      const el = event.target;
      if (el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      // Space on a button presses it and scrolls nothing, so it is not the start of a scroll.
      if ((event.key === " " || event.key === "Spacebar") && el instanceof HTMLElement && el.closest("button, summary, [role='button']")) return;
      if (phase || owned) release();
      armed = { how: "key", at: performance.now() };
    };
    const onPress = () => {
      if (phase || owned) release();
    };
    const onResize = () => {
      layout = null;
      if (phase || owned) release();
    };

    page.dataset.snap = "on";
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPress, { passive: true });
    window.addEventListener("touchstart", onPress, { passive: true });
    window.addEventListener("resize", onResize);
    return () => {
      halt();
      cancelAnimationFrame(probing);
      window.clearTimeout(idle);
      delete page.dataset.snap;
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPress);
      window.removeEventListener("touchstart", onPress);
      window.removeEventListener("resize", onResize);
    };
  }, []);
  return null;
}
