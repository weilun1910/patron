/**
 * Intros, feedback, check-ins, outcomes, view log, consent re-checks and the founder/student views.
 * Identity leaves the server only through `buildFounderCandidate` / `buildFounderIntro` with approved = true.
 */
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Ai } from "../ai/gemini";
import { cleanActivities, readSavedWants } from "../core/activities";
import { companyCard } from "../core/company-card";
import { id as newId } from "../core/ids";
import type { Activity, CheckIn, Intro, LogoRef, ProfileGraph, Role, RoleSpec, RoleType, Startup, StudentPreferences, ViewLog } from "../core/types";
import { db, ready } from "../db/client";
import { candidates, checkIns, founderFeedback, intros, matchRuns, outcomeReasons, outcomes, roles, startups, viewLogs, withdrawals } from "../db/schema/matching";
import { students } from "../db/schema/profile";
import { domainMatches, isBlocked, type EligibilityStartup } from "../match/eligibility";
import { identityFor, loadBundles, visibleEvidenceIds, WORK_NODE_TYPES, type StudentBundle } from "../match/store";
import { assertNoPrivate, PRIVATE_SOURCE_TYPE, storedPrivateIdentity } from "../core/private-evidence";
import { headlinePrefix } from "../match/preview";
import {
  assertNoIdentity,
  buildFounderCandidate,
  buildFounderIntro,
  identifyingStrings,
  type CandidateRecord,
  type FounderCandidate,
  type FounderFeedbackView,
  type FounderIntro,
  type RevealedEvidence,
  type RevealedIdentity,
  type StudentIntro,
} from "../match/views";
import { citedEvidenceIds, NOT_AVAILABLE, studentAccess, visibleOnly, withoutReasons, type StudentAccess } from "./access";
import { ENDED_BY, ENDED_REASON, LEFT_LINE, LEFT_REASON, cancelledByRoleClose, isEndedReason, type EndedBy, type IntroEnding } from "./lines";
import { detachSource, learnFrom, reasonResults, type LearnOpts, type ReasonItem } from "../learning/learn";
import type { NoteResult } from "../learning/lines";
import { assertApproved, assertCanApprove, furthest, INTRO_CAP, introMessage } from "./rules";
import { isCopy } from "../core/sample-copies";
import { logoOf } from "../core/logos";
import { photoOf } from "../core/photos";
import { activeIntrosFor, introsSeen, seerForStartup, type Seer } from "./sandbox";
import { CLOSED_REQUEST } from "../roles/lifecycle";

type CandidateRow = typeof candidates.$inferSelect;
type IntroRow = typeof intros.$inferSelect;

export function toRecord(c: CandidateRow): CandidateRecord {
  return {
    id: c.id,
    matchRunId: c.matchRunId,
    roleId: c.roleId,
    studentId: c.studentId,
    alias: c.alias,
    rank: c.rank,
    score: c.score,
    workFit: c.workFit,
    mutualFit: c.mutualFit,
    verdict: c.verdict as CandidateRecord["verdict"],
    filterReason: c.filterReason,
    headline: c.headline,
    why: c.why ?? [],
    gaps: c.gaps ?? [],
    requirementResults: c.requirementResults ?? [],
    previews: (c.previews ?? {}) as CandidateRecord["previews"],
    sharedActivities: readSavedWants(c.debug?.wants)?.shared ?? [],
  };
}

export function toIntro(i: IntroRow): Intro {
  return {
    id: i.id,
    candidateId: i.candidateId,
    roleId: i.roleId,
    startupId: i.startupId,
    studentId: i.studentId,
    status: i.status as Intro["status"],
    founderNote: i.founderNote,
    requestedAt: i.requestedAt.toISOString(),
    respondedAt: i.respondedAt ? i.respondedAt.toISOString() : null,
    stage: i.stage as Intro["stage"],
  };
}

/* ---------- consent re-check ---------- */

type AccessStartup = EligibilityStartup;
type StartupForConsent = Omit<AccessStartup, "stage"> & { stage: string };
const accessStartup = (s: StartupForConsent): AccessStartup => ({
  id: s.id,
  name: s.name,
  previousNames: s.previousNames,
  domain: s.domain,
  website: s.website,
  stage: s.stage as Startup["stage"],
  industry: s.industry,
  oneLiner: s.oneLiner,
});

/** Why a card can no longer be shown or requested, or null when it still can. Checks every evidence id the card cites. */
export function consentProblem(c: CandidateRecord, access: StudentAccess): string | null {
  if (access.barred) return access.barred;
  if (access.unavailable) return access.unavailable;
  if (citedEvidenceIds(c).some((id) => !access.visible.has(id))) return "Student hid or removed work this card relied on";
  return null;
}

/** What a card with no intro of its own says when the student declined this startup on another role. */
export const DECLINED_BEFORE = "Student declined an introduction with this startup before";

/**
 * Loads what the access check needs for a set of students and one startup. On top of `studentAccess`, a card with no
 * intro of its own is unavailable once the student has declined this startup on another role (matching's
 * "declined_before" rule), so an older card cannot bring the startup back. Intros that already exist are untouched.
 */
async function accessFor(studentIds: string[], startup: AccessStartup, roleTypes: Map<string, RoleType>, q: typeof db | Tx = db) {
  const ids = [...new Set(studentIds)];
  const [bundles, wd, ins] = ids.length
    ? await Promise.all([
        loadBundles(ids, q),
        q.select().from(withdrawals).where(and(inArray(withdrawals.studentId, ids), eq(withdrawals.startupId, startup.id))),
        q.select({
          studentId: intros.studentId, roleId: intros.roleId, status: intros.status,
          stage: intros.stage, closedReason: intros.closedReason, respondedAt: intros.respondedAt,
        }).from(intros).where(and(inArray(intros.studentId, ids), eq(intros.startupId, startup.id))),
      ])
    : [[], [], []];
  const byStudent = new Map(bundles.map((b) => [b.student.id, b]));
  const withdrawn = new Set(wd.map((w) => w.studentId));
  const declinedElsewhere = (studentId: string, roleId: string | null) => {
    const mine = ins.filter((i) => i.studentId === studentId);
    if (roleId && mine.some((i) => i.roleId === roleId && !cancelledByRoleClose(i))) return false;
    return mine.some((i) => i.status === "declined");
  };
  return {
    bundle: (studentId: string) => byStudent.get(studentId),
    access: (studentId: string, roleId: string | null): StudentAccess => {
      const a = studentAccess(byStudent.get(studentId), startup, roleId && roleTypes.has(roleId) ? { type: roleTypes.get(roleId)! } : null, withdrawn.has(studentId) ? new Set([startup.id]) : new Set());
      return !a.barred && !a.unavailable && declinedElsewhere(studentId, roleId) ? { ...a, unavailable: DECLINED_BEFORE } : a;
    },
  };
}

/** The kinds of work each role's founder confirmed, for the line on a card. */
async function roleActivitiesFor(roleIds: string[], q: typeof db | Tx = db): Promise<Map<string, Activity[]>> {
  const ids = [...new Set(roleIds)];
  const rows = ids.length ? await q.select({ id: roles.id, spec: roles.spec }).from(roles).where(inArray(roles.id, ids)) : [];
  return new Map(rows.map((r) => [r.id, cleanActivities((r.spec as RoleSpec | null)?.activities)]));
}

async function roleTypesFor(roleIds: string[], q: typeof db | Tx = db): Promise<Map<string, RoleType>> {
  const ids = [...new Set(roleIds)];
  const rows = ids.length ? await q.select({ id: roles.id, type: roles.type }).from(roles).where(inArray(roles.id, ids)) : [];
  return new Map(rows.map((r) => [r.id, r.type as RoleType]));
}

/**
 * Re-checks consent for shortlisted cards and returns the ones that may be shown and requested now. Cards with an
 * approved or closed intro (protectedIds) keep their place unless the student has since withdrawn from or blocked
 * the startup. Only a bar (withdrawal or block) is written to the card as "withdrawn"; the other problems (unpublished,
 * preferences changed, cited work hidden) are applied at read time only, so a student who republishes or shows the
 * work again comes back, and a profile rebuild that briefly re-points evidence at new work nodes cannot retire cards.
 */
export async function recheckConsent(rows: CandidateRow[], startup: StartupForConsent, protectedIds: Set<string> = new Set(), q: typeof db | Tx = db): Promise<CandidateRow[]> {
  if (!rows.length) return [];
  const acc = await accessFor(rows.map((r) => r.studentId), accessStartup(startup), await roleTypesFor(rows.map((r) => r.roleId), q), q);
  const keep: CandidateRow[] = [];
  for (const r of rows) {
    const a = acc.access(r.studentId, r.roleId);
    if (protectedIds.has(r.id)) {
      if (!a.barred) keep.push(r);
      continue;
    }
    const problem = consentProblem(toRecord(r), a);
    if (!problem) keep.push(r);
    else if (a.barred) await q.update(candidates).set({ verdict: "withdrawn", filterReason: problem, withdrawnAt: new Date() }).where(eq(candidates.id, r.id));
  }
  return keep;
}

