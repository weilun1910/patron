import { describe, expect, it } from "vitest";
import { need, readLayout, rubber, settle, spring, step } from "./snap-rules";

/** The home page at 1440 by 900: the hero, then paper, night, paper and night bands, each 28px over the last. */
const VH = 900;
const BAR = 57;
const GROUNDS = [
  { top: 0, bottom: 900 },
  { top: 872, bottom: 9160 },
  { top: 9132, bottom: 10458 },
  { top: 10430, bottom: 11377 },
  { top: 11349, bottom: 11838 },
];
const STEPS = [{ top: 1281 }, { top: 1953, pinnedAt: 56 }, { top: 3554 }, { top: 4477 }, { top: 5470 }, { top: 6496 }, { top: 8214 }];
const MAX = 11838 - VH;
const layout = readLayout(GROUNDS, STEPS, VH, MAX, BAR);

describe("readLayout", () => {
  it("puts a seam between two bands: the end of one, with the next showing, and the start of the next", () => {
    expect(layout.seams).toEqual([
      { back: 0, forward: 872 },
      { back: 8260, forward: 9132 },
      { back: 9558, forward: 10430 },
      { back: 10477, forward: MAX },
    ]);
  });

  it("leaves the scroll alone where a last band is too short to make a seam", () => {
    const short = readLayout([GROUNDS[0], GROUNDS[1], { top: 9132, bottom: 9300 }], [], VH, 9300 - VH, BAR);
    expect(short.seams).toEqual([{ back: 0, forward: 872 }]);
  });

  it("rests a step's heading under the top bar, and a pinned step where its stage sticks", () => {
    const at = layout.spots.map((spot) => spot.at);
    expect(at).toContain(1281 - BAR - 36);
    expect(at).toContain(1953 - 56);
    expect(at).toContain(3554 - BAR - 36);
  });
});

describe("settle, between two bands", () => {
  const wheel = (from: number, to: number, primed: Parameters<typeof settle>[4] = null) => settle(layout, from, to, "wheel", primed);

  it("sends a scroll that barely enters a seam back to where it came from", () => {
    expect(wheel(8000, 8300)).toEqual({ to: 8260, seam: 1, down: true, bounced: true });
    expect(wheel(9400, 9050)).toEqual({ to: 9132, seam: 1, down: false, bounced: true });
  });

  it("sends a scroll that goes far enough on to the other side", () => {
    expect(need(VH, "wheel")).toBeCloseTo(126);
    expect(wheel(8000, 8260 + 130)).toMatchObject({ to: 9132, bounced: false });
    expect(wheel(9400, 9132 - 130)).toMatchObject({ to: 8260, bounced: false });
  });

  it("lets the second push through after a bounce, the same way only", () => {
    expect(wheel(8260, 8300, { seam: 1, down: true })).toMatchObject({ to: 9132, bounced: false });
    expect(wheel(8260, 8300, { seam: 1, down: false })).toMatchObject({ to: 8260, bounced: true });
    expect(wheel(8260, 8300, { seam: 0, down: true })).toMatchObject({ to: 8260, bounced: true });
  });

  it("never leaves the page between two bands: a scroll that starts in a seam goes the way it was heading", () => {
    expect(wheel(8600, 8650)).toMatchObject({ to: 9132 });
    expect(wheel(8600, 8550)).toMatchObject({ to: 8260 });
  });

  it("does not push back against a key", () => {
    expect(settle(layout, 8260, 8300, "key", null)).toMatchObject({ to: 9132, bounced: false });
    expect(settle(layout, 0, 787, "key", null)).toMatchObject({ to: 872 });
  });

  it("settles on a band's edge when a scroll just clears the seam", () => {
    expect(settle(layout, 0, 880, "key", null)).toEqual({ to: 872 });
    expect(wheel(9400, 8200)).toEqual({ to: 8260 });
  });
});

describe("settle, inside a band", () => {
  const wheel = (from: number, to: number) => settle(layout, from, to, "wheel", null);
  const step3 = 3554 - BAR - 36;

  it("finishes a scroll that stops just short of a step", () => {
    expect(wheel(3000, step3 - 150)).toEqual({ to: step3 });
    expect(wheel(4000, step3 + 100)).toEqual({ to: step3 });
  });

  it("leaves a scroll that stops well short of a step where it is", () => {
    expect(wheel(3000, step3 - 260)).toBeNull();
    expect(wheel(4200, step3 + 300)).toBeNull();
  });

  it("comes back to a step it has only just passed", () => {
    expect(wheel(3000, step3 + 40)).toEqual({ to: step3 });
  });

  it("never holds the page on a step: scrolling on from one is free", () => {
    expect(wheel(step3, step3 + 60)).toBeNull();
    expect(wheel(step3, step3 + 100)).toBeNull();
    expect(wheel(step3, step3 - 60)).toBeNull();
  });

  it("only ever moves the page the way it was going, except to come back to a line it has just crossed", () => {
    for (let from = 900; from < 8200; from += 37) {
      for (const move of [40, 100, 160, 300, -40, -100, -160, -300]) {
        const to = from + move;
        if (to <= 880 || to >= 8250) continue;
        const result = wheel(from, to);
        if (!result) continue;
        const further = Math.sign(result.to - to) === Math.sign(move);
        const crossed = Math.sign(result.to - from) === Math.sign(move) && Math.abs(result.to - to) <= 90;
        expect(further || crossed, `${from} to ${to} settled at ${result.to}`).toBe(true);
      }
    }
  });

  it("does not pull a pinned step back once it has started to play", () => {
    const pin = 1953 - 56;
    expect(wheel(1700, pin - 100)).toEqual({ to: pin });
    expect(wheel(pin, pin + 30)).toBeNull();
    expect(wheel(2600, pin + 40)).toBeNull();
    expect(wheel(1700, pin + 40)).toBeNull();
  });

  it("parks at the end of a band when a scroll stops just short of it", () => {
    expect(wheel(8000, 8200)).toEqual({ to: 8260 });
    expect(wheel(9400, 9200)).toEqual({ to: 9132 });
  });
});

describe("rubber", () => {
  it("gives less the harder it is pushed, and never more than its limit", () => {
    expect(rubber(0, 250)).toBe(0);
    expect(rubber(100, 250)).toBeGreaterThan(rubber(50, 250));
    expect(rubber(100, 250) - rubber(50, 250)).toBeLessThan(rubber(50, 250));
    expect(rubber(100000, 250)).toBeLessThan(250);
  });
});

describe("step", () => {
  it("arrives at its target and stays there", () => {
    const state = { x: 0, v: 0 };
    const travel = spring(170, 0.82);
    let furthest = 0;
    for (let i = 0; i < 180; i++) {
      step(state, 872, travel, 1 / 120);
      furthest = Math.max(furthest, state.x);
    }
    expect(Math.abs(state.x - 872)).toBeLessThan(0.5);
    expect(Math.abs(state.v)).toBeLessThan(2);
    expect(furthest).toBeGreaterThan(872);
    expect(furthest).toBeLessThan(872 + 20);
  });

  it("stays steady through a long frame", () => {
    const state = { x: 0, v: 0 };
    step(state, 100, spring(1400, 1), 0.2);
    expect(state.x).toBeGreaterThan(90);
    expect(state.x).toBeLessThanOrEqual(100.5);
  });
});
