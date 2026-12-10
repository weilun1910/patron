/**
 * Consolidation: one smart-model call over all of a student's grounded evidence merges the same work seen in
 * several artifacts, groups evidence that states the same accomplishment (shared claimKey), canonicalizes
 * skills and picks interests. Everything after that call is deterministic code (buildGraph): eligibility,
 * signal gates, edge strength, node caps.
 */
import crypto from "node:crypto";
import { z } from "zod";
import type { Ai, ScarceMode } from "../ai/gemini";
import type { EvidenceKind, NodeType, SignalKey, Trust } from "../core/types";
import { WorkType } from "./extract";
import { canonicalSkill, isVagueSkill, slug } from "./skills";
import { dropSubject } from "../core/anon";
import { isBanned, privateTermsRule } from "../ingest/types";

/* ---------------- input / output types ---------------- */

export interface EvidenceIn {
  id: string;
  artifactId: string;
  claim: string;
  quote: string;
  kind: EvidenceKind;
  trust: Trust;
  status: "done" | "planned" | "unclear";
  actor: "student" | "team" | "unclear";
  skills: string[];
  signals: SignalKey[];
  domains: string[];
  workLabel: string;
  workType: z.infer<typeof WorkType>;
}

export interface ArtifactIn {
  id: string;
  title: string;
  kind: string;
  trust: Trust;
  url: string | null;
  meta: Record<string, unknown>;
  /** The label the student gave the source this artifact came from (often the name they use for the work). */
  sourceLabel?: string | null;
}

export interface WorkHint {
  label: string;
  type: z.infer<typeof WorkType>;
  summary: string;
  org: string | null;
  role: string | null;
  timeframe: string | null;
  teamSize: number | null;
}

export const ConsolidateOutput = z.object({
  works: z
    .array(
      z.object({
        label: z.string(),
        type: WorkType,
        summary: z.string().describe("one or two plain sentences: what it is and the student's own part"),
        org: z.string().nullable(),
        role: z.string().nullable(),
        timeframe: z.string().nullable(),
        evidenceIds: z.array(z.string()),
      }),
    )
    .max(10),
  claimGroups: z.array(z.object({ evidenceIds: z.array(z.string()) })),
  skills: z.array(z.object({ name: z.string(), evidenceIds: z.array(z.string()) })).max(22),
  interests: z.array(z.object({ label: z.string(), evidenceIds: z.array(z.string()) })).max(5),
  drop: z.array(z.object({ id: z.string(), reason: z.string() })),
});
export type ConsolidateOutput = z.infer<typeof ConsolidateOutput>;

export const CONSOLIDATE_SYSTEM = `You organize a university student's work evidence into a small, honest profile graph for startup founders.

You get every evidence item Patron extracted from the student's artifacts (repos, pages, documents, self-descriptions). Each has a short id. Return:

works: the distinct pieces of work, 4 to 8 for a strong student (fewer is fine). The same project or job seen in several artifacts (a README, a portfolio case study, a resume line, a self-description) is ONE work: merge them and list all their evidence ids. Artifacts often name the same work differently (a resume says "Adaptive NPCs, 1st place", the project page says "Adaptive AI enemies for all games"; "Lead on TRAP" and "TRAP"; "Product Lead, Lenovo" and "Lenovo product project"): they are one work. But a job that holds several distinct projects is several works: a billing SDK and an invoice-checking service built in the same internship are two works, and so are a support chatbot and a pricing study for the same client. Label each with its project and the organisation ("Billing SDK for Acme"), put the role in role, and give items about the job in general (title, dates, team) to the project they support most. Never join two projects in one label with "and". The source label is the name the student gave the link, so items from a source named after a project belong to that project. Label with the name the student uses. A label must name the thing and where it happened so a founder understands it cold: "AI strategy keynote for policymakers", "Guest lecture, Yale first-year engineering", never a bare "Keynote", "Lecture", "Studio" or "Consulting". For a project, use the project's name ("ThinkPad input features for Lenovo"), never a role title, and put the role in role; "Role, Organization" labels are only for experience (a job). type: project, experience, writing or course. summary: one or two plain sentences with no subject: the first says what the work is, the second starts with a past-tense verb for what this person did ("Parses syllabus PDFs into calendar events. Built the core parser and the calendar sync."). Never write "the student", "the candidate", "the author", "he", "she", "they" or the person's name. Every evidence id that you do not drop goes into exactly one work.

claimGroups: groups of 2 or more evidence ids that state the SAME accomplishment in different artifacts (for example a README feature, the case study paragraph and the resume bullet about the same launch). Only true duplicates; related but different accomplishments stay separate.

skills: 8 to 16 canonical skills, merged hard ("TS" and "TypeScript" are one; "React.js" is "React"; "LLM apps" and "Large language models" are one). Each lists the evidence ids that show it used. Only concrete skills with evidence; never vague ones (problem solving, communication, software development). Prefer skills shown by several items or by done work.

interests: 2 to 4 subject areas the work keeps returning to (e.g. "AI tools", "fintech", "developer tools", "consumer hardware"), each with its evidence ids. Topics, not personality traits.

drop: evidence that should not count: generic statements, items that describe someone else's work, near-empty items. Give a short reason.

Use only ids you were given. Do not invent facts.`;

/** The prompt before work summaries lost their subject. Its cached answers are still good: dropSubject() fixes the
 * summaries at save and at read, so a prompt tweak doesn't force every student's next rebuild to re-ask. */
const CONSOLIDATE_SYSTEM_V1 = `You organize a university student's work evidence into a small, honest profile graph for startup founders.

You get every evidence item Patron extracted from the student's artifacts (repos, pages, documents, self-descriptions). Each has a short id. Return:

works: the distinct pieces of work, 4 to 8 for a strong student (fewer is fine). The same project or job seen in several artifacts (a README, a portfolio case study, a resume line, a self-description) is ONE work: merge them and list all their evidence ids. Artifacts often name the same work differently (a resume says "Adaptive NPCs, 1st place", the project page says "Adaptive AI enemies for all games"; "Lead on TRAP" and "TRAP"; "Product Lead, Lenovo" and "Lenovo product project"): they are one work. The source label is the name the student gave the link, so items from a source named after a project belong to that project. Label with the name the student uses. A label must name the thing and where it happened so a founder understands it cold: "AI strategy keynote for policymakers", "Guest lecture, Yale first-year engineering", never a bare "Keynote", "Lecture", "Studio" or "Consulting". For a project, use the project's name ("ThinkPad input features for Lenovo"), never a role title, and put the role in role; "Role, Organization" labels are only for experience (a job). type: project, experience, writing or course. summary: one or two plain sentences on what it is and what the student personally did. Every evidence id that you do not drop goes into exactly one work.

claimGroups: groups of 2 or more evidence ids that state the SAME accomplishment in different artifacts (for example a README feature, the case study paragraph and the resume bullet about the same launch). Only true duplicates; related but different accomplishments stay separate.

skills: 8 to 16 canonical skills, merged hard ("TS" and "TypeScript" are one; "React.js" is "React"; "LLM apps" and "Large language models" are one). Each lists the evidence ids that show it used. Only concrete skills with evidence; never vague ones (problem solving, communication, software development). Prefer skills shown by several items or by done work.

interests: 2 to 4 subject areas the work keeps returning to (e.g. "AI tools", "fintech", "developer tools", "consumer hardware"), each with its evidence ids. Topics, not personality traits.

drop: evidence that should not count: generic statements, items that describe someone else's work, near-empty items. Give a short reason.

Use only ids you were given. Do not invent facts.`;

