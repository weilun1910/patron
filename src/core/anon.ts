/**
 * Founder-facing text checks, shared by profiles (src/profile) and matching (src/match).
 * Pure functions, no I/O.
 *
 * - lintTerms(): the strings that identify a student: name parts, email, handles, personal hosts, organisation names,
 *   full multi-word work labels and coined names inside them ("ThinkPad", "dbrand", "TRAP"). Ordinary words from a
 *   label ("interactive", "film", "store", "redesign") are never terms.
 * - anonymityLint(): identifying terms, URLs, emails and @handles found in a text.
 * - broadenNumbers() / exactCountHits(): exact counts above 20 that are not round become broad ("235 commits" ->
 *   "200+ commits", "194 of 200 prompts" -> "97% of 200 prompts"). Percentages, decimals, years and measurements with
 *   a unit stay as they are.
 * - readabilityHits(): doubled determiners, leftover placeholders, doubled words.
 * - checkFounderText(): all of the above in one list of problems; assertFounderClean() throws (for tests).
 */

const COMMON = new Set(
  `the a an and or of for to in on at by with from into over under about app apps project projects tool tools engine system systems platform site page
  web mobile data model models ai ml api sdk service services lab labs studio team club research paper essay report study case analysis design
  product products build builder demo prototype dashboard tracker bot agent agents game games coach browser workshop intern internship engineer
  engineering software hardware startup company inc llc co corp university college school yale class course final thesis senior junior new open
  source simple smart quick fast live my our your their this that one two three first second next real time student students user users customer
  customers market pricing price billing invoice payments payment budget finance financial health care climate energy music video photo chat
  search matching match calendar notes note writing blog post newsletter portfolio personal website home about work experience summer fall spring
  winter lead leader manager management program programs ops operations growth sales marketing content media news community campus city global
  input method problem features feature launch launched test testing review reviews report reports via using based where when how why what not but
  used redesign interactive film films documentary video videos animation concept store e-commerce ecommerce storefront mvp companion fair career
  automation curriculum lecture guest keynote summit regional hackathon competition designathon award prize customer service strategy adaptive
  contributions contribution open-source library framework server client pipeline benchmark evaluation retrieved where fails used laboratory protocol
  enemies opponents assistant extension plugin integration migration analytics insights forecasting detection anomaly`
    .split(/\s+/)
    .filter(Boolean),
);

const ACRONYMS = new Set(
  `AI ML API SDK LLM LLMS RAG CUDA MCP GPU GPUS CPU UI UX IOS NLP CI CD AWS GCP SQL PDF HTML CSS JSON USA NYC MVP QA HR B2B B2C SAAS ETL CRM ERP
  REST HTTP SWIFT RUST JAVA KPI OKR CEO COO CTO VP FDE PRD GRPC ONNX RLHF LORA GGUF WASM YAML ARR MRR GTM SEO CRUD OAUTH IOT OCR NPC NPCS CLI SQL
  FPGA ASIC RTL PCB VLSI ROS SLAM`
    .split(/\s+/)
    .filter(Boolean),
);

/** Technology names that look like coined names but identify no one. */
const TECH = new Set(
  `macos ios ipados iphone ipad github gitlab javascript typescript openai youtube fastapi numpy pytorch tensorflow nodejs nextjs postgresql mysql
  mongodb graphql webgl webgpu webkit swiftui uikit appkit langchain langfuse llamaindex huggingface figma framer webflow chatgpt claude gemini
  copilot vercel supabase firebase kubernetes docker terraform linkedin`
    .split(/\s+/)
    .filter(Boolean),
);

