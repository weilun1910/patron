/**
 * Step 6a: deterministic grounding for why-lines.
 * - ids: every cited id must be one the explainer was given (which are only this student's visible evidence).
 * - numbers: every figure in the line must be backed by a figure in the cited evidence (allowing broad rounding).
 * - passages: a second look's passage must be copied from a cited quote or the text around it (passageIn).
 * The model-based support check (did it happen, was it theirs, was the result observed) lives in support.ts.
 */

export function checkIds(cited: string[], allowed: Set<string>): { valid: string[]; invalid: string[] } {
  const valid: string[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  for (const raw of cited) {
    const id = String(raw).trim();
    if (seen.has(id)) continue;
    seen.add(id);
    (allowed.has(id) ? valid : invalid).push(id);
  }
  return { valid, invalid };
}

const WORD_NUMBERS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30,
  forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, dozen: 12, half: 0.5,
};

export interface ParsedNumber {
  raw: string;
  value: number;
  percent: boolean;
  hedge: "plus" | "under" | "about" | null;
}

const NUM_RE =
  /(about|around|roughly|nearly|almost|over|more than|under|less than|fewer than|up to|~)?\s*\$?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)(\s*(?:k|m|b|thousand|million|billion)\b)?(\+)?(\s*%| percent\b)?/gi;

export function parseNumbers(text: string): ParsedNumber[] {
  const out: ParsedNumber[] = [];
  NUM_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = NUM_RE.exec(text))) {
    const [whole, hedgeWord, digits, suffix, plus, pct] = m;
    if (!digits) continue;
    let v = parseFloat(digits.replace(/,/g, ""));
    const s = (suffix ?? "").trim().toLowerCase();
    if (s === "k" || s === "thousand") v *= 1e3;
    else if (s === "m" || s === "million") v *= 1e6;
    else if (s === "b" || s === "billion") v *= 1e9;
    const h = (hedgeWord ?? "").toLowerCase();
    const hedge: ParsedNumber["hedge"] = plus || h === "over" || h === "more than"
      ? "plus"
      : h === "under" || h === "less than" || h === "fewer than" || h === "up to"
        ? "under"
        : h
          ? "about"
          : null;
    out.push({ raw: whole.trim(), value: v, percent: Boolean(pct), hedge });
  }
  return out;
}

/** Numbers stated in words ("four models", "a dozen interviews") are counted too. */
function sourceNumbers(text: string): Array<{ value: number; percent: boolean }> {
  const out = parseNumbers(text).map((n) => ({ value: n.value, percent: n.percent }));
  for (const [w, v] of Object.entries(WORD_NUMBERS)) {
    if (new RegExp(`\\b${w}\\b`, "i").test(text)) out.push({ value: v, percent: false });
  }
  return out;
}

function isYear(n: ParsedNumber): boolean {
  return !n.percent && Number.isInteger(n.value) && n.value >= 1990 && n.value <= 2035 && !/[,kmb+]/i.test(n.raw);
}

function backs(claim: ParsedNumber, m: number): boolean {
  const v = claim.value;
  if (v === 0) return m === 0;
  switch (claim.hedge) {
    case "plus":
      return m >= v && m <= v * 3;
    case "under":
      return m <= v && m >= v / 3;
    case "about":
      return Math.abs(m - v) <= 0.2 * v;
    default:
      return v < 20 && !claim.percent ? m === v : Math.abs(m - v) <= 0.25 * v;
  }
}

/** Figures in `text` that no figure in `sources` backs. Years are ignored. */
export function ungroundedNumbers(text: string, sources: string[]): string[] {
  const claims = parseNumbers(text).filter((n) => !isYear(n));
  if (!claims.length) return [];
  const pool = sources.flatMap(sourceNumbers);
  return claims.filter((c) => !pool.some((p) => p.percent === c.percent && backs(c, p.value))).map((c) => c.raw);
}

/* ---------- requirement echo ---------- */

/**
 * Words that say what kind of thing was done rather than what it was about, plus function words. A why line may
 * share these with a requirement freely.
 */
const ECHO_GENERIC = new Set(
  (
    "has have had having with without and the for from into onto that this these those their they them then than " +
    "who whom whose what when where which while about across over under other others more most some many each every " +
    "such also both just only very well into through using used use uses user users work worked works working " +
    "build built builds building made make makes making create created creates creating develop developed developing " +
    "design designed designing ship shipped shipping lead led leading wrote write written writing ran run runs running " +
    "own owned real people team teams person data based able done doing helped help helps several multiple different " +
    "new first one two three end clear clearly directly significant significantly strong including include includes " +
    "product products project projects system systems tool tools experience role"
  ).split(/\s+/),
);

