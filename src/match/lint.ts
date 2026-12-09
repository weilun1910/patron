/**
 * Deterministic lints for every founder-visible line (headline, why-lines, gaps, evidence descriptions, notes).
 *
 * 1. Anonymity: no name part, email, handle, source host, organisation, coined project name, full work label,
 *    URL or contact detail. Ordinary words inside a label ("interactive", "store", "redesign") do not count.
 * 2. Broad quantities: no exact counts above 20 that are not round ("212 commits" must read "200+ commits").
 * 3. Readability: no doubled determiners ("the their"), leftover placeholders ("their project", "[...]"),
 *    or a word repeated twice in a row. Founder text is never produced by find-and-replace, so these mean a
 *    sentence is broken and must be regenerated.
 * 4. Style: no hype words ("exceptional", "rockstar", "passionate"), no first person.
 */

import { majorTerms } from "../core/anon";

export interface IdentityInput {
  name: string;
  email: string;
  handles: string[]; // GitHub owners and other usernames
  hosts: string[]; // hosts of the student's sources ("example.com", "x.substack.com")
  workLabels: string[]; // labels of project / experience / writing / course nodes
  artifactTitles: string[]; // repo names, page titles
  extra: string[]; // more labels: repo names from locators, evidence work labels
  /** Organisation names (employers, clients, publications, events). Every distinctive word counts. */
  orgs?: string[];
  /** Phrases that must never appear in founder text for anyone (private project names from env). */
  banned?: string[];
  /** The student's major. Only a double major counts (see majorPhrases): a single major such as "economics" is common and the headline prefix uses it. */
  major?: string | null;
}

/**
 * The identifying phrases a major gives: for a double major its halves joined with "and" (and "&"), in both orders,
 * plus the major as written. A single major gives nothing. Delegates to majorTerms in src/core/anon.ts, the rule the
 * profile side uses ("Statistics & Data Science" is one major, so "&" does not split).
 */
export function majorPhrases(major: string | null | undefined): string[] {
  return majorTerms(major ?? "");
}

export interface IdentityTerms {
  /** Case-insensitive whole-phrase matches. */
  phrases: string[];
  /** Case-sensitive whole-word matches (proper nouns that may also be ordinary words, like "Tabs" or "Rain"). */
  exactTokens: string[];
  /** Case-insensitive whole-word matches (stylized names: "dbrand", "ledger-lite", "ThinkPad", name parts). */
  looseTokens: string[];
}

/** Words that appear capitalized in labels but identify nobody. Lowercase. */
const GENERIC = new Set(
  (
    "a an the and or of for to in on at by with from into via vs per as is be our my your their its new " +
    "project projects app apps application platform tool tools system systems service services engine library framework site website page portfolio blog newsletter essay essays post posts paper papers thesis report case study studies research analysis model models dataset data " +
    "product products feature features prototype demo mvp beta launch pilot experiment study course class seminar lab labs workshop hackathon competition challenge team club group society association organization program internship intern interns fellowship fellow " +
    "engineer engineering engineers developer development software hardware frontend backend fullstack full stack web mobile ios android desktop mac macos windows linux cloud api apis sdk cli ui ux ai ml llm llms nlp cv " +
    "manager management lead leader leadership head director founder cofounder co-founder member student students teaching assistant ta tutor researcher analyst associate consultant consulting designer design writer editor author contributor volunteer captain president vice officer chair coordinator " +
    "summer fall spring winter junior senior sophomore freshman first-year year years month months week weeks day days " +
    "python swift swiftui javascript typescript react next.js nextjs node node.js go golang rust java kotlin c c++ c# ruby rails php sql postgres postgresql mysql sqlite mongodb redis kafka spark pandas numpy pytorch tensorflow jax scikit-learn excel figma sketch notion airtable salesforce tableau docker kubernetes aws gcp azure firebase supabase vercel unity unreal blender matlab r stata latex html css tailwind graphql rest " +
    "finance financial fintech payments billing pricing invoice invoices budget budgeting tracker dashboard analytics marketing sales growth operations ops strategy customer customers user users client clients market markets pricing revenue " +
    "health healthcare medical climate energy education edtech consumer enterprise b2b saas security robotics media games game gaming music video film art arts " +
    "chat chatbot agent agents assistant search browser editor calendar scheduler planner coach coaching tutor tutoring map maps simulation simulator compiler parser scraper pipeline pipelines etl warehouse " +
    "open source personal side independent freelance contract part-time full-time remote hybrid " +
    "intro introduction overview summary readme notes note documentation docs guide case-study yale university college school department center centre institute office " +
    "economics computer science mathematics math physics chemistry biology history english philosophy political psychology statistics cognitive mechanical electrical " +
    "hr pm qa it ar vr os db gpu cpu nyc sf usa us uk eu " +
    "rag pcb ble eeg emg rf mcu dma vna etl crm erp gtm kpi okr seo sms pdf csv json http https grpc ci cd mlp cnn rnn gan rl " +
    "resume about home contact contributions contribution open-source interactive experience experiences redesign store shop retail commerce e-commerce " +
    "horror short documentary campaign brand branding identity input career fair companion motion photography visual visuals " +
    "strategy work works selected featured recent latest index"
  ).split(/\s+/),
);