/* ---------------- deterministic work merge ---------------- */

const LABEL_FILLER = new Set(
  `a an the of on in at for and with to by from lead leader led co founder cofounder co-founder participant member intern internship
  product project projects engineer engineering engineers manager management director head senior junior staff associate analyst
  designer developer researcher assistant volunteer contributor team role work case study page site app ai`
    .split(/\s+/)
    .filter(Boolean),
);
const GENERIC_SOURCE_NAMES = new Set(["portfolio", "resume", "cv", "about", "website", "github", "linkedin", "projects", "home", "blog"]);

function nameWords(label: string): Set<string> {
  return new Set(
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .split(" ")
      .filter((w) => w.length >= 2 && !LABEL_FILLER.has(w)),
  );
}

export function mergeSplitWorks(
  works: Map<string, { key: string; label: string; ids: string[] } & Record<string, unknown>>,
  evidenceWork: Map<string, string>,
  byId: Map<string, EvidenceIn>,
  artifacts: Map<string, ArtifactIn>,
): void {
  const move = (from: string, to: string) => {
    const f = works.get(from)!;
    const t = works.get(to)!;
    for (const id of f.ids) evidenceWork.set(id, to);
    t.ids.push(...f.ids);
    if (!t.summary && f.summary) t.summary = f.summary;
    works.delete(from);
  };
  // Source label naming a work.
  for (const w of [...works.values()]) {
    if (!works.has(w.key) || !w.ids.length) continue;
    const labels = [...new Set(w.ids.map((id) => artifacts.get(byId.get(id)?.artifactId ?? "")?.sourceLabel ?? "").filter(Boolean))];
    if (labels.length !== 1) continue;
    const src = slug(labels[0]);
    const named = [...works.values()].filter((o) => {
      if (o.key === w.key) return false;
      const s = slug(o.label);
      return s.length >= 5 && !GENERIC_SOURCE_NAMES.has(s) && (src === s || src.startsWith(`${s}-`) || src.includes(`-${s}-`) || src.endsWith(`-${s}`));
    });
    if (named.length === 1) move(w.key, named[0].key);
  }
  // Name words contained in another label.
  let changed = true;
  while (changed) {
    changed = false;
    const list = [...works.values()].sort((a, b) => b.ids.length - a.ids.length);
    outer: for (const small of [...list].reverse()) {
      const ws = nameWords(small.label);
      if (!ws.size || ![...ws].some((x) => x.length >= 4)) continue;
      // A generic label ("Consulting", "Studio") names an activity, not a thing: it merges by name only into a work
      // whose label also names its organisation ("Studio" at World Studios joins "Executive Studio Director at World
      // Studios Yale"; "Consulting" at a tech consultancy stays apart from "... Yale Undergraduate Consulting Group").
      const generic = isGenericLabel(small.label);
      const orgWords = nameWords(typeof small.org === "string" ? small.org : "");
      if (generic && !orgWords.size) continue;
      for (const big of list) {
        if (big.key === small.key) continue;
        const wb = nameWords(big.label);
        if (generic && ![...orgWords].every((x) => wb.has(x))) continue;
        // Two jobs whose names nest ("Co-founder at World Studios", "Executive Studio Director at World Studios Yale")
        // are one role at one organisation, whichever has more items.
        const bothJobs = small.type === "experience" && big.type === "experience";
        if ([...ws].every((x) => wb.has(x)) && (big.ids.length >= small.ids.length || wb.size === ws.size || bothJobs)) {
          move(small.key, big.key);
          changed = true;
          break outer;
        }
      }
    }
  }
}

/* ---------------- label rule ---------------- */

const ROLE_WORDS =
  /^(?:co-?founder|founder|product lead|lead|leader|head|director|engagement director|manager|product manager|intern|engineer|software engineer|designer|developer|researcher|analyst|associate|consultant|participant|member|volunteer|president|vice president|vp|chair|captain|organizer|teaching assistant|ta)\b/i;

/** Words that name a kind of activity, not a particular thing. A label made only of these says nothing cold. */
const GENERIC_LABEL_WORDS = new Set(
  `consulting consultancy lecture lectures talk talks keynote workshop workshops studio curriculum research internship intern project
  projects work design engineering teaching tutoring mentoring course coursework class hackathon competition club volunteer volunteering
  freelance freelancing startup app website site portfolio thesis paper essay film video campaign analysis case study product writing
  blog newsletter podcast demo prototype leadership operations marketing guest side personal group team final senior capstone`
    .split(/\s+/)
    .filter(Boolean),
);
const DANGLING = /^(a|an|the|of|for|to|in|on|at|by|with|and|or|from|into|as|that|which|its|their|his|her)$/i;

function trimDangling(words: string[]): string[] {
  const out = [...words];
  while (out.length && DANGLING.test(out[out.length - 1].replace(/[,.;:]$/, ""))) out.pop();
  if (out.length) out[out.length - 1] = out[out.length - 1].replace(/[,.;:]$/, "");
  return out;
}

/** True when the label is only generic activity words ("Keynote", "Guest lecture", "Consulting"). */
export function isGenericLabel(label: string): boolean {
  const words = label.toLowerCase().replace(/[^a-z\s-]/g, " ").split(/\s+/).filter(Boolean);
  return words.length > 0 && words.length <= 2 && words.every((w) => GENERIC_LABEL_WORDS.has(w));
}

