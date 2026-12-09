/**
 * The anonymized text a founder reads before a student agrees to an intro: a headline (class year + broad field +
 * one sentence), three or four bullets, and one description per evidence preview.
 *
 * The model writes it anonymized in the first place: it gets the exact strings that identify the student and must
 * replace each with a plain description of what the thing is. Every sentence is then checked (identity terms, exact
 * counts, readability). Sentences with problems are sent back with the offending words, up to two times. Anything
 * still failing is replaced by a sentence assembled from structured fields only (kind, trust, source type, broad
 * quantities), which is always grammatical. There is no find-and-replace path.
 */
import { z } from "zod";
import type { Ai, ScarceMode } from "../ai/gemini";
import type { EvidencePreview, EvidenceKind, Trust } from "../core/types";
import { broadCount, broadenNumbers, checkFounderText, checkHeadline, headlinePrefix, plainDashes, type FounderTextProblem } from "./lint";
import { isBanned, privateTermsRule } from "../ingest/types";

export const FounderTextOutput = z.object({
  headlineTail: z.string().describe("one short sentence, at most 14 words, on what this person has done, with no names"),
  bullets: z.array(z.string()).min(1).max(4),
  evidence: z.array(z.object({ ref: z.string(), description: z.string() })),
});

export const FixOutput = z.object({
  fixes: z.array(z.object({ ref: z.string(), text: z.string() })),
});

export const SUMMARY_SYSTEM = `You write the anonymized text a startup founder reads before a student agrees to be introduced. It should read like a referral from someone who read the student's actual work, in clean, plain English.

Rules:
- Never write the student's name, a handle, a URL, or any string from the IDENTIFYING list. Replace each with a plain description of what the thing is: "a consumer electronics brand's online store", "an interactive horror film series", "a native Mac browser", "a large PC maker", "an open-source inference runtime". Never use a placeholder such as "their project", "[redacted]" or "the company".
- The school may be named only as "Yale".
- Quantities broad: "200+ commits", "hundreds of users", "about 25% faster", "millions of devices". Percentages and measured values (latency, throughput) may stay exact; counts of things above 20 must be broad.
- headlineTail: one plain sentence, at most 20 words, naming the two or three strongest kinds of work in plain words, with who it was for when that helps: "Built a billing SDK and an invoice-checking service at a fintech startup, and led product for a laptop maker's input features." Start with a past-tense verb ("Built", "Led", "Shipped"), never a pronoun, and not with the class year or field; that is added for you. Never say where the student studies: no "Yale", "university", "Ivy League", "college" or "campus" (every student here is at Yale, and client work happened for the client). No filler adjectives or vague quantities: never "scalable", "robust", "innovative", "cutting-edge", "AI-driven", "high-performance", "various", "multiple" or "several".
- bullets: 1 to 4, one per distinct accomplishment in the WORK list, each one specific thing the student did and what came of it. Past tense, no hype, no personality traits, under 30 words. Lead with the strongest verified work. Never add a bullet the WORK list does not support: two real bullets beat four padded ones. When a work's best evidence is self_reported, the bullet must say so ("Says they built...", "Reports cutting...").
- evidence: one description per EVIDENCE ref, one sentence under 30 words, saying what the student did in that item. Keep tools and languages (Swift, PyTorch).
`;

export interface SummaryWork {
  label: string;
  type: string;
  summary: string;
  org: string | null;
  trust: string;
  skills: string[];
  evidence: Array<{ claim: string; trust: Trust; kind: EvidenceKind }>;
}

export interface SummaryInput {
  classYear: number;
  major: string;
  works: SummaryWork[];
  signals: string[];
  skills: string[];
}

export interface PreviewItem {
  ref: string; // "e1", "e2" ...
  evidenceId: string;
  claim: string;
  kind: EvidenceKind;
  trust: Trust;
  skills: string[];
  artifact: PreviewArtifact;
}

export interface PreviewArtifact {
  kind: string;
  trust: Trust;
  meta: Record<string, unknown>;
}

export interface FounderText {
  headline: string;
  bullets: string[];
  evidence: EvidencePreview[];
  /** What happened, for logs: how many sentences needed a fix round, how many fell back to structured text. */
  report: { fixRounds: number; fixed: string[]; fallbacks: string[] };
}

