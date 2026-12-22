/**
 * A recording: one plain JSON object that describes a profile build, a re-check or a search well enough to play it
 * back. It holds the real content (quotes, work, skills, requirements, levels and the evidence a judge cited) as an
 * ordered list of steps, and nothing else, so a recording saved to a file plays the same with no database.
 *
 * `src/server/recorder.ts` builds one from the rows Patron already keeps. `RunPlayer` in src/components/live plays
 * one. This file is shared by both, so it has no database or React in it.
 *
 * Admin only. A search recording holds evidence for people who never made the shortlist, which a founder must never
 * see, so recordings only leave the server through the admin routes (src/app/api/admin/live).
 */
import { z } from "zod";
import { EvidenceKind, NodeType, SourceKind, Trust } from "./types";

export const RECORDING_VERSION = 1;

const Ms = z.number().int().min(0).nullable();

/** A student in a recording. `alias` is what shows with names hidden, `terms` the words that would identify them. */
export const RecPerson = z.object({
  studentId: z.string(),
  name: z.string(),
  alias: z.string(),
  isSample: z.boolean(),
  terms: z.array(z.string()),
});
export type RecPerson = z.infer<typeof RecPerson>;

export const RecSource = z.object({
  id: z.string(),
  kind: SourceKind,
  /** What to call it on screen: a repo's name, a file name, a page title. */
  title: z.string(),
  /** A private repo shows only as "A private repo", and its quotes stay dots. */
  private: z.boolean(),
});
export type RecSource = z.infer<typeof RecSource>;

export const RecArtifact = z.object({
  id: z.string(),
  sourceId: z.string(),
  kind: z.string(), // repo | page | document | writing | note
  title: z.string(),
  trust: Trust,
});
export type RecArtifact = z.infer<typeof RecArtifact>;

export const RecQuote = z.object({
  id: z.string(),
  artifactId: z.string(),
  sourceId: z.string(),
  claim: z.string(),
  /** The exact words Patron kept. Empty for a quote from a private repo. */
  quote: z.string(),
  /** Where in the artifact: a file path, a section heading. */
  where: z.string(),
  kind: EvidenceKind,
  trust: Trust,
  status: z.string(),
  actor: z.string(),
  /** The piece of work it was filed under, or null when it backs nothing on the profile. */
  workId: z.string().nullable(),
  /** True when the quote comes from code, so it is set in the mono face. */
  code: z.boolean(),
});
export type RecQuote = z.infer<typeof RecQuote>;

export const RecNode = z.object({
  id: z.string(),
  type: NodeType,
  label: z.string(),
  summary: z.string(),
  visible: z.boolean(),
  signalKey: z.string().nullable(),
});
export type RecNode = z.infer<typeof RecNode>;

export const RecRequirement = z.object({ id: z.string(), text: z.string(), kind: z.enum(["must", "nice"]), weight: z.number() });
export type RecRequirement = z.infer<typeof RecRequirement>;

/** One piece of evidence a judge cited for a level. */
export const RecCited = z.object({
  evidenceId: z.string(),
  quote: z.string(),
  claim: z.string(),
  where: z.string(),
  /** The artifact the quote came from: a repo name, a page or paper title. */
  from: z.string(),
  trust: Trust,
  code: z.boolean(),
  /** True when it was read in a private repo: its words, place and source are blank. Older recordings leave it out. */
  private: z.boolean().optional(),
});
export type RecCited = z.infer<typeof RecCited>;

const Level = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]);