/** Product-type nouns: in "Rain browser" or "Tabs AI" the word before them is the name. */
const DESCRIPTORS = new Set(
  "app apps browser platform tool tools tracker engine site website bot bots sdk api cli extension plugin library framework game games ai labs lab inc llc co corp studio studios coach agent assistant product project os hq".split(" "),
);
const PREPS = new Set(["at", "for", "with", "to", "from", "by"]);

const COMMON_WORD_NAMES = new Set(
  "will grace hope faith mark bill rose june may april summer autumn dawn joy sky ray art jack pat chase hunter mason carter cash rich guy young long white black brown green gray grey king little small strong wise day page bell hall wood stone field ford bush love rice price cook baker miller river brook drew dean don frank gene glen hall lane penny ruby sandy sue victor".split(
    " ",
  ),
);

const GENERIC_HOSTS = new Set([
  "github.com", "gitlab.com", "vercel.app", "netlify.app", "substack.com", "medium.com", "github.io", "notion.site", "notion.so",
  "linkedin.com", "twitter.com", "x.com", "behance.net", "dribbble.com", "youtube.com", "google.com", "docs.google.com",
  "yale.edu", "wordpress.com", "blogspot.com", "squarespace.com", "wixsite.com", "framer.website", "framer.ai", "pages.dev",
]);

const stripPunct = (t: string) => t.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}+#]+$/gu, "");

const isCoined = (w: string) => /[a-z][A-Z]/.test(w) || /\d/.test(w); // ThinkPad, LinkedIn, gpt4o

/**
 * Distinctive single words of one label, split into exact-case and case-insensitive sets. The full label is
 * matched separately as a phrase. In "label" mode only names count: coined words (ThinkPad), a one-word label
 * (Coachmark, dbrand, rain-browser), a word after at/for/with/to/from/by ("... at Tabs"), a capitalized word next
 * to a coined one ("Lenovo ThinkPad"), and the first word before product nouns ("Rain browser"). Ordinary words
 * in a title-case label ("TRAP Interactive Film", "Store experience redesign") do not. In "org" mode every
 * non-generic word of the organisation name counts.
 */
export function distinctiveTokens(label: string, mode: "label" | "org" = "label"): { exact: string[]; loose: string[] } {
  const exact: string[] = [];
  const loose: string[] = [];
  for (const seg of label.split(/\s+[-|:–—]\s+/)) {
    const words = seg.split(/[\s/,;()|&]+/).map(stripPunct).filter(Boolean);
    const single = words.length === 1;
    words.forEach((tok, i) => {
      const low = tok.toLowerCase();
      if (low.length < 3 && !(mode === "org" && /^[A-Z]{2}$/.test(tok))) return;
      if (GENERIC.has(low) || /^\d+$/.test(tok)) return;
      if (low.includes("-") && low.split("-").every((p) => GENERIC.has(p) || p.length < 3)) return;
      const allCaps = /^[A-Z]{2,}$/.test(tok);
      const hyph = /[-_.]/.test(tok);
      const cap = /^\p{Lu}/u.test(tok);
      if (mode === "org") {
        (cap && !isCoined(tok) && !hyph ? exact : loose).push(tok);
        return;
      }
      if (isCoined(tok)) return void loose.push(tok);
      if (single) return void (cap && !hyph ? exact : loose).push(tok);
      if (allCaps) return void ((tok.length >= 4 || i === 0) && exact.push(tok));
      if (hyph || !cap) return; // an ordinary compound or lowercase word inside a longer label
      const prev = words[i - 1]?.toLowerCase();
      if (prev && PREPS.has(prev)) return void exact.push(tok);
      if ([words[i - 1], words[i + 1]].some((w) => w && isCoined(w))) return void exact.push(tok);
      if (i === 0 && words.slice(1).every((w) => DESCRIPTORS.has(w.toLowerCase()))) return void exact.push(tok);
    });
  }
  return { exact, loose };
}

