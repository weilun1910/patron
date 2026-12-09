/**
 * What a founder sees about the work before approval: anonymized descriptions with broad quantities,
 * role-scoped opaque evidence refs, and a headline prefix built from class year and a broad field.
 */
import { createHash } from "node:crypto";
import type { EvidenceKind, Trust } from "../core/types";
import { broadField, classLabel } from "../core/anon";

/* ---------- opaque refs ---------- */

const SALT = process.env.PATRON_REF_SALT || "patron-ref-v1";

/** Role-scoped reference for an evidence id, so cards for one student on two roles cannot be linked. */
export function evidenceRef(roleId: string, evidenceId: string): string {
  return "ref_" + createHash("sha256").update(`${SALT}:${roleId}:${evidenceId}`).digest("hex").slice(0, 14);
}

/* ---------- broad quantities ---------- */

export function broadCommits(n: number): string {
  if (n < 10) return "a handful of";
  if (n < 25) return "10+";
  if (n < 50) return "25+";
  if (n < 100) return "50+";
  if (n < 200) return "100+";
  if (n < 500) return "200+";
  if (n < 1000) return "500+";
  return "1,000+";
}

/** The candidate's commits as a broad share of the repo's total ("about half of the repo's total"). */
export function broadShare(s: number): string {
  if (s >= 0.999) return "all of the repo's commits";
  if (s >= 0.9) return "nearly all of the repo's total";
  if (s >= 0.6) return "most of the repo's total";
  if (s >= 0.4) return "about half of the repo's total";
  if (s >= 0.25) return "a quarter or more of the repo's total";
  return "a small share of the repo's total";
}

export function broadCount(n: number, noun: string): string {
  if (n < 10) return `a few ${noun}`;
  if (n < 100) return `dozens of ${noun}`;
  if (n < 1000) return `hundreds of ${noun}`;
  if (n < 10000) return `thousands of ${noun}`;
  if (n < 100000) return `tens of thousands of ${noun}`;
  return `hundreds of thousands of ${noun}`;
}

/* ---------- descriptions ---------- */

export interface PreviewArtifact {
  kind: "repo" | "page" | "document" | "writing" | "note";
  title: string;
  url: string | null;
  trust: Trust;
  meta: Record<string, unknown>;
  words: number; // word count of the artifact text
  sourceKind?: string; // github_repo | url | pdf | text | sample_pack
  sourceLabel?: string;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null);

function topLanguage(meta: Record<string, unknown>): string | null {
  const l = meta.languages;
  if (l && typeof l === "object" && !Array.isArray(l)) {
    const entries = Object.entries(l as Record<string, unknown>).map(([k, v]) => [k, num(v) ?? 0] as const).sort((a, b) => b[1] - a[1]);
    if (entries.length && entries[0][1] > 0) return entries[0][0];
  }
  if (Array.isArray(l) && typeof l[0] === "string") return l[0] as string;
  if (typeof meta.language === "string") return meta.language;
  return null;
}

function hostKind(a: PreviewArtifact): "newsletter" | "blog" | "live" | "portfolio" | "site" {
  const u = (a.url ?? "").toLowerCase();
  const label = `${a.title} ${a.sourceLabel ?? ""}`.toLowerCase();
  if (u.includes("substack.com") || label.includes("newsletter") || label.includes("substack")) return "newsletter";
  if (u.includes("medium.com") || label.includes("blog")) return "blog";
  if (label.includes("portfolio") || label.includes("case study")) return "portfolio";
  if (/vercel\.app|netlify\.app|pages\.dev|fly\.dev|onrender\.com|herokuapp\.com/.test(u) || label.includes("demo") || label.includes("live")) return "live";
  return "site";
}

export function sourceTypeFor(trust: Trust, a: PreviewArtifact): string {
  if (a.meta?.private === true) return "Private repo";
  if (trust === "self_reported" || a.kind === "note") return "Self-described";
  const t = `${a.title} ${a.sourceLabel ?? ""}`.toLowerCase();
  switch (a.kind) {
    case "repo":
      return (a.url ?? "").includes("gitlab") ? "GitLab repo" : "GitHub repo";
    case "page": {
      const h = hostKind(a);
      return h === "newsletter" ? "Newsletter" : h === "blog" ? "Blog post" : h === "portfolio" ? "Portfolio case study" : h === "live" ? "Live site" : "Web page";
    }
    case "writing": {
      const h = hostKind(a);
      return h === "newsletter" ? "Newsletter" : h === "blog" ? "Blog post" : "Published writing";
    }
    case "document":
      if (/\b(resume|résumé|cv)\b/.test(t)) return "Resume";
      if (/\b(paper|thesis|preprint|arxiv|journal|proceedings)\b/.test(t)) return "Paper";
      if (/\b(deck|slides)\b/.test(t)) return "Deck";
      return "Document";
    default:
      return "Self-described";
  }
}