export const Step = z.discriminatedUnion("kind", [
  // ---- profile builds and re-checks
  z.object({ kind: z.literal("start"), at: Ms }),
  z.object({ kind: z.literal("source"), at: Ms, sourceId: z.string() }),
  z.object({ kind: z.literal("artifact"), at: Ms, artifact: RecArtifact }),
  z.object({ kind: z.literal("quote"), at: Ms, quote: RecQuote }),
  z.object({ kind: z.literal("source.done"), at: Ms, sourceId: z.string(), quotes: z.number().int().min(0), unchanged: z.boolean(), failed: z.string().nullable() }),
  z.object({ kind: z.literal("grouping"), at: Ms, quotes: z.number().int().min(0) }),
  z.object({ kind: z.literal("node"), at: Ms, node: RecNode, evidenceIds: z.array(z.string()) }),
  z.object({ kind: z.literal("edge"), at: Ms, from: z.string(), to: z.string(), strength: z.number(), evidenceIds: z.array(z.string()) }),
  z.object({ kind: z.literal("summary"), at: Ms }),
  z.object({
    kind: z.literal("suggestion"),
    at: Ms,
    /** What a re-check suggests. A suggestion from a private repo has a plain title made from this, and nothing else. */
    title: z.string(),
    change: z.enum(["new_work", "new_evidence", "new_skill", "changed_work", "stale_work"]).optional(),
    private: z.boolean().optional(),
  }),
  // ---- searches
  z.object({ kind: z.literal("role"), at: Ms, requirements: z.array(RecRequirement), pool: z.number().int().min(0) }),
  z.object({ kind: z.literal("filter"), at: Ms, eligible: z.number().int().min(0), left: z.array(z.object({ reason: z.string(), count: z.number().int().min(0) })) }),
  z.object({ kind: z.literal("retrieval"), at: Ms, considered: z.number().int().min(0), kept: z.number().int().min(0) }),
  z.object({ kind: z.literal("judging"), at: Ms, alias: z.string() }),
  z.object({ kind: z.literal("level"), at: Ms, alias: z.string(), requirementId: z.string(), level: Level, note: z.string(), cited: z.array(RecCited) }),
  z.object({ kind: z.literal("judged"), at: Ms, alias: z.string(), clears: z.boolean().nullable(), shortOn: z.array(z.string()) }),
  z.object({
    kind: z.literal("second_look"),
    at: Ms,
    alias: z.string(),
    /** Requirements raised to Solid, with the words that showed it. Empty when nothing was raised. */
    lifted: z.array(z.object({ requirementId: z.string(), level: Level, passage: z.string(), cited: z.array(RecCited) })),
    clears: z.boolean().nullable(),
  }),
  z.object({ kind: z.literal("explain"), at: Ms, alias: z.string() }),
  z.object({ kind: z.literal("shortlist"), at: Ms, aliases: z.array(z.string()) }),
  // ---- both
  z.object({ kind: z.literal("end"), at: Ms, ok: z.boolean(), message: z.string().nullable() }),
]);
export type Step = z.infer<typeof Step>;
export type StepKind = Step["kind"];

export const Recording = z.object({
  version: z.literal(RECORDING_VERSION),
  kind: z.enum(["profile", "recheck", "search"]),
  /** The demo shows a founder only the shortlisted paths, with anonymous notes instead of quotes. */
  shortlistOnly: z.literal(true).optional(),
  runId: z.string(),
  status: z.enum(["running", "done", "failed"]),
  startedAt: z.string(),
  finishedAt: z.string().nullable(),
  /** How long the real run took, when it finished. */
  ms: z.number().int().min(0).nullable(),
  /** The student a profile build or re-check is for. */
  student: RecPerson.nullable(),
  /** The startup and role a search is for. Startups keep their names. */
  startup: z.object({ id: z.string(), name: z.string(), isSample: z.boolean(), copy: z.boolean() }).nullable(),
  role: z.object({ id: z.string(), title: z.string() }).nullable(),
  /** Every student a search judged, under the alias the search gave them. */
  people: z.array(RecPerson),
  /** A profile's sources, in reading order. Known from the start, so the picture can place them. */
  sources: z.array(RecSource),
  /** How many people the search started from. */
  pool: z.number().int().min(0),
  steps: z.array(Step),
  /** Plain notes on what the recording could and couldn't rebuild, for the admin. */
  notes: z.array(z.string()),
});
export type Recording = z.infer<typeof Recording>;

/**
 * The note on a replay of an older profile build. A build's rows are rewritten by the next one, so the replay joins
 * its steps to the quotes and work as they are now: a quote removed since then doesn't show, though a count taken
 * during the run may still include it. The player shows this at the top of its steps.
 */