const GENERIC_HOSTS = new Set(["github.com", "substack.com", "medium.com", "vercel.app", "netlify.app", "notion.site", "google.com", "docs.google.com", "linkedin.com", "youtube.com", "twitter.com", "x.com", "framer.website", "webflow.io", "github.io", "behance.net", "dribbble.com", "kaggle.com", "huggingface.co", "arxiv.org"]);

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export interface LintInput {
  name: string;
  email: string;
  githubHandles: string[];
  sourceHosts: string[]; // only personal hosts matter; generic hosts are filtered
  workLabels: string[];
  orgs: string[]; // employers / organizations named on experience nodes
  extra?: string[]; // repo names, private terms
  /** Words that are never terms even if they look coined (the student's skill names, e.g. "PyTorch"). */
  allow?: string[];
}

/** All identifying terms, longest first. */
export function lintTerms(i: LintInput): string[] {
  const terms = new Set<string>();
  const allow = new Set((i.allow ?? []).map((a) => a.toLowerCase()));
  const ordinary = (w: string) => {
    const l = w.toLowerCase();
    return COMMON.has(l) || ACRONYMS.has(w.toUpperCase()) || TECH.has(l) || allow.has(l);
  };
  const add = (t: string | null | undefined) => {
    const s = (t ?? "").trim();
    if (s.length >= 3 && !allow.has(s.toLowerCase())) terms.add(s);
  };
  for (const part of i.name.split(/[\s-]+/)) if (part.length >= 3 && !COMMON.has(part.toLowerCase())) add(part);
  add(i.name);
  add(i.email);
  add(i.email.split("@")[0]);
  for (const piece of i.email.split("@")[0].split(/[._-]+/)) if (piece.length >= 4) add(piece);
  for (const h of i.githubHandles) add(h);
  for (const host of i.sourceHosts) {
    const h = host.replace(/^www\./, "").toLowerCase();
    if (GENERIC_HOSTS.has(h)) continue;
    const generic = [...GENERIC_HOSTS].find((g) => h.endsWith("." + g));
    if (generic) {
      add(h.slice(0, -(generic.length + 1))); // "jane.substack.com" -> "jane"
      continue;
    }
    add(h);
    const base = h.split(".").slice(0, -1).join(".");
    if (base.length >= 4) add(base);
  }
  // Organisations are proper names: the full name and its first distinctive word ("Tabs AI" -> "Tabs").
  for (const org of i.orgs) {
    const o = org.trim();
    if (!o) continue;
    add(o);
    const first = o.split(/\s+/)[0].replace(/[^A-Za-z0-9&.-]/g, "");
    if (first.length >= 3 && !ordinary(first)) add(first);
  }
  for (const label of [...i.workLabels, ...(i.extra ?? [])]) {
    const l = label.trim();
    if (!l) continue;
    const words = l.split(/\s+/);
    // The full label counts when it has two or more words ("Adaptive NPCs") or is a single unusual word.
    if (words.length >= 2 || !ordinary(l.replace(/[^A-Za-z-]/g, ""))) add(l);
    // Repo-style slugs: "rain-browser" -> "rain".
    if (/^[A-Za-z0-9]+([-_][A-Za-z0-9]+)+$/.test(l)) for (const p of l.split(/[-_]/)) if (p.length >= 4 && !ordinary(p)) add(p);
    // Coined names inside a label: CamelCase ("ThinkPad"), all caps that isn't a common acronym ("TRAP"),
    // a lowercase brand inside a capitalized label ("dbrand"). Title-case ordinary words are not names.
    const capitalized = /[A-Z]/.test(l);
    for (const w of words) {
      const clean = w.replace(/[^A-Za-z0-9+.-]/g, "").replace(/[.-]+$/, "");
      if (clean.length < 4 || ordinary(clean)) continue;
      const coined = /[a-z][A-Z]/.test(clean) || /^[A-Z]{4,}$/.test(clean) || (/^[a-z]/.test(clean) && capitalized && words.length > 1);
      if (coined) add(clean);
    }
  }
  return [...terms].sort((a, b) => b.length - a.length);
}

export interface LintHit {
  term: string;
  kind: "term" | "url" | "email" | "handle";
}