/* ---------- identity guard on Patron-written text ---------- */

/**
 * `sourceType` on an evidence preview is one of Patron's own fixed labels ("GitHub repo", "Live site"), never the
 * student's words, so it isn't checked. Without this, a student with a project called "a GitHub app" lost every
 * line that cited a GitHub repo.
 */
const withoutSourceType = (value: unknown): unknown =>
  value === undefined ? value : JSON.parse(JSON.stringify(value, (k, x) => (k === "sourceType" ? undefined : x)));

function leaks(value: unknown, terms: GuardTerms): boolean {
  try {
    assertNoIdentity(withoutSourceType(value), terms);
    return false;
  } catch {
    return true;
  }
}

/**
 * The last identity check on an anonymous card. Only the text Patron wrote is checked (headline, why lines with their
 * previews, gaps, requirement notes, the feedback explanation); the founder's own words are theirs. A field that would
 * leak is blanked, or the line dropped, and the card is still returned: a founder never loses a row to the guard.
 */
export function guardCard(view: FounderCandidate, terms: GuardTerms): FounderCandidate {
  const v: FounderCandidate = { ...view };
  const blanked: string[] = [];
  if (leaks(v.headline, terms)) {
    v.headline = "";
    blanked.push("headline");
  }
  const why = v.why.filter((w) => !leaks(w, terms));
  if (why.length !== v.why.length) blanked.push(`${v.why.length - why.length} why line(s)`);
  v.why = why;
  const gaps = v.gaps.filter((g) => !leaks(g, terms));
  if (gaps.length !== v.gaps.length) blanked.push("gap(s)");
  v.gaps = gaps;
  v.requirementResults = v.requirementResults.map((r) => (r.note && leaks(r.note, terms) ? (blanked.push(`note ${r.requirementId}`), { ...r, note: "" }) : r));
  if (v.feedback?.why && leaks(v.feedback.why, terms)) {
    v.feedback = { ...v.feedback, why: null };
    blanked.push("feedback explanation");
  }
  // A note was checked against the person whose reason made it. One this card only added to was checked against
  // someone else, so it's checked here too.
  if (v.feedback?.notes?.some((n) => leaks(n.text, terms))) {
    v.feedback = { ...v.feedback, notes: v.feedback.notes.filter((n) => !leaks(n.text, terms)) };
    blanked.push("feedback note");
  }
  const patronText = { alias: v.alias, headline: v.headline, why: v.why, gaps: v.gaps, notes: v.requirementResults.map((r) => r.note), filterReason: v.filterReason, unavailable: v.unavailable, fbWhy: v.feedback?.why ?? null };
  if (leaks(patronText, terms)) {
    Object.assign(v, { headline: "", why: [], gaps: [], requirementResults: v.requirementResults.map((r) => ({ ...r, note: "" })) });
    blanked.push("everything but the alias and status");
  }
  if (blanked.length) console.error(`[intros] blanked ${blanked.join(", ")} on card ${v.id}: it would have identified the student`);
  return v;
}

/** The same guard for an intro: Patron's card text is checked, the founder's note and check-in note are not. */
export function guardIntro(view: FounderIntro, terms: GuardTerms): FounderIntro {
  const c = { ...view.candidate };
  const blanked: string[] = [];
  if (leaks(c.headline, terms)) {
    c.headline = "";
    blanked.push("headline");
  }
  const why = c.why.filter((w) => !leaks(w, terms));
  if (why.length !== c.why.length) blanked.push(`${c.why.length - why.length} why line(s)`);
  c.why = why;
  const gaps = c.gaps.filter((g) => !leaks(g, terms));
  if (gaps.length !== c.gaps.length) blanked.push("gap(s)");
  c.gaps = gaps;
  if (leaks({ alias: c.alias, headline: c.headline, why: c.why, gaps: c.gaps, unavailable: view.unavailable ?? null }, terms)) {
    Object.assign(c, { headline: "", why: [], gaps: [] });
    blanked.push("everything but the alias and status");
  }
  if (blanked.length) console.error(`[intros] blanked ${blanked.join(", ")} on intro ${view.id}: it would have identified the student`);
  return { ...view, candidate: c };
}

/** The smallest intro view a founder can act on: alias, status and their own note. Used only if the full view fails. */
function minimalIntroView(r: IntroRow, role: { id: string; title: string }, c: CandidateRow): FounderIntro {
  return {
    id: r.id,
    status: r.status as Intro["status"],
    stage: r.stage as Intro["stage"],
    founderNote: r.founderNote,
    requestedAt: r.requestedAt.toISOString(),
    respondedAt: r.respondedAt ? r.respondedAt.toISOString() : null,
    role,
    candidate: { id: c.id, alias: c.alias, headline: "", why: [], gaps: [] },
    checkIns: { startup: null, student: null },
    revealed: null,
    canViewProfile: false,
    unavailable: null,
  };
}

/* ---------- founder views ---------- */

export function revealedEvidenceFor(b: StudentBundle): Map<string, RevealedEvidence> {
  const vis = visibleEvidenceIds(b);
  const art = new Map(b.artifacts.map((a) => [a.id, a]));
  const m = new Map<string, RevealedEvidence>();
  for (const e of b.evidence) {
    if (!vis.has(e.id)) continue;
    const a = art.get(e.artifactId);
    // A private repo stays closed after an intro: the founder gets the checked claim and nothing to open.
    if (e.isPrivate || a?.isPrivate) m.set(e.id, { title: PRIVATE_SOURCE_TYPE, url: null, locator: "", quote: "", claim: e.claim, privateSource: true });
    else m.set(e.id, { title: a?.title ?? "", url: a?.url ?? null, locator: e.locator, quote: e.quote, claim: e.claim });
  }
  return m;
}

/** Shown when a card's lines rested on private work the student took back. */
export const PRIVATE_REMOVED = "The student removed a source some of this relied on, so those lines are gone.";
/** Shown while Patron can't open a private repo a card's lines rested on. */
export const PRIVATE_UNREADABLE = "Patron can’t open a source some of this relied on right now, so those lines are hidden.";

/**
 * When a card cited private work that is no longer visible (the student removed the repo, left an item out, or
 * Patron lost access), the lines citing it are already gone (visibleOnly). The headline was written from everything
 * at once, so it falls back to the class year and field, and the founder gets a plain line saying why.
 */
export function dropRemovedPrivate(c: CandidateRecord, visible: Set<string>, b: StudentBundle | undefined): { record: CandidateRecord; note: string | null } {
  const record = visibleOnly(c, visible);
  const gone = Object.entries(c.previews ?? {}).filter(([id, p]) => p.privateSource && !visible.has(id)).map(([id]) => id);
  if (!gone.length) return { record, note: null };
  const unreadable =
    !!b &&
    gone.every((id) => {
      const e = b.evidence.find((x) => x.id === id);
      const a = e && b.artifacts.find((x) => x.id === e.artifactId);
      const s = a && b.sources.find((x) => x.id === a.sourceId);
      return !!s && s.status === "no_access" && e!.review !== "hidden";
    });
  // Keep the class year and field exactly as the card had them ("Junior, engineering.").
  const prefix = /^[^.]{3,60}\./.exec(c.headline ?? "")?.[0] ?? (b ? `${headlinePrefix(b.student.classYear, b.student.major)}.` : "");
  return { record: { ...record, headline: prefix }, note: unreadable ? PRIVATE_UNREADABLE : PRIVATE_REMOVED };
}

/**
 * The private repo guard on a founder view, approved or not: any string that would give the student's private repos
 * away is cleared. The approved private claims are what a founder may read, so their words are allowed. Contact
 * details the student consented to and the founder's own words are left as they are.
 */
const GUARD_SKIP = ["revealed", "founderNote", "checkIns", "feedback", "role", "student.name", "student.email", "student.major"];
export function guardPrivate<V>(view: V, b: StudentBundle | undefined): V {
  if (!b || !b.artifacts.some((a) => a.isPrivate)) return view;
  const id = storedPrivateIdentity(b);
  const allowed = b.evidence.filter((e) => e.isPrivate && (e.review ?? "approved") === "approved").map((e) => e.claim);
  return assertNoPrivate(view, id, allowed, GUARD_SKIP).view;
}