function founderPrompt(i: SummaryInput, previews: PreviewItem[], identifying: string[]): string {
  const lines: string[] = [];
  lines.push(`IDENTIFYING (never write any of these; describe what each thing is instead): ${identifying.length ? identifying.map((t) => `"${t}"`).join(", ") : "(none)"}`);
  lines.push("");
  lines.push(`The headline will start with: "${headlinePrefix(i.classYear, i.major)}"`);
  lines.push(`Skills shown: ${i.skills.join(", ") || "-"}`);
  lines.push(`Signals shown: ${i.signals.join(", ") || "-"}`);
  lines.push("");
  lines.push("WORK (names are for your understanding only):");
  for (const w of i.works) {
    lines.push(`- ${w.label} (${w.type}${w.org ? `, at ${w.org}` : ""}; best evidence: ${w.trust}): ${w.summary}`);
    for (const e of w.evidence.slice(0, 5)) lines.push(`    * [${e.trust}] ${e.claim}`);
  }
  lines.push("");
  lines.push("EVIDENCE (write one description per ref):");
  for (const p of previews) lines.push(`- ${p.ref} [${p.kind}, ${p.trust}]: ${p.claim}`);
  return lines.join("\n");
}

function describeProblems(ps: FounderTextProblem[]): string {
  return ps
    .map((p) =>
      p.kind === "identity"
        ? `contains "${p.detail}", which identifies the student: replace it with a plain description of what it is`
        : p.kind === "count"
          ? `contains the exact count "${p.detail}": use a broad figure (like "200+")`
          : p.kind === "headline"
            ? p.detail
            : `reads badly (${p.detail}): rewrite it as one clean sentence`,
    )
    .join("; ");
}

