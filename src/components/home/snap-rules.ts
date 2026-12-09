/**
 * The rules behind the home page's scroll (snap.tsx runs them). Nothing here touches the page, so the rules can be
 * tested with plain numbers.
 *
 * The page is a stack of bands. Between two bands there is a seam: the stretch of scroll where the next band's
 * top edge is inside the window. A seam has two places to rest, the end of the band above (`back`) and the start
 * of the band below (`forward`), and nowhere in between. Inside a band the scroll is free, with a few spots that
 * a scroll settles on when it stops close to them: the start of each step, and the two ends of each seam.
 *
 * Every position is a scroll offset in px (window.scrollY).
 */

export interface Seam {
  /** The end of the band above: its foot at the foot of the window, with the next sheet's corners showing. */
  back: number;
  /** The start of the band below: its top edge at the top of the window. */
  forward: number;
}

export interface Spot {
  at: number;
  /** Scrolling down and stopping this close above it finishes the move. */
  shortDown: number;
  /** Scrolling up and stopping this close below it finishes the move. */
  shortUp: number;
  /** Passing it and stopping this close beyond it comes back to it. */
  over: number;
}

export interface Layout {
  /** The window's height. */
  vh: number;
  /** The furthest the page scrolls. */
  max: number;
  seams: Seam[];
  spots: Spot[];
}

export interface Box {
  top: number;
  bottom: number;
}

export interface StepBox {
  top: number;
  /** Set when the step pins its stage: how far below the top of the window the stage sticks. */
  pinnedAt?: number;
}

/** Which seam a push bounced off, and which way the push went. The next push the same way goes through. */
export interface Primed {
  seam: number;
  down: boolean;
}

export interface Settle {
  to: number;
  /** Set when the scroll stopped inside a seam. */
  seam?: number;
  down?: boolean;
  /** It did not go far enough and is sent back to where it came from. */
  bounced?: boolean;
}

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

/** A step's heading rests this far below the top bar. */
const AIR = 36;

/**
 * Works out the seams and the spots from where things are on the page. `grounds` are the hero and the bands, top
 * to bottom. `steps` are the steps of the walkthrough. All of them are measured from the top of the document.
 */
export function readLayout(grounds: readonly Box[], steps: readonly StepBox[], vh: number, max: number, bar: number): Layout {
  const seams: Seam[] = [];
  const spots: Spot[] = [];
  const near = Math.min(vh * 0.09, 90);
  for (let i = 1; i < grounds.length; i++) {
    const back = clamp(grounds[i - 1].bottom - vh, 0, max);
    const forward = clamp(grounds[i].top, 0, max);
    // A last band shorter than the window leaves hardly any seam. Then the scroll there is left alone.
    if (forward - back < vh * 0.35) continue;
    seams.push({ back, forward });
    // The two ends of a seam are places to park when a scroll inside a band stops just short of them, or crosses
    // the whole seam and stops just past them (Space from the top of the page lands 8px into the next band).
    spots.push({ at: back, shortDown: near, shortUp: 0, over: near });
    spots.push({ at: forward, shortDown: 0, shortUp: near, over: near });
  }
  const inSeam = (y: number) => seams.some((seam) => y > seam.back - 8 && y < seam.forward + 8);
  for (const step of steps) {
    const pinned = step.pinnedAt !== undefined;
    const at = clamp(step.top - (step.pinnedAt ?? bar + AIR), 0, max);
    if (inSeam(at)) continue;
    spots.push({
      at,
      shortDown: Math.min(vh * 0.22, 220),
      // A pinned step plays as the page scrolls through it, so nothing past its start may pull the page back.
      shortUp: pinned ? 16 : Math.min(vh * 0.16, 150),
      over: pinned ? 16 : near,
    });
  }
  return { vh, max, seams, spots };
}

/** How far a scroll has to go into a seam before it carries on to the other side. One notch of a wheel is 100. */
export function need(vh: number, how: "wheel" | "key"): number {
  // A key press is a plain request to move on, so a seam does not push back against it.
  return how === "key" ? 24 : clamp(vh * 0.14, 104, 160);
}

/**
 * Where a scroll that has come to rest should end up, or null to leave it where it is. `from` is where the page
 * was resting before, `to` is where it stopped.
 */
export function settle(layout: Layout, from: number, to: number, how: "wheel" | "key", primed: Primed | null): Settle | null {
  const dir = Math.sign(to - from);
  for (let i = 0; i < layout.seams.length; i++) {
    const seam = layout.seams[i];
    if (to <= seam.back + 1 || to >= seam.forward - 1) continue;
    const startedInside = from > seam.back + 1 && from < seam.forward - 1;
    const down = from <= seam.back + 1 ? true : from >= seam.forward - 1 ? false : dir >= 0;
    const edge = down ? seam.back : seam.forward;
    const far = down ? seam.forward : seam.back;
    const depth = Math.abs(to - edge);
    const again = primed !== null && primed.seam === i && primed.down === down && depth >= 16;
    const go = startedInside || depth >= need(layout.vh, how) || again;
    return go ? { to: far, seam: i, down, bounced: false } : { to: edge, seam: i, down, bounced: true };
  }
  if (dir === 0) return null;
  let best: Spot | null = null;
  for (const spot of layout.spots) {
    const past = to - spot.at;
    const hit =
      dir > 0
        ? (past < 0 && -past <= spot.shortDown) || (past > 0 && past <= spot.over && from < spot.at - 2)
        : (past > 0 && past <= spot.shortUp) || (past < 0 && -past <= spot.over && from > spot.at + 2);
    if (hit && (best === null || Math.abs(past) < Math.abs(to - best.at))) best = spot;
  }
  return best !== null && Math.abs(to - best.at) >= 1 ? { to: best.at } : null;
}

/**
 * How far the page gives when it is pushed `input` px against a seam. It gives less the harder it is pushed and
 * never more than `limit`, the way a rubber band does.
 */
export function rubber(input: number, limit: number): number {
  if (input <= 0 || limit <= 0) return 0;
  return (1 - 1 / ((input * 0.55) / limit + 1)) * limit;
}

/** A spring: how stiff it is, and how quickly it stops swinging (1 never overshoots). */
export interface Spring {
  stiffness: number;
  damping: number;
}

export function spring(stiffness: number, ratio: number): Spring {
  return { stiffness, damping: 2 * ratio * Math.sqrt(stiffness) };
}

/** Moves a position toward a target for `dt` seconds of the spring, in small steps so a long frame stays steady. */
export function step(state: { x: number; v: number }, target: number, s: Spring, dt: number): void {
  const parts = Math.max(1, Math.ceil(dt / 0.004));
  const h = dt / parts;
  for (let i = 0; i < parts; i++) {
    state.v += (-s.stiffness * (state.x - target) - s.damping * state.v) * h;
    state.x += state.v * h;
  }
}