export function anonymityLint(text: string, terms: string[]): LintHit[] {
  const hits: LintHit[] = [];
  for (const t of terms) {
    const re = new RegExp(`(^|[^A-Za-z0-9])${escapeRe(t)}(?![A-Za-z0-9])`, "i");
    if (re.test(text)) hits.push({ term: t, kind: "term" });
  }
  if (/https?:\/\/|www\.|\b[a-z0-9-]+\.(com|io|ai|app|dev|org|net|co|xyz|me)\b/i.test(text)) hits.push({ term: "url", kind: "url" });
  if (/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(text)) hits.push({ term: "email", kind: "email" });
  if (/(^|\s)@[A-Za-z0-9_-]{2,}/.test(text)) hits.push({ term: "@handle", kind: "handle" });
  return hits;
}

/* ---------------- quantities ---------------- */

/** True for numbers a founder can't search for: 20 or less, or a multiple of their leading power of ten. */
export function isRound(n: number): boolean {
  if (n <= 20) return true;
  if (n < 100) return n % 10 === 0;
  const mag = 10 ** Math.floor(Math.log10(n));
  return n % mag === 0;
}

/** A broad version of an exact count: 235 -> "200+", 2,090 -> "2,000+", 1,240,000 -> "1M+". Round numbers stay. */
export function broadCount(n: number): string {
  if (isRound(n)) return n.toLocaleString("en-US");
  if (n >= 1_000_000) return `${Math.floor(n / 1_000_000)}M+`;
  const step = n < 100 ? 10 : 10 ** Math.floor(Math.log10(n));
  return `${(Math.floor(n / step) * step).toLocaleString("en-US")}+`;
}

const UNIT_AFTER =
  /^\s*(?:%|percent\b|pp\b|ms\b|s\b|secs?\b|seconds?\b|minutes?\b|mins?\b|hours?\b|hrs?\b|days?\b|weeks?\b|months?\b|years?\b|yrs?\b|x\b|×|[kmb]\b|gb\b|mb\b|tb\b|kb\b|hz\b|fps\b|tokens?\s*(?:\/|per)\s*s|tok\/s|px\b|°|points?\b|bps\b|degrees?\b|ft\b|feet\b|km\b|miles?\b|kg\b|lbs?\b|°[cf]?)/i;
const NUM = String.raw`(\d{1,3}(?:,\d{3})+|\d+)`;
const STANDALONE = new RegExp(String.raw`(?<![\w.,$#/+\-])${NUM}(?![\w/+\-]|[.,]\d)`, "g");

interface CountMatch {
  start: number;
  end: number;
  replacement: string;
  exact: string;
}

function scanCounts(text: string): CountMatch[] {
  const out: CountMatch[] = [];
  STANDALONE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = STANDALONE.exec(text))) {
    const raw = m[1];
    const n = Number(raw.replace(/,/g, ""));
    const start = m.index;
    let end = start + raw.length;
    if (!Number.isFinite(n) || n <= 20) continue;
    if (!raw.includes(",") && n >= 1900 && n <= 2099) continue; // a year
    const after = text.slice(end);
    if (UNIT_AFTER.test(after)) continue; // a measurement
    // Second half of a measured range: "from 31 to 52 tokens/s".
    const range = after.match(new RegExp(String.raw`^\s*(?:to|-|–)\s*${NUM}`));
    if (range && UNIT_AFTER.test(after.slice(range[0].length))) continue;
    // A ratio: "194 of 200 prompts" -> "97% of 200 prompts".
    const ratio = after.match(new RegExp(String.raw`^\s+(?:of|out of)\s+${NUM}(?![\w.,]\d)`));
    if (ratio) {
      const d = Number(ratio[1].replace(/,/g, ""));
      if (d >= n && d > 0) {
        end += ratio[0].length;
        out.push({ start, end, replacement: `${Math.round((n / d) * 100)}% of ${broadCount(d)}`, exact: text.slice(start, end) });
        STANDALONE.lastIndex = end;
        continue;
      }
    }
    if (isRound(n)) continue;
    out.push({ start, end, replacement: broadCount(n), exact: raw });
  }
  return out;
}

