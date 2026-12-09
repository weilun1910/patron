/**
 * Who the student is, in the artifact's own words. A group project's "who did what" note names the student by
 * initials, first name or handle ("L.F. built the evaluation harness", "Lena: backend and deployment",
 * "@ohaddad - extraction pipeline"), and the extractor can only credit them if it knows that name is theirs.
 * Pure and deterministic: no model.
 */

export interface NameForms {
  /** The whole name, whitespace tidied ("Felix Wei Lun Lee"). "" when there is no name. */
  full: string;
  first: string;
  /** "" for a one-word name. */
  last: string;
  /** Other spellings of the whole name: first plus last for a longer name, "L. Fischbach", "Lena F.". */
  variants: string[];
  /** A name given in parentheses or quotes ("Robert (Bob) Smith" gives "Bob"). */
  nicknames: string[];
  /** Initials of first plus last ("L.F.", "L. F.", "LF"), then of every part for a longer name ("F.W.L.L."). */
  initials: string[];
  /** Handle guesses from the name ("lfischbach", "lena-fischbach"), lowercase, 5 or more characters. */
  handles: string[];
}

const SUFFIXES = new Set(["jr", "sr", "ii", "iii", "iv", "phd", "md"]);

/** Accents removed, case kept: "Zoë Ångström" -> "Zoe Angstrom". Same length for precomposed letters. */
export function foldAccents(s: string): string {
  return s.normalize("NFD").replace(/\p{M}+/gu, "").normalize("NFC");
}

const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))];
const initialOf = (part: string) => (part.match(/\p{L}/u)?.[0] ?? "").toLocaleUpperCase();

