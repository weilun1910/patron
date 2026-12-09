/**
 * The homepage band starts by itself when it is on screen. These pin when that is: not while it is a sliver at the
 * foot of the window, at about half, and sooner when someone asked for it.
 */
import { describe, expect, it } from "vitest";
import { bandOnScreen } from "../../src/components/live/on-screen";

/** A band `h` tall with `shows` pixels of it in a window `win` tall. */
const seen = (shows: number, h: number, win: number) => ({ share: shows / h, shows, window: win });

describe("when the replay band counts as on screen", () => {
  it("does not start while it is a sliver at the foot of the window", () => {
    expect(bandOnScreen(seen(70, 700, 900))).toBe(false);
    expect(bandOnScreen(seen(130, 700, 900))).toBe(false);
  });

  it("starts at about half of itself", () => {
    expect(bandOnScreen(seen(300, 700, 900))).toBeNull();
    expect(bandOnScreen(seen(320, 700, 900))).toBe(true);
    expect(bandOnScreen(seen(700, 700, 900))).toBe(true);
  });

  it("starts once it fills half a small window, where half of itself never fits", () => {
    // A phone search is about 800 tall in a 600 window: 320 of it is 40% of itself, and more than half the window.
    expect(bandOnScreen(seen(320, 800, 600))).toBe(true);
    expect(bandOnScreen(seen(200, 800, 600))).toBeNull();
  });

  it("leaves a playing band alone until it has all but left", () => {
    expect(bandOnScreen(seen(250, 700, 900))).toBeNull();
    expect(bandOnScreen(seen(150, 700, 900))).toBeNull();
    expect(bandOnScreen(seen(100, 700, 900))).toBe(false);
    expect(bandOnScreen(seen(0, 700, 900))).toBe(false);
  });

  it("starts with a little showing when someone asked for it", () => {
    // After the hero's link jumps to the band in a short window, about a quarter of the picture shows.
    expect(bandOnScreen(seen(170, 700, 640))).toBeNull();
    expect(bandOnScreen(seen(170, 700, 640), true)).toBe(true);
    expect(bandOnScreen(seen(60, 700, 640), true)).toBe(false);
  });
});
