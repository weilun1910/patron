/**
 * Where everything in a run's picture sits. Pure and deterministic: the same recording on the same stage always
 * lays out the same way, so a replay looks the same every time and a baked recording looks the same on the homepage.
 *
 * Positions are in stage units. The player draws the stage at a fixed size and scales it to fit, so text scales with
 * it. A wide stage (the admin page, a full screen, the homepage band) reads left to right. A tall one (a phone) reads
 * top to bottom.
 */
import { andList, count, isWorkNode, type RecNode, type RecQuote, type RecRequirement, type RecSource, type Recording } from "@/core/recording";
import { plain } from "./frame";

export interface Stage {
  w: number;
  h: number;
  tall: boolean;
  /**
   * A brief stage draws one path in full from the start (a sentence, the piece of work it backs and a few things
   * that work shows) and keeps the rest of the record quiet and counted. The homepage band is brief; the admin room
   * draws everything.
   */
  brief?: boolean;
}

export const ROOM: Stage = { w: 1000, h: 600, tall: false };
export const BAND: Stage = { w: 1000, h: 520, tall: false, brief: true };
/** A phone. A profile's picture sets its own height on it (see profileTall), so the band is as tall as what it shows. */
export const PHONE: Stage = { w: 400, h: 620, tall: true };

export interface Pt {
  x: number;
  y: number;
}
export interface Box extends Pt {
  w: number;
  h: number;
}

/* ---------------- what a recording holds ---------------- */

export interface ProfileCast {
  sources: RecSource[];
  quotes: RecQuote[];
  works: RecNode[];
  shows: RecNode[];
  edges: Array<{ from: string; to: string; strength: number; evidenceIds: string[] }>;
}

export function profileCast(rec: Recording): ProfileCast {
  const quotes: RecQuote[] = [];
  const nodes = new Map<string, RecNode>();
  const edges = new Map<string, ProfileCast["edges"][number]>();
  for (const s of rec.steps) {
    if (s.kind === "quote") quotes.push(s.quote);
    else if (s.kind === "node") nodes.set(s.node.id, s.node);
    else if (s.kind === "edge") edges.set(`${s.from}>${s.to}`, { from: s.from, to: s.to, strength: s.strength, evidenceIds: s.evidenceIds });
  }
  const all = [...nodes.values()];
  return { sources: rec.sources, quotes, works: all.filter(isWorkNode), shows: all.filter((n) => !isWorkNode(n)), edges: [...edges.values()] };
}

export interface SearchCast {
  requirements: RecRequirement[];
  aliases: string[];
  pool: number;
}

export function searchCast(rec: Recording): SearchCast {
  let requirements: RecRequirement[] = [];
  const aliases: string[] = [];
  for (const s of rec.steps) {
    if (s.kind === "role") requirements = s.requirements;
    if ((s.kind === "judging" || s.kind === "judged") && !aliases.includes(s.alias)) aliases.push(s.alias);
  }
  return { requirements, aliases, pool: rec.pool };
}

/* ---------------- small geometry ---------------- */

const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/** Points in an ellipse, filled from the middle outward: a sunflower. Quote k lands at point k, so a source's dots grow as it is read. */
export function sunflower(n: number, c: Pt, rx: number, ry: number): Pt[] {
  return Array.from({ length: n }, (_, k) => {
    const r = Math.sqrt((k + 0.5) / Math.max(1, n));
    const a = k * GOLDEN;
    return { x: c.x + rx * r * Math.cos(a), y: c.y + ry * r * Math.sin(a) };
  });
}

/**
 * Spreads items along a line so none overlap, keeping each as close to where it wants to be as it can. `wants` are
 * centres; `lo` and `hi` are the edges the items must stay between.
 */
export function spread(wants: number[], size: number, gap: number, lo: number, hi: number): number[] {
  const order = wants.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v || a.i - b.i);
  const pos = order.map((o) => o.v);
  const step = size + gap;
  for (let k = 1; k < pos.length; k++) pos[k] = Math.max(pos[k], pos[k - 1] + step);
  const over = pos.length ? pos[pos.length - 1] + size / 2 - hi : 0;
  if (over > 0) for (let k = pos.length - 1; k >= 0; k--) pos[k] = Math.min(pos[k] - (k === pos.length - 1 ? over : 0), k < pos.length - 1 ? pos[k + 1] - step : Infinity);
  const under = pos.length ? lo - (pos[0] - size / 2) : 0;
  if (under > 0) for (let k = 0; k < pos.length; k++) pos[k] += under;
  const out = new Array<number>(wants.length);
  order.forEach((o, k) => (out[o.i] = pos[k]));
  return out;
}

/** Even slots between lo and hi. */
export function slots(n: number, lo: number, hi: number): number[] {
  if (n <= 0) return [];
  const step = (hi - lo) / n;
  return Array.from({ length: n }, (_, i) => lo + step * (i + 0.5));
}