async function founderContextFor(rows: CandidateRow[]): Promise<{
  feedback: Map<string, FounderFeedbackView>;
  introByCandidate: Map<string, IntroRow>;
  introByStudentRole: Map<string, IntroRow>;
}> {
  const ids = rows.map((r) => r.id);
  const studentIds = [...new Set(rows.map((r) => r.studentId))];
  const roleIds = [...new Set(rows.map((r) => r.roleId))];
  const [fb, ins] = await Promise.all([
    ids.length ? db.select().from(founderFeedback).where(inArray(founderFeedback.candidateId, ids)) : [],
    studentIds.length ? db.select().from(intros).where(and(inArray(intros.studentId, studentIds), inArray(intros.roleId, roleIds))) : [],
  ]);
  const results = await reasonResults(fb.map((f) => ({ src: { kind: "feedback" as const, id: f.id }, moment: f.verdict === "would_interview" ? ("yes" as const) : ("pass" as const), row: f })));
  return {
    feedback: new Map(
      fb.map((f) => {
        const r = results.get(`feedback:${f.id}`);
        return [f.candidateId, { verdict: f.verdict as FounderFeedbackView["verdict"], reason: f.reason, requirementId: f.requirementId, usedInMatching: f.usedInMatching, why: f.why, notListed: f.notListed, line: r?.line ?? "", notes: r?.notes ?? [] }];
      }),
    ),
    introByCandidate: new Map(ins.map((i) => [i.candidateId, i])),
    introByStudentRole: new Map(ins.map((i) => [`${i.studentId}:${i.roleId}`, i])),
  };
}

/** Approved means identity may be shown. Closed intros keep what was already revealed, unless the student has since withdrawn or blocked. */
const revealedStatus = (s: string) => s === "approved" || s === "closed";

/**
 * Who the student is, for a founder after they approve: the one place a founder's view gets a name or a photo. Read
 * from the student's row each time, so a name, email or photo the student changes since shows here too.
 */
const identityOf = (b: StudentBundle): RevealedIdentity => ({ name: b.student.name, email: b.student.email, classYear: b.student.classYear, major: b.student.major, photo: photoOf(b.student) });

/** Founder cards for rows already past `recheckConsent`. Every card is built against the student's access right now. */
export async function founderCandidates(rows: CandidateRow[]): Promise<FounderCandidate[]> {
  if (!rows.length) return [];
  const ctx = await founderContextFor(rows);
  const startupByRole = await startupsForRoles(rows.map((r) => r.roleId));
  const roleTypes = await roleTypesFor(rows.map((r) => r.roleId));
  const roleActivities = await roleActivitiesFor(rows.map((r) => r.roleId));
  const out: FounderCandidate[] = [];
  for (const r of rows) {
    const su = startupByRole.get(r.roleId);
    if (!su) continue;
    const acc = await accessFor([r.studentId], su, roleTypes);
    const a = acc.access(r.studentId, r.roleId);
    const b = acc.bundle(r.studentId);
    const prior = ctx.introByCandidate.get(r.id) ?? ctx.introByStudentRole.get(`${r.studentId}:${r.roleId}`) ?? null;
    const intro = prior && cancelledByRoleClose(prior) && await canRequestAgain(r, su.id, db) ? null : prior;
    const view = cardViewFor(toRecord(r), a, b, intro, ctx.feedback.get(r.id) ?? null, roleActivities.get(r.roleId) ?? []);
    if (!view) continue;
    out.push(guardPrivate(view.revealed ? view : guardCard(view, await identityGuardStrings(r.studentId)), b));
  }
  return out;
}

/**
 * One founder card, built against the student's access right now. Null when the card must not be shown: the student
 * is barred, or the card was never consented to and is no longer allowed. Pure, so the privacy rules are unit-tested.
 */
export function cardViewFor(
  c: CandidateRecord,
  a: StudentAccess,
  b: StudentBundle | undefined,
  intro: (Pick<IntroRow, "id" | "status" | "stage"> & Partial<Pick<IntroRow, "closedReason">>) | null,
  feedback: FounderFeedbackView | null,
  roleActivities: Activity[] = [],
): FounderCandidate | null {
  if (c.verdict === "withdrawn" || intro?.closedReason === "student withdrew") return null;
  const consented = !!intro && revealedStatus(intro.status);
  if (a.barred || (!consented && consentProblem(c, a))) return null;
  // What they want to do more of, as the search saved it. A pick either side has since dropped goes at once, but
  // nothing is added here: otherwise editing the role would show the founder the student's other picks.
  const picksNow = cleanActivities((b?.student.preferences as StudentPreferences | null | undefined)?.activities);
  const wants = b && !consentProblem(c, a) ? (c.sharedActivities ?? []).filter((x) => picksNow.includes(x) && roleActivities.includes(x)) : null;
  const approved = consented && !!b;
  // Contact details the student consented to stay; project titles, links, quotes and the full profile only show
  // while the student is published.
  const published = approved && b!.student.published;
  const { record, note } = dropRemovedPrivate(c, a.visible, b);
  const view = buildFounderCandidate(record, {
    approved,
    identity: approved ? identityOf(b!) : null,
    revealedEvidence: published ? revealedEvidenceFor(b!) : null,
    feedback,
    intro: intro ? { id: intro.id, status: intro.status as Intro["status"], stage: intro.stage as Intro["stage"] } : null,
    unavailable: approved && !published ? PAUSED : null,
    wants,
  });
  view.sample = b?.student.isSample === true;
  view.canViewProfile = published && intro?.status === "approved";
  view.sourceNote = note;
  return view;
}

/** Shown on approved cards and intros while the student is unpublished: contact details stay, the profile does not. */
export const PAUSED = "The student has paused their profile, so the full profile is hidden.";

/**
 * One founder intro row, built against the student's access right now. Barred students (withdrew, blocked, left)
 * show nothing, whatever the intro's status; intros not yet approved lose their reasons when the student is no
 * longer allowed (unpublished, preferences changed, cited work hidden). Pure, so the privacy rules are unit-tested.
 */
export function introViewFor(
  r: Pick<IntroRow, "id" | "status" | "stage" | "founderNote" | "requestedAt" | "respondedAt"> & Partial<Pick<IntroRow, "closedReason">>,
  c: CandidateRecord,
  role: { id: string; title: string },
  checks: Array<Pick<CheckIn, "side" | "worthContinuing" | "note">>,
  a: StudentAccess,
  b: StudentBundle | undefined,
): FounderIntro {
  // Removing a company block lets it find the student for a new role. An old intro stays private.
  if (c.verdict === "withdrawn" || r.closedReason === "student withdrew") a = { ...a, barred: NOT_AVAILABLE };
  const consented = revealedStatus(r.status);
  const strip = !!a.barred || (!consented && !!consentProblem(c, a));
  const showIdentity = consented && !a.barred && !!b;
  const published = showIdentity && b!.student.published;
  const dropped = strip ? { record: withoutReasons(c), note: null } : dropRemovedPrivate(c, a.visible, b);
  const record = dropped.record;
  // A student who deleted their profile is gone for good, and the founder is told so plainly (src/intros/lines.ts).
  const left = r.closedReason === LEFT_REASON;
  const unavailable = strip ? (left ? LEFT_LINE : NOT_AVAILABLE) : showIdentity && !published ? PAUSED : null;
  // A founder barred from this student gets no free text at all: their own notes could name the student's work.
  const notes = a.barred ? checks.map((x) => ({ ...x, note: "" })) : checks;
  const view = buildFounderIntro(
    {
      id: r.id,
      status: r.status as Intro["status"],
      stage: r.stage as Intro["stage"],
      founderNote: a.barred ? null : r.founderNote,
      requestedAt: r.requestedAt.toISOString(),
      respondedAt: r.respondedAt ? r.respondedAt.toISOString() : null,
    },
    role,
    record,
    notes,
    { approved: showIdentity, identity: showIdentity ? identityOf(b!) : null, revealedEvidence: published ? revealedEvidenceFor(b!) : null, feedback: null, intro: null, unavailable },
  );
  // Closed intros keep the contact details the student consented to; the profile button is for approved ones.
  if (r.status === "closed" && showIdentity) view.revealed = identityOf(b!);
  view.closedNote = left ? LEFT_LINE : r.status === "closed" && !a.barred && (r.closedReason === HIRE_UNDONE_AT_CAP || r.closedReason === ENDING_UNDONE_AT_CAP) ? HIRE_UNDONE_AT_CAP_LINE : null;
  if (r.status === "withdrawn" && r.closedReason === ENDED_REASON.role_closed) view.closedNote = "You closed the role before they answered.";
  view.sourceNote = dropped.note;
  return view;
}

async function startupsForRoles(roleIds: string[]): Promise<Map<string, AccessStartup>> {
  const ids = [...new Set(roleIds)];
  if (!ids.length) return new Map();
  const rows = await db.select({ roleId: roles.id, s: startups }).from(roles).innerJoin(startups, eq(startups.id, roles.startupId)).where(inArray(roles.id, ids));
  return new Map(rows.map((r) => [r.roleId, accessStartup(r.s)]));
}