export function hostLabels(host: string): string[] {
  const h = host.toLowerCase().replace(/^www\./, "");
  if (GENERIC_HOSTS.has(h)) return [];
  const out = new Set<string>([h]);
  const parts = h.split(".");
  // Distinctive part: subdomain for platform hosts (x.substack.com), registrable name otherwise (mayaferreira.com).
  const base = parts.slice(-2).join(".");
  if (GENERIC_HOSTS.has(base) && parts.length > 2) out.add(parts.slice(0, -2).join("."));
  else if (parts.length >= 2) out.add(parts[parts.length - 2]);
  return [...out].filter((x) => x.length >= 3 && !GENERIC.has(x));
}

export function buildIdentityTerms(i: IdentityInput): IdentityTerms {
  const phrases = new Set<string>();
  const exact = new Set<string>();
  const loose = new Set<string>();
  const name = i.name.trim();
  if (name) phrases.add(name);
  for (const part of name.split(/\s+/).map(stripPunct).filter((p) => p.length >= 2)) {
    if (COMMON_WORD_NAMES.has(part.toLowerCase())) exact.add(part);
    else loose.add(part);
  }
  const email = i.email.trim();
  if (email) {
    phrases.add(email);
    const local = email.split("@")[0];
    if (local && local.length >= 3) loose.add(local);
  }
  for (const h of i.handles) if (h && h.trim().length >= 2) loose.add(h.trim().replace(/^@/, ""));
  for (const host of i.hosts) for (const l of hostLabels(host)) loose.add(l);
  const labels = [...i.workLabels, ...i.artifactTitles, ...i.extra].map((l) => [l, "label"] as const);
  const orgs = (i.orgs ?? []).map((l) => [l, "org"] as const);
  for (const [label, mode] of [...labels, ...orgs]) {
    for (const t of label.split(/\s+[-|:–—]\s+/).map((x) => x.trim())) {
      if (!t) continue;
      const words = t.split(/\s+/);
      const allGeneric = words.every((w) => GENERIC.has(stripPunct(w).toLowerCase()) || stripPunct(w).length < 3);
      // The full label counts when it has a distinctive word, or three or more words ("Store experience redesign");
      // a two-word generic label ("Budget tracker") would ban ordinary descriptions.
      if (t.length >= 4 && (words.length > 1 || mode === "org") && (!allGeneric || words.length >= 3)) phrases.add(t);
      const d = distinctiveTokens(t, mode);
      d.exact.forEach((x) => exact.add(x));
      d.loose.forEach((x) => loose.add(x));
    }
  }
  for (const b of i.banned ?? []) if (b.trim()) phrases.add(b.trim());
  for (const p of majorPhrases(i.major)) phrases.add(p);
  // A name part already matched case-insensitively need not also be exact.
  for (const x of [...exact]) if ([...loose].some((l) => l.toLowerCase() === x.toLowerCase())) exact.delete(x);
  return { phrases: [...phrases], exactTokens: [...exact], looseTokens: [...loose] };
}

export type LintIssue = { kind: "identity" | "url" | "contact" | "number" | "readability" | "hype" | "first_person" | "marker" | "filler"; term: string };

/* ---------- restated why lines ---------- */

/**
 * Drops a why line that restates an earlier one: the same text, or the same evidence with mostly the same words
 * (usually with less detail). Two different facts from one piece of evidence both stay. Used when a run writes its
 * lines and again when stored lines are read, so older runs are clean too.
 */
