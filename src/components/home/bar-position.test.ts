import { describe, expect, it } from "vitest";
import { barPosition } from "./bar-position";

describe("demo header", () => {
  it("darkens continuously through the old cutoff and clamps overscroll", () => {
    const fill = (y: number) => barPosition(y, 57, []).fill;
    expect([-8, 0, 8, 9, 48, 96, 400].map(fill)).toEqual([0, 0, 8 / 96, 9 / 96, 0.5, 1, 1]);
  });

  it.each([57, 68])("tints the whole %ipx bar and keeps the lettering stable on a small reversal", (height) => {
    const at = (top: number, dark = false) => barPosition(800 - top, height, [{ top, night: false }], dark);
    expect(at(height).paper).toBeNull();
    expect(at(0).tone).toBe("page");
    expect(at(0).paper).toBeNull();
    expect(at(height / 2).paper).toBe(0.5);
    let dark = false;
    let previous = 0;
    for (let top = height - 1; top > 0; top--) {
      const state = at(top, dark);
      expect(state.paper).toBeGreaterThan(previous);
      expect(state.paper! - previous).toBeLessThan(0.03);
      if (state.darkInk && !dark) expect(at(top + 2, true).darkInk).toBe(true);
      dark = state.darkInk;
      previous = state.paper!;
    }
    expect(dark).toBe(true);
    expect(at(height - 1, true).darkInk).toBe(false);
  });

  it("follows the right section after jumps and reversals", () => {
    const at = (y: number) => barPosition(y, 60, [800, 2000, 3200, 4000].map((top, i) => ({ top: top - y, night: i % 2 === 1 })));
    expect(at(1970)).toEqual({ tone: "page", paper: 0.5, fill: 1, darkInk: true });
    expect(at(3170)).toEqual({ tone: "night", paper: 0.5, fill: 1, darkInk: true });
    expect(at(1985).paper).toBe(at(3155).paper);
    expect(at(4100)).toEqual({ tone: "night", paper: null, fill: 1, darkInk: false });
    expect(at(0)).toEqual({ tone: undefined, paper: null, fill: 0, darkInk: false });
  });
});