const guardCache = new Map<string, { at: number; terms: GuardTerms }>();
/** Drops the cached identity terms for a student whose name, email or photo just changed, so the next view checks the new ones. */
export function forgetGuardTerms(studentId: string): void {
  guardCache.delete(studentId);
}
async function identityGuardStrings(studentId: string): Promise<GuardTerms> {
  const hit = guardCache.get(studentId);
  if (hit && Date.now() - hit.at < 30_000) return hit.terms;
  const [b] = await loadBundles([studentId]);
  if (!b) return { strings: [studentId], exact: [] };
  const terms = guardTermsFor(b);
  guardCache.set(studentId, { at: Date.now(), terms });
  return terms;
}

export interface GuardTerms {
  /** Matched case-insensitively. */
  strings: string[];
  /** Matched case-sensitively (proper nouns that are also ordinary words, like "Tabs"). */
  exact: string[];
}

/**
 * Everything the final leak check looks for in a founder view that must stay anonymous: name, email, handles and
 * links, plus the student's current work labels, repo names and organisations (the same terms the founder text was
 * linted against), so a standalone project title is caught too.
 */
export function guardTermsFor(b: StudentBundle): GuardTerms {
  const idn = identityFor(b);
  const strings = identifyingStrings({ studentId: b.student.id, name: b.student.name, email: b.student.email, handles: idn.handles, urls: idn.urls, photo: photoOf(b.student) });
  return { strings: [...new Set([...strings, ...idn.terms.phrases, ...idn.terms.looseTokens])], exact: idn.terms.exactTokens };
}

/* ---------- feedback ---------- */

/**
 * The founder's answer on a shortlist card, either way, and why. Saved first, then Patron learns from the reason
 * (src/learning/learn.ts): it is screened, and a reason about the work becomes a note the founder sees. `tag` is the
 * requirement it was about, or `notListed` for something the role doesn't list yet.
 */
export async function submitFeedback(
  ai: Ai,
  candidateId: string,
  verdict: "would_interview" | "not_a_fit",
  reason: string,
  tag?: string | null | { requirementId?: string | null; notListed?: boolean },
  opts: LearnOpts = {},
): Promise<NoteResult> {
  await ready();
  const [c] = await db.select().from(candidates).where(eq(candidates.id, candidateId));
  if (!c) throw new Error("Candidate not found");
  const text = (reason ?? "").trim().slice(0, 1000);
  const t = typeof tag === "object" && tag ? tag : { requirementId: tag ?? null };
  const notListed = !!t.notListed;
  const requirementId = notListed ? null : (t.requirementId ?? null);
  // Saved unused; learning decides what it's used for.
  const set = { verdict, reason: text, requirementId, notListed, usedInMatching: false, workCriterion: null, why: null, createdAt: new Date() };
  const [row] = await db
    .insert(founderFeedback)
    .values({ id: newId("fb"), candidateId, roleId: c.roleId, studentId: c.studentId, ...set })
    .onConflictDoUpdate({ target: founderFeedback.candidateId, set })
    .returning({ id: founderFeedback.id });
  return learnFrom(ai, { kind: "feedback", id: row.id }, opts);
}

/* ---------- intros ---------- */

export function toStartup(s: typeof startups.$inferSelect): Startup {
  return {
    id: s.id,
    name: s.name,
    domain: s.domain,
    website: s.website,
    oneLiner: s.oneLiner,
    stage: s.stage as Startup["stage"],
    headcount: s.headcount,
    industry: s.industry,
    verified: s.verified,
    isSample: s.isSample,
    sourceNote: s.sourceNote,
    sampleOf: s.sampleOf ?? null,
    workStyle: s.workStyle ?? null,
    logo: logoOf(s),
  };
}

/** In addition to the usual consent check, a fresh request needs a current shortlist and room for another intro. */
async function canRequestAgain(c: CandidateRow, startupId: string, q: typeof db | Tx): Promise<boolean> {
  const [last] = await q.select({ id: matchRuns.id, status: roles.status }).from(matchRuns)
    .innerJoin(roles, eq(roles.id, matchRuns.roleId))
    .where(and(eq(matchRuns.roleId, c.roleId), eq(matchRuns.status, "done")))
    .orderBy(desc(matchRuns.startedAt)).limit(1);
  if (last?.id !== c.matchRunId || (last.status !== "open" && last.status !== "matched")) return false;
  const [passed] = await q.select({ id: founderFeedback.id }).from(founderFeedback).where(and(
    eq(founderFeedback.roleId, c.roleId), eq(founderFeedback.studentId, c.studentId), eq(founderFeedback.verdict, "not_a_fit"),
  )).limit(1);
  return !passed && await activeIntrosFor(c.studentId, await seerForStartup(startupId, q), q) < INTRO_CAP;
}

export async function requestIntro(candidateId: string, founderNote?: string | null): Promise<FounderIntro> {
  await ready();
  const [c] = await db.select().from(candidates).where(eq(candidates.id, candidateId));
  if (!c) throw new Error("Candidate not found");
  const role = await db.transaction(async (tx) => {
    const [found] = await tx.select({ role: roles, startup: startups }).from(roles)
      .innerJoin(startups, eq(roles.startupId, startups.id)).where(eq(roles.id, c.roleId)).for("share");
    if (!found) throw new Error("Role not found.");
    if (found.role.status === "closed") throw new Error(CLOSED_REQUEST);
    // Serialize requests with the student's answers and the role closing, including duplicate clicks.
    await tx.execute(sql`select id from students where id = ${c.studentId} for update`);
    const [again] = await tx.select().from(intros).where(and(eq(intros.studentId, c.studentId), eq(intros.roleId, c.roleId))).for("update");
    if (again && !cancelledByRoleClose(again)) return found.role;
    if (c.verdict !== "shortlisted") throw new Error("Only shortlisted candidates can be introduced");
    if (again) {
      if (again.startupId !== found.startup.id || !found.startup.verified || found.startup.removedAt) return null;
      const [current] = await tx.select({ verdict: candidates.verdict }).from(candidates).where(eq(candidates.id, candidateId));
      if (current?.verdict !== "shortlisted" || !(await canRequestAgain(c, found.startup.id, tx))) return null;
    }
    const ok = await recheckConsent([c], found.startup, new Set(), tx);
    if (!ok.length) return null;
    const request = { id: newId("intro"), candidateId, status: "requested", founderNote: founderNote?.trim() || null };
    if (again) {
      // One row per student and role. A fresh ID prevents an old tab from answering the new request.
      await tx.update(intros).set({ ...request, requestedAt: new Date(), closedReason: null, closedAt: null }).where(eq(intros.id, again.id));
    } else {
      await tx.insert(intros).values({ ...request, roleId: c.roleId, startupId: found.startup.id, studentId: c.studentId }).onConflictDoNothing();
    }
    return found.role;
  });
  if (!role) throw new Error("This candidate is no longer available");
  const [saved] = await db.select().from(intros).where(and(eq(intros.studentId, c.studentId), eq(intros.roleId, c.roleId)));
  return (await founderIntroViews([saved]))[0] ?? minimalIntroView(saved, { id: role.id, title: role.title }, c);
}

/**
 * Approve or decline. Approval runs in a transaction that locks the student row, so two approvals cannot pass five.
 * For a sample student, the five count only the intros the asking startup's owner can see (src/intros/sandbox.ts).
 */
export async function respondToIntro(introId: string, approve: boolean): Promise<Intro> {
  await ready();
  const result = await db.transaction(async (tx) => {
    const [pre] = await tx.select().from(intros).where(eq(intros.id, introId));
    if (!pre) throw new Error("Intro not found");
    const [student] = await tx.select({ prefs: students.preferences }).from(students).where(eq(students.id, pre.studentId)).for("update");
    const i = await lockIntro(tx, introId);
    if (approve) {
      const [startup] = await tx.select().from(startups).where(eq(startups.id, i.startupId));
      if (!student || !startup || isBlocked(student.prefs.blockedCompanies ?? [], startup)) throw new Error("You can’t approve this intro while the startup is blocked.");
    }
    if (i.status === "withdrawn" && i.closedReason === ENDED_REASON.role_closed) throw new Error("The startup closed this role before you answered.");
    if (i.status !== "requested") {
      if ((approve && i.status === "approved") || (!approve && i.status === "declined")) return i;
      throw new Error(`This introduction is already ${i.status}`);
    }
    if (approve) assertCanApprove(await activeIntrosFor(i.studentId, await seerForStartup(i.startupId, tx), tx));
    const [u] = await tx
      .update(intros)
      .set({ status: approve ? "approved" : "declined", respondedAt: new Date() })
      .where(eq(intros.id, introId))
      .returning();
    return u;
  });
  return toIntro(result);
}

/** Locks the intro row for the rest of the transaction and returns it. */
async function lockIntro(tx: Tx, introId: string): Promise<IntroRow> {
  const [i] = await tx.select().from(intros).where(eq(intros.id, introId)).for("update");
  if (!i) throw new Error("Intro not found");
  return i;
}
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * A check-in, with the stage it implies, under the intro's row lock: a check-in never writes a stage it read before
 * an undo or another write finished. Each side checks in once: a second submission (a stale tab, a double click)
 * changes nothing and returns the answer already stored, so a "no" can never be turned into a "yes".
 */