/** Roles that say someone took part, not what they made: the event or work is the better label. */
const PARTICIPATION = /^(participant|attendee|competitor|contestant|finalist|entrant|member)$/i;
const PREPS = /^(at|in|for|with|on|from|to|by|during|using|via|that|which|while)$/i;
const IRREGULAR_PAST = /^(built|led|wrote|ran|made|taught|won|drew|gave|took|set|shot|cut|grew|sold|found|began|did|held|kept|spoke)$/i;
const cap1 = (t: string) => (t ? t[0].toUpperCase() + t.slice(1) : t);
/** Models often write these in lower case ("ai infrastructure"). Whole words only. */
const ACRONYMS: Record<string, string> = { ai: "AI", ml: "ML", ui: "UI", ux: "UX", api: "API", apis: "APIs", sdk: "SDK", llm: "LLM", llms: "LLMs", nlp: "NLP", saas: "SaaS", iot: "IoT", b2b: "B2B", b2c: "B2C" };
const fixAcronyms = (t: string) => t.replace(/\b[A-Za-z][A-Za-z0-9]{1,3}\b/g, (w) => (w === w.toLowerCase() || w === cap1(w.toLowerCase()) ? ACRONYMS[w.toLowerCase()] ?? w : w));

/** A phrase from `words`, at most `max` words, cut at a preposition near the end when too long, no dangling tail. */
function clipPhrase(words: string[], max = 10): string[] {
  let ws = words;
  if (ws.length > max) {
    ws = ws.slice(0, max);
    for (let k = ws.length - 1; k >= 3; k--) if (PREPS.test(ws[k])) { ws = ws.slice(0, k); break; }
  }
  return trimDangling(ws);
}

/**
 * Deterministic label clean-up after consolidation (it changes labels, never work keys, so node ids are stable):
 *  - a role title used as a project ("Product Lead, Lenovo") becomes an experience with the role kept in role;
 *    a participation role ("Participant in CapCut Designathon") gives way to the event's name;
 *  - a label made only of generic activity words ("Keynote", "Consulting") gets context added: the phrase that
 *    starts with that word in the summary ("Keynote on AI strategy for policymakers and tech leaders"), else what
 *    the summary says was made plus the organisation ("Automation MVP for a tech consultancy"), else the
 *    organisation ("Lecture at Yale"). Such labels are flagged weak: they rank after works with real names.
 *  - a real name ("Syllabot", "Wrench") is never touched, nor a generic word that is the title of a source (`names`);
 *  - a rewritten label never ends on a dangling word; if no clean phrase exists the label stays as it was.
 */
export function fixWorkLabel<W extends { label: string; type: z.infer<typeof WorkType>; summary: string; org: string | null; role: string | null }>(
  w: W,
  names: string[] = [],
): Pick<W, "label" | "type" | "role"> & { weak: boolean } {
  let { type, role } = w;
  const label = w.label;
  const roleAt = label.match(/^(.+?)(?:,\s*| at | in | on | for )(.+)$/i);
  if (roleAt && ROLE_WORDS.test(roleAt[1].trim())) {
    if (type === "project") type = "experience";
    role = role ?? roleAt[1].trim();
    // Taking part is not owning the work: the entry ranks with the weak labels, after work the student did.
    if (PARTICIPATION.test(roleAt[1].trim()) && !isGenericLabel(roleAt[2])) return { label: roleAt[2].trim(), type, role, weak: true };
  }
  const base = label.trim();
  if (!isGenericLabel(base) || names.some((n) => n.trim() === base)) return { label, type, role, weak: false };

  const clause = (w.summary.replace(/\s+/g, " ").split(/[.;:!?]|,\s/)[0] ?? "").trim();
  const words = clause.split(" ").filter(Boolean);
  // 1. The summary's own phrase, starting at the generic word (as a noun: "keynote", "keynotes", not "lectured").
  const head = base.toLowerCase().split(/\s+/).pop()!.replace(/s$/, "");
  const at = words.findIndex((x) => x.toLowerCase().replace(/[^a-z-]/g, "").replace(/s$/, "") === head);
  if (at >= 0) {
    const phrase = clipPhrase(words.slice(at));
    if (phrase.length >= 3) return { label: cap1(phrase.join(" ")), type, role, weak: true };
  }
  const orgPart = (() => {
    if (!w.org || base.toLowerCase().includes(w.org.toLowerCase())) return null;
    const org = w.org.trim();
    return /^(a|an|the)\s/i.test(org) ? `for ${org[0].toLowerCase()}${org.slice(1)}` : `at ${org}`;
  })();
  // 2. What the summary says was made: "Built an automation MVP in Python ..." -> "Automation MVP".
  if (words.length >= 2 && (/^[a-z]+ed$/i.test(words[0]) || IRREGULAR_PAST.test(words[0]))) {
    let k = 1;
    if (/^(a|an|the|its|their)$/i.test(words[k] ?? "")) k++;
    const np: string[] = [];
    for (; k < words.length && np.length < 6; k++) {
      if (PREPS.test(words[k]) || /^(and|or)$/i.test(words[k])) break;
      np.push(words[k]);
    }
    const phrase = trimDangling(np);
    if (phrase.length >= 2 && orgPart) return { label: `${cap1(phrase.join(" "))} ${orgPart}`, type, role, weak: true };
  }
  // 3. The organisation.
  if (orgPart) return { label: `${base} ${orgPart}`, type, role, weak: true };
  // 4. Nothing clean to add: keep it.
  return { label, type, role, weak: true };
}

/** Words that mark a source label as a kind of document, not the name of a work. */
const DOC_WORDS = new Set(
  `report memo write-up writeup handbook post-mortem postmortem notes demo resume cv portfolio case study site page live description typed
  slides deck profile linkedin github devpost substack medium pdf transcript about me home`
    .split(/\s+/)
    .filter(Boolean),
);

/** The name part of a student's source label when it is a short, capitalised name ("Adaptive NPCs (Gemini 4 NYC
 * Hackathon, 1st place)" -> "Adaptive NPCs"); null for slugs, URLs, document labels and anything with a colon. */
export function sourceName(sourceLabel: string | null | undefined): string | null {
  if (!sourceLabel) return null;
  const name = sourceLabel.replace(/\s*\([^)]*\)\s*/g, " ").trim();
  if (!name || /[:/,.]/.test(name) || !/^[A-Z]/.test(name)) return null;
  const words = name.split(/\s+/);
  if (words.length > 4) return null;
  if (words.some((x) => DOC_WORDS.has(x.toLowerCase()) || GENERIC_LABEL_WORDS.has(x.toLowerCase()))) return null;
  return name;
}