/** Makes every exact count above 20 broad. Percentages, decimals, years and measured values are kept. */
export function broadenNumbers(text: string): string {
  let out = "";
  let i = 0;
  for (const c of scanCounts(text)) {
    out += text.slice(i, c.start) + c.replacement;
    i = c.end;
  }
  return out + text.slice(i);
}

/** Exact counts a founder could search for (what broadenNumbers would change). */
export function exactCountHits(text: string): string[] {
  return scanCounts(text).map((c) => c.exact);
}

/* ---------------- readability ---------------- */

/** Leftovers of find-and-replace and other text no person would write. */
export function readabilityHits(text: string): string[] {
  const hits: string[] = [];
  const det = text.match(/\b(the|a|an) (their|the|a|an)\b/i);
  if (det) hits.push(`"${det[0]}"`);
  if (/their project/i.test(text)) hits.push(`"their project"`);
  if (/\bthe project project\b/i.test(text)) hits.push(`"the project project"`);
  if (/\[[^\]]*\]|\{\{|\}\}|\bREDACTED\b|\bplaceholder\b/i.test(text)) hits.push("a placeholder");
  const dbl = text.match(/\b([A-Za-z]{2,})\s+\1\b/i);
  if (dbl) hits.push(`"${dbl[0]}"`);
  return hits;
}

/* ---------------- all checks ---------------- */

export interface FounderTextProblem {
  kind: "identity" | "count" | "readability" | "headline";
  detail: string;
}

/** Where every student here studies: never the place a headline's work happened, and it tells a founder nothing. */
const HEADLINE_PLACE = /\b(yale|ivy[- ]league|universit(?:y|ies)|college|campus)\b/gi;
/** Adjectives and quantifiers that sound like a resume and say nothing about the work. */
const HEADLINE_FILLER =
  /\b(scalable|robust|innovative|cutting[- ]edge|state[- ]of[- ]the[- ]art|world[- ]class|best[- ]in[- ]class|next[- ]gen(?:eration)?|seamless(?:ly)?|dynamic|impactful|high[- ]quality|high[- ]performance|powerful|sophisticated|comprehensive|advanced|ai[- ]driven|ai[- ]powered|various|multiple|numerous|several|diverse|passionate)\b/gi;

/**
 * Extra rules for the headline sentence (the part after "Junior, engineering."): it names the strongest work in
 * plain words, starts with a verb rather than the class year, never says where the student studies, and has no
 * filler adjectives. Empty or very short tails fail too.
 */
export function headlineHits(tail: string): FounderTextProblem[] {
  const out: FounderTextProblem[] = [];
  const words = tail.trim().split(/\s+/).filter(Boolean);
  if (words.length < 4) out.push({ kind: "headline", detail: "too short: name the two or three strongest kinds of work" });
  if (words.length > 24) out.push({ kind: "headline", detail: "too long: at most about 20 words" });
  if (/^(senior|junior|sophomore|first-year|freshman|student|a|an|the)\b/i.test(words[0] ?? "")) out.push({ kind: "headline", detail: "start with a past-tense verb, not the class year or a noun" });
  for (const m of new Set([...tail.matchAll(HEADLINE_PLACE)].map((x) => x[0]))) out.push({ kind: "headline", detail: `mentions "${m}": never say where the student studies` });
  for (const m of new Set([...tail.matchAll(HEADLINE_FILLER)].map((x) => x[0]))) out.push({ kind: "headline", detail: `uses the filler word "${m}": name the work in plain words instead` });
  return out;
}

