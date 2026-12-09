/**
 * Reads public/film/clips.json, the list the hero film is cut from. Changing the film is an edit to that file and
 * nothing else:
 *
 *   {
 *     "dissolve": 200,
 *     "scenes": {
 *       "campus": { "file": "campus.mp4", "still": "campus.jpg" },
 *       "golden-gate": { "file": "golden-gate.mp4" },
 *       "coffee-wide": { "file": "coffee-wide.mp4" },
 *       "table": { "file": "table.mp4" },
 *       "rooftop": { "file": null }
 *     },
 *     "shots": [
 *       { "scene": "campus", "start": 0.3, "length": 3.4, "focus": [0.3, 0.45] },
 *       { "scene": "golden-gate", "start": 0.3, "length": 3.2, "focus": [0.3, 0.45], "zoom": 1.5 },
 *       { "scene": "coffee-wide", "start": 0.3, "length": 3.2, "focus": [0.5, 0.35], "zoom": 1.3 },
 *       { "scene": "rooftop", "start": 0.3, "length": 3, "focus": [0.5, 0.35] },
 *       { "scene": "table", "start": 0.2, "length": 2.8, "focus": [0.55, 0.4], "until": "rooftop" },
 *       { "scene": "golden-gate", "start": 0.8, "length": 2.6, "focus": [0.7, 0.5], "zoom": 1.6 }
 *     ]
 *   }
 *
 * The real list has no slot at the moment, so "rooftop" and the `until` on the table shot are made up here to show
 * how one works.
 *
 * A scene is one file in public/film. A shot is a few seconds of a scene: `start` and `length` are seconds into its
 * file, `focus` is the point of the picture to keep in view (across then down, each from 0 to 1), and `zoom` pushes
 * in on that point (1 is the whole frame, and a 720p file holds up to about 1.6). A panel that is much wider or
 * taller than the footage has already pushed in by cropping, so there a zoom only bites once it asks for more than
 * the crop has done. One scene can give several shots.
 * The shots play in the order listed and then start again, and two shots in a row should come from different
 * scenes. `dissolve` is how long one shot takes to give way to the next, in milliseconds, and 0 is a straight cut.
 *
 * A scene with no file yet is a slot: its shots are left out until the file is named. A shot with `until` plays
 * only while that scene is still a slot, so a stand-in steps back by itself when the real footage arrives.
 * A scene's `still` is the opening frame of its first shot. A film shows the still of its first shot before
 * anything plays and whenever it doesn't play.
 */

export interface FilmShot {
  file: string;
  /** seconds into the file where the shot starts */
  start: number;
  /** seconds the shot runs */
  length: number;
  /** the point to keep in view, across and down, 0 to 1 */
  focus: readonly [number, number];
  /** how far the shot is pushed in on that point, 1 or more */
  zoom: number;
}

export interface Film {
  /** the first shot's opening frame, as a still */
  poster: string | null;
  /** milliseconds one shot takes to give way to the next */
  dissolve: number;
  shots: FilmShot[];
}

/** Looks one lap ahead. A broken file rules out every cut that uses it. */
export function nextPlayableShot(shots: readonly FilmShot[], after: number, failed: ReadonlySet<string>): number | null {
  for (let step = 1; step <= shots.length; step++) {
    const index = (after + step) % shots.length;
    if (!failed.has(shots[index].file)) return index;
  }
  return null;
}

const LENGTH = 3;
const SHORTEST = 1;
const DISSOLVE = 200;

/** A file name and nothing else: no folders, no addresses. */
function plainName(value: unknown): string | null {
  return typeof value === "string" && /^\w[\w.-]*\.[a-z0-9]+$/i.test(value) ? value : null;
}

function between(value: unknown, low: number, high: number, otherwise: number): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : otherwise;
}

type Loose = Record<string, unknown>;
const loose = (value: unknown): Loose => (value && typeof value === "object" ? (value as Loose) : {});

/** Keeps what can be played and drops the rest, so a slip in the list can't break the page. */
export function readFilm(raw: unknown): Film {
  const list = loose(raw);
  const scenes = new Map<string, { file: string | null; still: string | null }>();
  for (const [name, scene] of Object.entries(loose(list.scenes))) {
    scenes.set(name, { file: plainName(loose(scene).file), still: plainName(loose(scene).still) });
  }
  const filmed = (name: unknown) => (typeof name === "string" ? (scenes.get(name)?.file ?? null) : null);

  const shots: FilmShot[] = [];
  let poster: string | null = null;
  for (const entry of Array.isArray(list.shots) ? list.shots : []) {
    const shot = loose(entry);
    const file = filmed(shot.scene);
    if (!file || filmed(shot.until)) continue;
    if (shots.length === 0) poster = scenes.get(shot.scene as string)?.still ?? null;
    const focus = Array.isArray(shot.focus) ? shot.focus : [];
    shots.push({
      file,
      start: between(shot.start, 0, 3600, 0),
      length: between(shot.length, SHORTEST, 3600, LENGTH),
      focus: [between(focus[0], 0, 1, 0.5), between(focus[1], 0, 1, 0.5)],
      zoom: between(shot.zoom, 1, 2, 1),
    });
  }
  return { poster, dissolve: between(list.dissolve, 0, 2000, DISSOLVE), shots };
}