/** The forms a student's name takes in a credit line. Never throws; an empty name gives empty forms. */
export function nameForms(name: string): NameForms {
  const raw = String(name ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
  const nicknames: string[] = [];
  const outer = raw
    .replace(/[(\[“"]([^)\]”"]*)[)\]”"]/g, (_, n: string) => {
      const t = n.trim();
      if (/^\p{L}[\p{L}'’-]*$/u.test(t)) nicknames.push(t);
      return " ";
    })
    .replace(/,/g, " ");
  const parts = outer
    .split(/\s+/)
    .map((p) => p.replace(/^[^\p{L}]+/u, "").replace(/[^\p{L}.]+$/u, ""))
    .filter((p) => /\p{L}/u.test(p))
    .filter((p, i, all) => !(i > 0 && i === all.length - 1 && SUFFIXES.has(p.replace(/\./g, "").toLowerCase())));
  const empty: NameForms = { full: "", first: "", last: "", variants: [], nicknames: [], initials: [], handles: [] };
  if (!parts.length) return empty;

  const full = parts.join(" ");
  const first = parts[0];
  const last = parts.length > 1 ? parts[parts.length - 1] : "";
  const variants: string[] = [];
  const initials: string[] = [];
  if (last) {
    if (parts.length > 2) variants.push(`${first} ${last}`);
    variants.push(`${initialOf(first)}. ${last}`, `${first} ${initialOf(last)}.`);
    const fl = [initialOf(first), initialOf(last)];
    initials.push(fl.map((c) => `${c}.`).join(""), fl.map((c) => `${c}.`).join(" "), fl.join(""));
    if (parts.length > 2) {
      const all = parts.map(initialOf);
      initials.push(all.map((c) => `${c}.`).join(""), all.map((c) => `${c}.`).join(" "), all.join(""));
    }
    // Hyphenated parts give one initial per piece ("Jean-Luc Picard": "J.L.P.", and the French "J.-L.P.").
    if (parts.some((p) => p.includes("-"))) {
      const pieces = parts.flatMap((p) => p.split("-").filter(Boolean)).map(initialOf);
      initials.push(pieces.map((c) => `${c}.`).join(""), pieces.join(""));
      const french = parts.map((p) => p.split("-").filter(Boolean).map((s) => `${initialOf(s)}.`).join("-"));
      initials.push(french.join(""), french.join(" "));
    }
  }
  const handles: string[] = [];
  const ascii = (s: string) => foldAccents(s).toLowerCase().replace(/[^a-z0-9]/g, "");
  const f = ascii(first);
  const l = ascii(last);
  if (f && l) handles.push(`${f[0]}${l}`, `${f}${l}`, `${f}-${l}`, `${f}_${l}`, `${f}.${l}`);
  else if (f) handles.push(f);
  return {
    full,
    first,
    last,
    variants: uniq(variants),
    nicknames: uniq(nicknames),
    initials: uniq([...initials, ...initials.map(foldAccents)]),
    handles: uniq(handles).filter((h) => h.length >= 5),
  };
}

/* ---------------- finding the lines ---------------- */

/** Two- to four-letter capitals that are words, acronyms or units: as bare initials they never count, only dotted. */
const COMMON_CAPS = new Set(
  `AI ML IT PR UI UX OS IO QA HR PM AM CV DB ID OK US UK EU IS IN ON TO NO SO DO GO BE ME MY WE AN AS AT BY IF OF OR UP
  AR VR XR RL NN TV PC MA MS MB KB GB TB HZ KG KM CM MM MG LB OZ ER GP PT CT NY LA SF DC TX CA FL PA NJ VC CS EE CE BA BS
  MD JD PS PO RF AC IP CR EV GE IC IV TA TF SA SE SW NE NW BI CI CD GA HQ RN LP OP DM PDF API SDK GPU CPU RAM SQL
  CSS JS TS LLM RAG NLP OCR ETL KPI ROI CEO CTO CFO COO VP CLI GUI URL USB LED PCB ADC DAC MCU BLE RSS TTS STT FAQ ASAP`
    .split(/\s+/)
    .filter(Boolean),
);

/** Verbs that say what someone did, in a credit line. Bare initials need one of these right after them. */
const CREDIT_VERBS = new Set(
  `built wrote designed implemented led ran made did created developed maintained owned owns managed analyzed analysed
  performed conducted trained collected prepared drafted edited supervised coded programmed deployed tested handled
  contributed conceived proposed organized organised curated annotated labeled labelled measured benchmarked evaluated
  shipped launched founded started set took worked prototyped architected engineered integrated migrated refactored
  fixed debugged reviewed taught mentored interviewed researched modeled modelled simulated fabricated machined soldered
  assembled wired sketched illustrated animated filmed recorded produced directed composed translated authored ported
  handles leads builds writes runs designs implements maintains manages develops creates trains works does makes owns
  co-wrote co-led co-founded cofounded co-designed co-authored co-built`
    .split(/\s+/)
    .filter(Boolean),
);

const CONNECTORS = new Set(
  "and or of the a an in at for to with on by from de van von der den da di du la le del al bin y e".split(" "),
);

const CREDIT_SECTION = /\b(?:contribut\w*|credits?|team|authors?(?:hip)?|acknowledg\w*|who did what|people|members?|maintainers?|roles?)\b/i;
const CONTACT = /\[(?:email|phone|address) removed\]|[\w.+-]+@[\w-]+\.[\w.]+|mailto:/i;
const BYLINE = /^(?:(?:written|posted|authored|published|words|photos?|story|reporting)\s+)?by\s/i;
const FOOTER = /©|\(c\)\s*\d{4}|\bcopyright\b|all rights reserved/i;
const AFFILIATION = /\b(?:University|College|Department|Dept\.?|Institute|School of|Laboratory|Faculty)\b/;
const LIST_MARK = /^\s*(?:[-*•+]\s+|\d{1,3}[.)]\s+|>\s*|\[[ xX]\]\s+)+/;

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A name written with any run of spaces between its parts. */
const spaced = (s: string) => esc(s).replace(/\\?\s+/g, "\\s+");
const L = "\\p{L}\\p{N}";

const MAX_LINE = 300;
const MAX_LINES = 4;

export interface CreditLine {
  /** The excerpt, verbatim from the artifact except that wrapped lines are joined with a space. */
  text: string;
  /** Index of the line it starts on. */
  line: number;
  /** The student's name as this line writes it ("L.F.", "Lena", "@ohaddad"). */
  forms: string[];
  /** An explicit credit: the name leads the line ("Lena: ...", "L.F. built ..."), or the line sits in a credits section. */
  strong: boolean;
}

/** What a line says once list marks, links, emphasis, table pipes and accents are out of the way. */
function matchView(line: string): string {
  let v = line.replace(LIST_MARK, "");
  v = v.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\*\*|__|[*`]/g, "");
  if (/^\s*\|/.test(v)) v = v.replace(/^\s*\|\s*/, "").replace(/\s*\|\s*$/, "").replace(/\s*\|\s*/g, ": ");
  return foldAccents(v).trim();
}

/** The word right after a name, as written. */
function nextWord(s: string): string {
  return s.match(/^\s*([\p{L}][\p{L}'’-]*)/u)?.[1] ?? "";
}
const isCreditVerb = (w: string) => CREDIT_VERBS.has(w.toLowerCase());
/** A lowercase past-tense word ("refactored", "interned"): a verb after a name, never a second name like "Alfred". */
const looksPast = (w: string) => /^\p{Ll}{3,}ed$/u.test(w);

/** Something a credit line puts after the name that leads it: ":", a dash, "(role)", a verb, or "and <Name>". */
function leadsCredit(rest: string, looseVerbs: boolean): boolean {
  if (/^\s*:/.test(rest) || /^\s+[-–—]\s/.test(rest) || /^\s*[–—]/.test(rest) || /^\s*\((?!\s*\d)/.test(rest)) return true;
  if (/^\s*(?:and|&)\s+[\p{Lu}@]/u.test(rest)) return true;
  const w = nextWord(rest);
  return isCreditVerb(w) || (looseVerbs && looksPast(w));
}

interface Matchers {
  full: RegExp;
  dotted: RegExp | null;
  bare: RegExp | null;
  leadName: RegExp | null;
  atHandle: RegExp | null;
  leadHandle: RegExp | null;
}

function buildMatchers(f: NameForms, handles: string[]): Matchers {
  const fullForms = uniq([f.full, ...f.variants].map((s) => foldAccents(s).toLowerCase()));
  const full = new RegExp(`(?<![${L}])(?:${fullForms.map(spaced).join("|")})(?![${L}])`, "iu");
  // Dotted initials stand alone: not part of a longer run ("A.L.F.") and not followed by another initial.
  const dottedForms = uniq(f.initials.filter((x) => x.includes(".")).map((x) => x.replace(/\s/g, "")));
  const dotted = dottedForms.length
    ? new RegExp(
        `(?<![${L}.])(?:${dottedForms
          .map((x) => x.replace(/\.$/, "").split(".").map(esc).join("\\.\\s?"))
          .join("|")})(?:\\.(?!\\s?\\p{Lu}\\.)|(?![${L}.]))`,
        "u",
      )
    : null;
  const bareForms = uniq(f.initials.filter((x) => !x.includes(".") && !x.includes(" ") && x.length >= 2 && !COMMON_CAPS.has(x)));
  const bare = bareForms.length ? new RegExp(`(?<![${L}.\\-/_@#$&])(?:${bareForms.map(esc).join("|")})(?![${L}.\\-/_])`, "u") : null;
  const names = uniq([f.first, f.last, ...f.nicknames].map(foldAccents)).filter((n) => n.length >= 2);
  const leadName = names.length ? new RegExp(`^(?:${names.map(esc).join("|")})(?![${L}'’\\-])`, "u") : null;
  const given = uniq(handles.map((h) => h.trim().replace(/^@/, "").toLowerCase()).filter((h) => /^[a-z0-9][a-z0-9_.-]{1,38}$/.test(h)));
  const derived = f.handles.filter((h) => !given.includes(h));
  const allHandles = [...given, ...derived];
  const atHandle = allHandles.length ? new RegExp(`(?<![${L}_.@-])@(?:${allHandles.map(esc).join("|")})\\d{0,4}(?![${L}_-])`, "iu") : null;
  // A handle the student linked can lead a line without "@"; a guessed one cannot ("clean:" is a Makefile target).
  const leadHandle = given.length ? new RegExp(`^(?:${given.map(esc).join("|")})(?![${L}_-])`, "iu") : null;
  return { full, dotted, bare, leadName, atHandle, leadHandle };
}

interface LineHit {
  forms: string[];
  /** The name leads the line and a credit follows it. */
  lead: boolean;
}

/** Does this line name the student, and how. `creditContext`: the line sits in a credits section or says "contributions". */
function hitIn(view: string, m: Matchers, creditContext: boolean): LineHit | null {
  const forms: string[] = [];
  let lead = false;
  const full = view.match(m.full);
  if (full) forms.push(full[0]);
  const dotted = m.dotted ? view.match(m.dotted) : null;
  if (dotted) {
    forms.push(dotted[0]);
    if (dotted.index === 0 && leadsCredit(view.slice(dotted[0].length), true)) lead = true;
  }
  if (m.bare) {
    const re = new RegExp(m.bare.source, "gu");
    for (const b of view.matchAll(re)) {
      const after = view.slice((b.index ?? 0) + b[0].length);
      const verbAfter = isCreditVerb(nextWord(after));
      const leadsHere = b.index === 0 && leadsCredit(after, false);
      if (verbAfter || (leadsHere && creditContext)) {
        forms.push(b[0]);
        if (leadsHere) lead = true;
        break;
      }
    }
  }
  const at = m.atHandle ? view.match(m.atHandle) : null;
  if (at) {
    forms.push(at[0]);
    if (at.index === 0 && leadsCredit(view.slice(at[0].length), true)) lead = true;
  }
  for (const re of [m.leadName, m.leadHandle]) {
    const x = re ? view.match(re) : null;
    if (x && leadsCredit(view.slice(x[0].length), true)) {
      forms.push(x[0]);
      lead = true;
    }
  }
  if (!forms.length) return null;
  if (full && !lead && full.index === 0 && leadsCredit(view.slice(full[0].length), true)) lead = true;
  return { forms: uniq(forms), lead };
}

/**
 * A line that only introduces the student credits nothing: a byline, an author list, a footer, contact or
 * affiliation details, a report header ("Tobias Wren, Grasp Lab internal report, 18 September 2026").
 */
function creditsSomething(view: string, hit: LineHit, m: Matchers, strong: boolean): boolean {
  if (CONTACT.test(view) || FOOTER.test(view) || /^authors?\s*:/i.test(view)) return false;
  let rest = view;
  for (const re of [m.full, m.dotted, m.bare, m.atHandle]) if (re) rest = rest.replace(new RegExp(re.source, `${re.flags}g`), " ");
  for (const form of hit.forms) rest = rest.split(form).join(" ");
  const words = rest.split(/\s+/).map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")).filter((w) => /[\p{L}\p{N}]/u.test(w));
  const lower = words.filter((w) => /^\p{Ll}/u.test(w) && !CONNECTORS.has(w.toLowerCase()));
  const verb = words.some((w) => isCreditVerb(w) || looksPast(w)) || /\b(?:thanks|thank you|credit|kudos)\b.*\bfor\b/i.test(view);
  // "By Lena Fischbach | 5 min read" is a byline; "Written by Daniel, with a co-founder who ran 4 of the interviews" credits.
  if (BYLINE.test(view) && !words.some(isCreditVerb)) return false;
  if (AFFILIATION.test(view) && !verb) return false;
  // A line that only mentions the student must also say what they did.
  return strong ? words.length >= 2 && lower.length >= 1 : words.length >= 5 && lower.length >= 2 && verb;
}

/** Splits a paragraph into sentences without breaking at initials ("L.F. designed") or common abbreviations. */
function sentences(p: string): string[] {
  const out: string[] = [];
  let start = 0;
  for (const mm of p.matchAll(/[.!?]["')\]]?\s+(?=["'(\[]?[\p{Lu}@])/gu)) {
    const at = mm.index ?? 0;
    const token = (p.slice(start, at + 1).match(/(\S+)$/)?.[1] ?? "").replace(/[.!?]$/, "");
    if (/^(?:\p{Lu}|(?:\p{Lu}\.)+\p{Lu}|Dr|Mr|Mrs|Ms|Prof|St|Jr|Sr|vs|etc|e\.g|i\.e|al|Fig|No|Eq|Sec|cf)$/u.test(token)) continue;
    out.push(p.slice(start, at + mm[0].length).trim());
    start = at + mm[0].length;
  }
  out.push(p.slice(start).trim());
  return out.filter(Boolean);
}

function cut(s: string, n: number): string {
  if (s.length <= n) return s;
  const sp = s.lastIndexOf(" ", n - 3);
  return `${s.slice(0, sp > n * 0.6 ? sp : n - 3).replace(/[\s,;:(-]+$/, "")}...`;
}

const isHeadingLine = (raw: string, prevBlank: boolean, nextBlank: boolean) => {
  const t = raw.trim();
  if (/^#{1,6}\s/.test(t)) return true;
  if (/^\*\*[^*]{1,60}\*\*:?$/.test(t)) return true;
  // A short line on its own ("Author contributions", "4 Results"), as PDFs and plain-text papers write headings.
  const words = t.replace(/^\d+(?:\.\d+)*\.?\s+(?=\p{Lu})/u, "").split(/\s+/);
  return prevBlank && nextBlank && words.length <= 5 && /^(?:\d+(?:\.\d+)*\.?\s+)?\p{Lu}/u.test(t) && !/[.!?,;:)]$/.test(t) && !LIST_MARK.test(raw);
};
const isBlockStart = (raw: string) => !raw.trim() || LIST_MARK.test(raw) || /^\s*(?:#|\||```)/.test(raw);
/** A line that starts its own entry ("TV: questions and gold spans", "@nina-v - frontend"), not a wrapped one. */
const isEntry = (raw: string) => /^\s*[\p{L}@][\p{L}\p{N}@._'’ -]{0,30}?(?::\s|\s[-–—]\s)/u.test(raw);
/** Hard-wrapped text (PDFs) breaks lines at 60 to 100 characters; a shorter line without a full stop ends an entry. */
const WRAP_WIDTH = 50;

/**
 * The lines of an artifact that say what the student did, by name (at most four, about 300 characters each, in
 * document order). `handles` are GitHub handles the student linked; handles guessed from the name count only with "@".
 */
export function findCredits(text: string, name: string, handles: string[] = []): CreditLine[] {
  const f = nameForms(name);
  if (!f.full || !text) return [];
  const m = buildMatchers(f, handles);
  const lines = String(text).split("\n");
  const found: (CreditLine & { until: number })[] = [];
  let inCredits = false;
  let inFence = false;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (/^\s*```/.test(raw)) {
      inFence = !inFence;
      continue;
    }
    if (inFence || !raw.trim()) continue;
    const prevBlank = i === 0 || !lines[i - 1].trim();
    const nextBlank = i === lines.length - 1 || !lines[i + 1].trim();
    if (isHeadingLine(raw, prevBlank, nextBlank)) {
      inCredits = CREDIT_SECTION.test(raw);
      continue;
    }
    if (found.some((c) => i <= c.until)) continue;
    const view = matchView(raw);
    const creditContext = inCredits || /contribut|credits?\b/i.test(view);
    const hit = hitIn(view, m, creditContext);
    if (!hit) continue;
    const strong = hit.lead || inCredits || /^\s*\|/.test(raw);
    if (!creditsSomething(view, hit, m, strong)) continue;

    // Join hard-wrapped lines (PDF text) until the sentence ends or a new block starts.
    let para = raw.replace(LIST_MARK, "").trim();
    let until = i;
    while (
      until + 1 < lines.length &&
      para.length < MAX_LINE &&
      lines[until].trim().length >= WRAP_WIDTH &&
      !/[.!?:]["')\]]?$/.test(para) &&
      !isBlockStart(lines[until + 1]) &&
      !isEntry(lines[until + 1])
    ) {
      until++;
      para = `${para} ${lines[until].trim()}`;
    }
    // Start at the first sentence that names the student; add the sentences after it while they fit.
    const sents = sentences(para);
    let from = 0;
    if (!hit.lead) {
      const k = sents.findIndex((s) => hitIn(matchView(s), m, creditContext));
      if (k > 0) from = k;
    }
    let excerpt = sents[from] ?? para;
    for (let k = from + 1; k < sents.length && excerpt.length + 1 + sents[k].length <= MAX_LINE; k++) excerpt = `${excerpt} ${sents[k]}`;
    found.push({ text: cut(excerpt, MAX_LINE), line: i, forms: hit.forms, strong, until });
  }
  const chosen = [...found].sort((a, b) => Number(b.strong) - Number(a.strong) || a.line - b.line).slice(0, MAX_LINES);
  return chosen.sort((a, b) => a.line - b.line).map(({ text: t, line, forms, strong }) => ({ text: t, line, forms, strong }));
}

/** The lines of an artifact that say what the student did by name. Deterministic, no model. */
export function creditLines(text: string, name: string, handles: string[] = []): string[] {
  return findCredits(text, name, handles).map((c) => c.text);
}

/**
 * The two header lines (and the quoted lines under them) that tell the extractor who the student is, or [] when the
 * artifact never names them. [] keeps the prompt byte-for-byte what it was before names were sent.
 */
export function studentHeader(text: string, name: string | undefined, handles: string[] = []): string[] {
  if (!name?.trim()) return [];
  const credits = findCredits(text, name, handles);
  if (!credits.length) return [];
  const f = nameForms(name);
  const full = foldAccents(f.full).toLowerCase();
  const aliases = uniq([f.first, f.initials[0] ?? "", ...credits.flatMap((c) => c.forms)]).filter((a) => foldAccents(a).toLowerCase() !== full);
  const seen = new Set<string>();
  const shown = aliases.filter((a) => {
    const k = a.replace(/\s/g, "").toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return [
    `student: ${f.full}${shown.length ? ` (may appear as ${shown.map((a) => `"${a}"`).join(", ")})` : ""}`,
    `lines in this artifact that name the student:`,
    ...credits.map((c) => `"${c.text}"`),
  ];
}
