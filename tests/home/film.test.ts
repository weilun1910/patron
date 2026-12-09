import { describe, expect, it } from "vitest";
import { nextPlayableShot, type FilmShot } from "@/components/home/film-manifest";

function edit(...files: string[]): FilmShot[] {
  return files.map((file, index) => ({ file, start: index, length: 3, focus: [0.5, 0.5], zoom: 1 }));
}

describe("nextPlayableShot", () => {
  const shots = edit("campus.mp4", "notebook.mp4", "notebook.mp4", "table.mp4");

  it("opens on the first shot and wraps after the last cut", () => {
    expect(nextPlayableShot(shots, -1, new Set())).toBe(0);
    expect(nextPlayableShot(shots, 3, new Set())).toBe(0);
  });

  it("skips every use of a failed source and keeps the remaining cuts in order", () => {
    const failed = new Set(["notebook.mp4"]);
    expect(nextPlayableShot(shots, 0, failed)).toBe(3);
    expect(nextPlayableShot(shots, 3, failed)).toBe(0);
    expect(nextPlayableShot(shots, -1, new Set(["campus.mp4"]))).toBe(1);
  });

  it("can return to the current take when it is the only one that plays", () => {
    expect(nextPlayableShot(shots, 0, new Set(["notebook.mp4", "table.mp4"]))).toBe(0);
    expect(nextPlayableShot(shots.slice(0, 1), 0, new Set())).toBe(0);
  });

  it("falls back to the still when the list is empty or every source failed", () => {
    expect(nextPlayableShot([], -1, new Set())).toBeNull();
    expect(nextPlayableShot(shots, 1, new Set(shots.map((shot) => shot.file)))).toBeNull();
  });
});