/** Abbreviations whose long form counts as the same word in evidence. */
const EXPANSIONS: Record<string, string[]> = {
  ml: ["machine", "learning"],
  ai: ["artificial", "intelligence"],
  llm: ["language", "model"],
  llms: ["language", "model"],
  ui: ["interface"],
  api: ["interface"],
  ux: ["user", "experience"],
  etl: ["pipeline", "extract", "transform", "load"],
  nlp: ["language", "processing"],
  rl: ["reinforcement", "learning"],
};

function stem(w: string): string {
  let s = w.toLowerCase();
  if (s.length > 5 && s.endsWith("ies")) s = s.slice(0, -3) + "y";
  else if (s.length > 5 && s.endsWith("ing")) s = s.slice(0, -3);
  else if (s.length > 4 && s.endsWith("ed")) s = s.slice(0, -2);
  else if (s.length > 4 && /(?:s|x|z|ch|sh)es$/.test(s)) s = s.slice(0, -2);
  else if (s.length > 3 && s.endsWith("s") && !s.endsWith("ss")) s = s.slice(0, -1);
  if (s.length > 6 && s.endsWith("ity")) s = s.slice(0, -3);
  if (s.length > 7 && s.endsWith("ation")) s = s.slice(0, -5);
  return s;
}

function words(text: string): string[] {
  return (text.toLowerCase().match(/[a-z][a-z0-9]*/g) ?? []).filter(Boolean);
}

/**
 * Requirement words a line uses that its cited evidence never says: "noisy time-series data" in a line about an
 * invoice anomaly service, because the requirement asked for time series. These make the founder expect work the
 * candidate has not shown. Returns the line's own words (deduplicated), so the fix can name them. Function words and
 * activity verbs (built, led, shipped) are allowed, and an abbreviation in the evidence covers its long form.
 */
export function requirementEcho(line: string, requirements: string[], sources: string[]): string[] {
  const req = new Set(requirements.flatMap(words).filter((w) => w.length >= 4 && !ECHO_GENERIC.has(w)).map(stem));
  const have = new Set<string>();
  for (const w of sources.flatMap(words)) {
    have.add(stem(w));
    for (const x of EXPANSIONS[w] ?? []) have.add(stem(x));
  }
  const out: string[] = [];
  const seen = new Set<string>();
  for (const w of words(line)) {
    if (w.length < 4 || ECHO_GENERIC.has(w)) continue;
    const s = stem(w);
    if (!req.has(s) || have.has(s) || seen.has(s)) continue;
    seen.add(s);
    out.push(w);
  }
  return out;
}

/** A line echoes the requirement when two or more of its requirement words are absent from the cited evidence. */
export const ECHO_LIMIT = 2;

const chars = (codes: number[]) => codes.map((c) => String.fromCharCode(c)).join("");
/** Curly, low and prime quote marks and guillemets, beside the straight ones and the backtick. */
const QUOTE_MARKS = new RegExp(`["'\`${chars([0x2018, 0x2019, 0x201a, 0x201b, 0x201c, 0x201d, 0x201e, 0x201f, 0x2032, 0x2033, 0x00ab, 0x00bb])}]`, "g");
/** Hyphen, non-breaking hyphen, figure dash, en dash, em dash, horizontal bar and minus sign. */
const DASHES = new RegExp(`[${chars([0x2010, 0x2011, 0x2012, 0x2013, 0x2014, 0x2015, 0x2212])}]`, "g");
/** Punctuation, an ellipsis character and hyphens at either end of a passage. */
const PASSAGE_ENDS = new RegExp(`^[\\s.,;:!?${chars([0x2026])}-]+|[\\s.,;:!?${chars([0x2026])}-]+$`, "g");

/**
 * Text compared for a copied passage: case, runs of whitespace and every kind of quote mark are set aside, and the
 * dash family becomes a plain hyphen, so a model that turns a curly quote straight or an en dash into a hyphen still
 * matches. Nothing else is forgiven.
 */
export function normalizePassageText(text: string): string {
  return text.toLowerCase().replace(QUOTE_MARKS, "").replace(DASHES, "-").replace(/\s+/g, " ").trim();
}

/** A passage shorter than this, in words, proves nothing: "the app" is in almost every quote. */
export const PASSAGE_MIN_WORDS = 3;

/**
 * Is this passage really in the source? True when, once normalised, it appears whole inside one of the texts (a quote
 * or the text around it). Punctuation and ellipses at either end of the passage are ignored. A passage made by joining
 * two pieces of text, or with words changed, fails.
 */
export function passageIn(passage: string, texts: string[]): boolean {
  const p = normalizePassageText(passage).replace(PASSAGE_ENDS, "");
  if (p.split(" ").filter(Boolean).length < PASSAGE_MIN_WORDS) return false;
  return texts.some((t) => !!t && normalizePassageText(t).includes(p));
}