export async function submitCheckIn(introId: string, side: "student" | "startup", worthContinuing: boolean, note: string): Promise<CheckIn> {
  await ready();
  return db.transaction(async (tx) => {
    const i = await lockIntro(tx, introId);
    if (i.status !== "approved" && i.status !== "closed") throw new Error("Check-ins open after the student approves the introduction");
    const [made] = await tx
      .insert(checkIns)
      .values({ id: newId("chk"), introId, side, worthContinuing, note: (note ?? "").trim() })
      .onConflictDoNothing({ target: [checkIns.introId, checkIns.side] })
      .returning();
    if (!made) {
      const [first] = await tx.select().from(checkIns).where(and(eq(checkIns.introId, introId), eq(checkIns.side, side)));
      return toCheckIn(first);
    }
    // A check-in follows the first conversation.
    const stage = furthest(i.stage as Intro["stage"], "conversation");
    const patch: Partial<IntroRow> = { stage };
    if (stage !== i.stage) await tx.insert(outcomes).values({ id: newId("out"), introId, stage }).onConflictDoNothing();
    if (!worthContinuing && i.status === "approved") Object.assign(patch, { status: "closed", closedReason: `${side} said not worth continuing`, closedAt: new Date() });
    await tx.update(intros).set(patch).where(eq(intros.id, introId));
    return toCheckIn(made);
  });
}

function toCheckIn(r: typeof checkIns.$inferSelect): CheckIn {
  return { id: r.id, introId: r.introId, side: r.side as CheckIn["side"], worthContinuing: r.worthContinuing, note: r.note, createdAt: r.createdAt.toISOString() };
}

/**
 * Moves the intro forward to `stage`, under the intro's row lock. A stage at or behind the current one is a no-op,
 * so two tabs marking "hired" write one outcome and close the intro once.
 */
export async function recordOutcome(introId: string, stage: Intro["stage"]): Promise<void> {
  await ready();
  await db.transaction(async (tx) => {
    const i = await lockIntro(tx, introId);
    if (i.status !== "approved" && i.status !== "closed") throw new Error("Outcomes are recorded after the student approves the introduction");
    const next = furthest(i.stage as Intro["stage"], stage);
    if (next === i.stage) return;
    await tx.insert(outcomes).values({ id: newId("out"), introId, stage: next }).onConflictDoNothing();
    const patch: Partial<IntroRow> = { stage: next };
    if (next === "hired" && i.status === "approved") Object.assign(patch, { status: "closed", closedReason: "hired", closedAt: new Date() });
    await tx.update(intros).set(patch).where(eq(intros.id, introId));
  });
}

/**
 * closedReason when a hire is undone but the intro cannot reopen because the student has since filled their five
 * active introductions. The founder sees `closedNote` (HIRE_UNDONE_AT_CAP_LINE) on the intro.
 */
export const HIRE_UNDONE_AT_CAP = "hire undone; student at the intro cap";
export const HIRE_UNDONE_AT_CAP_LINE = "They have since taken other introductions, so this one stays closed.";
/** The same, for an ending the founder took back (undoEnding). */
export const ENDING_UNDONE_AT_CAP = "ending undone; student at the intro cap";

/**
 * Takes back the most recent hiring stage, for a founder who clicked the wrong one. Removes the newest outcome row
 * above the floor and sets the intro's stage to the furthest stage still recorded. The floor is "conversation" once
 * either side has checked in (a check-in means a first conversation happened), else "none"; undo never goes below
 * it. Nothing to undo is a no-op.
 *
 * The row removed is the one for the intro's current stage (read under the row lock), not the newest by time: a
 * transaction's now() is its start, so a hire that began before an offer but committed after it would sort first.
 * There is one row per stage (unique index outcomes_intro_stage_uq).
 *
 * `stage` and `outcomeId` are what the founder was looking at (FounderIntro.stage and stageOutcomeId). When given,
 * nothing happens unless they still name the current stage's row, so a stale tab cannot remove a stage that was
 * undone and recorded again since it loaded, and two tabs cannot remove two different stages.
 *
 * Undoing "hired" reopens the intro only when the hire is what closed it and the resulting stage is below hired, and
 * only if nothing since then would have closed it anyway. The outcome is always corrected; the intro stays closed:
 * - the student withdrew from or blocked the startup (closedReason "student withdrew"),
 * - either side said "not worth continuing" (closedReason "<side> said not worth continuing"),
 * - the student is at the five-intro cap (closedReason HIRE_UNDONE_AT_CAP, counted under the same student lock that
 *   respondToIntro uses, so an undo and an approval cannot pass five together).
 * The OCS funnel reads intros.stage and the activity feed reads outcome rows, so both drop the undone stage.
 */
export async function undoOutcome(introId: string, stage?: Intro["stage"], outcomeId?: string | null): Promise<void> {
  await ready();
  const removed: string[] = [];
  await db.transaction(async (tx) => {
    // Student row first, then the intro row: the same order as respondToIntro, so the two cannot deadlock.
    const [pre] = await tx.select({ studentId: intros.studentId }).from(intros).where(eq(intros.id, introId));
    if (!pre) throw new Error("Intro not found");
    await tx.execute(sql`select id from students where id = ${pre.studentId} for update`);
    const i = await lockIntro(tx, introId);
    if (i.status !== "approved" && i.status !== "closed") throw new Error("Outcomes are recorded after the student approves the introduction");
    const checks = await tx.select().from(checkIns).where(eq(checkIns.introId, introId));
    const floor: Intro["stage"] = checks.length ? "conversation" : "none";
    const rows = await tx.select().from(outcomes).where(eq(outcomes.introId, introId));
    const last = undoableOutcome(i, checks.length > 0, rows);
    if (!last || (stage && last.stage !== stage) || (outcomeId && last.id !== outcomeId)) return;
    await tx.delete(outcomes).where(eq(outcomes.id, last.id));
    // An undone hire takes its reason with it.
    if (last.stage === "hired") removed.push(...(await tx.delete(outcomeReasons).where(and(eq(outcomeReasons.introId, introId), eq(outcomeReasons.kind, "hired"))).returning({ id: outcomeReasons.id })).map((g) => g.id));
    const next = rows.filter((r) => r.id !== last.id && furthest(r.stage as Intro["stage"], i.stage as Intro["stage"]) === i.stage).reduce<Intro["stage"]>((s2, r) => furthest(s2, r.stage as Intro["stage"]), floor);
    const patch: Partial<IntroRow> = { stage: next };
    if (i.status === "closed" && i.closedReason === "hired" && next !== "hired") {
      const keepClosed = await reasonToStayClosed(tx, i, checks);
      if (keepClosed) Object.assign(patch, { closedReason: keepClosed });
      else Object.assign(patch, { status: "approved", closedReason: null, closedAt: null });
    }
    await tx.update(intros).set(patch).where(eq(intros.id, introId));
  });
  for (const id of removed) await detachSource({ kind: "hired", id });
}

/**
 * The outcome row an undo would remove: the row for the intro's current stage, when that stage is above the floor
 * ("conversation" once anyone has checked in, else "none"). null when there is nothing to undo.
 */
function undoableOutcome<T extends { id: string; stage: string }>(i: Pick<IntroRow, "stage">, checkedIn: boolean, rows: T[]): T | null {
  const floor: Intro["stage"] = checkedIn ? "conversation" : "none";
  if (furthest(floor, i.stage as Intro["stage"]) === floor) return null;
  return rows.find((r) => r.stage === i.stage) ?? null;
}

/** Why an intro whose hire was undone must stay closed, as the closedReason to store, or null when it may reopen. */
async function reasonToStayClosed(tx: Tx, i: IntroRow, checks: Array<typeof checkIns.$inferSelect>): Promise<string | null> {
  const [w] = await tx.select({ id: withdrawals.id }).from(withdrawals).where(and(eq(withdrawals.studentId, i.studentId), eq(withdrawals.startupId, i.startupId))).limit(1);
  const [stu] = await tx.select({ preferences: students.preferences }).from(students).where(eq(students.id, i.studentId));
  const [su] = await tx.select().from(startups).where(eq(startups.id, i.startupId));
  const blocked = !!stu && !!su && isBlocked(((stu.preferences ?? {}) as { blockedCompanies?: string[] }).blockedCompanies ?? [], su);
  const [card] = await tx.select({ verdict: candidates.verdict }).from(candidates).where(eq(candidates.id, i.candidateId));
  if (w || blocked || !stu || card?.verdict === "withdrawn") return "student withdrew";
  const no = checks.find((c) => !c.worthContinuing);
  if (no) return `${no.side} said not worth continuing`;
  if ((await activeIntrosFor(i.studentId, await seerForStartup(i.startupId, tx), tx)) >= INTRO_CAP) return HIRE_UNDONE_AT_CAP;
  return null;
}

/* ---------- endings ---------- */