export const REWRITTEN_NOTE = "A later build rewrote this profile, so this replay shows its quotes and work as they are now. A count from the run can include quotes removed since.";

/* ---------------- aliases and names ---------------- */

/** "Student A", "Student B", ... "Student Z", "Student AA". Index from 0. */
export function studentAlias(index: number): string {
  let n = Math.max(0, Math.floor(index));
  let s = "";
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return `Student ${s}`;
}

/** The words that would name a student on screen: their name, its parts, their handles and their email's local part. */
export function nameTerms(p: { name: string; email?: string | null; handles?: string[] }): string[] {
  const out = new Set<string>();
  const add = (t: string | null | undefined) => {
    const v = (t ?? "").trim();
    if (v.length >= 3) out.add(v);
  };
  add(p.name);
  for (const part of p.name.split(/[\s-]+/)) add(part.replace(/[^\p{L}\p{N}'.]/gu, ""));
  for (const h of p.handles ?? []) add(h);
  const local = (p.email ?? "").split("@")[0];
  if (local && !/^stu_|example/i.test(local)) add(local);
  // Longest first, so "Lena Fischbach" is caught before "Lena".
  return [...out].sort((a, b) => b.length - a.length);
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const patterns = new Map<string, RegExp | null>();

function maskPattern(terms: string[]): RegExp | null {
  const key = terms.join("\u0001");
  if (!patterns.has(key)) {
    const live = terms.filter((t) => t.length >= 3);
    patterns.set(key, live.length ? new RegExp(`(?<![\\p{L}\\p{N}])(${live.map(escapeRe).join("|")})(?![\\p{L}\\p{N}])`, "giu") : null);
  }
  return patterns.get(key)!;
}

/** Splits text where it names someone, so the player can draw a bar there instead. Whole words, any case. */
export function maskParts(text: string, terms: string[]): Array<{ text: string; masked: boolean }> {
  const re = text ? maskPattern(terms) : null;
  if (!re) return [{ text, masked: false }];
  const out: Array<{ text: string; masked: boolean }> = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    const i = m.index ?? 0;
    if (i > last) out.push({ text: text.slice(last, i), masked: false });
    out.push({ text: m[0], masked: true });
    last = i + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), masked: false });
  return out.length ? out : [{ text, masked: false }];
}

/** Plain text with names swapped for a short stand-in, for places that can't draw a bar (titles, the tab, the list). */
export function maskPlain(text: string, terms: string[], stand = "someone"): string {
  return maskParts(text, terms)
    .map((p) => (p.masked ? stand : p.text))
    .join("");
}

/** What to call a student: their alias with names hidden, their first name otherwise. */
/**
 * A startup's name as the admin pages show it. A visitor's copy of a sample (src/core/sample-copies.ts) is named
 * "a visitor's copy of Letta", the same words as startupLabel in src/server/admin.ts.
 */
export function startupName(s: { name: string; copy: boolean } | null | undefined, start = false): string {
  if (!s) return start ? "A startup" : "a startup";
  if (!s.copy) return s.name;
  return `${start ? "A" : "a"} visitor’s copy of ${s.name}`;
}

export function personName(p: RecPerson | null | undefined, hideNames: boolean, full = false): string {
  if (!p) return "Someone";
  if (hideNames) return p.alias;
  return full ? p.name : p.name.split(/\s+/)[0] || p.name;
}

/* ---------------- pacing ---------------- */

/** A replay runs at least this long and at most this long at 1x, however long the real run took. */
export const REPLAY_MIN_MS = 40_000;
export const REPLAY_MAX_MS = 60_000;
/** In a replay with more quotes than this, only this many show their words. The rest settle straight into dots. */
export const QUOTES_READ_ALOUD = 16;

export interface Beat {
  step: Step;
  index: number;
  /** When this step starts, in ms of playback at 1x. */
  start: number;
  dur: number;
  /** For a quote: whether its words show before it settles into a dot. */
  spoken: boolean;
}

export interface Timeline {
  beats: Beat[];
  total: number;
}

/** How long each kind of step holds the screen at 1x before any scaling. */
function naturalBeat(step: Step, spoken: boolean, sources: number): number {
  switch (step.kind) {
    case "start":
      return 1100;
    case "source":
      return sources > 8 ? 420 : 700;
    case "artifact":
      return 260;
    case "quote":
      return spoken ? 950 : 90;
    case "source.done":
      return sources > 8 ? 260 : 450;
    case "grouping":
      return 1500;
    case "node":
      // Work is where the threads gather, so it gets the most time. Work hidden from matching goes by quickly.
      if (isWorkNode(step.node)) return step.node.visible ? 1500 : 380;
      return 420;
    case "edge":
      return 55;
    case "summary":
      return 1300;
    case "suggestion":
      return 900;
    case "role":
      return 1700;
    case "filter":
      return 1500;
    case "retrieval":
      return 1500;
    case "judging":
      return 650;
    case "level":
      return step.cited.length || step.level > 0 ? 1350 : 650;
    case "judged":
      return 1000;
    case "second_look":
      return step.lifted.length ? 1700 : 1100;
    case "explain":
      return 650;
    case "shortlist":
      return 2200;
    case "end":
      return 2600;
  }
}

/**
 * The band's pace: a short loop that gets to the first piece of work within about 8 seconds and ends on the finished
 * picture, held long enough to read the one sentence it keeps. Each kind of step shares a fixed budget, so a profile
 * with 200 quotes reaches its work as quickly as one with 20. Only the quotes in `read` show their words.
 */
const COMPACT = {
  start: 500,
  source: 320,
  sourcesMax: 1300,
  artifact: 60,
  quotesMax: 2000,
  quote: 48,
  read: 2600,
  done: 220,
  grouping: 650,
  firstWork: 1000,
  work: 750,
  worksMax: 4800,
  hiddenWork: 120,
  showsMax: 2800,
  show: 110,
  edgesMax: 1300,
  edge: 25,
  summary: 400,
  suggestion: 700,
  end: 5500,
} as const;

function compactBeats(rec: Pick<Recording, "steps" | "sources">, read: Set<string>): Array<{ step: Step; index: number; spoken: boolean; dur: number }> {
  const n = (k: StepKind) => rec.steps.filter((s) => s.kind === k).length;
  const quotes = rec.steps.filter((s) => s.kind === "quote" && !read.has(s.quote.id)).length;
  const shows = rec.steps.filter((s) => s.kind === "node" && !isWorkNode(s.node)).length;
  const per = (each: number, max: number, count: number) => (count ? Math.min(each, max / count) : each);
  const source = per(COMPACT.source, COMPACT.sourcesMax, n("source"));
  const quote = per(COMPACT.quote, COMPACT.quotesMax, quotes);
  const show = per(COMPACT.show, COMPACT.showsMax, shows);
  const edge = per(COMPACT.edge, COMPACT.edgesMax, n("edge"));
  const visibleWorks = rec.steps.filter((s) => s.kind === "node" && isWorkNode(s.node) && s.node.visible).length;
  const work = per(COMPACT.work, COMPACT.worksMax - COMPACT.firstWork, Math.max(0, visibleWorks - 1));
  let firstWork = true;
  return rec.steps.map((step, index) => {
    let dur: number;
    let spoken = false;
    switch (step.kind) {
      case "quote":
        spoken = read.has(step.quote.id) && step.quote.quote !== "";
        dur = spoken ? COMPACT.read : quote;
        break;
      case "node":
        if (!isWorkNode(step.node)) dur = show;
        else if (!step.node.visible) dur = COMPACT.hiddenWork;
        else {
          dur = firstWork ? COMPACT.firstWork : work;
          firstWork = false;
        }
        break;
      case "start":
        dur = COMPACT.start;
        break;
      case "source":
        dur = source;
        break;
      case "artifact":
        dur = COMPACT.artifact;
        break;
      case "source.done":
        dur = COMPACT.done;
        break;
      case "grouping":
        dur = COMPACT.grouping;
        break;
      case "edge":
        dur = edge;
        break;
      case "summary":
        dur = COMPACT.summary;
        break;
      case "suggestion":
        dur = COMPACT.suggestion;
        break;
      case "end":
        dur = COMPACT.end;
        break;
      default:
        dur = naturalBeat(step, false, rec.sources.length);
    }
    return { step, index, spoken, dur };
  });
}

/** The band's loop stays between these at 1x. */
export const BAND_MIN_MS = 18_000;
export const BAND_MAX_MS = 32_000;

/**
 * Turns a recording into a playback timeline. A replay is paced to last between 40 and 60 seconds at 1x, so a search
 * that really took a second still reads as a sequence and a long build doesn't drag. A live run (`live`) keeps its
 * natural pace instead, so steps that arrive later never move the ones already played.
 *
 * `compact` is the homepage band's pace for a profile: about 25 seconds, the first piece of work within about 8. A
 * search keeps the room's pace. `read` names quotes whose words always show, like the sentence the picture keeps at
 * the end, so the viewer has already seen it once.
 */
export function pace(rec: Pick<Recording, "steps" | "sources"> & { kind?: Recording["kind"] }, opts: { live?: boolean; compact?: boolean; read?: string[] } = {}): Timeline {
  const read = new Set(opts.read ?? []);
  let raw: Array<{ step: Step; index: number; spoken: boolean; dur: number }>;
  let lo = REPLAY_MIN_MS;
  let hi = REPLAY_MAX_MS;
  if (opts.compact && !opts.live && rec.kind !== "search") {
    raw = compactBeats(rec, read);
    lo = BAND_MIN_MS;
    hi = BAND_MAX_MS;
  } else {
    const quotes = rec.steps.filter((s) => s.kind === "quote");
    // Which quotes show their words: every one when there are few, or an even spread when there are many.
    const spoken = new Set<number>();
    // A live run doesn't know how many quotes are coming, so it shows every third one.
    if (opts.live) quotes.forEach((_, i) => i % 3 === 0 && spoken.add(i));
    else if (quotes.length <= QUOTES_READ_ALOUD) quotes.forEach((_, i) => spoken.add(i));
    else for (let k = 0; k < QUOTES_READ_ALOUD; k++) spoken.add(Math.floor(((k + 0.5) * quotes.length) / QUOTES_READ_ALOUD));
    let qi = 0;
    raw = rec.steps.map((step, index) => {
      const isSpoken = step.kind === "quote" ? (spoken.has(qi++) || read.has(step.quote.id)) && step.quote.quote !== "" : false;
      return { step, index, spoken: isSpoken, dur: naturalBeat(step, isSpoken, rec.sources.length) };
    });
  }
  const natural = raw.reduce((n, r) => n + r.dur, 0);
  const scale = opts.live || natural === 0 ? 1 : Math.min(hi, Math.max(lo, natural)) / natural;
  let at = 0;
  const beats: Beat[] = raw.map((r) => {
    const dur = Math.round(r.dur * scale);
    const b = { step: r.step, index: r.index, start: at, dur, spoken: r.spoken };
    at += dur;
    return b;
  });
  return { beats, total: at };
}

/** The step playing at time t: the last one that has started. -1 before the first. */
export function beatAt(tl: Timeline, t: number): number {
  let lo = 0;
  let hi = tl.beats.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (tl.beats[mid].start <= t) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

/* ---------------- words ---------------- */

export const LEVEL_WORDS = ["Not shown", "Some sign", "Solid", "Strong"] as const;

const WORK_TYPES = new Set(["project", "experience", "writing", "course"]);
export const isWorkNode = (n: { type: string }) => WORK_TYPES.has(n.type);

/** "1 minute 38 seconds", "4 seconds". */
export function spokenDuration(ms: number): string {
  const s = Math.max(1, Math.round(ms / 1000));
  if (s < 60) return `${s} ${s === 1 ? "second" : "seconds"}`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  const mins = `${m} ${m === 1 ? "minute" : "minutes"}`;
  return r ? `${mins} ${r} ${r === 1 ? "second" : "seconds"}` : mins;
}

/** "3 quotes", "1 quote". */
export function count(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** A list in words: "A", "A and B", "A, B and C". */
export function andList(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}