/** About how wide a line of text is, for laying out labels before the browser has drawn them. */
export function textWidth(s: string, px: number): number {
  let w = 0;
  for (const ch of s) w += /[A-Z]/.test(ch) ? 0.64 : /[ilj.,'|!:;]/.test(ch) ? 0.28 : ch === " " ? 0.27 : /[mwMW]/.test(ch) ? 0.82 : 0.54;
  return w * px;
}

/** A source's title without a trailing aside in brackets: "Devpost: Wrench (Elm City AI Buildathon)" reads "Devpost: Wrench". */
export function shortTitle(title: string): string {
  const cut = title.replace(/\s*\([^()]*\)\s*$/, "").trim();
  return cut.length >= 4 ? cut : title;
}

/** A cubic curve between two points with level tangents, the line Patron draws everywhere. */
export function curve(a: Pt, b: Pt, tall = false): string {
  if (tall) {
    const c = Math.max(18, Math.abs(b.y - a.y) * 0.5);
    return `M${a.x.toFixed(1)},${a.y.toFixed(1)} C${a.x.toFixed(1)},${(a.y + c).toFixed(1)} ${b.x.toFixed(1)},${(b.y - c).toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)}`;
  }
  const c = Math.max(24, Math.abs(b.x - a.x) * 0.5);
  return `M${a.x.toFixed(1)},${a.y.toFixed(1)} C${(a.x + c).toFixed(1)},${a.y.toFixed(1)} ${(b.x - c).toFixed(1)},${b.y.toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)}`;
}

/* ---------------- a profile ---------------- */

/** The bucket that holds work Patron left off to start, so a big profile's extra work doesn't crowd the column. */
export const HIDDEN_BUCKET = "hidden-work";

export interface ProfileLayout {
  stage: Stage;
  sources: Map<string, Box & { anchor: Pt; compact: boolean; field: Pt }>;
  dots: Map<string, Pt & { r: number }>;
  /** Visible work, plus the bucket for work left off to start. */
  works: Map<string, Box & { in: Pt; out: Pt }>;
  /** Which card a node's threads go to: itself, or the bucket. */
  workOf: Map<string, string>;
  shows: Map<string, Box & { dot: Pt }>;
  groups: Array<{ title: string; x: number; y: number }>;
  /** Where a quote's words show while it is being read: one steady place, near the middle of the stage. */
  words: (quoteId: string) => Box;
  /**
   * Where the sentence of the kept proof sits when the picture is at rest: in the free space beside its source, so it
   * reads next to its own dot. `backed` when there's no free space big enough and it has to sit over other dots.
   */
  note: (quoteId: string) => Box & { backed: boolean };
  /** Where the quote threads end on a work card, spread so they fan in. */
  threadEnd: (quoteId: string) => Pt;
  /**
   * One small dot per thing the work shows that has no label of its own, filled in as each is named: all of them on
   * a phone, the ones past the first few on a brief stage. Empty in the room.
   */
  tally: Map<string, Pt>;
  tallyLabel: Pt | null;
  dotR: number;
  showText: number;
  workText: number;
  /** On a brief stage: the path drawn in full from the start. Null anywhere else, and when a profile has no such path. */
  lead: Proof | null;
  /** The kept sentence's type size and line height, in stage units. */
  noteText: number;
  noteLine: number;
}

const GROUPS: Array<{ type: string; title: string }> = [
  { type: "signal", title: "Strengths" },
  { type: "skill", title: "Skills" },
  { type: "interest", title: "Keeps coming back to" },
];

export function layoutProfile(rec: Recording, stage: Stage): ProfileLayout {
  const cast = profileCast(rec);
  if (stage.tall) return profileTall(cast, stage);
  const lead = stage.brief ? keptProof(rec) : null;
  return lead ? profileBrief(cast, stage, lead) : profileWide(cast, stage);
}

/** The work cards: visible work in order, and one bucket for the rest when there is any. */
function workColumn(cast: ProfileCast): { cards: string[]; workOf: Map<string, string>; bucket: string[] } {
  const visible = cast.works.filter((n) => n.visible);
  const hidden = cast.works.filter((n) => !n.visible);
  const workOf = new Map<string, string>();
  for (const n of visible) workOf.set(n.id, n.id);
  for (const n of hidden) workOf.set(n.id, HIDDEN_BUCKET);
  return { cards: [...visible.map((n) => n.id), ...(hidden.length ? [HIDDEN_BUCKET] : [])], workOf, bucket: hidden.map((n) => n.id) };
}

function quotesBySource(cast: ProfileCast): Map<string, RecQuote[]> {
  const m = new Map<string, RecQuote[]>(cast.sources.map((s) => [s.id, []]));
  for (const q of cast.quotes) (m.get(q.sourceId) ?? m.set(q.sourceId, []).get(q.sourceId)!).push(q);
  return m;
}

function profileWide(cast: ProfileCast, stage: Stage): ProfileLayout {
  const { w: W, h: H } = stage;
  const pad = 22;
  const n = Math.max(1, cast.sources.length);
  const segment = (H - pad * 2) / n;
  const compact = segment < 44;

  // Column edges, in stage units.
  const srcX = pad;
  const srcW = 176;
  const fieldC = 296;
  const fieldRx = 80;
  const workL = 476;
  const workW = 220;
  // What the work shows gets the width the reading words used while the sources were being read.
  const showDotX = 778;

  const sources = new Map<string, Box & { anchor: Pt; compact: boolean; field: Pt }>();
  const dots = new Map<string, Pt & { r: number }>();
  const bySource = quotesBySource(cast);
  const ys = slots(n, pad, H - pad);
  const most = Math.max(1, ...[...bySource.values()].map((q) => q.length));
  // One dot size for the whole picture, small enough for the busiest source to fit its slot.
  const maxRy = Math.max(7, segment / 2 - (compact ? 1.5 : 8));
  const spacing = Math.min(19, Math.sqrt((Math.PI * fieldRx * maxRy) / most));
  const dotR = Math.max(1.6, Math.min(4, spacing * 0.22));
  cast.sources.forEach((s, i) => {
    const y = ys[i];
    const h = compact ? Math.min(segment - 2, 26) : 38;
    const qs = bySource.get(s.id) ?? [];
    // A rounded cluster, a little wider than tall, flattened only when the slot is short.
    const area = Math.max(1, qs.length) * spacing * spacing;
    let rx = Math.min(fieldRx, Math.max(8, Math.sqrt(area / Math.PI) * 1.3));
    let ry = area / (Math.PI * rx);
    if (ry > maxRy) {
      ry = maxRy;
      rx = Math.min(fieldRx, area / (Math.PI * ry));
    }
    sources.set(s.id, { x: srcX, y: y - h / 2, w: srcW, h, anchor: { x: srcX + srcW, y }, compact, field: { x: fieldC - rx - 8, y } });
    sunflower(qs.length, { x: fieldC, y }, rx, ry).forEach((p, k) => dots.set(qs[k].id, { ...p, r: dotR }));
  });

  // Work: each card sits level with the middle of its quotes, then the column is spread so cards don't touch.
  const col = workColumn(cast);
  const quotesOf = new Map<string, RecQuote[]>();
  for (const q of cast.quotes) {
    const card = q.workId ? col.workOf.get(q.workId) : undefined;
    if (card) (quotesOf.get(card) ?? quotesOf.set(card, []).get(card)!).push(q);
  }
  // A long list of work packs its cards closer, down to one line each, so the column always fits the stage.
  const gap = col.cards.length > 9 ? 5 : 10;
  const cardH = Math.max(18, Math.min(60, (H - pad * 2 - gap * (col.cards.length - 1)) / Math.max(1, col.cards.length)));
  const wantY = col.cards.map((id, i) => {
    const qs = quotesOf.get(id) ?? [];
    if (id === HIDDEN_BUCKET) return H - pad - cardH / 2 + i * 0.001;
    if (!qs.length) return H / 2 + i * 0.001;
    return qs.reduce((t, q) => t + (dots.get(q.id)?.y ?? H / 2), 0) / qs.length;
  });
  const workY = spread(wantY, cardH, gap, pad, H - pad);
  const works = new Map<string, Box & { in: Pt; out: Pt }>();
  col.cards.forEach((id, i) => {
    const y = workY[i];
    works.set(id, { x: workL, y: y - cardH / 2, w: workW, h: cardH, in: { x: workL, y }, out: { x: workL + workW, y } });
  });
  const workOf = new Map(col.workOf);

  // What the work shows: grouped, each group ordered by the height of the work behind it, so lines cross less.
  const cardY = new Map(col.cards.map((id, i) => [id, workY[i]]));
  const behind = (id: string) => {
    const ys2 = cast.edges.filter((e) => e.to === id).map((e) => cardY.get(workOf.get(e.from) ?? "") ?? H / 2);
    return ys2.length ? ys2.reduce((a, b) => a + b, 0) / ys2.length : H / 2;
  };
  const groups: Array<{ title: string; x: number; y: number }> = [];
  const shows = new Map<string, Box & { dot: Pt }>();
  const grouped = GROUPS.map((g) => ({ ...g, nodes: cast.shows.filter((s) => s.type === g.type && s.visible).sort((a, b) => behind(a.id) - behind(b.id) || a.label.localeCompare(b.label)) })).filter((g) => g.nodes.length);
  const rows = grouped.reduce((t, g) => t + g.nodes.length, 0);
  const crowded = rows > 22;
  const headH = crowded ? 18 : 22;
  const groupGap = crowded ? 5 : 8;
  const rowH = Math.max(12.5, Math.min(27, (H - pad * 2 - headH * grouped.length - groupGap * (grouped.length - 1)) / Math.max(1, rows)));
  const total = rows * rowH + headH * grouped.length + groupGap * (grouped.length - 1);
  let y = Math.max(pad, (H - total) / 2);
  for (const g of grouped) {
    groups.push({ title: g.title, x: showDotX - 4, y });
    y += headH;
    for (const node of g.nodes) {
      shows.set(node.id, { x: showDotX, y, w: W - pad - showDotX, h: rowH, dot: { x: showDotX, y: y + rowH / 2 } });
      y += rowH;
    }
    y += groupGap;
  }

  // The free space between one source's row (its card and its dots) and the next, for the kept proof's sentence.
  const rowSpan = cast.sources.map((s) => {
    const b = sources.get(s.id)!;
    const ds = (bySource.get(s.id) ?? []).map((q) => dots.get(q.id)!).filter(Boolean);
    const top = Math.min(b.y, ...ds.map((d) => d.y - d.r));
    const bottom = Math.max(b.y + b.h, ...ds.map((d) => d.y + d.r));
    return { top: top - 6, bottom: bottom + 6 };
  });
  const noteL = srcX;
  const noteW = fieldC + fieldRx - srcX;
  const noteBox = (id: string): Box & { backed: boolean } => {
    const q = cast.quotes.find((x) => x.id === id);
    const i = q ? cast.sources.findIndex((s) => s.id === q.sourceId) : -1;
    const need = noteHeight(q ? plain(q.quote) : "", noteW);
    if (i < 0) return { x: noteL, y: H - pad - need, w: noteW, h: need, backed: true };
    const above = { lo: i > 0 ? rowSpan[i - 1].bottom : pad, hi: rowSpan[i].top };
    const below = { lo: rowSpan[i].bottom, hi: i < rowSpan.length - 1 ? rowSpan[i + 1].top : H - pad };
    const room = (r: { lo: number; hi: number }) => r.hi - r.lo;
    const pick = room(below) >= need || room(below) >= room(above) ? below : above;
    if (room(pick) >= need) {
      const y = pick === below ? pick.lo + Math.min(10, (room(pick) - need) / 2) : pick.hi - need - Math.min(10, (room(pick) - need) / 2);
      return { x: noteL, y, w: noteW, h: need, backed: false };
    }
    // No gap is big enough: the sentence sits on a paper card just under its own row, over the faded dots below.
    const y = Math.max(pad, Math.min(H - pad - need, rowSpan[i].bottom + 4));
    return { x: noteL, y, w: noteW, h: need, backed: true };
  };

  const fan = new Map<string, Pt>();
  for (const [card, qs] of quotesOf) {
    const b = works.get(card);
    if (!b) continue;
    const sorted = [...qs].sort((a, c) => (dots.get(a.id)?.y ?? 0) - (dots.get(c.id)?.y ?? 0));
    // The threads gather into a short stretch of the card's edge, so a card's quotes read as one bundle.
    const span = Math.min(b.h - 12, 4 + sorted.length * 0.9);
    sorted.forEach((q, k) => fan.set(q.id, { x: b.in.x, y: b.y + b.h / 2 - span / 2 + (span * (k + 0.5)) / sorted.length }));
  }

  return {
    stage,
    sources,
    dots,
    works,
    workOf,
    shows,
    groups,
    // The words being read sit in one place a little above the middle, in the room the work will take later, so the
    // eye stays put while the dots fill in. Older words rise above them and fade.
    words: () => ({ x: fieldC + fieldRx + 60, y: Math.round(H / 2 - 30), w: 440, h: 96 }),
    note: (id) => noteBox(id),
    threadEnd: (id) => fan.get(id) ?? { x: workL, y: H / 2 },
    tally: new Map(),
    tallyLabel: null,
    dotR,
    showText: rowH < 15 ? 10.5 : rowH < 21 ? 11.5 : 12.5,
    workText: cardH < 38 ? 12.5 : 13.5,
    lead: null,
    noteText: NOTE_TEXT,
    noteLine: NOTE_LINE,
  };
}

/* ---------------- a profile, in brief ---------------- */

/** The kept sentence on a brief stage: large enough to be the first thing read, with its source on two lines under it. */
export const LEAD_TEXT = 18;
export const LEAD_LINE = 26;
/** The lines under the sentence that say where it came from, and the room they take. */
const LEAD_CREDIT = 40;
export const LEAD_MAX_LINES = 5;
/** How many lines the sentence takes at a width. Counted a little wide, so the room kept for it is never short. */
export function leadLines(text: string, w: number): number {
  return Math.max(1, Math.min(LEAD_MAX_LINES, Math.ceil((textWidth(text, LEAD_TEXT) * 1.08) / Math.max(40, w - 18))));
}
/** How many things the kept work shows by name, the kept one first. The rest are counted. */
export const LEAD_SHOWS = 4;

/** Like `spread`, for items of different sizes: `sizes[i]` is how tall item i is. */
export function spreadSized(wants: number[], sizes: number[], gap: number, lo: number, hi: number): number[] {
  const order = wants.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v || a.i - b.i);
  const half = order.map((o) => sizes[o.i] / 2);
  const pos = order.map((o, k) => Math.max(o.v, lo + half[k]));
  for (let k = 1; k < pos.length; k++) pos[k] = Math.max(pos[k], pos[k - 1] + half[k - 1] + half[k] + gap);
  const n = pos.length;
  if (n && pos[n - 1] + half[n - 1] > hi) {
    pos[n - 1] = hi - half[n - 1];
    for (let k = n - 2; k >= 0; k--) pos[k] = Math.min(pos[k], pos[k + 1] - half[k + 1] - half[k] - gap);
  }
  const out = new Array<number>(wants.length);
  order.forEach((o, k) => (out[o.i] = pos[k]));
  return out;
}

