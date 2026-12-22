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
 * people still plays in about half a minute. The longest holds go to the sentences a viewer has to read.
 */
import { LEVEL_WORDS, andList, pace, type Beat, type RecCited, type Recording, type Step, type Timeline } from "@/core/recording";
import { plain } from "./frame";
import { textWidth, type Pt, type Stage } from "./layout";

export type Level = 0 | 1 | 2 | 3;

/* ---------------- what is in the graph ---------------- */

export interface GReq {
  id: string;
  /** The requirement as the founder wrote it. */
  text: string;
  /** The same words as a label: "Built and shipped..." instead of "Has built and shipped...". */
  label: string;
  /** The label cut at a clause, for a line or two in the picture. The whole label shows on hover and focus. */
  short: string;
  must: boolean;
  weight: number;
}

/** One level the judge gave: a person on a requirement, at one step. A second look that raised a level is one too. */
export interface GLevel {
  at: number;
  alias: string;
  reqId: string;
  level: Level;
  /** The citation the picture shows: of the passages the judge cited, the one that fits this requirement best. */
  cite: RecCited | null;
  /** A founder-facing description in place of a direct quote. */
  summary?: string;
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
  shortlistOnly: boolean;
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
  /** The strongest proof of each person a visitor can pick at rest: the first three of the shortlist. */
  best: Map<string, GLevel>;
}

/** How many of the shortlist can be picked at rest. Each one's sentence is sent to the browser, so it stays small. */
export const PICKABLE = 3;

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

/**
 * A requirement cut to a line or two: "Built or integrated an AI model or agent" for "...into a software project to
 * solve a specific problem". It stops at a clause, never inside a word, and the picture shows the rest on hover.
 */
const CLAUSES = [" that ", " which ", " who ", " such as ", " so that ", " in order to ", " from ", " into ", " including ", " (", "; "];
export function shortLabel(text: string, max = 62): string {
  const full = reqLabel(text);
  if (full.length <= max) return full;
  let cut = -1;
  for (const c of CLAUSES) {
    for (let i = full.indexOf(c, 18); i >= 0 && i <= max; i = full.indexOf(c, i + 1)) cut = Math.max(cut, i);
  }
  if (cut > 0) return full.slice(0, cut).replace(/[,;:\s-]+$/, "");
  const clip = full.slice(0, max - 3);
  return `${clip.slice(0, Math.max(clip.lastIndexOf(" "), 20)).replace(/[,;:\s-]+$/, "")}...`;
}

const STOP = new Set(
  "a an and or the of to in on for with by from that this these those is are was were be been has have had it its as at into their they them his her our your you we not no can could would will than then which who whose such other others any all some more most used using".split(" "),
);
const IRREGULAR: Record<string, string> = { built: "build", wrote: "write", written: "write", ran: "run", made: "make", led: "lead", taught: "teach" };
/** The words of a text that carry its meaning, lowercased, each once. */
function keywords(text: string): string[] {
  const words = clean(text).toLowerCase().match(/[a-z0-9]+/g) ?? [];
  return [...new Set(words.filter((w) => (w.length >= 3 || w === "ai") && !STOP.has(w)).map((w) => IRREGULAR[w] ?? w))];
}
/** "ship" and "shipped", "user" and "users", "agent" and "agents". */
const sameWord = (a: string, b: string) => {
  const n = Math.min(a.length, b.length, 6);
  return n >= 3 && a.slice(0, n) === b.slice(0, n) && (n >= 4 || a.length === b.length || Math.abs(a.length - b.length) <= 2);
};

/**
 * How well one cited passage fits one requirement. The judge often cites the same strong passage under several
 * requirements, and lists it first each time, so the first citation is not the one that fits best. This prefers a
 * passage that can be read out, shares words with the requirement, and was cited under this requirement only.
 * `uses` is how many requirements this person's judge cited the passage under, and `pos` its place in the list.
 */
export function citeFit(req: string, c: RecCited, uses: number, pos: number): number {
  const read = readability(c);
  if (read < 0) return -10 - pos;
  const want = keywords(req);
  const have = keywords(`${c.quote} ${c.claim}`);
  const shared = want.filter((w) => have.some((h) => sameWord(w, h))).length;
  return read + 1.5 * Math.min(2, shared) + (uses <= 1 ? 1.5 : uses === 2 ? 0.5 : 0) - 0.3 * pos;
}