function cleanTail(s: string): string {
  // Drop a repeated "Senior, engineering." prefix, but never the whole sentence: an empty tail must reach the lint.
  const raw = s.trim();
  const stripped = raw.replace(/^(senior|junior|sophomore|first-year|recent graduate)[^.]*\.\s*/i, "");
  const t = plainDashes(stripped || raw);
  return t ? t[0].toUpperCase() + t.slice(1) : t;
}
function sentence(s: string): string {
  const t = plainDashes(s).trim().replace(/\s+/g, " ");
  if (!t) return t;
  return /[.!?]$/.test(t) ? t : `${t}.`;
}
function list(xs: string[]): string {
  if (xs.length <= 1) return xs[0] ?? "";
  return `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

/* ---------------- structured fallbacks ---------------- */

export function sourceTypeFor(a: PreviewArtifact): string {
  if (a.meta?.private === true) return "Private repo";
  if (a.trust === "self_reported") return a.meta?.resume ? "Resume" : "Self-described";
  if (a.kind === "repo") return "GitHub repo";
  if (a.kind === "writing") return "Published writing";
  if (a.kind === "page") return "Live site";
  if (a.kind === "document") return /paper/i.test(String(a.meta?.type ?? "")) ? "Paper" : "Document";
  return "Note";
}

/** Anonymized facts about where the evidence lives: "Swift repo, 200+ commits, all by the candidate". */
export function artifactFactsAnon(a: PreviewArtifact): string | null {
  const m = a.meta ?? {};
  if (a.kind === "repo") {
    const langs = m.languages && typeof m.languages === "object" ? Object.entries(m.languages as Record<string, number>).sort((x, y) => y[1] - x[1]) : [];
    const lang = langs[0]?.[0];
    const parts = [`${m.private === true ? "private " : ""}${lang ? `${lang} ` : ""}repo`];
    if (typeof m.totalCommits === "number" && m.totalCommits > 0) {
      parts.push(`${broadCount(m.totalCommits)} commit${m.totalCommits === 1 ? "" : "s"}`);
      const share = typeof m.commitShare === "number" ? m.commitShare : null;
      if (share !== null) parts.push(share >= 0.99 ? "all by the candidate" : share >= 0.9 ? "over 90% by the candidate" : share >= 0.6 ? "most by the candidate" : `about ${Math.max(1, Math.round(share * 100))}% by the candidate`);
    }
    return parts.join(", ");
  }
  return null;
}

function backingPhrase(a: PreviewArtifact): string {
  const st = sourceTypeFor(a);
  if (st === "Private repo") return "read in a private repo the student shared with Patron";
  return st === "GitHub repo"
    ? "shown in a public code repository"
    : st === "Live site"
      ? "described on a live site"
      : st === "Published writing"
        ? "in a published piece"
        : st === "Paper"
          ? "in a paper"
          : st === "Document"
            ? "in a document"
            : st === "Resume"
              ? "listed on their resume"
              : "in their own description";
}

const KIND_PHRASE: Record<EvidenceKind, string> = {
  built: "Software or hardware the candidate built",
  shipped: "Work released to real users",
  measured_result: "A measured result",
  designed: "Design work",
  wrote: "A piece of writing",
  researched: "Research or analysis",
  led: "Leading a team or project",
  customer_work: "Direct work with customers or users",
  coursework: "Coursework",
  other: "Work",
};

/** A complete, grammatical description built only from structured fields, for when the model's text won't pass. */
export function structuredEvidenceDescription(p: Pick<PreviewItem, "kind" | "skills" | "artifact">, terms: string[]): string {
  const skills = p.skills.filter((s) => checkFounderText(s, terms).length === 0).slice(0, 2);
  const full = sentence(`${KIND_PHRASE[p.kind] ?? "Work"}${skills.length ? ` involving ${list(skills)}` : ""}, ${backingPhrase(p.artifact)}`);
  // Each skill can pass on its own while the joined list names the work ("Python and Rust"): check the sentence too.
  return checkFounderText(full, terms).length === 0 ? full : sentence(`${KIND_PHRASE[p.kind] ?? "Work"}, ${backingPhrase(p.artifact)}`);
}

const WORK_VERB: Record<string, string> = { project: "Built a project", experience: "Worked in a role", writing: "Wrote a piece", course: "Completed coursework" };

function structuredBullet(w: SummaryWork, terms: string[]): string {
  const skills = w.skills.filter((s) => checkFounderText(s, terms).length === 0).slice(0, 3);
  const backing = w.trust === "verified" ? "backed by work Patron read directly" : w.trust === "document" ? "backed by a document" : "self-described";
  return sentence(`${WORK_VERB[w.type] ?? "Did work"}${skills.length ? ` using ${list(skills)}` : ""}, ${backing}`);
}

const SIGNAL_SENTENCE: Record<string, string> = {
  "shipped to real users": "Has shipped work that real people use.",
  "measured impact": "Has measured the results of their work.",
  "customer-facing work": "Has worked directly with customers or users.",
  "self-started": "Has started projects on their own.",
  "led others": "Has led other people on real work.",
  "builds with ai": "Has built software on top of AI models.",
  "writes publicly": "Has published writing for an outside audience.",
  "depth in a domain": "Has gone deep in one specialized area.",
};

function structuredTail(i: SummaryInput, terms: string[]): string {
  const skills = i.skills.filter((s) => checkFounderText(s, terms).length === 0).slice(0, 2);
  const tail = skills.length ? `Has built real work with ${list(skills)}.` : "";
  return tail && checkFounderText(tail, terms).length === 0 ? tail : "Has real work Patron has read.";
}

/** Text compared for duplicates: case, punctuation and spacing don't make two bullets different. */
const sameText = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/* ---------------- the writer ---------------- */

/** Terms safe to put in a prompt: no email, no name parts, no private terms (those have their own runtime rule). */
export function promptTerms(terms: string[], name: string, email: string): string[] {
  const nameParts = new Set([name, ...name.split(/[\s-]+/)].map((s) => s.toLowerCase()));
  const local = email.split("@")[0].toLowerCase();
  return terms.filter((t) => !t.includes("@") && !nameParts.has(t.toLowerCase()) && t.toLowerCase() !== local && !local.includes(t.toLowerCase()) && !isBanned(t));
}

export async function writeFounderText(
  ai: Ai,
  input: SummaryInput,
  previews: PreviewItem[],
  terms: string[],
  opts: { identifying: string[]; scarce?: ScarceMode },
): Promise<FounderText> {
  const prefix = headlinePrefix(input.classYear, input.major);
  const system = [SUMMARY_SYSTEM.trimEnd(), privateTermsRule()].filter(Boolean).join("\n");
  const out = await ai.json({ purpose: "summary", tier: "smart", system, prompt: founderPrompt(input, previews, opts.identifying), schema: FounderTextOutput, temperature: 0.3, scarce: opts.scarce });

  // Every sentence by ref, broadened.
  const text = new Map<string, string>();
  text.set("headline", broadenNumbers(cleanTail(out.headlineTail)));
  out.bullets.slice(0, 4).forEach((b, i) => text.set(`bullet:${i + 1}`, sentence(broadenNumbers(b))));
  const byRef = new Map(out.evidence.map((e) => [e.ref.trim(), e.description]));
  for (const p of previews) text.set(p.ref, sentence(broadenNumbers(byRef.get(p.ref) ?? "")));

  const context = new Map<string, string>();
  for (const p of previews) context.set(p.ref, p.claim);
  const report: FounderText["report"] = { fixRounds: 0, fixed: [], fallbacks: [] };

  for (let round = 0; round < 2; round++) {
    const bad = [...text.entries()].map(([ref, t]) => ({ ref, t, problems: ref === "headline" ? checkHeadline(prefix, t, terms) : checkFounderText(t, terms) })).filter((x) => x.problems.length);
    if (!bad.length) break;
    report.fixRounds++;
    const prompt = [
      `IDENTIFYING (never write any of these; describe what each thing is instead): ${opts.identifying.map((t) => `"${t}"`).join(", ") || "(none)"}`,
      "",
      "Rewrite each sentence below so it has none of the listed problems. Keep the facts, keep it one clean sentence, and never use a placeholder.",
      ...bad.map((b) => `- ref ${b.ref}: "${b.t}"\n  problems: ${describeProblems(b.problems)}${context.get(b.ref) ? `\n  facts: ${context.get(b.ref)}` : ""}`),
      "",
      "Return one fix per ref.",
    ].join("\n");
    const fix = await ai.json({ purpose: "summary:fix", tier: "smart", system, prompt, schema: FixOutput, temperature: 0.2, scarce: opts.scarce });
    for (const f of fix.fixes) {
      const ref = f.ref.trim().replace(/^ref\s+/i, "");
      if (!text.has(ref)) continue;
      text.set(ref, ref === "headline" ? broadenNumbers(cleanTail(f.text)) : sentence(broadenNumbers(f.text)));
      report.fixed.push(ref);
    }
  }

  // Structured fallbacks for anything still failing.
  const ok = (ref: string) => (ref === "headline" ? checkHeadline(prefix, text.get(ref) ?? "", terms) : checkFounderText(text.get(ref) ?? "", terms)).length === 0;
  if (!ok("headline")) {
    text.set("headline", structuredTail(input, terms));
    report.fallbacks.push("headline");
  }
  // The same sentence returned for two refs counts once.
  let bullets: string[] = [];
  for (const k of [...text.keys()].filter((x) => x.startsWith("bullet:")).filter(ok)) {
    const t = text.get(k)!;
    if (!bullets.some((b) => sameText(b) === sameText(t))) bullets.push(t);
  }
  const fits = (line: string) => checkFounderText(line, terms).length === 0 && !bullets.some((b) => sameText(b) === sameText(line));
  const failedBullets = [...text.keys()].filter((k) => k.startsWith("bullet:") && !ok(k));
  if (failedBullets.length) report.fallbacks.push(...failedBullets);
  // A failing bullet is dropped, not replaced: a structured line ("Built a project using Python, backed by a
  // document.") reads as filler next to real bullets. Structured lines fill in only when fewer than two bullets
  // passed, and only up to two (or what the record supports: one per work, plus gated signals).
  const supported = input.works.length + input.signals.filter((x) => SIGNAL_SENTENCE[x.toLowerCase()]).length;
  const target = bullets.length >= 2 ? 0 : Math.min(2, supported);
  for (const w of input.works) {
    if (bullets.length >= target) break;
    // A structured line is linted like any other sentence: a skill list can spell out a work's name.
    const line = structuredBullet(w, terms);
    if (fits(line)) bullets.push(line);
  }
  for (const sig of input.signals) {
    if (bullets.length >= target) break;
    const line = SIGNAL_SENTENCE[sig.toLowerCase()];
    if (line && fits(line)) bullets.push(line);
  }
  bullets = bullets.slice(0, 4);

  const evidence: EvidencePreview[] = previews.map((p) => {
    let d = text.get(p.ref) ?? "";
    if (!ok(p.ref)) {
      d = structuredEvidenceDescription(p, terms);
      report.fallbacks.push(p.ref);
    }
    const facts = artifactFactsAnon(p.artifact);
    return {
      evidenceId: p.evidenceId,
      kind: p.kind,
      trust: p.trust,
      description: facts ? `${d.replace(/\.$/, "")} (${facts}).` : d,
      sourceType: sourceTypeFor(p.artifact),
      revealed: null,
      ...(p.artifact.meta?.private === true ? { privateSource: true } : {}),
    };
  });

  return { headline: `${prefix} ${text.get("headline")}`.trim(), bullets, evidence, report };
}
