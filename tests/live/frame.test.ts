/**
 * A frame of a replay is a pure function of the playhead. These pin how it behaves under reduced motion: the picture
 * follows the clock step by step with nothing eased, where it used to sit finished while the clock ran.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { type Frame, fresh, prog, seen } from "../../src/components/live/frame";
import type { Beat, Step } from "../../src/core/recording";

const step: Step = { kind: "explain", at: 0, aliases: [] } as unknown as Step;
const beats: Beat[] = [0, 1, 2].map((i) => ({ step, index: i, start: i * 1000, dur: 1000, spoken: false }));
const at = (t: number, snap: boolean): Frame => ({ t, cur: Math.min(2, Math.floor(t / 1000)), beats, snap });

describe("a frame under reduced motion", () => {
  it("shows a step finished the moment it starts, and nothing after it", () => {
    const f = at(1500, true);
    expect(prog(f, 0)).toBe(1);
    expect(prog(f, 1)).toBe(1);
    expect(prog(f, 2)).toBe(0);
    expect(seen(f, 1)).toBe(true);
    expect(seen(f, 2)).toBe(false);
    expect(fresh(f, 1)).toBe(true);
    expect(fresh(f, 0)).toBe(false);
  });

  it("moves on with the clock: pressing play is never a finished picture with a running caption", () => {
    expect(prog(at(100, true), 2)).toBe(0);
    expect(prog(at(2100, true), 2)).toBe(1);
  });

  it("eases inside a step only when motion is allowed", () => {
    expect(prog(at(1500, false), 1)).toBe(0.5);
    expect(prog(at(1500, false), 2)).toBe(0);
  });
});

describe("words in the pictures", () => {
  const read = (f: string) => readFileSync(join(__dirname, "../../src/components/live", f), "utf8");
  it("fade lines and dots, never words: nothing a visitor reads is set in the faintest ink", () => {
    for (const f of ["search-graph.tsx"]) expect(read(f), f).not.toMatch(/text-ink-4/);
  });
});