export function dropRestatements<T extends { text: string; evidenceIds: string[] }>(lines: T[]): T[] {
  const evKey = (l: T) => [...l.evidenceIds].sort().join("|");
  const content = (t: string) => new Set((t.toLowerCase().match(/[a-z0-9$][a-z0-9,.$]*/g) ?? []).filter((w) => w.length > 3));
  const restates = (a: T, b: T) => {
    if (a.text.trim() === b.text.trim()) return true;
    if (evKey(a) !== evKey(b)) return false;
    const x = content(a.text);
    const y = content(b.text);
    const shared = [...x].filter((w) => y.has(w)).length;
    return shared / Math.max(1, Math.min(x.size, y.size)) >= 0.6;
  };
  return lines.filter((l, i) => lines.findIndex((x) => restates(x, l)) === i);
}

/* ---------- internal evidence markers ---------- */

/** "(E1)", "(E1, E4, E7)", "[E3]", "E2:", "E1 and E3", "(see E5)": the explainer's refs, never meant for a founder. */
const MARKER_GROUP_RE = /\s*[([]\s*(?:see\s+|refs?\s*:?\s*|evidence\s*:?\s*)?E\d+(?:\s*(?:,|;|and|&|\/|-)\s*E\d+)*\s*[)\]]/gi;
const MARKER_LEAD_RE = /(^|[\s;,.])E\d+\s*:\s*/g;
const MARKER_BARE_RE = /\bE\d+(?:\s*(?:,|and|&)\s*E\d+)*\b/g;
export const EVIDENCE_MARKER_RE = /\bE\d+\b/;

/**
 * Founder-facing sentences use plain hyphens only. A long dash between words sets off an aside, so it becomes a
 * comma ("led teams—including a 15-person one—and" reads as "led teams, including a 15-person one, and"). Between
 * digits it is a range ("2019–2021" becomes "2019-2021").
 */
export function proseDashes(text: string): string {
  if (!/[\u2010-\u2015\u2212]/.test(text)) return text;
  return text
    .replace(/(\d)\s*[\u2012-\u2015]\s*(\d)/g, "$1-$2")
    .replace(/\s*[\u2014\u2015]\s*/g, ", ")
    .replace(/\s+[\u2012\u2013]\s+/g, ", ")
    .replace(/[\u2010-\u2013\u2212]/g, "-")
    .replace(/,\s*,/g, ",")
    .replace(/,\s*([.;:!?])/g, "$1")
    .replace(/^,\s*|,\s*$/g, "")
    .trim();
}

