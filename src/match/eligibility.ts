/**
 * Step 1 of matching: two-way eligibility. Deterministic rules, one counted reason per excluded student.
 * The student's own exclusions run first (they are the student's choices), then Patron's own rules.
 */
import { brokenDeal } from "../core/practices";
import type { RoleType, Stage, StudentPreferences, WorkStyle } from "../core/types";

export const FILTER_REASONS = {
  not_published: "Profile not published",
  not_open_to_type: "Not open to this kind of role",
  // Also a dealbreaker or an industry they rule out. One reason for all three, since the counts reach the founder and
  // a reason of its own would tell them what a student rules out.
  blocked_company: "Ruled out this startup",
  declined_before: "Declined this startup before",
  stage_preference: "Startup stage outside their preferences",
  domain_preference: "Startup industry outside their preferences",
  withdrew: "Withdrew from this startup",
  at_intro_cap: "Already has five active introductions",
  founder_passed: "Founder marked them not a fit for this role",
  already_introduced: "Already introduced for this role",
  no_visible_work: "No visible work to read",
} as const;
export type FilterReason = keyof typeof FILTER_REASONS;

export const INTRO_CAP = 5;

export interface EligibilityStartup {
  id: string;
  name: string;
  previousNames?: string[];
  domain: string;
  website: string | null;
  stage: Stage;
  industry: string;
  oneLiner: string;
  workStyle?: WorkStyle | null;
}

export interface EligibilityStudent {
  published: boolean;
  preferences: StudentPreferences;
  /** Intros with status "approved" (active). */
  activeIntros: number;
  /** Startups whose intro request this student declined. */
  declinedStartupIds: string[];
  /** Startups this student withdrew from (one-click withdraw). */
  withdrawnStartupIds?: string[];
  /** Founder of this role said "not a fit" for this student on an earlier run. */
  founderPassedOnRole: boolean;
  /** An intro exists for this role, excluding unanswered requests cancelled by closing the role. */
  introducedForRole: boolean;
  /** Count of evidence items under visible work from allowed sources. */
  visibleEvidence: number;
}

export function eligibility(
  s: EligibilityStudent,
  role: { type: RoleType },
  startup: EligibilityStartup,
): { ok: true } | { ok: false; reason: FilterReason } {
  const p = s.preferences;
  if (!s.published) return { ok: false, reason: "not_published" };
  // Student's own exclusions first.
  const openTo = p.openTo && p.openTo.length ? p.openTo : (["internship", "full_time"] as RoleType[]);
  if (!openTo.includes(role.type)) return { ok: false, reason: "not_open_to_type" };
  if (isBlocked(p.blockedCompanies ?? [], startup)) return { ok: false, reason: "blocked_company" };
  if (brokenDeal(p.dealbreakers, startup.workStyle) || inBlockedDomain(p.blockedDomains, startup)) return { ok: false, reason: "blocked_company" };
  if ((s.withdrawnStartupIds ?? []).includes(startup.id)) return { ok: false, reason: "withdrew" };
  if (s.declinedStartupIds.includes(startup.id)) return { ok: false, reason: "declined_before" };
  if ((p.stages ?? []).length && !p.stages.includes(startup.stage)) return { ok: false, reason: "stage_preference" };
  if ((p.domains ?? []).length && !p.domains.some((d) => domainMatches(d, startup))) {
    return { ok: false, reason: "domain_preference" };
  }
  // Patron's own rules.
  if (s.activeIntros >= INTRO_CAP) return { ok: false, reason: "at_intro_cap" };
  if (s.founderPassedOnRole) return { ok: false, reason: "founder_passed" };
  if (s.introducedForRole) return { ok: false, reason: "already_introduced" };
  if (s.visibleEvidence <= 0) return { ok: false, reason: "no_visible_work" };
  return { ok: true };
}

/* ---------- block list ---------- */

const NAME_SUFFIXES = new Set([
  "inc", "incorporated", "llc", "ltd", "co", "corp", "corporation", "company", "labs", "lab", "technologies", "technology",
  "tech", "hq", "ai", "app", "io", "the", "group", "systems", "software",
]);

export function normName(s: string): string {
  return s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
}

function coreName(s: string): string {
  const toks = normName(s).split(" ").filter(Boolean);
  const kept = toks.filter((t) => !NAME_SUFFIXES.has(t));
  return (kept.length ? kept : toks).join(" ");
}

