/**
 * View types for the two portals. Identity never leaves the server before the student approves.
 *
 * Structural guarantees:
 * - Founder views are built field by field from explicit picks. Nothing is spread from a server row,
 *   so a new server-side field (studentId, a source URL) can never ride along by accident.
 * - Evidence is referenced by role-scoped opaque refs, never by the real evidence id.
 * - `revealed` (name, email, links, quotes) is filled only when the intro status is "approved".
 * - `assertNoIdentity` serializes the finished view and checks it against the student's identifying strings.
 */
import type { CompanyCard } from "../core/company-card";
import type { IntroEnding } from "../intros/lines";
import type { FounderNoteView } from "../learning/lines";
import type { Activity, CheckIn, EvidenceKind, EvidencePreview, FounderFeedback, Intro, RequirementResult, Role, Startup, Trust, WhyLine } from "../core/types";
import { dropRestatements, stripEvidenceMarkers, verbFirst } from "./lint";
import { evidenceRef } from "./preview";

/* ---------- server-side stored shapes (never sent to the startup portal as-is) ---------- */

export interface StoredWhyLine {
  text: string;
  evidenceIds: string[]; // real ids, server only
}

export interface StoredPreview {
  kind: EvidenceKind;
  trust: Trust;
  description: string;
  sourceType: string;
  /** From a private repo: never a link or a title, before or after an intro. */
  privateSource?: boolean;
}

export interface CandidateRecord {
  id: string;
  matchRunId: string;
  roleId: string;
  studentId: string;
  alias: string;
  rank: number;
  score: number;
  workFit: number;
  mutualFit: number | null;
  verdict: "shortlisted" | "qualified_not_selected" | "below_bar" | "filtered" | "withdrawn";
  filterReason: string | null;
  headline: string;
  why: StoredWhyLine[];
  gaps: string[];
  requirementResults: RequirementResult[];
  previews: Record<string, StoredPreview>; // real evidence id -> anonymized preview
  /** The kinds of work the search found both sides want. Server only; founder views take it through cardViewFor. */
  sharedActivities?: Activity[];
}

export interface RevealedEvidence {
  title: string;
  url: string | null;
  locator: string;
  quote: string;
  claim: string;
  /** From a private repo: the title is "Private repo" and the link, file and quote stay empty after an intro too. */
  privateSource?: boolean;
}

export interface RevealedIdentity {
  name: string;
  email: string;
  classYear: number;
  major: string;
  /** Their photo (src/core/photos.ts), set only with the name. */
  photo?: string | null;
}

/* ---------- founder views ---------- */

export interface FounderFeedbackView {
  verdict: FounderFeedback["verdict"];
  reason: string;
  requirementId: string | null;
  usedInMatching: boolean;
  why: string | null;
  /** The founder said it was about something the role doesn't list yet. */
  notListed?: boolean;
  /** The line under the saved answer, and the notes Patron learned from it. */
  line?: string;
  notes?: FounderNoteView[];
}

export interface FounderCandidate {
  /** Fictional profiles are labeled even before the identity is revealed. */
  sample?: boolean;
  id: string;
  matchRunId: string;
  roleId: string;
  alias: string;
  rank: number;
  score: number;
  workFit: number;
  mutualFit: number | null;
  verdict: CandidateRecord["verdict"];
  filterReason: string | null;
  headline: string;
  why: WhyLine[];
  gaps: string[];
  requirementResults: RequirementResult[]; // evidenceIds are role-scoped refs
  feedback: FounderFeedbackView | null;
  intro: { id: string; status: Intro["status"]; stage: Intro["stage"] } | null;
  revealed: RevealedIdentity | null;
  /** Set when the student can no longer be shown to this startup; the card then carries no reasons. Optional for older mocks. */
  unavailable?: string | null;
  /** True only for an approved intro whose student is still published: the "See full profile" button. */
  canViewProfile?: boolean;
  /** Set when lines on this card rested on a private repo the student removed or Patron can't open now. */
  sourceNote?: string | null;
  /**
   * Which of the kinds of work the student wants to do more of this role involves (src/core/activities.ts), as saved
   * by the search. Only the shared ones, with no hint of how many others there are. null when there are none, so the
   * founder can't tell "picked nothing" from "picked other things", or when the student can't be shown.
   */
  wants?: Activity[] | null;
}