/**
 * The founder says an intro under way didn't go further: they decided not to, the student decided not to, or the role
 * was filled or closed. The intro closes, which frees one of the student's five active intros. Only an approved intro
 * before a hire can end this way. The founder's reason and its tag are kept only when they ended it themselves: a
 * student's decision is never the founder's to explain, and it never counts against them. Calling it again on an intro
 * the founder already ended updates the reason, so a reason can be added later. Patron learns from the founder's own
 * reason after the intro's lock is released, so a slow model never holds it.
 */
export async function endIntro(
  ai: Ai,
  introId: string,
  endedBy: EndedBy,
  reason: string,
  tag: { requirementId?: string | null; notListed?: boolean } = {},
  opts: LearnOpts = {},
): Promise<NoteResult> {
  await ready();
  if (!ENDED_BY.includes(endedBy)) throw new Error("Say how the intro ended");
  const mine = endedBy === "startup";
  const text = mine ? (reason ?? "").trim().slice(0, 1000) : "";
  let reasonId: string | null = null;
  await db.transaction(async (tx) => {
    const i = await lockIntro(tx, introId);
    const [role] = await tx.select({ spec: roles.spec }).from(roles).where(eq(roles.id, i.roleId));
    const reqs = ((role?.spec as RoleSpec | undefined)?.requirements ?? []).map((r) => r.id);
    const notListed = mine && !!tag.notListed;
    const requirementId = mine && !notListed && tag.requirementId && reqs.includes(tag.requirementId) ? tag.requirementId : null;
    if (i.status === "closed" && isEndedReason(i.closedReason)) {
      // Already ended (a second tab, or a reason added later): only the founder's own ending takes a reason.
      if (i.closedReason !== ENDED_REASON.startup || !mine) return;
      const [r] = await tx
        .update(outcomeReasons)
        .set({ reason: text, requirementId, notListed, usedInMatching: false, workCriterion: null, why: null })
        .where(and(eq(outcomeReasons.introId, introId), eq(outcomeReasons.kind, "ended")))
        .returning({ id: outcomeReasons.id });
      reasonId = r?.id ?? null;
      return;
    }
    if (i.status !== "approved") throw new Error("Only an introduction that’s under way can end this way");
    if (i.stage === "hired") throw new Error("This introduction ended in a hire");
    const [r] = await tx
      .insert(outcomeReasons)
      .values({ id: newId("or"), introId, kind: "ended", stage: i.stage, endedBy, reason: text, requirementId, notListed })
      .onConflictDoUpdate({ target: [outcomeReasons.introId, outcomeReasons.kind], set: { stage: i.stage, endedBy, reason: text, requirementId, notListed, usedInMatching: false, workCriterion: null, why: null, createdAt: new Date() } })
      .returning({ id: outcomeReasons.id });
    await tx.update(intros).set({ status: "closed", closedReason: ENDED_REASON[endedBy], closedAt: new Date() }).where(eq(intros.id, introId));
    reasonId = mine ? r.id : null;
  });
  if (!mine || !reasonId) return { usedInMatching: false, line: "" };
  return learnFrom(ai, { kind: "ended", id: reasonId }, opts);
}

/**
 * What made a hire the right one, in the founder's words. Only on an intro that ended in a hire. Patron learns from
 * it like any other reason, so a company's searches don't only get stricter. Calling it again replaces the reason.
 */
export async function saveHireReason(
  ai: Ai,
  introId: string,
  reason: string,
  tag: { requirementId?: string | null; notListed?: boolean } = {},
  opts: LearnOpts = {},
): Promise<NoteResult> {
  await ready();
  const text = (reason ?? "").trim().slice(0, 1000);
  const [i] = await db.select().from(intros).where(eq(intros.id, introId));
  if (!i) throw new Error("Intro not found");
  if (i.stage !== "hired") throw new Error("Only a hire takes this reason");
  const [role] = await db.select({ spec: roles.spec }).from(roles).where(eq(roles.id, i.roleId));
  const reqs = ((role?.spec as RoleSpec | undefined)?.requirements ?? []).map((r) => r.id);
  const notListed = !!tag.notListed;
  const requirementId = !notListed && tag.requirementId && reqs.includes(tag.requirementId) ? tag.requirementId : null;
  const set = { stage: "hired", endedBy: null, reason: text, requirementId, notListed, usedInMatching: false, workCriterion: null, why: null, createdAt: new Date() };
  const [r] = await db
    .insert(outcomeReasons)
    .values({ id: newId("or"), introId, kind: "hired", ...set })
    .onConflictDoUpdate({ target: [outcomeReasons.introId, outcomeReasons.kind], set })
    .returning({ id: outcomeReasons.id });
  return learnFrom(ai, { kind: "hired", id: r.id }, opts);
}

/**
 * Takes back an ending, for a founder who chose the wrong one. The intro reopens unless something since would have
 * closed it anyway, with the same rules as undoing a hire (reasonToStayClosed). The reason goes with it.
 */
export async function undoEnding(introId: string): Promise<void> {
  await ready();
  const removed: string[] = [];
  await db.transaction(async (tx) => {
    // Student row first, then the intro row, as respondToIntro and undoOutcome lock them.
    const [pre] = await tx.select({ studentId: intros.studentId }).from(intros).where(eq(intros.id, introId));
    if (!pre) throw new Error("Intro not found");
    await tx.execute(sql`select id from students where id = ${pre.studentId} for update`);
    const i = await lockIntro(tx, introId);
    if (i.status !== "closed" || !isEndedReason(i.closedReason)) return;
    const gone = await tx.delete(outcomeReasons).where(and(eq(outcomeReasons.introId, introId), eq(outcomeReasons.kind, "ended"))).returning({ id: outcomeReasons.id });
    removed.push(...gone.map((g) => g.id));
    const checks = await tx.select().from(checkIns).where(eq(checkIns.introId, introId));
    const keepClosed = await reasonToStayClosed(tx, i, checks);
    if (keepClosed) await tx.update(intros).set({ closedReason: keepClosed === HIRE_UNDONE_AT_CAP ? ENDING_UNDONE_AT_CAP : keepClosed }).where(eq(intros.id, introId));
    else await tx.update(intros).set({ status: "approved", closedReason: null, closedAt: null }).where(eq(intros.id, introId));
  });
  // The reason is gone, so the notes it fed lose it too.
  for (const id of removed) await detachSource({ kind: "ended", id });
}

/** Endings (or hire reasons) for these intros, by intro id. */
async function endingsFor(introIds: string[], kind: "ended" | "hired" = "ended"): Promise<Map<string, typeof outcomeReasons.$inferSelect>> {
  if (!introIds.length) return new Map();
  const rows = await db.select().from(outcomeReasons).where(and(inArray(outcomeReasons.introId, introIds), eq(outcomeReasons.kind, kind)));
  return new Map(rows.map((r) => [r.introId, r]));
}

/** The part of an ending anyone may see. Built field by field, so the reason can't ride along. */
export function publicEnding(r: Pick<typeof outcomeReasons.$inferSelect, "endedBy" | "stage">): IntroEnding {
  return { endedBy: (r.endedBy ?? "startup") as EndedBy, stage: r.stage as Intro["stage"] };
}

export async function getRevealedProfile(introId: string): Promise<ProfileGraph> {
  await ready();
  const [i] = await db.select().from(intros).where(eq(intros.id, introId));
  if (!i) throw new Error("Intro not found");
  assertApproved({ status: i.status as Intro["status"] });
  const su = (await startupsForRoles([i.roleId])).get(i.roleId);
  if (!su) throw new Error("Startup not found");
  const acc = await accessFor([i.studentId], su, await roleTypesFor([i.roleId]));
  const a = acc.access(i.studentId, i.roleId);
  const b = acc.bundle(i.studentId);
  // Withdrew, blocked, left, or paused their profile: the full profile is not shown.
  if (!b || a.barred || !b.student.published) throw new Error(NOT_AVAILABLE);
  await db.insert(viewLogs).values({ id: newId("view"), studentId: i.studentId, startupId: i.startupId, roleId: i.roleId, what: "full_profile" });
  return guardPrivate(revealedProfile(b), b);
}

/** Node meta a founder may see on a revealed profile; extraction bookkeeping (ids, trust, source kinds) stays server-side. */
const NODE_META_KEYS = ["timeframe", "role", "teamSize", "org", "url", "strength"];

/**
 * The profile a founder sees after approval. Built only from evidence visible right now: sources and artifacts
 * appear only if they hold visible evidence, so a hidden project's name and link never show. Internal extraction
 * metadata (artifact meta, content hashes, claim keys, read status) and the student's matching settings
 * (blocked companies, stages, industries) are left out.
 */