export function hostOf(s: string | null | undefined): string | null {
  if (!s) return null;
  let t = s.trim().toLowerCase();
  if (!t) return null;
  t = t.replace(/^[a-z]+:\/\//, "").replace(/^www\./, "");
  t = t.split(/[/?#]/)[0].split("@").pop() ?? "";
  t = t.replace(/:\d+$/, "");
  return t.includes(".") ? t : null;
}

function sameOrSubdomain(a: string, b: string): boolean {
  return a === b || a.endsWith("." + b) || b.endsWith("." + a);
}

export function isBlocked(blocked: string[], startup: Pick<EligibilityStartup, "name" | "previousNames" | "domain" | "website">): boolean {
  const hosts = [hostOf(startup.domain), hostOf(startup.website)].filter(Boolean) as string[];
  const names = [startup.name, ...(startup.previousNames ?? [])];
  for (const raw of blocked) {
    if (!raw || !raw.trim()) continue;
    const h = hostOf(raw);
    if (h && hosts.some((x) => sameOrSubdomain(x, h))) return true;
    const n = normName(raw);
    if (n && names.some((name) => n === normName(name) || coreName(raw) === coreName(name))) return true;
  }
  return false;
}

/* ---------- domain preferences ---------- */

/** Synonym groups for free-text industry preferences. A preference matches if any term of its group appears in the startup's industry or one-liner. */
const DOMAIN_GROUPS: string[][] = [
  ["ai", "artificial intelligence", "machine learning", "ml", "llm", "llms", "agent", "agents", "agentic", "genai", "generative", "foundation model", "foundation models", "deep learning", "computer vision", "nlp", "language model", "language models", "voice ai", "ai native"],
  ["fintech", "financial", "finance", "payments", "payment", "banking", "bank", "banks", "lending", "insurance", "insurtech", "accounting", "billing", "invoicing", "treasury", "trading", "investing", "investment", "wealth", "crypto", "stablecoin", "stablecoins", "money", "tax", "spend management", "credit"],
  ["dev tools", "developer tools", "devtools", "developer", "developers", "developer platform", "infrastructure", "infra", "api", "apis", "sdk", "open source", "devops", "observability", "database", "databases", "cloud", "compute", "gpu", "gpus", "coding", "code"],
  ["health", "healthcare", "health care", "medical", "medicine", "clinical", "clinics", "clinic", "biotech", "pharma", "patients", "patient", "hospital", "hospitals", "therapeutics", "life sciences", "digital health", "care"],
  ["climate", "energy", "carbon", "sustainability", "clean", "cleantech", "solar", "battery", "batteries", "grid", "emissions", "climate tech"],
  ["education", "edtech", "learning", "students", "schools", "teachers", "tutoring", "universities"],
  ["consumer", "social", "marketplace", "e commerce", "ecommerce", "retail", "creators", "creator", "dating", "travel", "food"],
  ["robotics", "robot", "robots", "hardware", "autonomy", "autonomous", "drones", "manufacturing", "industrial", "physical ai"],
  ["defense", "national security", "aerospace", "space", "government", "govtech", "public sector", "military"],
  ["security", "cybersecurity", "identity", "fraud", "privacy", "trust and safety"],
  ["design", "design tools", "creative", "creative tools", "designers"],
  ["media", "publishing", "news", "content", "journalism", "video", "music", "games", "gaming", "entertainment"],
  ["enterprise", "b2b", "saas", "workflow", "productivity", "operations", "enterprise software", "back office"],
  ["legal", "legal tech", "legaltech", "law", "compliance", "regulatory", "regtech"],
  ["data", "analytics", "data infrastructure", "data platform", "business intelligence"],
  ["real estate", "proptech", "property", "housing", "construction"],
  ["logistics", "supply chain", "shipping", "freight", "procurement"],
  ["mobility", "transportation", "automotive", "vehicles", "ev"],
  ["biotech", "biology", "bio", "drug discovery", "genomics", "life sciences"],
  ["hr", "hr tech", "recruiting", "hiring", "talent", "people ops", "workforce"],
  ["sales", "go to market", "gtm", "crm", "marketing", "revenue"],
];

function phraseIn(text: string, phrase: string): boolean {
  const p = normName(phrase);
  if (!p) return false;
  return (" " + text + " ").includes(" " + p + " ");
}

/**
 * Whether the startup's industry or one-line description names an industry the student rules out. Only the words
 * themselves count, not the related ones domainMatches accepts: ruling out "dating" shouldn't rule out "food".
 */
export function inBlockedDomain(blocked: string[] | undefined, startup: Pick<EligibilityStartup, "industry" | "oneLiner">): boolean {
  const text = normName(`${startup.industry} ${startup.oneLiner}`);
  return (blocked ?? []).some((d) => phraseIn(text, d));
}

export function domainMatches(pref: string, startup: Pick<EligibilityStartup, "industry" | "oneLiner">): boolean {
  const text = normName(`${startup.industry} ${startup.oneLiner}`);
  const p = normName(pref);
  if (!p) return true;
  if (phraseIn(text, p)) return true;
  for (const group of DOMAIN_GROUPS) {
    if (group.some((g) => normName(g) === p) || (p.endsWith("s") && group.some((g) => normName(g) === p.slice(0, -1)))) {
      if (group.some((g) => phraseIn(text, g))) return true;
    }
  }
  return false;
}

/** Applies eligibility to a list and returns the eligible items plus reason counts. */
export function applyEligibility<T>(
  items: T[],
  check: (t: T) => ReturnType<typeof eligibility>,
): { eligible: T[]; filtered: Array<{ item: T; reason: FilterReason }>; filteredBy: Record<string, number> } {
  const eligible: T[] = [];
  const filtered: Array<{ item: T; reason: FilterReason }> = [];
  const filteredBy: Record<string, number> = {};
  for (const it of items) {
    const r = check(it);
    if (r.ok) eligible.push(it);
    else {
      filtered.push({ item: it, reason: r.reason });
      filteredBy[r.reason] = (filteredBy[r.reason] ?? 0) + 1;
    }
  }
  return { eligible, filtered, filteredBy };
}