export interface FounderIntro {
  id: string;
  status: Intro["status"];
  stage: Intro["stage"];
  founderNote: string | null;
  requestedAt: string;
  respondedAt: string | null;
  role: { id: string; title: string };
  candidate: { id: string; alias: string; headline: string; why: WhyLine[]; gaps: string[] };
  checkIns: { startup: { worthContinuing: boolean; note: string } | null; student: { worthContinuing: boolean } | null };
  revealed: RevealedIdentity | null;
  canViewProfile: boolean;
  /** Set when the student can no longer be shown to this startup (withdrew, blocked, unpublished, preferences changed). */
  unavailable?: string | null;
  /** Why an intro stayed closed at the cap, or why an unanswered request was withdrawn when its role closed. */
  closedNote?: string | null;
  /** Set when lines on this intro rested on a private repo the student removed or Patron can't open now. */
  sourceNote?: string | null;
  /**
   * The outcome row behind the current stage when the founder can undo it, else null. Pass it to undoOutcome so a
   * stale tab cannot undo a stage someone recorded again after this view was loaded.
   */
  stageOutcomeId?: string | null;
  /**
   * How the intro ended before a hire, when it did (src/intros/lines.ts). `reason` is the founder's own words and only
   * ever reaches this founder; it is "" when the student is barred from this startup.
   */
  ending?: (IntroEnding & { reason: string; requirementId: string | null; notListed: boolean; line?: string; notes?: FounderNoteView[] }) | null;
  /**
   * What made the hire, in the founder's words, once the intro ended in a hire. `asked` is false until they answer
   * or skip. null when nothing was hired, or the student can no longer be shown to this startup.
   */
  hire?: { asked: boolean; reason: string; requirementId: string | null; notListed: boolean; line: string; notes: FounderNoteView[] } | null;
}

export interface FounderViewContext {
  approved: boolean;
  identity: RevealedIdentity | null; // used only when approved
  revealedEvidence: Map<string, RevealedEvidence> | null; // used only when approved
  feedback: FounderFeedbackView | null;
  intro: { id: string; status: Intro["status"]; stage: Intro["stage"] } | null;
  unavailable?: string | null;
  wants?: Activity[] | null;
}

function previewView(roleId: string, evidenceId: string, p: StoredPreview | undefined, ctx: FounderViewContext): EvidencePreview | null {
  if (!p) return null;
  const rev = ctx.approved ? ctx.revealedEvidence?.get(evidenceId) ?? null : null;
  return {
    evidenceId: evidenceRef(roleId, evidenceId),
    kind: p.kind,
    trust: p.trust,
    description: p.description,
    sourceType: p.sourceType,
    revealed: rev ? { title: rev.title, url: rev.url, locator: rev.locator, quote: rev.quote, claim: rev.claim } : null,
    ...(p.privateSource || rev?.privateSource ? { privateSource: true } : {}),
  };
}

export function founderWhy(c: Pick<CandidateRecord, "roleId" | "why" | "previews">, ctx: FounderViewContext): WhyLine[] {
  const out: WhyLine[] = [];
  for (const line of dropRestatements(c.why)) {
    const evidence = line.evidenceIds
      .map((id) => previewView(c.roleId, id, c.previews[id], ctx))
      .filter((x): x is EvidencePreview => x !== null);
    if (evidence.length) out.push({ text: stripEvidenceMarkers(line.text), evidence });
  }
  return out;
}

export function buildFounderCandidate(c: CandidateRecord, ctx: FounderViewContext): FounderCandidate {
  const approved = ctx.approved;
  return {
    id: c.id,
    matchRunId: c.matchRunId,
    roleId: c.roleId,
    alias: c.alias,
    rank: c.rank,
    score: c.score,
    workFit: c.workFit,
    mutualFit: c.mutualFit,
    verdict: c.verdict,
    filterReason: c.filterReason,
    headline: c.headline === null || c.headline === undefined ? c.headline : stripEvidenceMarkers(c.headline),
    why: founderWhy(c, ctx),
    gaps: c.gaps.map(stripEvidenceMarkers),
    requirementResults: c.requirementResults.map((r) => ({
      requirementId: r.requirementId,
      level: r.level,
      evidenceIds: r.evidenceIds.map((id) => evidenceRef(c.roleId, id)),
      note: verbFirst(stripEvidenceMarkers(r.note ?? "")),
    })),
    feedback: ctx.feedback
      ? {
          verdict: ctx.feedback.verdict,
          reason: ctx.feedback.reason,
          requirementId: ctx.feedback.requirementId,
          usedInMatching: ctx.feedback.usedInMatching,
          why: ctx.feedback.why,
          ...(ctx.feedback.line !== undefined ? { notListed: !!ctx.feedback.notListed, line: ctx.feedback.line, notes: ctx.feedback.notes ?? [] } : {}),
        }
      : null,
    intro: ctx.intro ? { id: ctx.intro.id, status: ctx.intro.status, stage: ctx.intro.stage } : null,
    revealed: approved && ctx.identity ? { name: ctx.identity.name, email: ctx.identity.email, classYear: ctx.identity.classYear, major: ctx.identity.major, photo: ctx.identity.photo ?? null } : null,
    unavailable: ctx.unavailable ?? null,
    wants: ctx.wants?.length && !ctx.unavailable ? [...ctx.wants] : null,
  };
}

