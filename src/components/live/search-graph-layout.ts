/**
 * The plan behind SearchGraph, the spacious picture of a search: what is in the graph, how long each step holds the
 * screen, and where everything sits. Pure and deterministic, so the same recording always gives the same picture.
 *
 * The graph has four kinds of node. The job post, its requirements, the pieces of work the judge cited, and the people
 * Patron considered. An edge runs from the post to each requirement, and for every level of Solid or better, from the
 * requirement through the piece of work that proved it to the person. Some sign is a faint line straight to the person.
 * Not shown draws nothing.
 *
 * Pacing (`paceSearchGraph`) plays two or three people in full and passes the rest quickly, so a search of eleven
 * people still loops in about half a minute. The longest holds go to the sentences a viewer has to read.
 */
import { pace, type Beat, type RecCited, type Recording, type Step, type Timeline } from "@/core/recording";
import { plain } from "./frame";
import { spread, textWidth, type Pt, type Stage } from "./layout";

export type Level = 0 | 1 | 2 | 3;

/* ---------------- what is in the graph ---------------- */

export interface GReq {
  id: string;
  /** The requirement as the founder wrote it. */
  text: string;
  /** The same words as a label: "Built and shipped..." instead of "Has built and shipped...". */
  label: string;
  must: boolean;
  weight: number;
}

/** One level the judge gave: a person on a requirement, at one step. A second look that raised a level is one too. */
export interface GLevel {
  at: number;
  alias: string;
  reqId: string;
  level: Level;
  /** The citation the picture shows: the first with words, or the first at all. */
  cite: RecCited | null;
  /** The piece of work node the edge runs through, for Solid and Strong. */
  workId: string | null;
  lifted: boolean;
}

export interface GWork {
  id: string;
  alias: string;
  /** The piece of work: a repo, a page, a paper. */
  title: string;
  /** The step that first cites it. */
  at: number;
  reqs: string[];
}

export interface GPerson {
  alias: string;
  /** Place in judging order. */
  order: number;
  judgingAt: number;
  judgedAt: number;
  clears: boolean | null;
  shortOn: string[];
  /** Place on the shortlist, from 1. 0 when not on it. */
  rank: number;
  /** How much of the role their evidence covers, 0 to 1, weighted the way the role weights its requirements. */
  strength: number;
  /** The level each requirement ended on. */
  final: Map<string, Level>;
}

export interface GraphPlan {
  title: string;
  startup: string;
  reqs: GReq[];
  people: GPerson[];
  works: GWork[];
  levels: GLevel[];
  pool: number;
  /** How many ruled the role out in their own settings, and why. */
  left: number;
  eligible: number;
  /** How many of the eligible the search set aside before judging. */
  unread: number;
  roleAt: number;
  filterAt: number;
  retrievalAt: number;
  shortlistAt: number;
  endAt: number;
  shortlist: string[];
  /** The people played in full. */
  featured: Set<string>;
  /** Level steps whose sentence is read out, by step index. */
  spoken: Set<number>;
  /** A must-have a featured person had nothing for: held a moment so the missing line shows. */
  gaps: Set<number>;
  /** The path held at the end: the top person's strongest proof of a must-have. */
  hero: GLevel | null;
}