export function revealedProfile(b: StudentBundle): ProfileGraph {
  const vis = visibleEvidenceIds(b);
  const visEvidence = b.evidence.filter((e) => vis.has(e.id));
  const artIds = new Set(visEvidence.map((e) => e.artifactId));
  const arts = b.artifacts.filter((a) => artIds.has(a.id));
  const srcIds = new Set(arts.map((a) => a.sourceId));
  const srcs = b.sources.filter((s) => s.readAllowed && srcIds.has(s.id));
  // Work nodes come from the evidence that survives, not the node's own visible flag: a project whose only source was
  // turned off keeps visible=true until the background rebuild, but has nothing left to show.
  const backed = new Set(visEvidence.map((e) => e.workNodeId).filter((id): id is string => !!id));
  const visibleWork = new Set(b.nodes.filter((n) => WORK_NODE_TYPES.includes(n.type) && n.visible && backed.has(n.id)).map((n) => n.id));
  const prefs = b.student.preferences;
  const graph = graphFor(b, visibleWork, vis);
  // A private repo stays closed on the full profile too: "Private repo" with no address, no title, link, file or
  // quote, and a work that rests only on private evidence loses its link and organisation.
  const privateArt = new Set(arts.filter((a) => a.isPrivate).map((a) => a.id));
  const isPriv = (e: { isPrivate?: boolean | null; artifactId: string }) => !!e.isPrivate || privateArt.has(e.artifactId);
  const onlyPrivate = new Set(
    [...visibleWork].filter((nid) => {
      const ev = visEvidence.filter((e) => e.workNodeId === nid);
      return ev.length > 0 && ev.every(isPriv);
    }),
  );
  return {
    student: {
      id: b.student.id,
      name: b.student.name,
      email: b.student.email,
      classYear: b.student.classYear,
      major: b.student.major,
      isSample: b.student.isSample,
      published: b.student.published,
      autoApplyUpdates: false,
      preferences: { openTo: prefs?.openTo ?? ["internship", "full_time"], roleKinds: prefs?.roleKinds ?? [], stages: [], domains: [], blockedCompanies: [], note: prefs?.note ?? "" },
      anonymizedHeadline: b.student.anonymizedHeadline,
      anonymizedBullets: b.student.anonymizedBullets ?? [],
      createdAt: b.student.createdAt.toISOString(),
    },
    sources: srcs.map((s) => ({
      id: s.id,
      studentId: s.studentId,
      kind: s.kind as ProfileGraph["sources"][number]["kind"],
      label: s.access === "private" ? PRIVATE_SOURCE_TYPE : s.label,
      locator: s.kind === "text" || s.access === "private" ? "" : s.locator,
      ...(s.access === "private" ? { access: "private" as const } : {}),
      readAllowed: true,
      status: "read" as const,
      error: null,
      contentHash: null,
      lastReadAt: null,
    })),
    evidence: visEvidence.map((e) => ({
      id: e.id,
      studentId: e.studentId,
      artifactId: e.artifactId,
      claim: e.claim,
      quote: isPriv(e) ? "" : e.quote,
      locator: isPriv(e) ? "" : e.locator,
      ...(isPriv(e) ? { private: true } : {}),
      kind: e.kind as ProfileGraph["evidence"][number]["kind"],
      trust: e.trust as ProfileGraph["evidence"][number]["trust"],
      status: e.status as "done" | "planned" | "unclear",
      actor: e.actor as "student" | "team" | "unclear",
      claimKey: null,
    })),
    artifacts: arts.map((a) =>
      a.isPrivate
        ? { id: a.id, sourceId: a.sourceId, studentId: a.studentId, kind: "repo" as const, title: PRIVATE_SOURCE_TYPE, url: null, trust: a.trust as ProfileGraph["artifacts"][number]["trust"], meta: { private: true } }
        : { id: a.id, sourceId: a.sourceId, studentId: a.studentId, kind: a.kind as ProfileGraph["artifacts"][number]["kind"], title: a.title, url: a.url, trust: a.trust as ProfileGraph["artifacts"][number]["trust"], meta: {} },
    ),
    nodes: graph.nodes.map((n) => {
      const meta = Object.fromEntries(Object.entries(n.meta ?? {}).filter(([k]) => NODE_META_KEYS.includes(k) && !(onlyPrivate.has(n.id) && (k === "url" || k === "org"))));
      return { ...n, meta: onlyPrivate.has(n.id) ? { ...meta, privateOnly: true } : meta };
    }),
    edges: graph.edges,
  };
}

/** Visible work nodes, the skill / signal / interest nodes they connect to, and those edges (evidence filtered to visible). */
export function graphFor(b: StudentBundle, visibleWork: Set<string>, vis: Set<string>): Pick<ProfileGraph, "nodes" | "edges"> {
  const edges = b.edges
    .filter((e) => visibleWork.has(e.fromId))
    .map((e) => ({ ...e, evidenceIds: (e.evidenceIds ?? []).filter((id) => vis.has(id)) }))
    .filter((e) => e.evidenceIds.length > 0);
  const linked = new Set(edges.map((e) => e.toId));
  const nodes = b.nodes.filter((n) => (WORK_NODE_TYPES.includes(n.type) ? visibleWork.has(n.id) : linked.has(n.id)));
  return {
    nodes: nodes.map((n) => ({ id: n.id, studentId: n.studentId, type: n.type as ProfileGraph["nodes"][number]["type"], label: n.label, summary: n.summary, visible: n.visible, signalKey: (n.signalKey as ProfileGraph["nodes"][number]["signalKey"]) ?? null, meta: n.meta ?? {} })),
    edges: edges.map((e) => ({ id: e.id, studentId: e.studentId, from: e.fromId, to: e.toId, type: e.type as ProfileGraph["edges"][number]["type"], strength: e.strength, evidenceIds: e.evidenceIds })),
  };
}

/* ---------- withdraw ---------- */

export async function withdrawFromStartup(studentId: string, startupId: string): Promise<void> {
  await ready();
  const [s] = await db.select().from(startups).where(eq(startups.id, startupId));
  if (!s) throw new Error("Startup not found");
  await db.insert(withdrawals).values({ id: newId("wd"), studentId, startupId }).onConflictDoNothing();
  const [st] = await db.select().from(students).where(eq(students.id, studentId));
  if (st) {
    const prefs = st.preferences ?? ({} as typeof st.preferences);
    const blocked = new Set(prefs.blockedCompanies ?? []);
    if (!isBlocked([...blocked], s)) {
      blocked.add(s.name);
      await db.update(students).set({ preferences: { ...prefs, blockedCompanies: [...blocked] } }).where(eq(students.id, studentId));
    }
  }
  const roleIds = (await db.select({ id: roles.id }).from(roles).where(eq(roles.startupId, startupId))).map((r) => r.id);
  if (roleIds.length) {
    await db
      .update(candidates)
      .set({ verdict: "withdrawn", filterReason: "Student withdrew from this startup", withdrawnAt: new Date() })
      .where(and(eq(candidates.studentId, studentId), inArray(candidates.roleId, roleIds), inArray(candidates.verdict, ["shortlisted", "qualified_not_selected"])));
  }
  await db.update(intros).set({ status: "withdrawn", respondedAt: new Date() }).where(and(eq(intros.studentId, studentId), eq(intros.startupId, startupId), eq(intros.status, "requested")));
  await db
    .update(intros)
    .set({ status: "closed", closedReason: "student withdrew", closedAt: new Date() })
    .where(and(eq(intros.studentId, studentId), eq(intros.startupId, startupId), eq(intros.status, "approved")));
}

/* ---------- views ---------- */