/** Everything checkFounderText checks on the full headline, plus the headline rules on its sentence. */
export function checkHeadline(prefix: string, tail: string, terms: string[]): FounderTextProblem[] {
  return [...checkFounderText(`${prefix} ${tail}`.trim(), terms), ...headlineHits(tail)];
}

/** Every reason a founder-facing sentence can't ship as written. Empty means it is clean. */
export function checkFounderText(text: string, terms: string[]): FounderTextProblem[] {
  const problems: FounderTextProblem[] = [];
  for (const h of anonymityLint(text, terms)) problems.push({ kind: "identity", detail: h.kind === "term" ? h.term : h.kind });
  for (const c of exactCountHits(text)) problems.push({ kind: "count", detail: c });
  for (const r of readabilityHits(text)) problems.push({ kind: "readability", detail: r });
  if (!text.trim()) problems.push({ kind: "readability", detail: "empty" });
  return problems;
}

/** Throws when founder text has any problem. For tests and final asserts. */
export function assertFounderClean(text: string, terms: string[]): void {
  const p = checkFounderText(text, terms);
  if (p.length) throw new Error(`founder text not clean: ${p.map((x) => `${x.kind}: ${x.detail}`).join("; ")} -- in: ${text}`);
}

/* ---------------- subject-free work summaries ---------------- */

/** Past-tense verbs a summary sentence may start with once its subject is dropped. */
const PAST_VERB = /^(?:co-|re)?(?:[a-z]+ed|built|led|wrote|ran|made|taught|won|drew|gave|took|set|shot|cut|grew|sold|found|began|did|held|kept|spoke|brought|bought|thought|sought|met|lent|sent|spent|went|got|put|read|rode|drove|chose|rebuilt|undertook|oversaw|overhauled)$/i;
const SUBJECT = /^(?:the\s+(?:student|candidate|author|applicant)|he|she|they)\s+/i;
const ADVERB = /^(?:also|then|later|personally|primarily|mainly|independently|additionally|single-handedly|largely)\s+/i;

/**
 * Work summaries are read by the student on their own page and by a founder after approval, so they have no subject:
 * "The student built the voice pipeline." becomes "Built the voice pipeline.", "They also improved X" becomes
 * "Also improved X", "has built" becomes "Built", and "..., where the student built X" becomes "... . Built X".
 * Only sentences whose subject is followed by a past-tense verb change; anything else is left as written.
 */
export function dropSubject(text: string): string {
  if (!text) return text;
  let t = text.replace(/,?\s+(?:where|in which|for which|and)\s+the\s+(?:student|candidate|author|applicant)\s+(?=(?:(?:also|then|personally)\s+)?(?:has\s+|have\s+|had\s+)?[a-z-]+\b)/gi, (m, off: number, all: string) => {
    const rest = all.slice(off + m.length).match(/^(?:(?:also|then|personally)\s+)?(?:has\s+|have\s+|had\s+)?([a-z-]+)/i);
    return rest && PAST_VERB.test(rest[1]) ? "\u0000" : m;
  });
  t = t.replace(/\u0000(\S)/g, (_m, c: string) => `. ${c.toUpperCase()}`);
  t = t
    .split(/(?<=[.!?])\s+/)
    .map((sent) => {
      const m = sent.match(SUBJECT);
      if (!m) return sent;
      let rest = sent.slice(m[0].length);
      const adv = rest.match(ADVERB)?.[0] ?? "";
      rest = rest.slice(adv.length);
      const aux = rest.match(/^(?:has|have|had)\s+/i)?.[0] ?? "";
      const after = rest.slice(aux.length);
      const verb = after.match(/^[A-Za-z-]+/)?.[0] ?? "";
      if (/^(?:was|were)\s+responsible\s+for\b/i.test(rest)) return rest.replace(/^(?:was|were)\s+r/i, "R");
      if (!PAST_VERB.test(verb)) return sent;
      const out = `${adv}${after}`;
      return out[0].toUpperCase() + out.slice(1);
    })
    .join(" ");
  return t.replace(/\.\s+\./g, ".").replace(/\s{2,}/g, " ").trim();
}