/**
 * The things a piece of work shows that get a name on a brief stage: the kept one, then the strongest others from the
 * same work, strengths and skills before interests, and never the same words twice.
 */
export function leadShows(cast: ProfileCast, lead: Proof): RecNode[] {
  const byId = new Map(cast.shows.map((n) => [n.id, n]));
  const out: RecNode[] = lead.show ? [lead.show] : [];
  const used = new Set(out.map((n) => n.label));
  const rank = (n: RecNode) => (n.type === "interest" ? 1 : 0);
  const rest = cast.edges
    .filter((e) => e.from === lead.work.id)
    .map((e) => ({ e, n: byId.get(e.to) }))
    .filter((x): x is { e: ProfileCast["edges"][number]; n: RecNode } => !!x.n && x.n.visible)
    .sort((a, b) => rank(a.n) - rank(b.n) || b.e.strength - a.e.strength || a.n.label.localeCompare(b.n.label));
  for (const { n } of rest) {
    if (out.length >= LEAD_SHOWS) break;
    if (used.has(n.label)) continue;
    used.add(n.label);
    out.push(n);
  }
  return out;
}

/**
 * The homepage band's picture. The kept sentence gets room of its own under its source, so it can be read from the
 * moment Patron finds it to the end without moving. Its piece of work is the one card, level with the sentence's dot,
 * and the first few things that work shows are named beside it. Every other piece of work is a single quiet row.
 */
