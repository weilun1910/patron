/**
 * Grounding: a quote must be copied from the artifact text. We normalize whitespace, typographic quotes,
 * dashes and markdown emphasis on both sides, find the quote, and return the exact original span so the
 * stored quote is always a literal substring of artifact.text.
 */

const CHAR_MAP: Record<string, string> = {
  "‘": "'", "’": "'", "‚": "'", "‛": "'", "′": "'",
  "“": '"', "”": '"', "„": '"', "″": '"',
  "–": "-", "—": "-", "―": "-", "−": "-", "‑": "-", "‐": "-",
  "…": "...", " ": " ", " ": " ", " ": " ", "​": "",
};
const DROP = new Set(["*", "_", "`"]);

/**
 * Markdown structure at the start of a line: heading hashes, bullets, quote bars, table pipes.
 * Page readers emit "## " before each heading line, so a sentence split across two slide headings
 * ("## We built this into an API\n\n## that any dev can plug in") must still match a quote that joins them.
 */
const LINE_MARKER = /^[ \t]*(?:#{1,6}[ \t]+|[-•>|][ \t]+|\|)/;

/** Normalized text plus a map from each normalized char back to its index in the original. */
export function normalizeWithMap(s: string): { norm: string; map: number[] } {
  let norm = "";
  const map: number[] = [];
  let lastSpace = true;
  for (let i = 0; i < s.length; i++) {
    if (i === 0 || s[i - 1] === "\n") {
      const m = LINE_MARKER.exec(s.slice(i, i + 12));
      if (m) {
        i += m[0].length - 1;
        if (!lastSpace) {
          norm += " ";
          map.push(i);
          lastSpace = true;
        }
        continue;
      }
    }
    let c = s[i];
    if (DROP.has(c)) continue;
    if (c in CHAR_MAP) c = CHAR_MAP[c];
    if (c === "") continue;
    for (const ch of c) {
      if (/\s/.test(ch)) {
        if (lastSpace) continue;
        norm += " ";
        map.push(i);
        lastSpace = true;
      } else {
        norm += ch;
        map.push(i);
        lastSpace = false;
      }
    }
  }
  if (norm.endsWith(" ")) {
    norm = norm.slice(0, -1);
    map.pop();
  }
  return { norm, map };
}

export function normalizeForMatch(s: string): string {
  return normalizeWithMap(s).norm;
}

export interface GroundResult {
  ok: boolean;
  /** The exact span of the original text that matched (only when ok). */
  quote?: string;
  start?: number;
  end?: number;
}

/** Finds the quote in the text. Case-sensitive after normalization; trims stray edge punctuation and wrapping quotes. */
export function groundQuote(text: string, quote: string, normText?: { norm: string; map: number[] }): GroundResult {
  const t = normText ?? normalizeWithMap(text);
  const candidates = new Set<string>();
  const q0 = normalizeForMatch(quote);
  candidates.add(q0);
  candidates.add(q0.replace(/^["'(\-\s]+|["')\s]+$/g, ""));
  candidates.add(q0.replace(/^["'(\-\s]+|["').,;:\s]+$/g, ""));
  candidates.add(q0.replace(/^[-*]\s+/, ""));
  for (const q of candidates) {
    if (q.length < 12) continue;
    const idx = t.norm.indexOf(q);
    if (idx >= 0) {
      const start = t.map[idx];
      const end = t.map[idx + q.length - 1] + 1;
      return { ok: true, quote: text.slice(start, end), start, end };
    }
  }
  return { ok: false };
}

/** Context around a quote for the evidence drawer: ~200 chars either side, cut at word boundaries. */
export function quoteContext(text: string, quote: string, radius = 200): string {
  const g = groundQuote(text, quote);
  if (!g.ok || g.start === undefined || g.end === undefined) return quote;
  let a = Math.max(0, g.start - radius);
  let b = Math.min(text.length, g.end + radius);
  if (a > 0) {
    const sp = text.indexOf(" ", a);
    if (sp >= 0 && sp < g.start) a = sp + 1;
  }
  if (b < text.length) {
    const sp = text.lastIndexOf(" ", b);
    if (sp > g.end) b = sp;
  }
  return `${a > 0 ? "..." : ""}${text.slice(a, b).trim()}${b < text.length ? "..." : ""}`;
}

const GENERIC_CLAIM = /\b(experienced in|experience with|demonstrat(es|ed|ing) (strong|a|an|excellent|their)|strong (skills|understanding|background)|passionate|proficient|familiar(ity)? with|knowledge of|skilled in|hard-?working|team player|detail-oriented|self-motivated|fast learner|showcases?|highlights? (their|his|her))\b/i;

/** Generic, trait-like or empty claims are dropped: a claim must say what the student did. */
export function isGenericClaim(claim: string): boolean {
  const words = claim.trim().split(/\s+/).filter(Boolean);
  if (words.length < 4) return true;
  return GENERIC_CLAIM.test(claim);
}