/* ---------- class year and broad field (the start of every anonymous headline) ---------- */

/** The academic year that ends in spring of the returned year: Dec 2026 -> 2027. */
export function academicYearEnd(now: Date = new Date()): number {
  return now.getMonth() >= 6 ? now.getFullYear() + 1 : now.getFullYear();
}

export function classLabel(classYear: number, now: Date = new Date()): string {
  const d = classYear - academicYearEnd(now);
  if (d <= -1) return "Recent graduate";
  if (d === 0) return "Senior";
  if (d === 1) return "Junior";
  if (d === 2) return "Sophomore";
  return "First-year";
}

/** One list for both sides, so a student's own preview and a founder's card always use the same word. Order matters. */
const FIELD_RULES: Array<[RegExp, string]> = [
  [/computer|software|electrical|mechanical|engineering|computing|robotics|\bcs\b|\beecs\b/i, "engineering"],
  [/applied math|mathemat|\bmath\b|statistic|data science|s&ds|operations research/i, "math and data"],
  [/econ|finance|accounting|business/i, "economics"],
  [/physics|chemistry|biolog|mcdb|mb&b|eeb|neuroscience|astronomy|astrophysics|geology|earth|molecular|environmental science/i, "sciences"],
  [/design|architecture/i, "design"],
  [/\bart\b|\barts\b|film|music|theater|theatre|media/i, "arts"],
  [/political|global affairs|sociolog|psycholog|anthropolog|archaeolog|cognitive|ethics|public policy|urban|environmental studies|education studies|gender/i, "social sciences"],
  [/english|history|philosoph|literature|classics|humanities|religious|linguistics|languages|writing|french|spanish|german|italian|russian|chinese|japanese|portuguese|studies/i, "humanities"],
];

/**
 * A broad field from the major. For a double major the first major decides, so the combination never shows.
 * If the first major isn't on the list, the second one is used; either way only one field is named.
 */
export function broadField(major: string): string {
  const first = major.split(/\s+(?:and|&|\+)\s+|,|\//i)[0] ?? major;
  for (const [re, f] of FIELD_RULES) if (re.test(first)) return f;
  for (const [re, f] of FIELD_RULES) if (re.test(major)) return f;
  return "liberal arts";
}

/* ---------------- plain hyphens ---------------- */

/**
 * The UI uses plain hyphens only. En and em dashes, figure dashes, minus signs and their kin become "-"; a spaced
 * dash stays spaced (" - "), an unspaced one ("2019–2021") becomes a plain hyphen.
 */
export function plainDashes(text: string): string {
  if (!text) return text;
  return text.replace(/\s*[‒-―﹘]\s*/g, (m) => (/^\s|\s$/.test(m) ? " - " : "-")).replace(/[‐‑−﹣－]/g, "-");
}

/* ---------------- majors ---------------- */

/**
 * Identifying terms from a major. A double major is rare enough to point at one student, so the full phrase and the
 * pair in either order are terms ("Physics and Philosophy", "Philosophy and Physics"). A single major is never a
 * term, not even its words: the headline prefix already names the broad field, and "economics" or "computer science"
 * alone identifies no one. "Statistics & Data Science" is one major, so "&" does not split.
 */
export function majorTerms(major: string): string[] {
  const full = (major ?? "").trim().replace(/\s+/g, " ");
  const parts = full
    .split(/\s+and\s+|\s*,\s*|\s*\/\s*|\s*\+\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length < 2) return [];
  const out = new Set<string>([full]);
  for (let i = 0; i < parts.length; i++)
    for (let j = 0; j < parts.length; j++) {
      if (i === j) continue;
      out.add(`${parts[i]} and ${parts[j]}`);
      out.add(`${parts[i]} & ${parts[j]}`);
    }
  return [...out];
}