/** The citation a level shows: the one that fits the requirement best. With one citation, that one. */
export function pickCite(req: string, cited: RecCited[], usesOf: (c: RecCited) => number): RecCited | null {
  let best: RecCited | null = null;
  let top = -Infinity;
  cited.forEach((c, pos) => {
    const fit = citeFit(req, c, usesOf(c), pos);
    if (fit > top) {
      top = fit;
      best = c;
    }
  });
  return best;
}

export function planSearch(rec: Recording): GraphPlan {
  const plan: GraphPlan = {
    shortlistOnly: !!rec.shortlistOnly,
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
    best: new Map(),
  };
  // How many requirements each person's judge cited a passage under: one is the most telling.
  const cites = new Map<string, Set<string>>();
  const note = (alias: string, reqId: string, cited: RecCited[]) => {
    for (const c of cited) {
      const key = `${alias}|${c.evidenceId}`;
      (cites.get(key) ?? cites.set(key, new Set()).get(key)!).add(reqId);
    }
  };
  for (const s of rec.steps) {
    if (s.kind === "level") note(s.alias, s.requirementId, s.cited);
    else if (s.kind === "second_look") for (const l of s.lifted) note(s.alias, l.requirementId, l.cited);
  }
  const reqText = new Map<string, string>();
  const citeFor = (alias: string, reqId: string, cited: RecCited[]) => pickCite(reqText.get(reqId) ?? "", cited, (c) => cites.get(`${alias}|${c.evidenceId}`)?.size ?? 1);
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
    const step = rec.steps[at];
    const summary = plan.shortlistOnly && step.kind === "level" && level >= 2 ? step.note : undefined;
    if (level >= 2 && (cite || summary)) {
      workId = `${alias}|${cite?.from || "work"}`;
      const w = works.get(workId) ?? works.set(workId, { id: workId, alias, title: cite?.from || "A piece of work", at, reqs: [] }).get(workId)!;
      if (!w.reqs.includes(reqId)) w.reqs.push(reqId);
    }
    plan.levels.push({ at, alias, reqId, level, cite, workId, lifted, summary });
  };

  rec.steps.forEach((s, i) => {
    switch (s.kind) {
      case "role":
        if (plan.roleAt < 0) plan.roleAt = i;
        plan.reqs = s.requirements.map((r) => ({ id: r.id, text: r.text, label: reqLabel(r.text), short: shortLabel(r.text), must: r.kind === "must", weight: r.weight }));
        for (const r of s.requirements) reqText.set(r.id, r.text);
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
        addLevel(i, s.alias, s.requirementId, s.level, citeFor(s.alias, s.requirementId, s.cited), false);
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
        for (const l of s.lifted) addLevel(i, s.alias, l.requirementId, l.level, citeFor(s.alias, l.requirementId, l.cited), true);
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
    const mine = plan.levels.filter((l) => l.alias === alias && l.level >= 2 && (l.summary || readability(l.cite) >= 0));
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
  for (const p of byRank.slice(0, PICKABLE)) {
    const b = bestOf(p.alias);
    if (b) plan.best.set(p.alias, b);
  }
  if (plan.hero && !plan.best.has(plan.hero.alias)) plan.best.set(plan.hero.alias, plan.hero);
  return plan;
}

/* ---------------- what the picture reads ---------------- */

/** What the picture is reading: a sentence that backs a requirement, or a must-have nobody's work backed. */
export type Reading = { kind: "quote"; level: GLevel; text: string } | { kind: "gap"; level: GLevel };

/** The longest sentence the picture reads out, in characters. */
export const READ_MAX = 190;
const asQuote = (level: GLevel): Reading => ({ kind: "quote", level, text: level.summary ?? readingText(level.cite?.quote ?? "", READ_MAX) });

/**
 * What the picture reads while step `cur` plays. A person's sentence holds until they are judged. A must-have they
 * had nothing for takes its place the moment it is judged, in the label, the sentence and the line together, so the
 * picture never says "Strong" over a gap. From the shortlist on it is the top person's proof.
 */
export function readingAt(plan: GraphPlan, cur: number): Reading | null {
  if (plan.shortlistAt >= 0 && cur >= plan.shortlistAt) return plan.hero ? asQuote(plan.hero) : null;
  const person = plan.people.find((p) => p.judgingAt <= cur && cur <= p.judgedAt);
  if (!person) return null;
  let out: Reading | null = null;
  for (const l of plan.levels) {
    if (l.alias !== person.alias || l.at > cur) continue;
    if (plan.gaps.has(l.at)) out = { kind: "gap", level: l };
    else if (plan.spoken.has(l.at)) out = asQuote(l);
  }
  return out;
}

/** What the picture reads at rest for the person a visitor picked. */
export function readingOf(plan: GraphPlan, alias: string): Reading | null {
  const b = plan.best.get(alias);
  return b ? asQuote(b) : null;
}

/** "Strong on this must-have", "Not shown for this nice-to-have": the level in words, on the real kind of requirement. */
export function fitWords(plan: GraphPlan, l: GLevel): string {
  const kind = plan.reqs.find((r) => r.id === l.reqId)?.must ? "must-have" : "nice-to-have";
  return l.level === 0 ? `Not shown for this ${kind}` : `${LEVEL_WORDS[l.level]} on this ${kind}`;
}

/**
 * The picture in sentences, for a screen reader: the search in one line, then one sentence for each path a visitor
 * can pick, with the requirement, the level, the sentence and whose it is, and one for each must-have left open.
 */
export function describeSearch(plan: GraphPlan, name: (alias: string) => string = (a) => a): string[] {
  const out: string[] = [];
  const read = plan.people.length;
  const picked = plan.shortlist.map(name);
  if (plan.shortlistOnly) out.push(`Patron checked the work of ${plan.pool} students for ${plan.title} and shortlisted ${picked.length ? andList(picked) : "nobody"}.`);
  else out.push(`Patron read the work of ${read} of ${plan.pool} ${plan.pool === 1 ? "student" : "students"} for ${plan.title} at ${plan.startup}${picked.length ? ` and shortlisted ${andList(picked)}` : ""}.`);
  const req = (id: string) => plan.reqs.find((r) => r.id === id);
  for (const [alias, l] of plan.best) {
    const r = req(l.reqId);
    if (!r) continue;
    const rank = plan.shortlist.includes(alias) ? "is shortlisted" : "came closest";
    if (l.summary) out.push(`${name(alias)} ${rank}. ${LEVEL_WORDS[l.level]} on "${r.label}". ${l.summary}`);
    else out.push(`${name(alias)} ${rank}. For the ${r.must ? "must-have" : "nice-to-have"} "${r.label}", Patron rated them ${LEVEL_WORDS[l.level]} from this sentence in a piece of their work: "${readingText(l.cite?.quote ?? "", READ_MAX)}"`);
  }
  for (const l of plan.levels) {
    const r = req(l.reqId);
    if (plan.gaps.has(l.at) && r) out.push(`${name(l.alias)} is not on the shortlist. Patron found nothing in their work for the must-have "${r.label}".`);
  }
  return out;
}

/* ---------------- what a visitor's browser is sent ---------------- */

/**
 * The same search, carrying only what the graph draws. A recording holds every passage the judge cited for every
 * person, with the judge's notes, the titles of their work and where each passage sits. The graph reads out two or
 * three sentences and lets a visitor pick each shortlisted person's best one, and draws the rest as lines. So a page
 * that shows it to visitors sends this instead: those sentences (four at most), and for everything else just the level
 * and which unnamed piece of work the line runs through.
 *
 * `planSearch` gives the same plan for both, which the tests pin. Change what the graph reads and this has to follow.
 */
export function forGraph(rec: Recording): Recording {
  if (rec.kind !== "search") return rec;
  const plan = planSearch(rec);
  const key = (at: number, reqId: string) => `${at}|${reqId}`;
  // The citation the plan chose for each level, so the trim keeps exactly the passage the picture would show.
  const chosen = new Map(plan.levels.map((l) => [key(l.at, l.reqId), l.cite]));
  const read = new Set<string>();
  for (const l of plan.levels) if (plan.spoken.has(l.at)) read.add(key(l.at, l.reqId));
  for (const l of plan.best.values()) read.add(key(l.at, l.reqId));
  if (plan.hero) read.add(key(plan.hero.at, plan.hero.reqId));
  const works = new Map<string, string>();
  let n = 0;
  const slim = (alias: string, at: number, reqId: string): RecCited[] => {
    const c = chosen.get(key(at, reqId));
    if (!c) return [];
    const k = `${alias}|${c.from || "work"}`;
    const from = works.get(k) ?? works.set(k, `work-${works.size + 1}`).get(k)!;
    const kept: RecCited = { evidenceId: `e${++n}`, quote: read.has(key(at, reqId)) && !c.private ? c.quote : "", claim: "", where: "", from, trust: c.trust, code: c.code };
    if (c.private !== undefined) kept.private = c.private;
    return [kept];
  };
  const steps = rec.steps.map((s, i): Step => {
    if (s.kind === "level") return { ...s, note: "", cited: slim(s.alias, i, s.requirementId) };
    if (s.kind === "second_look") return { ...s, lifted: s.lifted.map((l) => ({ ...l, passage: "", cited: slim(s.alias, i, l.requirementId) })) };
    if (s.kind === "filter") return { ...s, left: [] };
    return s;
  });
  return { ...rec, sources: [], notes: [], steps };
}

/* ---------------- pacing ---------------- */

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
  const spokenText = new Map(plan.levels.filter((l) => plan.spoken.has(l.at)).map((l) => [l.at, l.summary ?? readingText(l.cite?.quote ?? "")]));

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
        return plan.shortlistOnly ? 0 : 4200;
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
}

/**
 * The wide graph, laid out for the width it is drawn at, so its type is the size it says it is. Left to right: the
 * job post, its requirements, the pieces of work, the people. Under the graph runs a band for the one sentence being
 * read, tied to its piece of work by a line that drops from the node and turns along the top of the band.
 */
export interface GraphLayout {
  stage: Stage;
  /** The graph's own zone, above the band. */
  top: number;
  bottom: number;
  post: { node: Pt; startup: TextBlock; title: TextBlock };
  reqs: Map<string, { node: Pt; port: Pt; label: TextBlock }>;
  groups: Array<{ text: string; x: number; y: number }>;
  /** One dot for everyone in the pool, at the head of the people column. The ones read go on to become people. */
  pool: Pt[];
  ruledOut: number[];
  unread: number[];
  poolOf: Map<string, number>;
  /** Each person twice: where they are judged, and where they come to rest once the shortlist is in. */
  people: Map<string, { slot: Pt; rest: Pt }>;
  /** Where the line about the pool sits, and at rest the two lines that head the shortlist and everyone else. */
  heads: { pool: Pt; listed: Pt; others: Pt | null };
  nameW: number;
  namePx: number;
  /** Pieces of work are unnamed on screen: a title can name its author, so it only shows inside a quoted sentence. */
  works: Map<string, Pt>;
  /** The x between the pieces of work, kept clear for the line that drops to the sentence. */
  lane: number;
  band: { x: number; y: number; w: number; h: number; textX: number; textW: number; px: number; lh: number };
}

/** The graph is drawn at its real width between these two. Narrower, the search is told as a column instead. */
export const GRAPH_MIN_W = 760;
export const GRAPH_MAX_W = 1104;

/** A serif sets a little narrower than the sans `textWidth` measures. */
const SERIF = 0.9;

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
    while (last.includes(" ") && textWidth(`${last}...`, px) > w) last = last.slice(0, last.lastIndexOf(" "));
    kept[maxLines - 1] = `${last.replace(/[,;:\s-]+$/, "")}...`;
    return kept;
  }
  return lines;
}