function profileBrief(cast: ProfileCast, stage: Stage, lead: Proof): ProfileLayout {
  const { w: W, h: H } = stage;
  const pad = 22;
  const avail = H - pad * 2;
  const srcX = pad;
  const srcW = 200;
  const fieldC = 302;
  const fieldRx = 72;
  const workL = 468;
  const workW = 242;
  const showX = 760;
  const cardH = 38;

  const n = Math.max(1, cast.sources.length);
  const bySource = quotesBySource(cast);
  const most = Math.max(1, ...[...bySource.values()].map((q) => q.length));
  const keptRow = cast.sources.findIndex((s) => s.id === lead.quote.sourceId);

  // The sentence's room, under its own source's row.
  const noteW = fieldC + fieldRx - srcX;
  const need = leadLines(plain(lead.quote.quote), noteW) * LEAD_LINE + LEAD_CREDIT;
  const noteGap = 8;
  const reserved = keptRow >= 0 && n * 46 + need + noteGap <= avail;
  const segment = (avail - (reserved ? need + noteGap : 0)) / n;
  const compact = segment < 44;
  const maxRy = Math.max(7, Math.min(44, segment / 2 - (compact ? 1.5 : 8)));
  const spacing = Math.min(19, Math.sqrt((Math.PI * fieldRx * maxRy) / most));
  const dotR = Math.max(1.6, Math.min(4, spacing * 0.22));
  const h = compact ? Math.min(segment - 2, 26) : cardH;
  const shape = cast.sources.map((s) => {
    const qs = bySource.get(s.id) ?? [];
    const area = Math.max(1, qs.length) * spacing * spacing;
    let rx = Math.min(fieldRx, Math.max(8, Math.sqrt(area / Math.PI) * 1.3));
    let ry = area / (Math.PI * rx);
    if (ry > maxRy) {
      ry = maxRy;
      rx = Math.min(fieldRx, area / (Math.PI * ry));
    }
    return { qs, rx, ry, half: Math.min(segment / 2, Math.max(h / 2, ry + dotR) + (compact ? 1 : 6)) };
  });
  // Rows are as tall as what they hold. What is left over goes between them, so the column fills the stage.
  const used = shape.reduce((t, r) => t + r.half * 2, 0) + (reserved ? need + noteGap : 0);
  const between = n > 1 ? Math.min(64, (avail - used) / (n - 1)) : 0;
  let y = pad + Math.max(0, (avail - used - between * (n - 1)) / 2);
  const sources = new Map<string, Box & { anchor: Pt; compact: boolean; field: Pt }>();
  const dots = new Map<string, Pt & { r: number }>();
  let noteY = pad;
  cast.sources.forEach((s, i) => {
    const r = shape[i];
    const cy = y + r.half;
    sources.set(s.id, { x: srcX, y: cy - h / 2, w: srcW, h, anchor: { x: srcX + srcW, y: cy }, compact, field: { x: fieldC - r.rx - 8, y: cy } });
    sunflower(r.qs.length, { x: fieldC, y: cy }, r.rx, r.ry).forEach((p, k) => dots.set(r.qs[k].id, { ...p, r: dotR }));
    y += r.half * 2;
    if (i === keptRow) {
      noteY = y + noteGap / 2;
      if (reserved) y += need + noteGap;
    }
    y += between;
  });
  // No room to keep: the sentence sits on a paper card just under its row, over the rows below.
  const note: Box & { backed: boolean } = { x: srcX, y: reserved ? noteY : Math.max(pad, Math.min(H - pad - need, noteY)), w: noteW, h: need, backed: !reserved };

  // Work: the kept piece is a card, level with its sentence's dot so the path runs straight. The rest are rows.
  const col = workColumn(cast);
  const quotesOf = new Map<string, RecQuote[]>();
  for (const q of cast.quotes) {
    const card = q.workId ? col.workOf.get(q.workId) : undefined;
    if (card) (quotesOf.get(card) ?? quotesOf.set(card, []).get(card)!).push(q);
  }
  const leadCard = col.workOf.get(lead.work.id) ?? lead.work.id;
  const leadY = dots.get(lead.quote.id)?.y ?? H / 2;
  const dense = col.cards.length > 12;
  const rowH = dense ? 20 : 28;
  const leadH = 66;
  const sizes = col.cards.map((id) => (id === leadCard ? leadH : rowH));
  const wantY = col.cards.map((id, i) => {
    if (id === leadCard) return leadY;
    const qs = quotesOf.get(id) ?? [];
    if (id === HIDDEN_BUCKET) return H - pad - rowH / 2 + i * 0.001;
    if (!qs.length) return H / 2 + i * 0.001;
    return qs.reduce((t, q) => t + (dots.get(q.id)?.y ?? H / 2), 0) / qs.length;
  });
  const workY = spreadSized(wantY, sizes, dense ? 3 : 9, pad, H - pad);
  const works = new Map<string, Box & { in: Pt; out: Pt }>();
  col.cards.forEach((id, i) => {
    const cy = workY[i];
    works.set(id, { x: workL, y: cy - sizes[i] / 2, w: workW, h: sizes[i], in: { x: workL, y: cy }, out: { x: workL + workW, y: cy } });
  });

  // What the kept work shows: the kept one level with the card, a few more under it, and a dot for each of the rest.
  const named = leadShows(cast, lead);
  const shows = new Map<string, Box & { dot: Pt }>();
  const card = works.get(leadCard)!;
  const showW = W - pad - showX;
  const firstH = 26;
  const nextH = 22;
  const rest = cast.shows.filter((s) => s.visible && !named.some((x) => x.id === s.id));
  const step = 9;
  const perRow = Math.max(1, Math.floor((showW - 12) / step));
  const tallyRows = Math.ceil(rest.length / perRow);
  const listH = firstH + nextH * Math.max(0, named.length - 1) + (rest.length ? 16 + tallyRows * step + 18 : 0);
  // Level with the card when there is room under it, and never off the stage.
  const top = Math.max(pad + 22, Math.min(card.in.y - firstH / 2, H - pad - listH));
  let sy = top;
  named.forEach((node, i) => {
    const hh = i === 0 ? firstH : nextH;
    shows.set(node.id, { x: showX, y: sy, w: showW, h: hh, dot: { x: showX, y: sy + hh / 2 } });
    sy += hh;
  });
  const tally = new Map<string, Pt>();
  const tallyTop = sy + 14;
  rest.forEach((node, i) => tally.set(node.id, { x: showX + 12 + (i % perRow) * step, y: tallyTop + Math.floor(i / perRow) * step }));
  const tallyLabel = rest.length ? { x: showX + 10, y: tallyTop + (tallyRows - 1) * step + 10 } : null;

  const fan = new Map<string, Pt>();
  for (const [id, qs] of quotesOf) {
    const b = works.get(id);
    if (!b) continue;
    // A row's threads all end at its small dot. The card's fan in, with the kept sentence's thread at the middle.
    if (id !== leadCard) {
      for (const q of qs) fan.set(q.id, b.in);
      continue;
    }
    const sorted = qs.filter((q) => q.id !== lead.quote.id).sort((a, c) => (dots.get(a.id)?.y ?? 0) - (dots.get(c.id)?.y ?? 0));
    const span = Math.min(b.h - 16, 6 + sorted.length * 1.6);
    sorted.forEach((q, k) => fan.set(q.id, { x: b.in.x, y: b.in.y - span / 2 + (span * (k + 0.5)) / sorted.length }));
    fan.set(lead.quote.id, b.in);
  }

  return {
    stage,
    sources,
    dots,
    works,
    workOf: new Map(col.workOf),
    shows,
    groups: named.length ? [{ title: "What the work shows", x: showX - 4, y: top - 20 }] : [],
    // One sentence is read on a brief stage, and it is read where it will rest.
    words: () => note,
    note: () => note,
    threadEnd: (id) => fan.get(id) ?? { x: workL, y: H / 2 },
    tally,
    tallyLabel,
    dotR,
    showText: 13.5,
    workText: 13,
    lead,
    noteText: LEAD_TEXT,
    noteLine: LEAD_LINE,
  };
}