export function buildFounderIntro(
  intro: Pick<Intro, "id" | "status" | "stage" | "founderNote" | "requestedAt" | "respondedAt">,
  role: Pick<Role, "id" | "title">,
  c: CandidateRecord,
  checkIns: Pick<CheckIn, "side" | "worthContinuing" | "note">[],
  ctx: FounderViewContext,
): FounderIntro {
  const approved = intro.status === "approved" && ctx.approved;
  const viewCtx = { ...ctx, approved };
  const s = checkIns.find((x) => x.side === "startup");
  const st = checkIns.find((x) => x.side === "student");
  return {
    id: intro.id,
    status: intro.status,
    stage: intro.stage,
    founderNote: intro.founderNote,
    requestedAt: intro.requestedAt,
    respondedAt: intro.respondedAt,
    role: { id: role.id, title: role.title },
    candidate: { id: c.id, alias: c.alias, headline: c.headline, why: founderWhy(c, viewCtx), gaps: [...c.gaps] },
    checkIns: {
      startup: s ? { worthContinuing: s.worthContinuing, note: s.note } : null,
      // The student's note stays private; the founder sees only the yes/no.
      student: st ? { worthContinuing: st.worthContinuing } : null,
    },
    revealed: approved && ctx.identity ? { name: ctx.identity.name, email: ctx.identity.email, classYear: ctx.identity.classYear, major: ctx.identity.major, photo: ctx.identity.photo ?? null } : null,
    canViewProfile: approved && !ctx.unavailable,
    unavailable: ctx.unavailable ?? null,
  };
}

/* ---------- student view ---------- */

export interface StudentIntro {
  id: string;
  /** Inbox grouping. A request the startup withdrew when closing a role also goes under closed here. */
  status: Intro["status"];
  stage: Intro["stage"];
  founderNote: string | null;
  requestedAt: string;
  respondedAt: string | null;
  /** "Sapien, a Series A enterprise finance startup, wants to meet you." */
  message: string;
  startup: Pick<Startup, "id" | "name" | "oneLiner" | "stage" | "industry" | "headcount" | "website" | "isSample" | "logo">;
  role: { id: string; title: string; type: Role["type"]; location: string; summary: string; outcomes: string[] };
  /** Why they might be interested, what might not suit them and what's still unknown. Only the student reads it. */
  company: CompanyCard;
  /** Which of the student's own work caught the founder's eye: the why-lines with their real evidence. */
  caughtEye: Array<{
    line: string;
    evidence: Array<{ evidenceId: string; claim: string; quote: string; workLabel: string | null; artifactTitle: string; url: string | null; sourceLabel: string | null }>;
  }>;
  checkIn: { mine: { worthContinuing: boolean; note: string } | null; theirs: { worthContinuing: boolean } | null };
  activeIntros: number;
  cap: number;
  canApprove: boolean;
  /** Who ended the intro and at which stage, when it ended before a hire. Never the founder's reason. */
  ending?: (IntroEnding & { beforeAnswer?: true }) | null;
  /** Sent from a visitor's own copy of a sample startup (src/core/sample-copies.ts). Its owner may answer it for a sample student. */
  fromCopy?: boolean;
}

/* ---------- leak guard ---------- */

export class IdentityLeakError extends Error {}

/**
 * Throws if any identifying string appears anywhere in the serialized view. `identifying` is either a list matched
 * case-insensitively, or { strings, exact } where `exact` is matched case-sensitively (proper nouns that are also
 * ordinary words).
 */
export function assertNoIdentity(view: unknown, identifying: string[] | { strings: string[]; exact: string[] }): void {
  const json = JSON.stringify(view);
  const lists: Array<[string[], string]> = Array.isArray(identifying) ? [[identifying, "iu"]] : [[identifying.strings, "iu"], [identifying.exact, "u"]];
  for (const [list, flags] of lists) {
    for (const raw of list) {
      const s = (raw ?? "").trim();
      if (s.length < 3) continue;
      const re = new RegExp(`(?<![\\p{L}\\p{N}])${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, flags);
      if (re.test(json)) throw new IdentityLeakError(`Founder view would leak an identifying string`);
    }
  }
}

/** Identifying strings for one student: id, name and its parts, email, photo file, handles and source URLs/hosts. */
export function identifyingStrings(p: { studentId: string; name: string; email: string; handles: string[]; urls: string[]; photo?: string | null }): string[] {
  const parts = p.name.split(/\s+/).filter((x) => x.length >= 3);
  const hosts = p.urls
    .map((u) => {
      try {
        return new URL(u).host.replace(/^www\./, "");
      } catch {
        return null;
      }
    })
    .filter((h): h is string => !!h && !["github.com", "vercel.app"].includes(h));
  const photo = p.photo ? [p.photo, p.photo.split("/").pop()!.replace(/\.[a-z0-9]+$/i, "")] : [];
  return [p.studentId, p.name, ...parts, p.email, p.email.split("@")[0], ...photo, ...p.handles, ...p.urls, ...hosts];
}