export async function founderIntroViews(rows: IntroRow[]): Promise<FounderIntro[]> {
  if (!rows.length) return [];
  const candIds = rows.map((r) => r.candidateId);
  const [cands, roleRows, chk, outs, ends, hires] = await Promise.all([
    db.select().from(candidates).where(inArray(candidates.id, candIds)),
    db.select().from(roles).where(inArray(roles.id, [...new Set(rows.map((r) => r.roleId))])),
    db.select().from(checkIns).where(inArray(checkIns.introId, rows.map((r) => r.id))),
    db.select({ id: outcomes.id, introId: outcomes.introId, stage: outcomes.stage }).from(outcomes).where(inArray(outcomes.introId, rows.map((r) => r.id))),
    endingsFor(rows.filter((r) => r.status === "closed").map((r) => r.id)),
    endingsFor(rows.filter((r) => r.stage === "hired").map((r) => r.id), "hired"),
  ]);
  // The line and notes under each of the founder's own reasons.
  const items: ReasonItem[] = [
    ...[...ends.values()].filter((e) => e.endedBy === "startup").map((e) => ({ src: { kind: "ended" as const, id: e.id }, moment: "ended" as const, row: e })),
    ...[...hires.values()].map((h) => ({ src: { kind: "hired" as const, id: h.id }, moment: "hired" as const, row: h })),
  ];
  const results = await reasonResults(items);
  const startupByRole = await startupsForRoles(rows.map((r) => r.roleId));
  const roleTypes = new Map(roleRows.map((r) => [r.id, r.type as RoleType]));
  const out: FounderIntro[] = [];
  for (const r of rows) {
    const c = cands.find((x) => x.id === r.candidateId);
    const role = roleRows.find((x) => x.id === r.roleId);
    const su = startupByRole.get(r.roleId);
    if (!c || !role || !su) continue;
    const acc = await accessFor([r.studentId], su, roleTypes);
    const checks = chk.filter((x) => x.introId === r.id).map((x) => ({ side: x.side as CheckIn["side"], worthContinuing: x.worthContinuing, note: x.note }));
    const access = acc.access(r.studentId, r.roleId);
    if (c.verdict === "withdrawn" || r.closedReason === "student withdrew") access.barred = NOT_AVAILABLE;
    const view = introViewFor(r, toRecord(c), { id: role.id, title: role.title }, checks, access, acc.bundle(r.studentId));
    view.stageOutcomeId = access.barred ? null : undoableOutcome(r, checks.length > 0, outs.filter((o) => o.introId === r.id))?.id ?? null;
    const e = r.status === "closed" && isEndedReason(r.closedReason) ? ends.get(r.id) : undefined;
    // The founder's own reason, hidden like their other notes when the student is barred from this startup.
    const er = e && e.endedBy === "startup" && !access.barred ? results.get(`ended:${e.id}`) : undefined;
    view.ending = e ? { ...publicEnding(e), reason: access.barred ? "" : e.reason, requirementId: e.requirementId, notListed: e.notListed, line: er?.line ?? "", notes: er?.notes ?? [] } : null;
    const h = r.stage === "hired" && !access.barred ? hires.get(r.id) : undefined;
    const hr = h ? results.get(`hired:${h.id}`) : undefined;
    view.hire = r.stage === "hired" && !access.barred ? { asked: !!h, reason: h?.reason ?? "", requirementId: h?.requirementId ?? null, notListed: h?.notListed ?? false, line: hr?.line ?? "", notes: hr?.notes ?? [] } : null;
    out.push(guardPrivate(view.revealed ? view : guardIntro(view, await identityGuardStrings(r.studentId)), acc.bundle(r.studentId)));
  }
  return out;
}

/**
 * The students among these who have barred this startup: withdrawn from it, blocked it or left Patron. The founder
 * sees nothing more about them, including what the founder once wrote about them.
 */
export async function barredStudents(startupId: string, studentIds: string[]): Promise<Set<string>> {
  const ids = [...new Set(studentIds)];
  if (!ids.length) return new Set();
  const [s] = await db.select().from(startups).where(eq(startups.id, startupId));
  if (!s) return new Set(ids);
  const acc = await accessFor(ids, accessStartup(s), new Map());
  return new Set(ids.filter((id) => !!acc.access(id, null).barred));
}

export async function getIntrosForStartup(startupId: string): Promise<FounderIntro[]> {
  await ready();
  const rows = await db.select().from(intros).where(eq(intros.startupId, startupId)).orderBy(desc(intros.requestedAt));
  return founderIntroViews(rows);
}

/**
 * A student's intros, newest first. `seer` is whose view it is (src/intros/sandbox.ts): a sample student's intros from
 * copies of sample startups show only to the copy's owner, and only those count toward the five. null shows all.
 */
export async function getIntrosForStudent(studentId: string, seer: Seer = null): Promise<StudentIntro[]> {
  await ready();
  const rows = await introsSeen(await db.select().from(intros).where(eq(intros.studentId, studentId)).orderBy(desc(intros.requestedAt)), seer);
  if (!rows.length) return [];
  const [cands, roleRows, startupRows, chk, [b], ends] = await Promise.all([
    db.select().from(candidates).where(inArray(candidates.id, rows.map((r) => r.candidateId))),
    db.select().from(roles).where(inArray(roles.id, [...new Set(rows.map((r) => r.roleId))])),
    db.select().from(startups).where(and(inArray(startups.id, [...new Set(rows.map((r) => r.startupId))]), isNull(startups.removedAt))),
    db.select().from(checkIns).where(inArray(checkIns.introId, rows.map((r) => r.id))),
    loadBundles([studentId]),
    endingsFor(rows.filter((r) => r.status === "closed" && isEndedReason(r.closedReason)).map((r) => r.id)),
  ]);
  const active = rows.filter((r) => r.status === "approved").length;
  const evById = new Map((b?.evidence ?? []).map((e) => [e.id, e]));
  const artById = new Map((b?.artifacts ?? []).map((a) => [a.id, a]));
  const srcById = new Map((b?.sources ?? []).map((s) => [s.id, s]));
  const nodeById = new Map((b?.nodes ?? []).map((n) => [n.id, n]));
  return rows.flatMap((r): StudentIntro[] => {
    const c = cands.find((x) => x.id === r.candidateId);
    const role = roleRows.find((x) => x.id === r.roleId);
    const st = startupRows.find((x) => x.id === r.startupId);
    if (!c || !role || !st) return [];
    const spec = role.spec as RoleSpec;
    const mine = chk.find((x) => x.introId === r.id && x.side === "student");
    const theirs = chk.find((x) => x.introId === r.id && x.side === "startup");
    const roleClosedRequest = r.status === "withdrawn" && r.closedReason === ENDED_REASON.role_closed;
    return [
      {
        id: r.id,
        // Only the student inbox groups this under closed, so its earlier row shows the company's ending.
        // The stored and founder-facing status stays withdrawn: the student never consented.
        status: roleClosedRequest ? "closed" : r.status as Intro["status"],
        stage: r.stage as Intro["stage"],
        founderNote: r.founderNote,
        requestedAt: r.requestedAt.toISOString(),
        respondedAt: r.respondedAt ? r.respondedAt.toISOString() : null,
        message: introMessage(st),
        // A copy of a sample startup is sample data too.
        startup: { id: st.id, name: st.name, oneLiner: st.oneLiner, stage: st.stage as Startup["stage"], industry: st.industry, headcount: st.headcount, website: st.website, isSample: st.isSample || isCopy(st), logo: logoOf(st) },
        fromCopy: isCopy(st),
        role: { id: role.id, title: role.title, type: role.type as Role["type"], location: role.location, summary: spec.summary, outcomes: spec.outcomes ?? [] },
        company: companyCard({
          preferences: b?.student.preferences,
          workStyle: st.workStyle,
          roleActivities: spec.activities,
          industries: (b?.student.preferences?.domains ?? []).filter((d) => d.trim() && domainMatches(d, st)),
        }),
        caughtEye: (c.why ?? []).map((w) => ({
          line: w.text,
          evidence: w.evidenceIds.flatMap((eid) => {
            const e = evById.get(eid);
            if (!e) return [];
            const a = artById.get(e.artifactId);
            const s = a ? srcById.get(a.sourceId) : undefined;
            return [{ evidenceId: e.id, claim: e.claim, quote: e.quote, workLabel: (e.workNodeId && nodeById.get(e.workNodeId)?.label) || e.workLabel || null, artifactTitle: a?.title ?? "", url: a?.url ?? null, sourceLabel: s?.label ?? null }];
          }),
        })),
        checkIn: { mine: mine ? { worthContinuing: mine.worthContinuing, note: mine.note } : null, theirs: theirs ? { worthContinuing: theirs.worthContinuing } : null },
        activeIntros: active,
        cap: INTRO_CAP,
        canApprove: r.status === "requested" && active < INTRO_CAP && !isBlocked(b?.student.preferences.blockedCompanies ?? [], st),
        // Who ended it and at which stage, never the founder's reason, which only that founder reads.
        ending: roleClosedRequest ? { endedBy: "role_closed", stage: "none", beforeAnswer: true } : ends.has(r.id) ? publicEnding(ends.get(r.id)!) : null,
      },
    ];
  });
}

/** Who has seen the student's summary or full profile. `seer` works as in getIntrosForStudent. */
export async function getViewLog(studentId: string, seer: Seer = null): Promise<Array<ViewLog & { startupName: string; startupLogo: LogoRef | null; roleTitle: string }>> {
  await ready();
  const all = await db
    .select({ v: viewLogs, startupName: startups.name, roleTitle: roles.title, domain: startups.domain, isSample: startups.isSample, sampleOf: startups.sampleOf })
    .from(viewLogs)
    .innerJoin(startups, eq(startups.id, viewLogs.startupId))
    .innerJoin(roles, eq(roles.id, viewLogs.roleId))
    .where(and(eq(viewLogs.studentId, studentId), isNull(startups.removedAt)))
    .orderBy(desc(viewLogs.at));
  const rows = await introsSeen(
    all.map((r) => ({ ...r, studentId: r.v.studentId, startupId: r.v.startupId })),
    seer,
  );
  return rows.map((r) => ({ id: r.v.id, studentId: r.v.studentId, startupId: r.v.startupId, roleId: r.v.roleId, what: r.v.what as ViewLog["what"], at: r.v.at.toISOString(), startupName: r.startupName, startupLogo: logoOf(r), roleTitle: r.roleTitle }));
}