/** The kept proof's sentence: up to four lines at 13.5 units and a line naming where it came from. */
export const NOTE_TEXT = 13.5;
export const NOTE_LINE = 19.5;
function noteHeight(text: string, w: number): number {
  const lines = Math.max(1, Math.min(4, Math.ceil(textWidth(text, NOTE_TEXT) / Math.max(40, w - 18))));
  return Math.round(lines * NOTE_LINE + 24);
}

/**
 * A phone reads top to bottom: the sources in a row, their dots under them, then the work the dots back, with one
 * small dot for each thing the work shows. The finished profile is told as a list under the picture instead (see
 * PhoneEnding), so the stage is only as tall as this and the band doesn't leave a gap.
 */
function profileTall(cast: ProfileCast, stage: Stage): ProfileLayout {
  const { w: W } = stage;
  const pad = 14;
  const n = Math.max(1, cast.sources.length);
  const slotW = (W - pad * 2) / n;
  const compact = slotW < 74;
  const xs = slots(n, pad, W - pad);
  const srcTop = 10;
  const srcH = compact ? 26 : 40;

  const bySource = quotesBySource(cast);
  const most = Math.max(1, ...[...bySource.values()].map((q) => q.length));
  const fieldY = srcTop + srcH + 54;
  const rx = Math.max(6, Math.min(56, slotW / 2 - 3));
  const maxRy = 42;
  const spacing = Math.min(11, Math.sqrt((Math.PI * rx * maxRy) / most));
  const dotR = Math.max(1.5, Math.min(2.8, spacing * 0.27));
  const sources = new Map<string, Box & { anchor: Pt; compact: boolean; field: Pt }>();
  const dots = new Map<string, Pt & { r: number }>();
  cast.sources.forEach((s, i) => {
    const x = xs[i];
    const qs = bySource.get(s.id) ?? [];
    const ry = Math.min(maxRy, Math.max(8, (qs.length * spacing * spacing) / (Math.PI * rx)));
    sources.set(s.id, { x: x - slotW / 2 + 2, y: srcTop, w: slotW - 4, h: srcH, anchor: { x, y: srcTop + srcH }, compact, field: { x, y: fieldY - ry - 6 } });
    sunflower(qs.length, { x, y: fieldY }, rx, ry).forEach((p, k) => dots.set(qs[k].id, { ...p, r: dotR }));
  });

  const col = workColumn(cast);
  const workPx = 11.5;
  // Work sits side by side, up to three to a row, so every card's threads come straight down into it.
  const worksTop = fieldY + maxRy + 44;
  const per = Math.min(3, Math.max(1, col.cards.length));
  const gapW = 7;
  const cardW = (W - pad * 2 - gapW * (per - 1)) / per;
  const cardH = 40;
  const works = new Map<string, Box & { in: Pt; out: Pt }>();
  col.cards.forEach((id, i) => {
    const r = Math.floor(i / per);
    const inRow = Math.min(per, col.cards.length - r * per);
    const rowW = inRow * cardW + gapW * (inRow - 1);
    const x = pad + (W - pad * 2 - rowW) / 2 + (i % per) * (cardW + gapW);
    const y = worksTop + r * (cardH + gapW);
    works.set(id, { x, y, w: cardW, h: cardH, in: { x: x + cardW / 2, y }, out: { x: x + cardW / 2, y: y + cardH } });
  });
  const wordsH = 104;
  const worksBottom = Math.max(worksTop + wordsH - 10, ...[...works.values()].map((b) => b.y + b.h));

  // One dot per thing the work shows, in rows, filled in as each is named.
  const showNodes = GROUPS.flatMap((g) => cast.shows.filter((s) => s.type === g.type && s.visible));
  const tally = new Map<string, Pt>();
  const step = 9;
  const perRow = Math.max(1, Math.floor((W - pad * 2) / step));
  const tallyTop = worksBottom + 22;
  showNodes.forEach((node, i) => {
    const r = Math.floor(i / perRow);
    const inRow = Math.min(perRow, showNodes.length - r * perRow);
    const x0 = W / 2 - ((inRow - 1) * step) / 2;
    tally.set(node.id, { x: x0 + (i % perRow) * step, y: tallyTop + r * step });
  });
  const tallyRows = Math.ceil(showNodes.length / perRow);
  const tallyLabel = showNodes.length ? { x: W / 2, y: tallyTop + (tallyRows - 1) * step + 9 } : null;
  const H = Math.round((tallyLabel ? tallyLabel.y + 16 : worksBottom) + pad);

  const fan = new Map<string, Pt>();
  for (const q of cast.quotes) {
    const card = q.workId ? col.workOf.get(q.workId) : undefined;
    const b = card ? works.get(card) : undefined;
    if (b) fan.set(q.id, b.in);
  }
  const words = { x: pad, y: worksTop - 10, w: W - pad * 2, h: wordsH };
  return {
    stage: { ...stage, h: H },
    sources,
    dots,
    works,
    workOf: col.workOf,
    shows: new Map(),
    groups: [],
    words: () => words,
    note: () => ({ ...words, backed: false }),
    threadEnd: (id) => fan.get(id) ?? { x: W / 2, y: worksTop },
    tally,
    tallyLabel,
    dotR,
    showText: 11,
    workText: workPx,
    lead: null,
    noteText: NOTE_TEXT,
    noteLine: NOTE_LINE,
  };
}