const CONTAINER = /^(?:an?|the)\s+(?:(?:long|short|brief|public|published|technical|personal)\s+)?(?:essay|blog post|post|article|write-?up|case study|newsletter|document|report|paper|page|web page|slide deck|deck|readme)\s+(?:on|about|of|covering|describing|explaining)\s+/i;
const REPO_LEAD = /^(?:an?|the)\s+(?:[\w+#.-]+\s+)?(?:repository|repo|codebase)\s+(?:for|implementing)\s+/i;
const REPO_TAIL = /\s+(?:repository|repo|codebase)$/i;
const PROPER: Record<string, string> = {
  python: "Python", typescript: "TypeScript", javascript: "JavaScript", github: "GitHub", pdf: "PDF", pdfs: "PDFs", llm: "LLM", llms: "LLMs",
  ai: "AI", api: "API", apis: "APIs", sdk: "SDK", ios: "iOS", sql: "SQL", css: "CSS", html: "HTML", ui: "UI", ux: "UX",
};

/**
 * The model's phrase sometimes names the container too ("an essay on a live demo failure", "a Python PDF
 * extraction repository"). The sentence built around it already says what kind of thing it is, so drop the repeat.
 */
export function tidyAbout(about: string, a: PreviewArtifact): string {
  const orig = about.trim().replace(/\.$/, "");
  // A repo can hold a report or an essay, so "a report on bridge failures" keeps its container there. "For"
  // is never stripped after a document word: "a newsletter for first-years" names the readers, not the topic.
  let s = a.kind === "repo" ? orig : orig.replace(CONTAINER, "");
  if (a.kind === "repo") {
    s = s.replace(REPO_LEAD, "");
    if (REPO_TAIL.test(s)) {
      s = s.replace(REPO_TAIL, "").replace(/^(?:an?|the)\s+/i, "");
      const lang = topLanguage(a.meta ?? {});
      if (lang && s.toLowerCase().startsWith(lang.toLowerCase() + " ")) s = s.slice(lang.length + 1);
    }
  }
  s = s.trim().length >= 3 ? s.trim() : orig;
  // The small models often write these in lower case.
  return s.replace(/\b[a-z]{2,10}\b/g, (w) => PROPER[w] ?? w);
}

/**
 * Anonymized, broad description of one piece of evidence. `about` is a short model-written phrase
 * ("an iOS calendar app", "stablecoin rules"), linted before it gets here; pass null when unavailable.
 */
export function describeEvidence(kind: EvidenceKind, trust: Trust, a: PreviewArtifact, about: string | null): string {
  const ab = about ? tidyAbout(about, a) : "";
  if (trust === "self_reported" || a.kind === "note") {
    return ab ? `Described by the candidate, nothing to open yet: ${ab}` : "Described by the candidate, nothing to open yet";
  }
  const m = a.meta ?? {};
  // A private repo: never what it's for (that could give the project away), only the language and a broad count.
  if (m.private === true) {
    const lang = topLanguage(m);
    const commits = num(m.studentCommits);
    return `A private ${lang ? `${lang} ` : ""}repo${commits != null && commits > 0 ? ` where the candidate wrote ${broadCommits(commits)} commits` : ""}. Patron read the code and checked this line against it.`;
  }
  switch (a.kind) {
    case "repo": {
      const lang = topLanguage(m);
      const commits = num(m.studentCommits);
      const share = num(m.commitShare);
      const users = num(m.liveUsers) ?? num(m.users);
      let s = `A${lang && /^[AEIOU]/i.test(lang) ? "n" : ""} ${lang ? lang + " " : ""}repo${ab ? ` for ${ab}` : ""}`;
      // studentCommits is the candidate's own count (src/ingest/github.ts), and commitShare is that over the repo's total.
      if (commits != null && commits > 0) {
        s += `, where the candidate wrote ${broadCommits(commits)} commits`;
        if (share != null) s += `, ${broadShare(share)}`;
      } else if (share != null) {
        s += `, ${share >= 0.6 ? "mostly the candidate's work" : share >= 0.25 ? "part of it the candidate's work" : "a small part of it the candidate's work"}`;
      }
      if (users != null && users > 0) s += `; used by ${broadCount(users, "people")}`;
      return s;
    }
    case "page": {
      const h = hostKind(a);
      if (h === "live") return `A live web app${ab ? ` for ${ab}` : ""}, open to try`;
      if (h === "portfolio") return `A case study on their own portfolio site${ab ? ` about ${ab}` : ""}`;
      if (h === "newsletter") return `A post on their own newsletter${ab ? ` about ${ab}` : ""}`;
      if (h === "blog") return `A blog post${ab ? ` about ${ab}` : ""}`;
      return `A public web page${ab ? ` about ${ab}` : ""}`;
    }
    case "writing": {
      const h = hostKind(a);
      const size = a.words >= 2000 ? "A long essay" : a.words >= 600 ? "An essay" : "A short post";
      const where = h === "newsletter" ? ", published on their own newsletter" : h === "blog" ? ", published on their blog" : ", published online";
      return `${size}${ab ? ` on ${ab}` : ""}${where}`;
    }
    case "document": {
      const st = sourceTypeFor(trust, a);
      const pages = num(m.pages);
      if (st === "Resume") return `A line on their resume${ab ? ` about ${ab}` : ""}`;
      if (st === "Paper") return `A ${pages && pages > 1 ? `${pages > 20 ? "20+" : pages}-page ` : ""}paper${ab ? ` on ${ab}` : ""}`;
      if (st === "Deck") return `A slide deck${ab ? ` on ${ab}` : ""}`;
      return `A document they shared${ab ? ` about ${ab}` : ""}`;
    }
    default:
      return ab ? `Work about ${ab}` : "A piece of work";
  }
}

/* ---------- headline prefix ---------- */

export { academicYearEnd, broadField, classLabel } from "../core/anon";

export function headlinePrefix(classYear: number, major: string, now: Date = new Date()): string {
  return `${classLabel(classYear, now)}, ${broadField(major)}`;
}