/** Two lines read better near the same length than as a long one and a stray word. */
function balance(lines: string[], px: number): string[] {
  if (lines.length !== 2) return lines;
  let [a, b] = lines;
  for (;;) {
    const cut = a.lastIndexOf(" ");
    if (cut < 0) break;
    const na = a.slice(0, cut);
    const nb = `${a.slice(cut + 1)} ${b}`;
    if (textWidth(nb, px) > textWidth(na, px)) break;
    a = na;
    b = nb;
  }
  return [a, b];
}

function block(text: string, x: number, y: number, w: number, px: number, lh: number, maxLines = 99): TextBlock {
  const lines = balance(wrap(text, w, px, maxLines), px);
  return { x, y, w: Math.min(w, Math.max(0, ...lines.map((l) => textWidth(l, px)))), h: lines.length * lh, lines, px, lh };
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Pool slots: which ones are ruled out, set aside, or judged. Spread evenly so the gaps read as a pattern. */
export function poolSlots(plan: GraphPlan): { n: number; ruledOut: number[]; unread: number[]; poolOf: Map<string, number> } {
  const n = Math.max(plan.pool, plan.people.length + plan.left + plan.unread);
  const ruledOut: number[] = [];
  for (let k = 0; k < plan.left; k++) ruledOut.push(Math.min(n - 1, Math.floor(((k + 0.5) * n) / plan.left)));
  const free = Array.from({ length: n }, (_, i) => i).filter((i) => !ruledOut.includes(i));
  const unread: number[] = [];
  for (let k = 0; k < plan.unread && free.length; k++) unread.push(free.splice(Math.floor(((k + 0.5) * free.length) / Math.max(1, plan.unread - k)) % free.length, 1)[0]);
  const poolOf = new Map<string, number>();
  plan.people.forEach((p, i) => poolOf.set(p.alias, free[i] ?? i));
  return { n, ruledOut, unread, poolOf };
}

/** Keeps points at least `gap` apart between `lo` and `hi`, each as near to where it wants to be as the rest allow. */
function apart(wants: number[], gap: number, lo: number, hi: number): number[] {
  const order = wants.map((v, i) => ({ v: clamp(v, lo, hi), i })).sort((a, b) => a.v - b.v || a.i - b.i);
  for (let k = 1; k < order.length; k++) order[k].v = Math.max(order[k].v, order[k - 1].v + gap);
  for (let k = order.length - 1; k >= 0; k--) order[k].v = Math.min(order[k].v, k === order.length - 1 ? hi : order[k + 1].v - gap);
  const out: number[] = [];
  for (const o of order) out[o.i] = o.v;
  return out;
}

/** The line Patron draws between two nodes: a cubic with level tangents. */
export function curve(a: Pt, b: Pt): string {
  const c = Math.max(16, Math.abs(b.x - a.x) * 0.5);
  return `M${a.x.toFixed(1)},${a.y.toFixed(1)} C${(a.x + c).toFixed(1)},${a.y.toFixed(1)} ${(b.x - c).toFixed(1)},${b.y.toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)}`;
}

/**
 * The line that ties a sentence to its piece of work: out of the node into the lane between the pieces of work, down
 * that lane so it touches no other node, a soft corner, along the top of the band to its left edge, and down the side
 * of the sentence.
 */
export function leader(from: Pt, band: GraphLayout["band"], lane: number = from.x): string {
  const r = 10;
  const y = band.y;
  const x = band.x;
  const n = (v: number) => v.toFixed(1);
  const dx = lane - from.x;
  const j = Math.min(Math.abs(dx), 8);
  const out = j > 0 ? ` L${n(lane - Math.sign(dx) * j)},${n(from.y)} Q${n(lane)},${n(from.y)} ${n(lane)},${n(from.y + j)}` : "";
  return `M${n(from.x)},${n(from.y)}${out} L${n(lane)},${n(y - r)} Q${n(lane)},${n(y)} ${n(lane - r)},${n(y)} L${n(x + r)},${n(y)} Q${n(x)},${n(y)} ${n(x)},${n(y + r)} L${n(x)},${n(band.y + band.h)}`;
}

/** Every sentence the picture can read out: the ones it plays and the ones a visitor can pick at rest. */
export function readTexts(plan: GraphPlan): string[] {
  const at = new Map<string, GLevel>();
  for (const l of plan.levels) if (plan.spoken.has(l.at)) at.set(`${l.at}|${l.reqId}`, l);
  for (const l of plan.best.values()) at.set(`${l.at}|${l.reqId}`, l);
  return [...at.values()].map((l) => l.summary ?? readingText(l.cite?.quote ?? "", READ_MAX)).filter(Boolean);
}

export function layoutGraph(plan: GraphPlan, width: number): GraphLayout {
  const W = Math.round(clamp(width, GRAPH_MIN_W, GRAPH_MAX_W));
  const big = W >= 940;
  const padL = 4;
  const padR = 4;
  const top = 2;

  /* ---- the requirements set the graph's height ---- */
  const roleW = clamp(W * 0.165, 128, 184);
  const postX = padL + roleW + 18;
  const reqX = postX + clamp(W * 0.058, 40, 68);
  const labelX = reqX + 15;
  const labelW = clamp(W * 0.235, 178, 262);
  const sizes = { must: big ? 15 : 14, nice: big ? 14 : 13.5 };
  const lhOf = (px: number) => Math.round(px * 1.36);
  const sets = [
    { text: "Must-have", reqs: plan.reqs.filter((r) => r.must), px: sizes.must },
    { text: "Nice to have", reqs: plan.reqs.filter((r) => !r.must), px: sizes.nice },
  ].filter((g) => g.reqs.length);
  const GROUP_H = 24;
  const GROUP_GAP = 22;
  const rowsOf = sets.map((g) => g.reqs.map((r) => wrap(r.short, labelW, g.px, 2)));
  const fixed = sets.length * GROUP_H + Math.max(0, sets.length - 1) * GROUP_GAP + rowsOf.reduce((t, rows, gi) => t + rows.reduce((u, lines) => u + lines.length * lhOf(sets[gi].px), 0), 0);
  const gaps = Math.max(0, plan.reqs.length - sets.length);
  const peopleNeed = 52 + plan.people.length * 30;
  const minGraph = Math.max(336, peopleNeed);
  const rowGap = clamp((minGraph - 28 - fixed) / Math.max(1, gaps), 12, 26);
  const contentH = fixed + rowGap * gaps;
  const graphH = Math.max(minGraph, contentH + 28);
  const bottom = top + graphH;

  const reqs: GraphLayout["reqs"] = new Map();
  const groups: GraphLayout["groups"] = [];
  let y = top + (graphH - contentH) / 2;
  sets.forEach((g, gi) => {
    if (gi > 0) y += GROUP_GAP;
    groups.push({ text: g.text, x: labelX, y });
    y += GROUP_H;
    g.reqs.forEach((r, i) => {
      const lh = lhOf(g.px);
      const label = block(r.short, labelX, y, labelW, g.px, lh, 2);
      const cy = y + lh / 2;
      // The line leaves a little past the end of the first line of the label.
      const end = labelX + Math.min(labelW, textWidth(label.lines[0] ?? "", g.px) * 1.05) + 12;
      reqs.set(r.id, { node: { x: reqX, y: cy }, port: { x: end, y: cy }, label });
      y += label.h + (i < g.reqs.length - 1 ? rowGap : 0);
    });
  });

  /* ---- the job post, beside the middle of the graph ---- */
  const mid = top + graphH / 2;
  const titlePx = big ? 30 : 26;
  const titleLh = titlePx + 4;
  const titleLines = wrap(plan.title, roleW, titlePx * SERIF, 3);
  const titleH = titleLines.length * titleLh;
  const startup: TextBlock = { x: padL, y: mid - titleH / 2 - 22, w: roleW, h: 18, lines: [plan.startup], px: 13, lh: 18 };
  const title: TextBlock = { x: padL, y: mid - titleH / 2, w: roleW, h: titleH, lines: titleLines, px: titlePx, lh: titleLh };

  /* ---- the people ---- */
  const nameW = big ? 150 : 138;
  const namePx = big ? 15 : 14;
  // The name starts 14 to the right of the dot.
  const personX = W - padR - nameW - 14;
  const headH = 40;
  const n = plan.people.length;
  const pitch = clamp((graphH - headH - 14) / Math.max(1, n), 24, 46);
  const slotY = (i: number) => top + headH + pitch / 2 + i * pitch;
  const listed = plan.people.filter((p) => p.rank > 0).sort((a, b) => a.rank - b.rank);
  const others = plan.people.filter((p) => p.rank === 0);
  const LISTED_PITCH = 46;
  const listedY = (i: number) => top + 30 + LISTED_PITCH / 2 + i * LISTED_PITCH;
  const othersHeadY = top + 30 + listed.length * LISTED_PITCH + 14;
  const othersTop = othersHeadY + 30;
  const othersPitch = clamp((bottom - 6 - othersTop) / Math.max(1, others.length - 0.5), 14, 28);
  const people: GraphLayout["people"] = new Map();
  plan.people.forEach((p, i) => {
    const slot = { x: personX, y: slotY(i) };
    const rest = !listed.length ? slot : p.rank > 0 ? { x: personX, y: listedY(listed.indexOf(p)) } : { x: personX, y: othersTop + others.indexOf(p) * othersPitch };
    people.set(p.alias, { slot, rest });
  });

  const slots = poolSlots(plan);
  const poolTop = top + headH + 4;
  const poolPitch = Math.min(20, (bottom - 10 - poolTop) / Math.max(1, slots.n - 1));
  const pool = Array.from({ length: slots.n }, (_, i) => ({ x: personX, y: poolTop + i * poolPitch }));

  /* ---- the pieces of work, between what they prove and whose they are ---- */
  const portMax = labelX + labelW + 14;
  const workX = portMax + (personX - portMax) * 0.52;
  const wants = plan.works.map((w) => {
    const py = people.get(w.alias)?.slot.y ?? mid;
    const ry = w.reqs.reduce((t, id) => t + (reqs.get(id)?.node.y ?? mid), 0) / Math.max(1, w.reqs.length);
    return ry * 0.45 + py * 0.55;
  });
  const ys = apart(wants, Math.min(18, (graphH - 40) / Math.max(1, plan.works.length)), top + 20, bottom - 16);
  // Top to bottom they step left and right of the column, so the line that drops from one to its sentence runs
  // beside the others and never through them.
  const rank = ys.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const side = new Map(rank.map((r, k) => [r.i, k % 2 ? 11 : -11]));
  const works: GraphLayout["works"] = new Map(plan.works.map((w, i) => [w.id, { x: workX + (side.get(i) ?? 0), y: ys[i] }]));

  /* ---- the band the sentence is read in ---- */
  const px = big ? 21 : 19;
  const lh = Math.round(px * 1.4);
  const textX = padL + 22;
  const textW = Math.min(W - textX - padR - 12, 800);
  const lines = clamp(Math.max(0, ...readTexts(plan).map((t) => wrap(`"${t}"`, textW, px * SERIF).length)), 2, 5);
  const band = { x: padL + 1, y: bottom + 12, w: W - padL - padR - 1, h: 18 + lines * lh + 38, textX, textW, px, lh };

  return {
    stage: { w: W, h: Math.ceil(band.y + band.h + 2), tall: false },
    top,
    bottom,
    post: { node: { x: postX, y: mid }, startup, title },
    reqs,
    groups,
    pool,
    ruledOut: slots.ruledOut,
    unread: slots.unread,
    poolOf: slots.poolOf,
    people,
    heads: { pool: { x: personX - 5, y: top }, listed: { x: personX - 5, y: top + 4 }, others: listed.length && others.length ? { x: personX - 5, y: othersHeadY } : null },
    nameW,
    namePx,
    works,
    lane: workX,
    band,
  };
}

/* ---------------- stages ---------------- */

/**
 * The stage to draw the graph on at a given width, for RunPlayer's `searchStage`. Under `GRAPH_MIN_W` there is none:
 * the search is told as a column that flows like any other text, at the size the page sets.
 */
export function searchGraphStage(rec: Recording): (width: number) => Stage | null {
  const plan = planSearch(rec);
  const made = new Map<number, Stage>();
  return (width) => {
    if (width < GRAPH_MIN_W) return null;
    const w = Math.round(clamp(width, GRAPH_MIN_W, GRAPH_MAX_W));
    const hit = made.get(w);
    if (hit) return hit;
    const stage = layoutGraph(plan, w).stage;
    made.set(w, stage);
    return stage;
  };
}