/**
 * The student's own name for a work wins over the consolidator's description: when most of a work's items come from
 * a source the student named after it ("Adaptive NPCs (Gemini 4 NYC Hackathon, 1st place)"), the work takes that
 * name. Repo slugs and document labels ("Portfolio: Tabs AI case study", "Resume.pdf") never qualify.
 */
const SMALL_WORDS = new Set(["a", "an", "the", "and", "or", "of", "for", "in", "on", "at", "to", "with", "by", "from", "via"]);

/**
 * Work labels read in sentence case, like the rest of the page: "Customer Service AI Agent for Maxis" becomes
 * "Customer service AI agent for Maxis". Only a "<project> for <organisation>" label written fully in title case
 * (3+ content words, each capitalized) changes. Kept as written: the first word, acronyms, CamelCase ("ThinkPad"), words with digits, words of the
 * organisation, and any word the student's own evidence capitalizes mid-sentence (a proper noun). Titles of
 * creative work (a colon or quotes), role-at-organisation labels ("Executive Studio Director at ...") and names the
 * student gave a source are left alone.
 */
export function sentenceCaseLabel(label: string, org: string | null, evidenceText: string, studentNames: string[]): string {
  const l = label.trim();
  // Only the "<project> for <organisation>" labels the consolidator writes; other labels may be titles of the
  // student's own work ("A-Level Prom 2023 Teaser") whose capitals are part of the name.
  const o = (org ?? "").trim();
  if (!o || !l.toLowerCase().endsWith(` for ${o.toLowerCase()}`)) return l;
  if (/[:"\u2018\u2019\u201c\u201d,]/.test(l) || /\s(at|@)\s/i.test(l)) return l;
  const low = l.toLowerCase();
  if (studentNames.some((n) => n && n.toLowerCase().includes(low))) return l;
  const words = l.split(/\s+/);
  const orgWords = new Set((org ?? "").split(/\s+/).map((w) => w.toLowerCase()).filter(Boolean));
  const content = words.filter((w) => !SMALL_WORDS.has(w.toLowerCase()) && !orgWords.has(w.toLowerCase())).flatMap((w) => w.split("-").filter(Boolean));
  if (content.length < 3 || !content.every((w) => /^[A-Z0-9]/.test(w))) return l;
  const properMidSentence = (w: string) => new RegExp(`[a-z,;]\\s+${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(evidenceText);
  const keep = (seg: string) => /[A-Z].*[A-Z]/.test(seg) || /\d/.test(seg) || !/^[A-Z][a-z]/.test(seg) || orgWords.has(seg.toLowerCase()) || properMidSentence(seg);
  return words
    .map((w, i) =>
      w
        .split("-")
        .map((seg, j) => ((i === 0 && j === 0) || keep(seg) ? seg : seg.toLowerCase()))
        .join("-"),
    )
    .join(" ");
}

export function preferStudentNames<W extends { label: string; ids: string[]; weak?: boolean }>(
  works: Iterable<W>,
  byId: Map<string, EvidenceIn>,
  artifacts: Map<string, ArtifactIn>,
): void {
  for (const w of works) {
    if (!w.ids.length) continue;
    const counts = new Map<string, number>();
    for (const id of w.ids) {
      const a = artifacts.get(byId.get(id)!.artifactId);
      if (!a || a.kind === "repo") continue;
      const n = sourceName(a.sourceLabel);
      if (n) counts.set(n, (counts.get(n) ?? 0) + 1);
    }
    const best = [...counts.entries()].sort((x, y) => y[1] - x[1])[0];
    if (!best || best[1] * 2 < w.ids.length) continue;
    const have = w.label.toLowerCase();
    if (best[0].toLowerCase().split(/\s+/).every((x) => have.includes(x))) continue;
    w.label = best[0];
    w.weak = false;
  }
}

/* ---------------- prompt ---------------- */

export function consolidatePrompt(evidence: EvidenceIn[], artifacts: Map<string, ArtifactIn>, hints: WorkHint[], shortIds: Map<string, string>): string {
  const lines: string[] = [];
  lines.push("WORK HINTS FROM EXTRACTION (label | type | org | summary):");
  const seen = new Set<string>();
  for (const h of hints) {
    const k = `${h.label}|${h.type}`;
    if (seen.has(k)) continue;
    seen.add(k);
    lines.push(`- ${h.label} | ${h.type} | ${h.org ?? "-"} | ${h.summary}`);
  }
  lines.push("");
  lines.push("EVIDENCE (id | work label | artifact (kind, trust) [source label] | kind | status/actor | claim | skills | domains):");
  for (const e of evidence) {
    const a = artifacts.get(e.artifactId);
    const src = a?.sourceLabel && a.sourceLabel !== a.title ? ` [source: ${a.sourceLabel}]` : "";
    lines.push(
      `${shortIds.get(e.id)} | ${e.workLabel} | ${a?.title ?? "?"} (${a?.kind ?? "?"}, ${e.trust})${src} | ${e.kind} | ${e.status}/${e.actor} | ${e.claim} | ${e.skills.join(", ") || "-"} | ${e.domains.join(", ") || "-"}`,
    );
  }
  return lines.join("\n");
}

/** Few enough items that the extractor's own work hints say everything a consolidation call would. */
export function isSmallBuild(evidence: EvidenceIn[]): boolean {
  return evidence.length <= 3 && new Set(evidence.map((e) => e.artifactId)).size <= 1;
}

/**
 * Consolidation without a model call, for a first build with one artifact and a few items (the common live-demo
 * case): works come from the extractor's work labels and hints, skills and interests from each item's own tags.
 */
export function directConsolidation(evidence: EvidenceIn[], hints: WorkHint[]): ConsolidateOutput {
  const works = new Map<string, ConsolidateOutput["works"][number]>();
  const skills = new Map<string, { name: string; evidenceIds: string[] }>();
  const interests = new Map<string, { label: string; evidenceIds: string[] }>();
  for (const e of evidence) {
    const k = slug(e.workLabel) || "work";
    const hint = hints.find((h) => slug(h.label) === k);
    const w = works.get(k) ?? { label: e.workLabel, type: hint?.type ?? e.workType, summary: hint?.summary ?? "", org: hint?.org ?? null, role: hint?.role ?? null, timeframe: hint?.timeframe ?? null, evidenceIds: [] };
    w.evidenceIds.push(e.id);
    works.set(k, w);
    for (const sk of e.skills) {
      const sKey = slug(sk);
      if (!sKey) continue;
      const cur = skills.get(sKey) ?? { name: sk, evidenceIds: [] };
      cur.evidenceIds.push(e.id);
      skills.set(sKey, cur);
    }
    for (const d of e.domains) {
      const dKey = slug(d);
      if (!dKey) continue;
      const cur = interests.get(dKey) ?? { label: d, evidenceIds: [] };
      cur.evidenceIds.push(e.id);
      interests.set(dKey, cur);
    }
  }
  return { works: [...works.values()], claimGroups: [], skills: [...skills.values()], interests: [...interests.values()].slice(0, 4), drop: [] };
}

export async function runConsolidation(ai: Ai, evidence: EvidenceIn[], artifacts: Map<string, ArtifactIn>, hints: WorkHint[], opts: { scarce?: ScarceMode } = {}): Promise<ConsolidateOutput> {
  const shortIds = new Map<string, string>();
  const back = new Map<string, string>();
  evidence.forEach((e, i) => {
    shortIds.set(e.id, `e${i + 1}`);
    back.set(`e${i + 1}`, e.id);
  });
  const out = await ai.json({
    purpose: "consolidate",
    tier: "smart",
    system: [CONSOLIDATE_SYSTEM, privateTermsRule()].filter(Boolean).join("\n"),
    acceptCachedFrom: [[CONSOLIDATE_SYSTEM_V1, privateTermsRule()].filter(Boolean).join("\n")],
    prompt: consolidatePrompt(evidence, artifacts, hints, shortIds),
    schema: ConsolidateOutput,
    temperature: 0.2,
    scarce: opts.scarce,
  });
  const map = (ids: string[]) => [...new Set(ids.map((s) => back.get(s.trim()) ?? "").filter(Boolean))];
  return {
    works: out.works.map((w) => ({ ...w, evidenceIds: map(w.evidenceIds) })),
    claimGroups: out.claimGroups.map((g) => ({ evidenceIds: map(g.evidenceIds) })),
    skills: out.skills.map((s) => ({ ...s, evidenceIds: map(s.evidenceIds) })),
    interests: out.interests.map((s) => ({ ...s, evidenceIds: map(s.evidenceIds) })),
    drop: out.drop.map((d) => ({ ...d, id: back.get(d.id.trim()) ?? "" })).filter((d) => d.id),
  };
}

/* ---------------- deterministic graph building ---------------- */

export const TRUST_WEIGHT: Record<Trust, number> = { verified: 1.0, document: 0.7, self_reported: 0.35 };

export const SIGNAL_LABEL: Record<SignalKey, string> = {
  shipped_to_users: "Shipped to real users",
  measured_impact: "Measured impact",
  customer_facing: "Customer-facing work",
  self_started: "Self-started",
  led_others: "Led others",
  ai_fluency: "Builds with AI",
  writes_publicly: "Writes publicly",
  depth_in_domain: "Depth in a domain",
};

export interface PlannedNode {
  key: string;
  type: NodeType;
  label: string;
  summary: string;
  signalKey: SignalKey | null;
  meta: Record<string, unknown>;
  /** Default visibility for a new node. Works past the cap are kept but start hidden. */
  visible?: boolean;
}

export interface PlannedEdge {
  fromKey: string;
  toKey: string;
  type: "demonstrates" | "shows" | "about";
  strength: number;
  evidenceIds: string[];
}

export interface GraphPlan {
  nodes: PlannedNode[];
  edges: PlannedEdge[];
  /** evidence id -> work node key and claimKey; evidence not listed was dropped from the graph. */
  evidenceWork: Map<string, string>;
  claimKeys: Map<string, string>;
  /** Evidence left out of the graph entirely (only excluded private terms). */
  dropped: Map<string, string>;
  /** Evidence attached to its work but not counted for skills or signals (the consolidator judged it generic or not the student's). */
  setAside: Map<string, string>;
}

const t = (e: EvidenceIn) => `${e.claim} ${e.quote}`.toLowerCase();

/** Signals must be backed by what the evidence says, never by tone. Each gate looks at the claim + quote. */
export function signalAllowed(sig: SignalKey, e: EvidenceIn, a: ArtifactIn | undefined): boolean {
  const s = t(e);
  switch (sig) {
    case "shipped_to_users":
      return (
        e.kind === "shipped" ||
        /\b(users?|customers?|downloads?|installs?|launch(ed|es|ing)?|shipped|in production|deployed|live (on|at|for)|subscribers?|readers?|players?|merchants?|clients?|merged|released|app store|thinkpads?|devices)\b/.test(s)
      );
    case "measured_impact":
      return /\d/.test(e.quote) && (e.kind === "measured_result" || /(%|percent|faster|slower|reduc|increas|cut|sav|improv|accura|latency|throughput|revenue|\$|tokens\/s|perplexity|\bms\b|hours?|minutes?|conversion|retention|growth|\d+x\b)/.test(s));
    case "customer_facing":
      return e.kind === "customer_work" || /(customer|client|interview|sales|support|onboard|stakeholder|merchant|buyer|partner|patient|user research|user testing|usability)/.test(s);
    case "led_others":
      return e.kind === "led" || /\b(led|lead|leading|managed|mentor(ed)?|coordinated|directed|supervised|captain|president|founded|co-?founded|team of \d+|\d+-(person|student|member) team)\b/.test(s);
    case "ai_fluency":
      return /(\bai\b|llms?\b|gpt|gemini|claude|\bmodels?\b|machine learning|\bml\b|neural|agents?\b|agentic|embedding|inference|transformer|pytorch|tensorflow|fine-?tun|\brag\b|prompt|evals?\b|diffusion|cuda|kv cache|attention)/.test(s);
    case "writes_publicly":
      return (a?.kind === "writing" && (a.trust === "verified" || Boolean(a.meta?.published))) || (e.kind === "wrote" && a?.trust !== "self_reported");
    case "self_started":
      return e.kind !== "coursework" && e.workType !== "course" && e.actor === "student";
    case "depth_in_domain":
      return e.kind !== "coursework";
  }
}

export interface BuildInput {
  evidence: EvidenceIn[];
  artifacts: Map<string, ArtifactIn>;
  consolidation: ConsolidateOutput;
  hints: WorkHint[];
  caps?: { works?: number; skills?: number; signals?: number; interests?: number; unbacked?: number };
}

function claimKeyFor(ids: string[]): string {
  return "ck_" + crypto.createHash("sha1").update([...ids].sort().join("|")).digest("hex").slice(0, 12);
}

/** Edge strength: each claimKey counts once (max trust in the group); team work counts 0.6. */
export function edgeStrength(evIds: string[], byId: ReadonlyMap<string, Pick<EvidenceIn, "trust">>, claimKeys: Map<string, string>, teamIds: Set<string>): number {
  const best = new Map<string, number>();
  for (const id of evIds) {
    const e = byId.get(id);
    if (!e) continue;
    const ck = claimKeys.get(id) ?? id;
    const w = TRUST_WEIGHT[e.trust] * (teamIds.has(id) ? 0.6 : 1);
    best.set(ck, Math.max(best.get(ck) ?? 0, w));
  }
  const sum = [...best.values()].reduce((a, b) => a + b, 0);
  return Math.round((1 - Math.exp(-0.9 * sum)) * 100) / 100;
}

export function buildGraph(input: BuildInput): GraphPlan {
  // A student with a long record (60+ items) shows up to 12 works; everyone else up to 8. The rest start hidden
  // ("off to start"). Weak labels rank last, so the extra slots go to real work before any generic entry.
  const caps = { works: input.evidence.length >= 60 ? 12 : 8, skills: 16, signals: 6, interests: 4, unbacked: 3, ...input.caps };
  const byId = new Map(input.evidence.map((e) => [e.id, e]));
  const c = input.consolidation;

  // 1. Dropped evidence: only excluded private terms. Everything else that was grounded stays attached to a work;
  // what the consolidator wanted dropped is set aside (kept on its work, never counted for skills or signals).
  const dropped = new Map<string, string>();
  for (const e of input.evidence) if (isBanned(e.claim) || isBanned(e.quote) || isBanned(e.workLabel)) dropped.set(e.id, "excluded term");
  const setAside = new Map<string, string>();
  for (const d of c.drop) if (byId.has(d.id) && !dropped.has(d.id)) setAside.set(d.id, d.reason);
  const live = input.evidence.filter((e) => !dropped.has(e.id));

  // 2. Works: merge model works with the same label; assign every live evidence item to exactly one work.
  type W = { key: string; label: string; type: z.infer<typeof WorkType>; summary: string; org: string | null; role: string | null; timeframe: string | null; ids: string[]; weak?: boolean };
  const works = new Map<string, W>();
  const evidenceWork = new Map<string, string>();
  for (const w of c.works) {
    if (isBanned(w.label) || isBanned(w.summary)) continue;
    const key = `work:${slug(w.label)}`;
    const cur = works.get(key) ?? { key, label: w.label.trim(), type: w.type, summary: w.summary.trim(), org: w.org, role: w.role, timeframe: w.timeframe, ids: [] };
    for (const id of w.evidenceIds) {
      if (!byId.has(id) || dropped.has(id) || evidenceWork.has(id)) continue;
      evidenceWork.set(id, key);
      cur.ids.push(id);
    }
    works.set(key, cur);
  }
  // Unassigned (the consolidator forgot the id): follow the extractor's work label; else go where the consolidator put
  // the other items the extractor gave the same work label in the same artifact (it may have renamed the work);
  // else the item becomes its own work. Never join a work only because it shares an artifact: a resume or an
  // about page describes several works.
  for (const e of live) {
    if (evidenceWork.has(e.id)) continue;
    const byLabel = [...works.values()].find((w) => slug(w.label) === slug(e.workLabel));
    let target = byLabel?.key;
    if (!target) {
      const counts = new Map<string, number>();
      for (const o of live) {
        if (o.artifactId !== e.artifactId || slug(o.workLabel) !== slug(e.workLabel)) continue;
        const k = evidenceWork.get(o.id);
        if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
      }
      target = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    }
    if (!target) {
      const hint = input.hints.find((h) => slug(h.label) === slug(e.workLabel));
      const key = `work:${slug(e.workLabel)}`;
      if (!works.has(key))
        works.set(key, { key, label: e.workLabel, type: e.workType, summary: hint?.summary ?? "", org: hint?.org ?? null, role: hint?.role ?? null, timeframe: hint?.timeframe ?? null, ids: [] });
      target = key;
    }
    evidenceWork.set(e.id, target);
    works.get(target)!.ids.push(e.id);
  }

  // 2b. Merge works the consolidator left split when the names leave no doubt:
  //  - one label's name words are all inside another's ("TRAP" and "Lead on TRAP"; "Product Lead, Lenovo" and
  //    "Lenovo product project"), ignoring role and filler words;
  //  - every item of a work comes from sources whose student-given label names another work ("Adaptive NPCs
  //    (Gemini 4 NYC Hackathon, 1st place)" holds the page that calls it "Adaptive AI enemies for all games").
  // The smaller work folds into the larger and keeps the larger's label, unless the source label names the smaller.
  mergeSplitWorks(works, evidenceWork, byId, input.artifacts);
  const sourceNames = [...input.artifacts.values()].flatMap((a) => [a.title, a.sourceLabel ?? ""]).filter(Boolean);
  for (const w of works.values()) Object.assign(w, fixWorkLabel(w, sourceNames));
  preferStudentNames(works.values(), byId, input.artifacts);
  for (const w of works.values()) {
    const text = w.ids.map((id) => `${byId.get(id)?.claim ?? ""} ${byId.get(id)?.quote ?? ""}`).join(" ");
    w.label = sentenceCaseLabel(w.label, w.org, text, sourceNames);
  }
  // The consolidator may not set aside every item of a work: the student's own done claims stay (a resume line
  // "won 1st prize" is the student's part even when the project page only says "we").
  for (const w of works.values()) {
    if (!w.ids.length || !w.ids.every((id) => setAside.has(id))) continue;
    for (const id of w.ids) {
      const e = byId.get(id)!;
      if (e.status === "done" && e.actor === "student") setAside.delete(id);
    }
  }

  // 2c. Stable keys: a work is keyed by its anchor evidence (its smallest evidence id), not by its label, so node ids
  // survive a re-consolidation that renames the work ("A tool that parses..." -> "Syllabot") as long as the anchor
  // item stays in it. Evidence ids are hashes of student, artifact and quote, so they don't move between builds.
  {
    const rekeyed = new Map<string, W>();
    const keyMap = new Map<string, string>();
    for (const w of works.values()) {
      const anchor = w.ids.length ? [...w.ids].sort()[0] : null;
      const key = anchor ? `work:${anchor}` : w.key;
      keyMap.set(w.key, key);
      rekeyed.set(key, { ...w, key });
    }
    for (const [id, k] of evidenceWork) evidenceWork.set(id, keyMap.get(k) ?? k);
    works.clear();
    for (const [k, w] of rekeyed) works.set(k, w);
  }

  // 3. claimKeys: model groups (only ids that exist), everything else gets its own key.
  const claimKeys = new Map<string, string>();
  for (const g of c.claimGroups) {
    const ids = g.evidenceIds.filter((id) => byId.has(id) && !dropped.has(id) && !claimKeys.has(id));
    if (ids.length < 2) continue;
    const ck = claimKeyFor(ids);
    for (const id of ids) claimKeys.set(id, ck);
  }
  for (const e of live) if (!claimKeys.has(e.id)) claimKeys.set(e.id, claimKeyFor([e.id]));

  // 4. Eligibility: done work by the student, or by a team where the student's own part is shown.
  const studentPartShown = new Map<string, boolean>();
  for (const w of works.values()) {
    const shown = w.ids.some((id) => {
      const e = byId.get(id)!;
      if (e.status === "done" && e.actor === "student") return true;
      const share = input.artifacts.get(e.artifactId)?.meta?.commitShare;
      return typeof share === "number" && share >= 0.2;
    });
    studentPartShown.set(w.key, shown);
  }
  const teamIds = new Set<string>();
  const eligible = (id: string): boolean => {
    const e = byId.get(id);
    if (!e || dropped.has(id) || setAside.has(id) || e.status !== "done") return false;
    if (e.actor === "student") return true;
    const wk = evidenceWork.get(id);
    if (wk && studentPartShown.get(wk)) {
      teamIds.add(id);
      return true;
    }
    return false;
  };

  // 5. Rank and cap works by evidence weight (claimKey-deduped, eligible only; planned counts a little).
  const workWeight = (w: W) => {
    const elig = w.ids.filter(eligible);
    // A visible result (a number, real users, a prize) makes a work more worth showing than a longer list of steps.
    const impact = elig.some((id) => {
      const e = byId.get(id)!;
      return e.kind === "measured_result" || e.kind === "shipped" || e.signals.includes("shipped_to_users") || /\b(1st|first|2nd|second|3rd|third)\s+(place|prize)|\bwon\b|\bwinner|\bprize\b|\baward/i.test(e.claim);
    });
    // Breadth counts too: a role with several distinct accomplishments outranks a one-line entry with a result.
    const breadth = Math.min(new Set(elig.map((id) => claimKeys.get(id))).size, 6);
    return edgeStrength(elig, byId, claimKeys, teamIds) * 10 + (impact ? 1.5 : 0) + breadth * 0.4 + elig.length * 0.05 + w.ids.length * 0.01;
  };
  const rankedWorks = [...works.values()].filter((w) => w.ids.length > 0).sort((a, b) => workWeight(b) - workWeight(a));
  // The strongest works are shown; the rest still become nodes (no grounded evidence is orphaned) but start hidden,
  // so the graph stays readable and the student can turn any of them on. Never fold one work into another:
  // that would credit one job's evidence to a different job.
  const shownKeys = new Set(rankedWorks.slice(0, caps.works).map((w) => w.key));
  const keptWorks = rankedWorks;
  const keptKeys = new Set(keptWorks.map((w) => w.key));

  const nodes: PlannedNode[] = [];
  const edges: PlannedEdge[] = [];

  for (const w of keptWorks) {
    const evs = w.ids.map((id) => byId.get(id)!);
    const arts = [...new Set(evs.map((e) => e.artifactId))].map((id) => input.artifacts.get(id)).filter(Boolean) as ArtifactIn[];
    const repo = arts.find((a) => a.kind === "repo");
    const url = arts.find((a) => a.url && a.trust === "verified")?.url ?? null;
    // A work that rests only on private repos gets no link and no organisation, and says it's private.
    const onlyPrivate = arts.length > 0 && arts.every((a) => a.meta?.private === true);
    const bestTrust = evs.some((e) => e.trust === "verified") ? "verified" : evs.some((e) => e.trust === "document") ? "document" : "self_reported";
    const hint = input.hints.find((h) => slug(h.label) === slug(w.label));
    nodes.push({
      key: w.key,
      type: w.type,
      label: w.label,
      summary: dropSubject(w.summary || hint?.summary || ""),
      signalKey: null,
      visible: shownKeys.has(w.key),
      meta: {
        overflow: !shownKeys.has(w.key),
        setAside: w.ids.filter((id) => setAside.has(id)),
        timeframe: w.timeframe ?? hint?.timeframe ?? null,
        role: w.role ?? hint?.role ?? null,
        org: w.org ?? hint?.org ?? null,
        url,
        teamSize: hint?.teamSize ?? null,
        commitShare: typeof repo?.meta?.commitShare === "number" ? repo.meta.commitShare : null,
        trust: bestTrust,
        artifactIds: arts.map((a) => a.id),
        evidenceIds: w.ids,
        sourceKinds: [...new Set(arts.map((a) => a.kind))],
        planned: evs.every((e) => e.status !== "done"),
        weight: Math.round(workWeight(w) * 100) / 100,
        ...(w.weak ? { weakLabel: true } : {}),
        ...(onlyPrivate ? { private: true, org: null, url: null } : {}),
      },
    });
  }

  // 6. Skills: model skills, folded by canonical name; edges per work from eligible evidence only.
  const skillEv = new Map<string, { name: string; ids: Set<string> }>();
  const addSkill = (raw: string, id: string) => {
    const name = canonicalSkill(raw);
    if (!name || isVagueSkill(name) || isBanned(name)) return;
    const k = slug(name);
    const cur = skillEv.get(k) ?? { name, ids: new Set<string>() };
    cur.ids.add(id);
    skillEv.set(k, cur);
  };
  for (const s of c.skills) for (const id of s.evidenceIds) if (byId.has(id) && evidenceWork.has(id)) addSkill(s.name, id);
  // Extractor skills fill in evidence the consolidator forgot, but only for skills it kept.
  for (const e of live) {
    if (!evidenceWork.has(e.id)) continue;
    for (const s of e.skills) if (skillEv.has(slug(canonicalSkill(s)))) addSkill(s, e.id);
  }

  type Scored = { key: string; label: string; type: NodeType; signalKey: SignalKey | null; edges: PlannedEdge[]; total: number; unbackedIds: string[] };
  const scoredSkills: Scored[] = [];
  for (const [k, s] of skillEv) {
    const nodeKey = `skill:${k}`;
    const perWork = new Map<string, string[]>();
    const unbacked: string[] = [];
    for (const id of s.ids) {
      const wk = evidenceWork.get(id);
      if (!wk || !keptKeys.has(wk)) continue;
      if (!eligible(id)) {
        unbacked.push(id);
        continue;
      }
      perWork.set(wk, [...(perWork.get(wk) ?? []), id]);
    }
    const es: PlannedEdge[] = [...perWork.entries()].map(([wk, ids]) => ({ fromKey: wk, toKey: nodeKey, type: "demonstrates" as const, strength: edgeStrength(ids, byId, claimKeys, teamIds), evidenceIds: ids }));
    scoredSkills.push({ key: nodeKey, label: s.name, type: "skill", signalKey: null, edges: es, total: es.reduce((a, b) => a + b.strength, 0), unbackedIds: unbacked });
  }

  // 7. Signals: extractor proposals that pass the gate on eligible evidence.
  const sigEv = new Map<SignalKey, Map<string, string[]>>();
  for (const e of live) {
    const wk = evidenceWork.get(e.id);
    if (!wk || !keptKeys.has(wk) || !eligible(e.id)) continue;
    for (const sig of e.signals) {
      if (!signalAllowed(sig, e, input.artifacts.get(e.artifactId))) continue;
      const m = sigEv.get(sig) ?? new Map<string, string[]>();
      m.set(wk, [...(m.get(wk) ?? []), e.id]);
      sigEv.set(sig, m);
    }
  }
  // depth_in_domain also needs breadth of evidence: at least 3 distinct accomplishments behind it.
  const depth = sigEv.get("depth_in_domain");
  if (depth) {
    const keys = new Set([...depth.values()].flat().map((id) => claimKeys.get(id)));
    if (keys.size < 3) sigEv.delete("depth_in_domain");
  }
  const scoredSignals: Scored[] = [];
  for (const [sig, perWork] of sigEv) {
    const nodeKey = `signal:${sig}`;
    const es: PlannedEdge[] = [...perWork.entries()].map(([wk, ids]) => ({ fromKey: wk, toKey: nodeKey, type: "shows" as const, strength: edgeStrength(ids, byId, claimKeys, teamIds), evidenceIds: ids }));
    scoredSignals.push({ key: nodeKey, label: SIGNAL_LABEL[sig], type: "signal", signalKey: sig, edges: es, total: es.reduce((a, b) => a + b.strength, 0), unbackedIds: [] });
  }

  // 8. Interests: "about" edges, any status (planned work still shows what someone cares about).
  const scoredInterests: Scored[] = [];
  const interestSeen = new Set<string>();
  for (const it of c.interests) {
    const label = it.label.trim();
    const k = slug(label);
    if (!label || interestSeen.has(k) || isBanned(label)) continue;
    interestSeen.add(k);
    const nodeKey = `interest:${k}`;
    const perWork = new Map<string, string[]>();
    for (const id of it.evidenceIds) {
      const wk = evidenceWork.get(id);
      if (!wk || !keptKeys.has(wk) || dropped.has(id) || setAside.has(id)) continue;
      perWork.set(wk, [...(perWork.get(wk) ?? []), id]);
    }
    const es: PlannedEdge[] = [...perWork.entries()].map(([wk, ids]) => ({ fromKey: wk, toKey: nodeKey, type: "about" as const, strength: edgeStrength(ids, byId, claimKeys, new Set()), evidenceIds: ids }));
    if (es.length) scoredInterests.push({ key: nodeKey, label: cap1(fixAcronyms(label)), type: "interest", signalKey: null, edges: es, total: es.reduce((a, b) => a + b.strength, 0), unbackedIds: [] });
  }

  const workLabel = new Map(keptWorks.map((w) => [w.key, w.label]));
  const summarize = (s: Scored): string => {
    const ws = [...s.edges].sort((a, b) => b.strength - a.strength).map((e) => workLabel.get(e.fromKey)).filter(Boolean) as string[];
    const n = new Set(s.edges.flatMap((e) => e.evidenceIds.map((id) => claimKeys.get(id)))).size;
    const where = ws.length <= 2 ? ws.join(" and ") : `${ws.slice(0, 2).join(", ")} and ${ws.length - 2} more`;
    if (s.type === "interest") return `A thread through ${where}.`;
    return `Shown in ${where} (${n} piece${n === 1 ? "" : "s"} of evidence).`;
  };
  const take = (list: Scored[], cap: number) => list.filter((s) => s.edges.length > 0).sort((a, b) => b.total - a.total || a.label.localeCompare(b.label)).slice(0, cap);

  for (const s of [...take(scoredSkills, caps.skills), ...take(scoredSignals, caps.signals), ...take(scoredInterests, caps.interests)]) {
    nodes.push({ key: s.key, type: s.type, label: s.label, summary: summarize(s), signalKey: s.signalKey, meta: { strength: Math.round(s.total * 100) / 100 } });
    edges.push(...s.edges);
  }

  // 9. Skills mentioned only in planned / unclear / unattributed work: a few nodes without edges, flagged
  // so the student can strengthen them. They never count in matching.
  const unbacked = scoredSkills
    .filter((s) => s.edges.length === 0 && s.unbackedIds.length > 0)
    .sort((a, b) => b.unbackedIds.length - a.unbackedIds.length)
    .slice(0, caps.unbacked);
  for (const s of unbacked) {
    const evs = s.unbackedIds.map((id) => byId.get(id)!);
    const reason = evs.every((e) => e.status === "planned") ? "planned" : evs.some((e) => e.status !== "done") ? "unclear" : "team";
    nodes.push({ key: s.key, type: "skill", label: s.label, summary: `Mentioned only in ${reason === "planned" ? "planned" : reason === "team" ? "team" : "unconfirmed"} work so far.`, signalKey: null, meta: { unbacked: true, backing: reason, evidenceIds: s.unbackedIds } });
  }

  // 10. A work is shown only if it has at least one edge carrying evidence (a skill, signal or interest it backs).
  // A work without one is real but has nothing to show for it: it starts hidden and the next work with edges takes
  // its place. Works with no evidence at all never became nodes.
  // Works whose label is only a generic word with context added ("Lecture at Yale") rank after works with real names.
  const withEdges = new Set(edges.filter((e) => e.evidenceIds.length > 0).map((e) => e.fromKey));
  let shown = 0;
  for (const w of [...rankedWorks.filter((x) => !x.weak), ...rankedWorks.filter((x) => x.weak)]) {
    const n = nodes.find((x) => x.key === w.key);
    if (!n) continue;
    const ok = withEdges.has(w.key) && shown < caps.works;
    if (ok) shown++;
    n.visible = ok;
    n.meta.overflow = !ok;
    if (!withEdges.has(w.key)) n.meta.noEdges = true;
  }

  return { nodes, edges, evidenceWork, claimKeys, dropped, setAside };
}