/** "Has built and shipped an app" reads as "Built and shipped an app". */
export function reqLabel(text: string): string {
  const t = text.trim().replace(/^(has|have)\s+/i, "");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** How well a quote reads on its own in a few seconds. Higher is better; below zero has no words. */
export function readability(c: RecCited | null): number {
  if (!c || c.private || !c.quote.trim()) return -1;
  const t = clean(c.quote);
  let s = 0;
  if (t.includes("|")) s -= 3;
  if ((t.match(/\(/g) ?? []).length !== (t.match(/\)/g) ?? []).length) s -= 2;
  if (/\b(see|as) (below|above)\b/i.test(t)) s -= 1;
  if (/^[\d-]{6,}/.test(t)) s -= 2;
  if (/^[a-z]/.test(t)) s -= 0.5;
  if (c.code) s -= 2;
  s += t.length >= 50 && t.length <= 190 ? 2 : t.length < 50 ? 0 : 1;
  if (/[.!?]["')]?$/.test(t)) s += 0.5;
  return s;
}

/** A sentence short enough to read in a few seconds: whole sentences up to about `max` characters. */
/** A quote as prose: no Markdown marks, even ones the cut left unpaired, and single spaces. */
const clean = (quote: string) =>
  plain(quote)
    .replace(/\*\*|__/g, "")
    .replace(/\s+/g, " ")
    .trim();

export function readingText(quote: string, max = 170): string {
  const t = clean(quote);
  if (t.length <= max) return t;
  const parts = t.match(/[^.!?]+[.!?]+["')]?\s*/g) ?? [];
  let out = "";
  for (const p of parts) {
    if ((out + p).trim().length > max) break;
    out += p;
  }
  if (out.trim().length >= 40) return out.trim();
  const cut = t.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 40)).replace(/[,;:\s-]+$/, "")}...`;
}

/** The citation a level shows: the first that can be read out, or the first at all. */
const firstCite = (cited: RecCited[]): RecCited | null => cited.find((c) => !c.private && c.quote.trim()) ?? cited[0] ?? null;

export function planSearch(rec: Recording): GraphPlan {
  const plan: GraphPlan = {
    title: rec.role?.title ?? "A role",
    startup: rec.startup?.name ?? "A startup",
    reqs: [],
    people: [],
    works: [],
    levels: [],
    pool: rec.pool,
    left: 0,
    eligible: rec.pool,
    unread: 0,
    roleAt: -1,
    filterAt: -1,
    retrievalAt: -1,
    shortlistAt: -1,
    endAt: -1,
    shortlist: [],
    featured: new Set(),
    spoken: new Set(),
    gaps: new Set(),
    hero: null,
  };
  const people = new Map<string, GPerson>();
  const personOf = (alias: string, at: number) => {
    let p = people.get(alias);
    if (!p) {
      p = { alias, order: people.size, judgingAt: at, judgedAt: -1, clears: null, shortOn: [], rank: 0, strength: 0, final: new Map() };
      people.set(alias, p);
    }
    return p;
  };
  const works = new Map<string, GWork>();
  const addLevel = (at: number, alias: string, reqId: string, level: Level, cite: RecCited | null, lifted: boolean) => {
    personOf(alias, at).final.set(reqId, level);
    let workId: string | null = null;
    if (level >= 2 && cite) {
      workId = `${alias}|${cite.from || "work"}`;
      const w = works.get(workId) ?? works.set(workId, { id: workId, alias, title: cite.from || "A piece of work", at, reqs: [] }).get(workId)!;
      if (!w.reqs.includes(reqId)) w.reqs.push(reqId);
    }
    plan.levels.push({ at, alias, reqId, level, cite, workId, lifted });
  };

  rec.steps.forEach((s, i) => {
    switch (s.kind) {
      case "role":
        if (plan.roleAt < 0) plan.roleAt = i;
        plan.reqs = s.requirements.map((r) => ({ id: r.id, text: r.text, label: reqLabel(r.text), must: r.kind === "must", weight: r.weight }));
        break;
      case "filter":
        plan.filterAt = i;
        plan.eligible = s.eligible;
        plan.left = Math.max(0, rec.pool - s.eligible);
        break;
      case "retrieval":
        plan.retrievalAt = i;
        plan.unread = Math.max(0, s.considered - s.kept);
        break;
      case "judging":
        personOf(s.alias, i);
        break;
      case "level":
        addLevel(i, s.alias, s.requirementId, s.level, firstCite(s.cited), false);
        break;
      case "judged": {
        const p = personOf(s.alias, i);
        p.judgedAt = i;
        p.clears = s.clears;
        p.shortOn = s.shortOn;
        break;
      }
      case "second_look": {
        const p = personOf(s.alias, i);
        for (const l of s.lifted) addLevel(i, s.alias, l.requirementId, l.level, firstCite(l.cited), true);
        if (s.clears !== null) p.clears = s.clears;
        break;
      }
      case "shortlist":
        plan.shortlistAt = i;
        plan.shortlist = s.aliases;
        break;
      case "end":
        plan.endAt = i;
        break;
    }
  });

  const totalWeight = plan.reqs.reduce((t, r) => t + r.weight * 3, 0) || 1;
  plan.people = [...people.values()];
  for (const p of plan.people) {
    p.rank = plan.shortlist.indexOf(p.alias) + 1;
    p.strength = plan.reqs.reduce((t, r) => t + (p.final.get(r.id) ?? 0) * r.weight, 0) / totalWeight;
    if (p.judgedAt < 0) p.judgedAt = p.judgingAt;
  }
  plan.works = [...works.values()];

  // Who plays in full: the top of the shortlist, the first person on it to be judged, and one person who is strong on
  // something but missing a must-have, because that shows a must-have splitting the field.
  const reqById = new Map(plan.reqs.map((r) => [r.id, r]));
  const bestOf = (alias: string): GLevel | null => {
    const mine = plan.levels.filter((l) => l.alias === alias && l.level >= 2 && readability(l.cite) >= 0);
    mine.sort((a, b) => score(b) - score(a) || a.at - b.at);
    return mine[0] ?? null;
  };
  const score = (l: GLevel) => (reqById.get(l.reqId)?.must ? 4 : 0) + l.level * 2 + readability(l.cite);
  const byRank = plan.people.filter((p) => p.rank > 0).sort((a, b) => a.rank - b.rank);
  const pick: GPerson[] = [];
  const add = (p: GPerson | undefined) => {
    if (p && !pick.includes(p) && pick.length < 3 && bestOf(p.alias)) pick.push(p);
  };
  add(byRank[0]);
  add([...byRank].sort((a, b) => a.order - b.order)[0]);
  const mustIds = new Set(plan.reqs.filter((r) => r.must).map((r) => r.id));
  const split = plan.people
    .filter((p) => p.rank === 0 && p.shortOn.some((r) => mustIds.has(r)) && [...p.final.values()].some((v) => v === 3))
    .sort((a, b) => b.strength - a.strength || a.order - b.order)[0];
  add(split);
  for (const p of [...byRank, ...[...plan.people].sort((a, b) => b.strength - a.strength || a.order - b.order)]) if (pick.length < 2) add(p);
  for (const p of pick) {
    plan.featured.add(p.alias);
    const b = bestOf(p.alias);
    if (b) plan.spoken.add(b.at);
    if (p.rank === 0) {
      // The must-have they had nothing for, held so the missing line shows.
      const gap = plan.levels.find((l) => l.alias === p.alias && mustIds.has(l.reqId) && l.level === 0 && !l.lifted);
      if (gap) plan.gaps.add(gap.at);
    }
  }
  // With nobody shortlisted, the path held is the closest anyone came.
  const order = byRank.length ? byRank : [...plan.people].sort((a, b) => b.strength - a.strength || a.order - b.order);
  plan.hero = order.map((p) => bestOf(p.alias)).find(Boolean) ?? null;
  return plan;
}

/* ---------------- what a visitor's browser is sent ---------------- */

/**
 * The same search, carrying only what the graph draws. A recording holds every passage the judge cited for every
 * person, with the judge's notes, the titles of their work and where each passage sits. The graph reads out two or
 * three sentences and draws the rest as lines, so a page that shows it to visitors sends this instead: the sentences
 * it reads, and for everything else just the level and which unnamed piece of work the line runs through.
 *
 * `planSearch` gives the same plan for both, which the tests pin. Change what the graph reads and this has to follow.
 */
export function forGraph(rec: Recording): Recording {
  if (rec.kind !== "search") return rec;
  const plan = planSearch(rec);
  const read = new Set(plan.spoken);
  if (plan.hero) read.add(plan.hero.at);
  const works = new Map<string, string>();
  let n = 0;
  const slim = (alias: string, cited: RecCited[], words: boolean): RecCited[] => {
    const c = firstCite(cited);
    if (!c) return [];
    const key = `${alias}|${c.from || "work"}`;
    const from = works.get(key) ?? works.set(key, `work-${works.size + 1}`).get(key)!;
    const kept: RecCited = { evidenceId: `e${++n}`, quote: words && !c.private ? c.quote : "", claim: "", where: "", from, trust: c.trust, code: c.code };
    if (c.private !== undefined) kept.private = c.private;
    return [kept];
  };
  const steps = rec.steps.map((s, i): Step => {
    if (s.kind === "level") return { ...s, note: "", cited: slim(s.alias, s.cited, read.has(i)) };
    if (s.kind === "second_look") return { ...s, lifted: s.lifted.map((l) => ({ ...l, passage: "", cited: slim(s.alias, l.cited, read.has(i)) })) };
    if (s.kind === "filter") return { ...s, left: [] };
    return s;
  });
  return { ...rec, sources: [], notes: [], steps };
}

/* ---------------- pacing ---------------- */

/** About how long the band's loop runs, before the player's pause at the end. */
export const GRAPH_LOOP_MS = 31_000;

/**
 * The timeline for SearchGraph. Every step of the recording gets a beat, in order, so the player's clock, its caption
 * and the picture stay in step. Featured people get time for their sentence; everyone else goes by in under a second.
 */
export function paceSearchGraph(rec: Recording): Timeline {
  if (rec.kind !== "search") return pace(rec);
  const plan = planSearch(rec);
  const quick = plan.people.filter((p) => !plan.featured.has(p.alias)).length;
  // Everyone not played in full shares about four seconds.
  const per = Math.max(300, Math.min(950, 4200 / Math.max(1, quick)));
  const levelsOf = new Map<string, number>();
  for (const l of plan.levels) levelsOf.set(l.alias, (levelsOf.get(l.alias) ?? 0) + 1);
  const spokenText = new Map(plan.levels.filter((l) => plan.spoken.has(l.at)).map((l) => [l.at, readingText(l.cite?.quote ?? "")]));

  const durOf = (i: number): number => {
    const s = rec.steps[i];
    const alias = "alias" in s ? s.alias : null;
    const full = alias ? plan.featured.has(alias) : false;
    const quickLevels = Math.max(1, levelsOf.get(alias ?? "") ?? 1);
    switch (s.kind) {
      case "role":
        return 2600;
      case "filter":
        return plan.left ? 2100 : 1100;
      case "retrieval":
        return plan.unread ? 900 : 350;
      case "judging":
        return full ? 380 : per * 0.18;
      case "level": {
        if (plan.spoken.has(i)) {
          // Long enough to read: about 14 ms a character, between 2.6 and 4 seconds.
          const n = spokenText.get(i)?.length ?? 100;
          return Math.max(2600, Math.min(4000, 1300 + n * 14));
        }
        if (plan.gaps.has(i)) return 1300;
        if (full) return s.level >= 2 ? 420 : 160;
        return (per * 0.6) / quickLevels;
      }
      case "judged":
        return full ? 760 : per * 0.22;
      case "second_look":
        return full ? 900 : 200;
      case "explain":
        return 120;
      case "shortlist":
        return 2600;
      case "end":
        return 4200;
      default:
        return 0;
    }
  };
  let at = 0;
  const beats: Beat[] = rec.steps.map((step, index) => {
    const dur = Math.round(durOf(index));
    const b: Beat = { step, index, start: at, dur, spoken: plan.spoken.has(index) };
    at += dur;
    return b;
  });
  return { beats, total: at };
}

/* ---------------- where things sit ---------------- */

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TextBlock extends Box {
  lines: string[];
  px: number;
  lh: number;
  align: "left" | "right" | "center";
}

export interface GraphLayout {
  stage: Stage;
  post: { node: Pt; startup: TextBlock; title: TextBlock };
  reqs: Map<string, { node: Pt; port: Pt; label: TextBlock }>;
  groups: Array<TextBlock>;
  /** One slot per person in the pool, in pool order. Judged people take the first slots, in judging order. */
  pool: Pt[];
  /** The pool slots of those who ruled the role out, and of those the search set aside unread. */
  ruledOut: number[];
  unread: number[];
  poolOf: Map<string, number>;
  poolText: TextBlock;
  people: Map<string, { node: Pt; label: TextBlock }>;
  /** Pieces of work are unnamed on screen: a title can name its author, so it only shows inside a quoted sentence. */
  works: Map<string, { node: Pt }>;
  /** Where each read sentence shows, by level step. */
  reading: Map<number, TextBlock>;
  /** On a phone, the one place a sentence shows, and the gutter the active line runs down. */
  readingSpot: Box | null;
  gutter: number;
}

const POST_TITLE = 24;
const REQ_PX = 12.5;
const REQ_LH = 16;
/** Requirement sizes on the wide stage, largest first: font size and line height. */
const REQ_SIZES: Array<[number, number]> = [
  [12.5, 16],
  [12, 15],
  [11.5, 14.5],
];
const PERSON_PX = 13;
const READ_PX = 15;
const READ_LH = 20.5;

/** Breaks text into lines no wider than `w` at `px`. A word longer than a line gets a line of its own. */
export function wrap(text: string, w: number, px: number, maxLines = 99): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const word of words) {
    const next = cur ? `${cur} ${word}` : word;
    if (cur && textWidth(next, px) > w) {
      lines.push(cur);
      cur = word;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1];
    while (last.length > 1 && textWidth(`${last}...`, px) > w) last = last.slice(0, last.lastIndexOf(" ") > 0 ? last.lastIndexOf(" ") : last.length - 1);
    kept[maxLines - 1] = `${last.replace(/[,;:\s-]+$/, "")}...`;
    return kept;
  }
  return lines;
}

function block(text: string, x: number, y: number, w: number, px: number, lh: number, align: TextBlock["align"] = "left", maxLines = 99): TextBlock {
  const lines = wrap(text, w, px, maxLines);
  const real = Math.min(w, Math.max(0, ...lines.map((l) => textWidth(l, px))));
  const bx = align === "left" ? x : align === "right" ? x - real : x - real / 2;
  return { x: bx, y, w: real, h: lines.length * lh, lines, px, lh, align };
}

/** Pool slots: which ones are ruled out, set aside, or judged. Spread evenly so the gaps read as a pattern. */
function poolSlots(plan: GraphPlan): { ruledOut: number[]; unread: number[]; poolOf: Map<string, number> } {
  const n = Math.max(plan.pool, plan.people.length + plan.left + plan.unread);
  const ruledOut: number[] = [];
  for (let k = 0; k < plan.left; k++) ruledOut.push(Math.min(n - 1, Math.floor(((k + 0.5) * n) / plan.left)));
  const free = Array.from({ length: n }, (_, i) => i).filter((i) => !ruledOut.includes(i));
  const unread: number[] = [];
  for (let k = 0; k < plan.unread && free.length; k++) unread.push(free.splice(Math.floor(((k + 0.5) * free.length) / Math.max(1, plan.unread - k)) % free.length, 1)[0]);
  const poolOf = new Map<string, number>();
  plan.people.forEach((p, i) => poolOf.set(p.alias, free[i] ?? i));
  return { ruledOut, unread, poolOf };
}

export function layoutGraph(plan: GraphPlan, stage: Stage): GraphLayout {
  return stage.tall ? layoutColumn(plan, stage) : layoutWide(plan, stage);
}

/** The line Patron draws between two nodes: a cubic with level tangents. The view draws the same one. */
export function curve(a: Pt, b: Pt): string {
  const c = Math.max(20, Math.abs(b.x - a.x) * 0.5);
  return `M${a.x.toFixed(1)},${a.y.toFixed(1)} C${(a.x + c).toFixed(1)},${a.y.toFixed(1)} ${(b.x - c).toFixed(1)},${b.y.toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)}`;
}

/** Points along `curve(a, b)`, for keeping sentences off the lines. */
function curvePoints(a: Pt, b: Pt, n = 16): Pt[] {
  const c = Math.max(20, Math.abs(b.x - a.x) * 0.5);
  const p1 = { x: a.x + c, y: a.y };
  const p2 = { x: b.x - c, y: b.y };
  const out: Pt[] = [];
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push({ x: u * u * u * a.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * b.x, y: u * u * u * a.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * b.y });
  }
  return out;
}

const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const inside = (p: Pt, b: Box) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
const grow = (b: Box, m: number): Box => ({ x: b.x - m, y: b.y - m, w: b.w + 2 * m, h: b.h + 2 * m });

/** The box a person's name and the line under it take. */
export function personBox(node: Pt): Box {
  return { x: node.x - 6, y: node.y - 10, w: 6 + 11 + 112, h: 32 };
}

/**
 * Where each read sentence shows. Beside its piece of work, on the side that covers the least of what is on screen
 * while it shows: never a name, a requirement or a node, and as little of the lines as it can, least of all the path
 * it explains.
 */
function readingBoxes(plan: GraphPlan, L: Omit<GraphLayout, "reading">, w: number): Map<number, TextBlock> {
  const out = new Map<number, TextBlock>();
  const { w: W, h: H } = L.stage;
  const pad = 20;
  const fixed: Array<{ b: Box; k: number }> = [
    { b: L.post.startup, k: 50 },
    { b: L.post.title, k: 50 },
    ...L.groups.map((b) => ({ b, k: 50 })),
    ...[...L.reqs.values()].map((r) => ({ b: grow(r.label, 4), k: 50 })),
  ];
  if (L.pool.length) {
    const xs = L.pool.map((p) => p.x);
    fixed.push({ b: { x: Math.min(...xs) - 8, y: L.pool[0].y - 8, w: Math.max(...xs) - Math.min(...xs) + 16, h: 16 }, k: 50 });
    fixed.push({ b: { x: L.poolText.x - 200, y: L.poolText.y, w: 200 + L.poolText.w, h: L.poolText.lh }, k: 50 });
  }
  const levelsTo = (alias: string) => plan.levels.filter((l) => l.alias === alias && l.level >= 1);
  const pathOf = (l: GLevel): Pt[] => {
    const req = L.reqs.get(l.reqId)?.port;
    const person = L.people.get(l.alias)?.node;
    const work = l.workId ? L.works.get(l.workId)?.node : null;
    if (!req || !person) return [];
    return work ? [...curvePoints(req, work), work, ...curvePoints(work, person)] : curvePoints(req, person);
  };

  for (const l of plan.levels) {
    const hero = plan.hero?.at === l.at;
    if (!plan.spoken.has(l.at) && !hero) continue;
    const node = l.workId ? L.works.get(l.workId)?.node : null;
    if (!node) continue;
    const lines = wrap(`"${readingText(l.cite?.quote ?? "")}"`, w, READ_PX, 5);
    const h = lines.length * READ_LH + 24;

    // What is on screen while it shows. The settled picture for the sentence held at the end; otherwise everyone
    // read so far, until the next person starts.
    const until = hero ? Infinity : Math.min(...plan.people.map((p) => p.judgingAt).filter((at) => at > l.at), plan.shortlistAt > l.at ? plan.shortlistAt : Infinity);
    const listed = new Set(plan.shortlist);
    const boxes = [...fixed];
    const lines2: Array<{ p: Pt; k: number }> = [];
    for (const p of plan.people) {
      if (p.judgingAt >= until) continue;
      const n = L.people.get(p.alias)!.node;
      boxes.push({ b: personBox(n), k: 50 });
      for (const m of levelsTo(p.alias)) {
        if (m.at >= until || (hero && (!listed.has(p.alias) || m.level < 2))) continue;
        // The path the sentence explains must stay in sight.
        const k = m.at === l.at ? 800 : m.level >= 2 ? 3 : 0;
        for (const q of pathOf(m)) lines2.push({ p: q, k });
      }
    }
    // Other pieces of work may go under the sentence for a moment (the view clears them), though it's better not to.
    for (const wk of plan.works) {
      if (wk.at >= until) continue;
      const b = L.works.get(wk.id)!;
      const own = wk.id === l.workId;
      const quiet = hero && !listed.has(wk.alias);
      boxes.push({ b: { x: b.node.x - 7, y: b.node.y - 7, w: 14, h: 14 }, k: own ? 50 : quiet ? 0.1 : 0.5 });
    }

    // The box is as wide as its longest line, plus the rule and its gap.
    const bw = Math.ceil(Math.max(...lines.map((t) => textWidth(t, READ_PX))) + 16);
    let best: { x: number; y: number; s: number } | null = null;

    for (let fx = 0; fx <= 12; fx++) {
      const x = Math.round(Math.max(pad, Math.min(W - pad - bw, node.x - 14 - (bw - 28) * (fx / 12))));
      for (const side of [1, -1]) {
        for (let k = 0; k < 10; k++) {
          const y = Math.round(side > 0 ? node.y + 12 + k * 9 : node.y - 12 - h - k * 9);
          if (y < pad - 8 || y + h > H - pad + 4) continue;
          const box = { x, y, w: bw, h };
          const room = grow(box, 8);
          let s = 0;
          for (const o of boxes) s += overlap(room, o.b) * o.k * 4;
          for (const q of lines2) if (inside(q.p, room)) s += q.k * 6;
          s += k * k * 6 + (side < 0 ? 30 : 0) + Math.abs(fx - 3) * 4;
          if (!best || s < best.s) best = { x, y, s };
        }
      }
    }
    if (best) out.set(l.at, { x: best.x, y: best.y, w: bw, h, lines, px: READ_PX, lh: READ_LH, align: "left" });
  }
  return out;
}

/** The post at the left, its requirements in a column beside it, and the graph opening to the right in arcs. */
function layoutWide(plan: GraphPlan, stage: Stage): GraphLayout {
  const { w: W, h: H } = stage;
  const pad = 28;
  const startup = block(plan.startup, pad, 0, 150, 12, 16);
  // The whole title, a size smaller when a long one needs it.
  const titlePx = [POST_TITLE, 22, 20, 18].find((px) => wrap(plan.title, 150, px).length <= 3) ?? 18;
  const title = block(plan.title, pad, 0, 150, titlePx, Math.round(titlePx * 1.17), "left", 3);
  const postH = startup.h + 4 + title.h;
  startup.y = Math.round(H / 2 - postH / 2 - 6);
  title.y = startup.y + startup.h + 4;
  const postNode = { x: pad + Math.max(title.w, startup.w) + 22, y: title.y + Math.min(title.h, 28) / 2 + 1 };

  // Requirements: must-haves, then nice-to-haves, each a dot, a label and a port the evidence leaves from.
  const reqX = Math.max(212, postNode.x + 46);
  const labelW = 188;
  // Whole requirements, a size smaller when there are many. Only past that are they cut to three lines.
  const hasNice = plan.reqs.some((r) => !r.must);
  const hasMust = plan.reqs.some((r) => r.must);
  const headH = 19;
  const rowGap = plan.reqs.length > 5 ? 9 : 15;
  const groupGap = 20;
  const heightAt = (px: number, lh: number) => plan.reqs.reduce((t, r) => t + wrap(r.label, labelW, px).length * lh + rowGap, 0) + 2 * headH + groupGap;
  const fit = REQ_SIZES.find(([px, lh]) => heightAt(px, lh) <= H - 2 * pad + 8);
  const [REQ_PX, REQ_LH] = fit ?? REQ_SIZES[REQ_SIZES.length - 1];
  const rows = plan.reqs.map((r) => ({ r, lines: wrap(r.label, labelW, REQ_PX, fit ? 99 : 3) }));
  const total = rows.reduce((t, x) => t + x.lines.length * REQ_LH, 0) + rowGap * Math.max(0, rows.length - 1) + (hasMust ? headH : 0) + (hasNice ? headH : 0) + (hasMust && hasNice ? groupGap - rowGap : 0);
  let y = Math.max(pad - 4, Math.round(H / 2 - total / 2 - 6));
  const reqs: GraphLayout["reqs"] = new Map();
  const groups: TextBlock[] = [];
  const order = [...rows.filter((x) => x.r.must), ...rows.filter((x) => !x.r.must)];
  const portX = reqX + 12 + labelW + 16;
  order.forEach((row, i) => {
    if (i === 0 || row.r.must !== order[i - 1].r.must) {
      if (i > 0) y += groupGap - rowGap;
      groups.push(block(row.r.must ? "Must have" : "Nice to have", reqX + 12, y, 120, 10.5, 14));
      y += headH;
    }
    const h = row.lines.length * REQ_LH;
    const label: TextBlock = { x: reqX + 12, y, w: Math.max(...row.lines.map((l) => textWidth(l, REQ_PX))), h, lines: row.lines, px: REQ_PX, lh: REQ_LH, align: "left" };
    const mid = y + REQ_LH / 2;
    // Evidence leaves just past the end of the words, level with the first line.
    reqs.set(row.r.id, { node: { x: reqX, y: mid }, port: { x: Math.round(label.x + label.w + 12), y: mid }, label });
    y += h + rowGap;
  });

  // People in a column at the right, spread down the whole height. Each settles level with the requirements they
  // were strongest on, so the lines run as flat as they can.
  const personX = W - pad - 128;
  const poolY = H - pad - 14;
  const fieldLo = pad + 4;
  const fieldHi = poolY - 34;
  const n = Math.max(1, plan.people.length);
  const step = Math.max(32, Math.min(64, (fieldHi - fieldLo) / n));
  const wantY = plan.people.map((p, i) => {
    let wsum = 0;
    let ysum = 0;
    for (const r of plan.reqs) {
      const v = p.final.get(r.id) ?? 0;
      if (!v) continue;
      const k = v * v * r.weight;
      wsum += k;
      ysum += k * (reqs.get(r.id)?.port.y ?? H / 2);
    }
    return (wsum ? ysum / wsum : H / 2) + i * 0.01;
  });
  const ys = spread(wantY, step, 0, fieldLo + 12 - step / 2, fieldHi - 12 + step / 2);
  const people: GraphLayout["people"] = new Map();
  plan.people.forEach((p, i) => {
    const node = { x: personX, y: Math.round(ys[i]) };
    people.set(p.alias, { node, label: { x: node.x + 11, y: node.y - 9, w: textWidth(p.alias, PERSON_PX), h: 30, lines: [p.alias], px: PERSON_PX, lh: 17, align: "left" } });
  });

  // Pieces of work sit between the requirements they prove and the person they belong to.
  const workX = Math.round(portX + (personX - portX) * 0.44);
  const wantW = plan.works.map((w, i) => {
    const pn = people.get(w.alias)!.node;
    const ry = w.reqs.reduce((t, r) => t + (reqs.get(r)?.port.y ?? H / 2), 0) / Math.max(1, w.reqs.length);
    return ry * 0.4 + pn.y * 0.6 + i * 0.01;
  });
  // Closer together when there are many, so they all stay on the stage.
  const workStep = Math.min(24, (fieldHi - pad - 10) / Math.max(1, plan.works.length));
  const wy = spread(wantW, workStep, 0, pad + 10, fieldHi);
  const works: GraphLayout["works"] = new Map();
  plan.works.forEach((w, i) => {
    const node = { x: workX, y: Math.round(wy[i]) };
    works.set(w.id, { node });
  });

  // The pool: a row along the floor under the people, where everyone starts.
  const slots = poolSlots(plan);
  const pn = Math.max(plan.pool, plan.people.length + plan.left + plan.unread);
  const gap = Math.max(5, Math.min(16, (W - pad - workX) / pn));
  const pool = Array.from({ length: pn }, (_, i) => ({ x: Math.round(W - pad - 3 - (pn - 1 - i) * gap), y: poolY }));
  const poolText = block("", W - pad, poolY + 10, 300, 11, 14, "right");

  const base = { stage, post: { node: postNode, startup, title }, reqs, groups, pool, ...slots, poolText, people, works, readingSpot: null, gutter: 0 };
  return { ...base, reading: readingBoxes(plan, base, 284) };
}

/** The phone: everything in one column, read top to bottom, with one line at a time running down the gutter. */
function layoutColumn(plan: GraphPlan, stage: Stage): GraphLayout {
  const { w: W } = stage;
  const pad = 14;
  const gutter = pad + 1;
  const textX = pad + 22;
  const textW = W - textX - pad;
  let y = 10;
  const startup = block(plan.startup, textX, y, textW, 12, 16);
  y += startup.h + 2;
  const title = block(plan.title, textX, y, textW, 22, 26, "left", 2);
  y += title.h;
  const postNode = { x: pad + 7, y: startup.y + (title.y + title.h - startup.y) / 2 };
  y += 16;

  const reqs: GraphLayout["reqs"] = new Map();
  const groups: TextBlock[] = [];
  const order = [...plan.reqs.filter((r) => r.must), ...plan.reqs.filter((r) => !r.must)];
  order.forEach((r, i) => {
    if (i === 0 || r.must !== order[i - 1].must) {
      if (i > 0) y += 6;
      groups.push(block(r.must ? "Must have" : "Nice to have", textX, y, textW, 10.5, 14));
      y += 18;
    }
    const lines = wrap(r.label, textW, REQ_PX, 3);
    const h = lines.length * REQ_LH;
    const mid = y + REQ_LH / 2;
    reqs.set(r.id, { node: { x: pad + 7, y: mid }, port: { x: pad + 7, y: mid }, label: { x: textX, y, w: textW, h, lines, px: REQ_PX, lh: REQ_LH, align: "left" } });
    y += h + 10;
  });

  // One place for the sentence being read, sized for the longest one.
  y += 8;
  const readW = textW;
  const reading = new Map<number, TextBlock>();
  let readH = 0;
  for (const l of plan.levels) {
    if (!plan.spoken.has(l.at) && plan.hero?.at !== l.at) continue;
    const lines = wrap(`"${readingText(l.cite?.quote ?? "")}"`, readW, 14.5, 6);
    readH = Math.max(readH, lines.length * 20);
    reading.set(l.at, { x: textX, y, w: readW, h: lines.length * 20, lines, px: 14.5, lh: 20, align: "left" });
  }
  const readingSpot = { x: textX, y, w: readW, h: readH + 22 };
  y += readingSpot.h + 22;

  // The people, in a row, with the pool they came from.
  const slots = poolSlots(plan);
  const n = Math.max(plan.pool, plan.people.length + plan.left + plan.unread);
  const rowW = W - pad * 2 - 12;
  const step = Math.min(30, rowW / Math.max(1, n));
  const x0 = pad + 7;
  const pool = Array.from({ length: n }, (_, i) => ({ x: x0 + i * step, y: y + 8 }));
  const people: GraphLayout["people"] = new Map();
  for (const p of plan.people) {
    const slot = slots.poolOf.get(p.alias) ?? 0;
    const node = pool[slot];
    const letter = p.alias.replace(/^Candidate /, "");
    people.set(p.alias, { node, label: { x: node.x - 10, y: node.y + 10, w: 20, h: 14, lines: [letter], px: 11, lh: 14, align: "center" } });
  }
  y += 8 + 10 + 14 + 10;
  const poolText = block("", textX - 22, y, W - pad * 2, 11.5, 15, "left");
  y += 15 * 2 + 8;

  const works: GraphLayout["works"] = new Map();
  for (const w of plan.works) works.set(w.id, { node: { x: gutter, y: readingSpot.y + readingSpot.h - 8 } });

  return {
    stage: { ...stage, h: Math.max(stage.h, Math.ceil(y)) },
    post: { node: postNode, startup, title },
    reqs,
    groups,
    pool,
    ...slots,
    poolText,
    people,
    works,
    reading,
    readingSpot,
    gutter,
  };
}

/* ---------------- stages ---------------- */

export const GRAPH_WIDE: Stage = { w: 1000, h: 520, tall: false };
const PHONE_W = 320;

/**
 * The two stages to pass RunPlayer as `searchStage`. The wide one matches the profile band, so switching tabs doesn't
 * move the page. The phone one is as tall as its content.
 */
export function searchGraphStages(rec: Recording): { wide: Stage; tall: Stage } {
  const plan = planSearch(rec);
  const tall = layoutColumn(plan, { w: PHONE_W, h: 0, tall: true });
  return { wide: GRAPH_WIDE, tall: { w: PHONE_W, h: tall.stage.h, tall: true } };
}
