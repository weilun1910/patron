/**
 * One answer to "may this startup still see this student, and which of their evidence is still visible?",
 * used by every founder read: shortlist cards, intro lists, intro detail and the revealed profile.
 *
 * - barred: the student withdrew from or blocked this startup, or left Patron. The founder gets nothing about them:
 *   no identity, no reasons, no links, quotes or source labels. This holds for intros approved or closed earlier.
 * - unavailable: the student unpublished, or their preferences no longer fit this startup and role (role type,
 *   stage, industry). Cards and pending intros stop showing reasons and cannot be requested. Intros the student
 *   already approved keep the contact details they consented to, but the full profile is only shown while published.
 *   A dealbreaker about what working there is like is not checked here, only when a search runs. A founder can edit
 *   what they say it's like, so a card that vanished on an edit would show them what that student rules out. The
 *   student sees the clash on the request instead (src/core/company-card.ts).
 * - visible: evidence under visible work from sources the student still allows. Anything citing other evidence is
 *   left out of every view.
 */
import type { RequirementResult, RoleType } from "../core/types";
import { domainMatches, inBlockedDomain, isBlocked, type EligibilityStartup } from "../match/eligibility";
import { visibleEvidenceIds, type StudentBundle } from "../match/store";
import type { CandidateRecord } from "../match/views";

export interface StudentAccess {
  barred: string | null;
  unavailable: string | null;
  visible: Set<string>;
}

/** What a founder is told when a student can no longer be shown. Never says why (withdrew, blocked, unpublished). */
export const NOT_AVAILABLE = "This student is no longer available to your startup.";

export function studentAccess(
  b: StudentBundle | undefined,
  startup: EligibilityStartup,
  role: { type: RoleType } | null,
  withdrawnFrom: Set<string>,
): StudentAccess {
  if (!b) return { barred: "Student no longer on Patron", unavailable: "Student no longer on Patron", visible: new Set() };
  const p = b.student.preferences ?? ({} as StudentBundle["student"]["preferences"]);
  const visible = visibleEvidenceIds(b);
  if (withdrawnFrom.has(startup.id)) return { barred: "Student withdrew from this startup", unavailable: "Student withdrew from this startup", visible };
  if (isBlocked(p.blockedCompanies ?? [], startup)) return { barred: "Student blocked this startup", unavailable: "Student blocked this startup", visible };
  let unavailable: string | null = null;
  const openTo = p.openTo && p.openTo.length ? p.openTo : (["internship", "full_time"] as RoleType[]);
  if (!b.student.published) unavailable = "Student unpublished their profile";
  else if (role && !openTo.includes(role.type)) unavailable = "Student is no longer open to this kind of role";
  else if ((p.stages ?? []).length && !p.stages.includes(startup.stage)) unavailable = "Startup stage is now outside the student's preferences";
  else if ((p.domains ?? []).length && !p.domains.some((d) => domainMatches(d, startup))) unavailable = "Startup industry is now outside the student's preferences";
  else if (inBlockedDomain(p.blockedDomains, startup)) unavailable = "Startup industry is now outside the student's preferences";
  return { barred: null, unavailable, visible };
}

/** Every evidence id a card cites: why lines and requirement results. */
export function citedEvidenceIds(c: Pick<CandidateRecord, "why" | "requirementResults">): string[] {
  return [...new Set([...c.why.flatMap((w) => w.evidenceIds), ...c.requirementResults.flatMap((r) => r.evidenceIds)])];
}

/**
 * The card limited to evidence that is visible now: why lines citing anything hidden are dropped whole (their text
 * is about that work) and previews of hidden evidence go. A requirement whose judgment cited anything now hidden
 * loses that judgment: level 0 with no evidence and no note ("not shown"), because the level and the note were both
 * about work that includes the hidden part. A real level 0 always carries a note, so level 0 with an empty note
 * reads as "not shown".
 */
export function visibleOnly<T extends Pick<CandidateRecord, "why" | "previews" | "requirementResults">>(c: T, visible: Set<string>): T {
  const why = c.why.filter((w) => w.evidenceIds.length > 0 && w.evidenceIds.every((id) => visible.has(id)));
  const previews = Object.fromEntries(Object.entries(c.previews).filter(([id]) => visible.has(id)));
  const requirementResults: RequirementResult[] = c.requirementResults.map((r) => {
    const ids = r.evidenceIds.filter((id) => visible.has(id));
    if (ids.length < r.evidenceIds.length) return { ...r, level: 0 as const, evidenceIds: [], note: "" };
    return { ...r, evidenceIds: ids };
  });
  return { ...c, why, previews, requirementResults };
}

/** The card with every reason removed, for founders who may no longer see this student. */
export function withoutReasons<T extends Pick<CandidateRecord, "why" | "previews" | "requirementResults" | "headline" | "gaps">>(c: T): T {
  return {
    ...c,
    headline: "",
    why: [],
    gaps: [],
    previews: {},
    requirementResults: c.requirementResults.map((r) => ({ ...r, level: 0 as const, evidenceIds: [], note: "" })),
  };
}