/** Removes evidence markers and tidies the spacing and punctuation they leave behind. Long dashes become plain ones. */
export function stripEvidenceMarkers(text: string): string {
  if (!EVIDENCE_MARKER_RE.test(text)) return proseDashes(text);
  return proseDashes(text)
    .replace(MARKER_GROUP_RE, "")
    .replace(MARKER_LEAD_RE, "$1")
    .replace(MARKER_BARE_RE, "")
    .replace(/\(\s*\)|\[\s*\]/g, "")
    .replace(/\s+([.,;:!?])/g, "$1")
    .replace(/([,;:])(?=[.!?])/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

const IRREGULAR_PAST = new Set(
  "built led wrote ran made won taught drove sold took gave found began did set put kept held brought thought chose grew drew oversaw spent sent read cut hit lost met paid rewrote rebuilt co-wrote co-led".split(" "),
);

/**
 * "The candidate has shipped a tool..." becomes "Shipped a tool...". Only when the subject is followed by a
 * past-tense verb, so "The candidate's repo..." or "They are..." are left alone.
 */
export function verbFirst(text: string): string {
  const m = text.match(/^\s*(?:The candidate|This candidate|The student|This person|They)\s+(?:has\s+|have\s+)?([a-z][a-z-]*)\b([\s\S]*)$/);
  if (!m) return text;
  const verb = m[1];
  if (!/ed$/.test(verb) && !IRREGULAR_PAST.has(verb)) return text;
  return verb.charAt(0).toUpperCase() + verb.slice(1) + m[2];
}

/** Second sentences and openers that say nothing a founder can check. */
const FILLER_RES: RegExp[] = [
  /\b(?:this|which|that|it|these)\s+(?:demonstrates|shows|highlights|showcases|reflects|illustrates|proves|underscores|indicates|speaks to)\b/i,
  /\bshowcasing\b/i,
  /\bdemonstrating\s+(?:proficiency|capability|capabilities|expertise|ability|skill|skills|strength|competence|experience)\b/i,
  /\b(?:technical\s+)?proficiency\s+in\b/i,
  /\bcapability\s+in\s+(?:delivering|building)\b/i,
];

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function wordRe(term: string, flags: string): RegExp {
  // Unicode-aware word boundaries.
  return new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(term)}(?![\\p{L}\\p{N}])`, flags + "u");
}

const URL_RE = /\bhttps?:\/\/\S+|\bwww\.\S+/i;
const DOMAIN_RE = /\b[a-z0-9][a-z0-9-]*\.(com|io|ai|dev|app|co|org|net|edu|xyz|so|me|sh|gg|tv|us|uk|ly|site|page|blog|tech|vercel|substack)\b/i;
const EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.]+/;
const HANDLE_RE = /(^|[\s(])@[A-Za-z0-9_][A-Za-z0-9_.-]{1,}/;
const PHONE_RE = /\+?\d[\d\s().-]{8,}\d/;

export const HYPE_WORDS = [
  "exceptional", "rockstar", "rock star", "passionate", "ninja", "guru", "world-class", "world class", "superstar", "incredible",
  "amazing", "brilliant", "genius", "stellar", "outstanding", "top-tier", "visionary", "unicorn", "10x engineer", "wizard",
  "extraordinary", "phenomenal", "impressive", "remarkable", "talented", "gifted", "unparalleled", "best-in-class",
];

export function anonymityIssues(text: string, terms: IdentityTerms): LintIssue[] {
  const issues: LintIssue[] = [];
  if (URL_RE.test(text) || DOMAIN_RE.test(text)) issues.push({ kind: "url", term: (text.match(URL_RE) ?? text.match(DOMAIN_RE))![0] });
  if (EMAIL_RE.test(text)) issues.push({ kind: "contact", term: text.match(EMAIL_RE)![0] });
  if (HANDLE_RE.test(text)) issues.push({ kind: "contact", term: text.match(HANDLE_RE)![0].trim() });
  if (PHONE_RE.test(text)) issues.push({ kind: "contact", term: text.match(PHONE_RE)![0] });
  for (const p of terms.phrases) if (p && wordRe(p, "i").test(text)) issues.push({ kind: "identity", term: p });
  for (const t of terms.looseTokens) if (t && wordRe(t, "i").test(text)) issues.push({ kind: "identity", term: t });
  for (const t of terms.exactTokens) if (t && wordRe(t, "").test(text)) issues.push({ kind: "identity", term: t });
  // De-duplicate by term.
  const seen = new Set<string>();
  return issues.filter((x) => (seen.has(x.kind + x.term.toLowerCase()) ? false : (seen.add(x.kind + x.term.toLowerCase()), true)));
}

const NUM_RE =
  /(about|around|roughly|nearly|almost|over|more than|under|less than|fewer than|up to|~)?\s*(\$)?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)(\s*(?:k|m|b|thousand|million|billion)\b)?(\+)?(\s*%| percent\b)?/gi;

function sigDigits(n: number): number {
  if (n === 0) return 1;
  const s = String(Math.abs(n)).replace(".", "").replace(/^0+/, "").replace(/0+$/, "");
  return Math.max(1, s.length);
}

/**
 * Quantities a founder reads must be broad. Counts up to 20 are fine; above 20 they must be round (one
 * significant digit: "200", "3,000", "40"), two significant digits from 100 up ("450", "1,200", "450K"), or a hedged
 * two-digit figure ("about 45", "45+"). "235 commits"
 * fails and must read "200+ commits". Percentages are exempt except unhedged decimals ("93.8%").
 */
export function numberIssues(text: string): LintIssue[] {
  const issues: LintIssue[] = [];
  NUM_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = NUM_RE.exec(text))) {
    const [whole, hedgeWord, , digits, suffix, plus, pct] = m;
    if (!digits) continue;
    const raw = digits.replace(/,/g, "");
    const v = parseFloat(raw);
    if (!Number.isFinite(v)) continue;
    const hedged = Boolean(hedgeWord) || Boolean(plus);
    const isYear = !suffix && !pct && !digits.includes(",") && !digits.includes(".") && v >= 1990 && v <= 2035;
    if (isYear) continue;
    if (pct) {
      if (digits.includes(".") && !hedged) issues.push({ kind: "number", term: whole.trim() });
      continue;
    }
    if (!suffix && v <= 20) continue;
    const sd = sigDigits(v);
    if (sd === 1) continue;
    if (sd === 2 && (hedged || v >= 100)) continue; // "about 45", "450", "1,200", "450K" read as rounded
    issues.push({ kind: "number", term: whole.trim() });
  }
  return issues;
}

/** Signs of a broken sentence: doubled determiners, leftover placeholders, a word repeated twice in a row. */
export function readabilityIssues(text: string): LintIssue[] {
  const issues: LintIssue[] = [];
  const dd = text.match(/\b(the|a|an|their|its) (their|the|a|an|its)\b/i);
  if (dd) issues.push({ kind: "readability", term: dd[0] });
  const ph = text.match(/\b(the project project|their project|the candidate's project|the project's project)\b|\[[^\]]*\]|\{[^}]*\}|<[^>]*>|\bXXX+\b|\bTODO\b/i);
  if (ph) issues.push({ kind: "readability", term: ph[0] });
  const rep = text.match(/(?<![\p{L}\p{N}])([\p{L}]+)\s+\1(?![\p{L}\p{N}])/iu);
  if (rep) issues.push({ kind: "readability", term: rep[0] });
  return issues;
}

export function styleIssues(text: string): LintIssue[] {
  const issues: LintIssue[] = [];
  for (const re of FILLER_RES) {
    const m = text.match(re);
    if (m) {
      issues.push({ kind: "filler", term: m[0] });
      break;
    }
  }
  const subj = text.match(/^\s*(?:They|The candidate|This candidate|The student|This person|He|She)\s+(?=[a-z])/);
  if (subj) issues.push({ kind: "filler", term: subj[0].trim() });
  for (const w of HYPE_WORDS) if (wordRe(w, "i").test(text)) issues.push({ kind: "hype", term: w });
  if (/(^|[\s"'(])(I|I'm|I've|my|me)(?=[\s,.;:!?)"']|$)/.test(text)) issues.push({ kind: "first_person", term: "first person" });
  return issues;
}

/** Full founder-facing lint. Returns no issues when the line is safe to show before approval. */
export function lintFounderText(text: string, terms: IdentityTerms, opts: { numbers?: boolean; style?: boolean } = {}): LintIssue[] {
  const out = anonymityIssues(text, terms);
  if (opts.numbers !== false) out.push(...numberIssues(text));
  out.push(...readabilityIssues(text));
  const mk = text.match(/[([]?\s*E\d+(?:\s*(?:,|and|&)\s*E\d+)*\s*[)\]]?/);
  if (mk && EVIDENCE_MARKER_RE.test(text)) out.push({ kind: "marker", term: mk[0].trim() });
  if (opts.style !== false) out.push(...styleIssues(text));
  return out;
}

/** The exact words a regeneration must remove, for the fix prompt. */
export function offendingTerms(issues: LintIssue[]): string[] {
  return [...new Set(issues.map((i) => i.term))];
}

export function describeIssues(issues: LintIssue[]): string {
  return issues
    .map((i) =>
      i.kind === "identity"
        ? `names an identifying term ("${i.term}")`
        : i.kind === "url"
          ? `contains a link or domain ("${i.term}")`
          : i.kind === "contact"
            ? `contains contact details or a handle`
            : i.kind === "number"
              ? `uses an exact figure ("${i.term}"); use a broad one like "200+", "hundreds", "about 450K"`
              : i.kind === "readability"
                ? `reads as a broken sentence ("${i.term}"); rewrite it as a plain, complete sentence`
                : i.kind === "hype"
                  ? `uses a hype word ("${i.term}")`
                  : i.kind === "marker"
                    ? `contains an internal evidence marker ("${i.term}"); cite evidence only in the evidence list, never in the text`
                    : i.kind === "filler"
                      ? /^(They|The|This candidate|He|She)/.test(i.term) && !/\s(demonstrates|shows|highlights)/.test(i.term)
                        ? `starts with a subject ("${i.term}"); start with the verb, like "Built a GitHub app that reviewed pull requests"`
                        : `uses filler a founder cannot check ("${i.term}"); keep one sentence about what was done, with its own numbers and names`
                      : `is written in the first person`,
    )
    .join("; ");
}