/* ---------------- the kept proof ---------------- */

/**
 * One complete path through a finished profile: a sentence Patron kept, the piece of work it backs, and one thing that
 * work shows, joined by a real edge whose evidence includes that sentence. The picture keeps it in ink at rest, so
 * the viewer can follow one claim back to the words behind it.
 */
export interface Proof {
  quote: RecQuote;
  work: RecNode;
  show: RecNode | null;
}

const KIND_WEIGHT: Record<string, number> = { measured_result: 1.5, shipped: 1, customer_work: 0.8, built: 0.5, wrote: 0.4, researched: 0.4 };

/** How well a sentence reads on its own as proof: a measured result of a readable length, with no Markdown left in it. */
function quoteScore(q: RecQuote): number {
  const text = plain(q.quote);
  const len = text.length;
  let s = KIND_WEIGHT[q.kind] ?? 0;
  if (/\d/.test(text)) s += 0.5;
  s += len >= 60 && len <= 170 ? 1 : len < 60 ? 0.3 : len <= 240 ? 0.4 : -0.5;
  if (q.trust === "verified") s += 0.3;
  if (q.code) s -= 0.3;
  // Markup the cleanup can't repair, like bold cut in half, means the sentence was cut out of something longer.
  const bolds = (q.quote.match(/\*\*/g) ?? []).length;
  if (bolds % 2 === 1 || /`|^#/m.test(q.quote)) s -= 1;
  // A numbered list item reads as a fragment of a list, not a sentence.
  if (/^\s*\d+[.)]\s/.test(text)) s -= 0.4;
  return s;
}

/**
 * The path the picture keeps at rest. With `focus` (a piece of work or a thing it shows, from a hover), the best path
 * through that one. Only real edges and the evidence ids on them; a sentence from a private repo is never picked.
 */
export function keptProof(rec: Recording, focus?: { work?: string; show?: string } | null): Proof | null {
  const cast = profileCast(rec);
  const nodes = new Map([...cast.works, ...cast.shows].map((n) => [n.id, n]));
  const quotes = new Map(cast.quotes.map((q) => [q.id, q]));
  const hidden = new Set(rec.sources.filter((x) => x.private).map((x) => x.id));
  const readable = (q: RecQuote | undefined): q is RecQuote => !!q && !!q.quote.trim() && !hidden.has(q.sourceId);
  let best: { s: number; proof: Proof } | null = null;
  for (const e of cast.edges) {
    const work = nodes.get(e.from);
    const show = nodes.get(e.to);
    if (!work || !show || !isWorkNode(work) || isWorkNode(show) || !work.visible || !show.visible) continue;
    if (focus?.work && e.from !== focus.work) continue;
    if (focus?.show && e.to !== focus.show) continue;
    for (const id of e.evidenceIds) {
      const q = quotes.get(id);
      if (!readable(q) || q.workId !== work.id) continue;
      const s = e.strength * 2 + (show.type === "signal" ? 1 : show.type === "skill" ? 0.4 : 0) + quoteScore(q);
      if (!best || s > best.s) best = { s, proof: { quote: q, work, show } };
    }
  }
  if (best) return best.proof;
  // A piece of work with nothing linked out of it still has its own sentences.
  if (focus?.work) {
    const work = nodes.get(focus.work);
    const qs = cast.quotes.filter((q) => q.workId === focus.work && readable(q));
    if (work && qs.length) return { quote: [...qs].sort((a, b) => quoteScore(b) - quoteScore(a))[0], work, show: null };
  }
  return null;
}

/**
 * A profile's picture in sentences, for a screen reader, which gets none of the lines: what the profile is made of,
 * the kept path with its sentence and where that came from, what else that piece of work shows, and the other pieces
 * of work by name. It doesn't change as the replay plays. `say` masks names on a page that hides them.
 */
export function describeProfile(rec: Recording, proof: Proof | null, say: (text: string) => string = (t) => t): string[] {
  const cast = profileCast(rec);
  const works = cast.works.filter((n) => n.visible);
  if (!works.length) return [];
  const out = [`This profile has ${count(works.length, "piece", "pieces")} of work, backed by ${count(cast.quotes.length, "quote")} from ${count(rec.sources.length, "source")}.`];
  if (proof) {
    const src = rec.sources.find((s) => s.id === proof.quote.sourceId);
    const words = proof.quote.code ? proof.quote.quote : plain(proof.quote.quote);
    out.push(`One of them is ${say(proof.work.label)}${proof.show ? `, which shows ${say(proof.show.label)}` : ""}. The sentence behind it${src && !src.private ? `, from ${say(src.title)}` : ""}: "${say(words)}"`);
    const also = leadShows(cast, proof).filter((n) => n.id !== proof.show?.id);
    const more = cast.shows.filter((n) => n.visible).length - also.length - (proof.show ? 1 : 0);
    if (also.length) out.push(`It also shows ${andList(also.map((n) => say(n.label)))}.${more > 0 ? ` The profile names ${more} more ${more === 1 ? "thing" : "things"} like these.` : ""}`);
  }
  // Work is often named "syllabot, syllabus-to-calendar web app", so the names are set apart with semicolons.
  const others = works.filter((n) => n.id !== proof?.work.id).map((n) => say(n.label));
  if (others.length) out.push(`${proof ? "The other pieces of work" : "The pieces of work"}: ${others.join("; ")}.`);
  return out;
}

/* ---------------- a search ---------------- */

export interface SearchLayout {
  stage: Stage;
  requirements: Map<string, Box & { anchor: Pt }>;
  candidates: Map<string, Box & { anchor: Pt }>;
  pool: Array<Pt>;
  poolLabel: Pt;
  /**
   * Where the reason for a level shows: a strip along the bottom, under the requirements and clear of every thread,
   * so the lines it explains stay in view.
   */
  card: (requirementId: string, alias: string) => Box;
  reqText: number;
  /** Below this height a person's card has room for one line, not two. */
  candH: number;
}

/** The reason strip's height on a wide stage. */
export const STRIP_H = 118;

export function layoutSearch(rec: Recording, stage: Stage): SearchLayout {
  const cast = searchCast(rec);
  const { w: W, h: H, tall } = stage;
  const pad = tall ? 14 : 22;
  const reqW = tall ? 196 : 300;
  const candX = tall ? W - pad - 132 : 700;
  // Wide: the requirements and people share the space above the strip, and the pool sits beside the strip.
  const stripY = tall ? H - 158 : H - pad - STRIP_H;
  const bottom = tall ? H - 170 : stripY - 22;

  const requirements = new Map<string, Box & { anchor: Pt }>();
  const rys = slots(cast.requirements.length, pad, bottom);
  const reqH = Math.min(tall ? 78 : 86, (bottom - pad) / Math.max(1, cast.requirements.length) - 8);
  cast.requirements.forEach((r, i) => requirements.set(r.id, { x: pad, y: rys[i] - reqH / 2, w: reqW, h: reqH, anchor: { x: pad + reqW + 10, y: rys[i] } }));

  const candidates = new Map<string, Box & { anchor: Pt }>();
  const poolRow = tall ? bottom - 20 : stripY + 30;
  const candBottom = tall ? poolRow - 24 : bottom;
  const cys = slots(cast.aliases.length, pad, candBottom);
  const candH = Math.min(52, (candBottom - pad) / Math.max(1, cast.aliases.length) - 6);
  cast.aliases.forEach((a, i) => candidates.set(a, { x: candX, y: cys[i] - candH / 2, w: W - pad - candX, h: candH, anchor: { x: candX - 6, y: cys[i] } }));

  const poolN = Math.min(cast.pool, 60);
  const dotGap = Math.min(11, (W - pad - candX) / Math.max(1, poolN));
  const pool = Array.from({ length: poolN }, (_, i) => ({ x: candX + 4 + i * dotGap, y: poolRow }));

  return {
    stage,
    requirements,
    candidates,
    pool,
    poolLabel: { x: candX, y: poolRow + 10 },
    card: () => (tall ? { x: pad, y: stripY, w: W - pad * 2, h: 146 } : { x: pad, y: stripY, w: candX - 34 - pad, h: STRIP_H }),
    reqText: tall ? 11.5 : 13,
    candH,
  };
}
