/**
 * Who may open and change what, on a copy of Patron that several people share (PATRON_REQUIRE_OWNER=1).
 *
 * The rules are in src/core/owner-keys.ts. This file reads the visitor's cookies and the owner_keys table and applies
 * them to pages, server actions and routes. Every check returns straight away when the check is off, without reading
 * a cookie or the database, so a laptop copy behaves exactly as it did before.
 *
 * - A student's pages and writes need that student's key. Anyone else sees only the anonymous preview.
 * - Sample students can be read by everyone and changed by nobody.
 * - A startup's pages and writes need its key. Sample startups stay open to everyone.
 * - A profile or startup the admin page removed has no pages and takes no changes, whether the check is on or off.
 * - Online, the admin can open one workspace at a time with edit rights from the admin page, which logs each open
 *   (src/server/admin-access.ts). That counts as edit access, never as owning it, so no edit link is offered.
 */
import "server-only";
import { eq, inArray } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import {
  claimPath,
  hashOwnerKey,
  isSubjectId,
  newOwnerKey,
  ownerCheckOn,
  ownerCookieName,
  ownerKeyMatches,
  startupAccessFor,
  studentAccessFor,
  type StartupAccess,
  type StudentAccess,
} from "@/core/owner-keys";
import { db, ready } from "@/db/client";
import { adminOpened } from "@/server/admin-access";
import { candidates, evidence, founderFeedback, graphNodes, intros, learningNotes, outcomeReasons, ownerKeys, roles, sources, startups, students, suggestions } from "@/db/schema";

export { ownerCheckOn };

/** A plain sentence for the person, kept short so the action's guard shows it as it is. */
export class NotOwnerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotOwnerError";
  }
}

const NOT_YOURS_STUDENT = "Only the student who made this profile can change it.";
const NOT_YOURS_STUDENT_READ = "Only the student who made this profile can see this.";
const SAMPLE_STUDENT = "Sample profiles can't be changed here. Make your own profile to try this.";
const NOT_YOURS_STARTUP = "Only the person who added this startup can change it.";

/** A year. Chrome keeps a cookie for at most 400 days. */
const COOKIE_MAX_AGE = 365 * 24 * 60 * 60;

type Jar = Awaited<ReturnType<typeof cookies>>;

async function jar(): Promise<Jar> {
  return cookies();
}

async function keyHashes(ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  await ready();
  const rows = await db.select({ id: ownerKeys.subjectId, hash: ownerKeys.keyHash }).from(ownerKeys).where(inArray(ownerKeys.subjectId, ids));
  return new Map(rows.map((r) => [r.id, r.hash]));
}

/** Which of these profiles or startups this browser holds the key for. */
async function ownedOf(ids: string[]): Promise<Set<string>> {
  const c = await jar();
  const held = ids.filter((id) => isSubjectId(id) && c.get(ownerCookieName(id))?.value);
  const hashes = await keyHashes(held);
  return new Set(held.filter((id) => ownerKeyMatches(c.get(ownerCookieName(id))?.value, hashes.get(id))));
}

async function owns(id: string): Promise<boolean> {
  return (await ownedOf([id])).has(id);
}

/** Edit rights: the owner's key, or a workspace the admin opened from the admin page. */
async function mayEdit(id: string): Promise<boolean> {
  return (await owns(id)) || (await adminOpened(id));
}

/* ---------------- access ---------------- */

/** True when the admin page removed this profile or startup (src/server/admin.ts). */
async function removed(kind: "student" | "startup", id: string): Promise<boolean> {
  await ready();
  const t = kind === "student" ? students : startups;
  return !!(await db.select({ at: t.removedAt }).from(t).where(eq(t.id, id)).limit(1))[0]?.at;
}

export async function studentAccess(studentId: string): Promise<StudentAccess> {
  if (!ownerCheckOn()) return "edit";
  await ready();
  const [s] = await db.select({ isSample: students.isSample }).from(students).where(eq(students.id, studentId)).limit(1);
  return studentAccessFor({ checkOn: true, exists: !!s, isSample: !!s?.isSample, owns: !!s && !s.isSample && (await mayEdit(studentId)) });
}

export async function startupAccess(startupId: string): Promise<StartupAccess> {
  if (!ownerCheckOn()) return "edit";
  await ready();
  const [s] = await db.select({ isSample: startups.isSample }).from(startups).where(eq(startups.id, startupId)).limit(1);
  return startupAccessFor({ checkOn: true, exists: !!s, isSample: !!s?.isSample, owns: !!s && !s.isSample && (await mayEdit(startupId)) });
}

/** Ids from a list the visitor may open: their own, plus samples. Everything when the check is off. */
export async function visibleIds<T extends { id: string; isSample: boolean }>(rows: T[]): Promise<T[]> {
  if (!ownerCheckOn()) return rows;
  const mine = await ownedOf(rows.filter((r) => !r.isSample).map((r) => r.id));
  return rows.filter((r) => r.isSample || mine.has(r.id));
}

/* ---------------- writes ---------------- */

export async function requireStudentEdit(studentId: string): Promise<void> {
  if (await removed("student", studentId)) throw new NotOwnerError("This profile was removed from Patron.");
  if (!ownerCheckOn()) return;
  const a = await studentAccess(studentId);
  if (a === "edit") return;
  throw new NotOwnerError(a === "view" ? SAMPLE_STUDENT : NOT_YOURS_STUDENT);
}

/** Reads that only the student (or anyone, for a sample) may make, like the lines around a quote. */
export async function requireStudentRead(studentId: string): Promise<void> {
  if (!ownerCheckOn()) return;
  const a = await studentAccess(studentId);
  if (a !== "edit" && a !== "view") throw new NotOwnerError(NOT_YOURS_STUDENT_READ);
}

export async function requireStartupEdit(startupId: string): Promise<void> {
  if (await removed("startup", startupId)) throw new NotOwnerError("This startup was removed from Patron.");
  if (!ownerCheckOn()) return;
  if ((await startupAccess(startupId)) !== "edit") throw new NotOwnerError(NOT_YOURS_STARTUP);
}

/** Looks up whose a row is, then checks that. A row that doesn't exist is left to the service, which says so. */
async function studentOf(table: "source" | "node" | "suggestion" | "evidence", id: string): Promise<string | null> {
  await ready();
  const t = { source: sources, node: graphNodes, suggestion: suggestions, evidence }[table];
  const [r] = await db.select({ studentId: t.studentId }).from(t).where(eq(t.id, id)).limit(1);
  return r?.studentId ?? null;
}

export async function requireSourceEdit(sourceId: string) {
  if (!ownerCheckOn()) return;
  const s = await studentOf("source", sourceId);
  if (s) await requireStudentEdit(s);
}
export async function requireNodeEdit(nodeId: string) {
  if (!ownerCheckOn()) return;
  const s = await studentOf("node", nodeId);
  if (s) await requireStudentEdit(s);
}
export async function requireSuggestionEdit(suggestionId: string) {
  if (!ownerCheckOn()) return;
  const s = await studentOf("suggestion", suggestionId);
  if (s) await requireStudentEdit(s);
}
export async function requireEvidenceRead(evidenceId: string) {
  if (!ownerCheckOn()) return;
  const s = await studentOf("evidence", evidenceId);
  if (s) await requireStudentRead(s);
}
export async function requireEvidenceEdit(evidenceId: string) {
  if (!ownerCheckOn()) return;
  const s = await studentOf("evidence", evidenceId);
  if (s) await requireStudentEdit(s);
}

export async function requireRoleEdit(roleId: string) {
  if (!ownerCheckOn()) return;
  await ready();
  const [r] = await db.select({ startupId: roles.startupId }).from(roles).where(eq(roles.id, roleId)).limit(1);
  if (r) await requireStartupEdit(r.startupId);
}
export async function requireCandidateEdit(candidateId: string) {
  if (!ownerCheckOn()) return;
  await ready();
  const [c] = await db.select({ roleId: candidates.roleId }).from(candidates).where(eq(candidates.id, candidateId)).limit(1);
  if (c) await requireRoleEdit(c.roleId);
}
/** An intro has two sides: the student answers it, the startup records what came of it. */
export async function requireIntroEdit(introId: string, side: "student" | "startup") {
  if (!ownerCheckOn()) return;
  await ready();
  const [i] = await db.select({ studentId: intros.studentId, startupId: intros.startupId }).from(intros).where(eq(intros.id, introId)).limit(1);
  if (!i) return;
  if (side === "student") await requireStudentEdit(i.studentId);
  else await requireStartupEdit(i.startupId);
}

/** A note Patron learned belongs to its startup. */
export async function requireNoteEdit(noteId: string) {
  if (!ownerCheckOn()) return;
  await ready();
  const [n] = await db.select({ startupId: learningNotes.startupId }).from(learningNotes).where(eq(learningNotes.id, noteId)).limit(1);
  if (n) await requireStartupEdit(n.startupId);
}

/** A reason a founder gave belongs to the startup: through its shortlist card, or through its intro. */
export async function requireReasonEdit(src: { kind: "feedback" | "ended" | "hired"; id: string }) {
  if (!ownerCheckOn()) return;
  await ready();
  if (src.kind === "feedback") {
    const [f] = await db.select({ roleId: founderFeedback.roleId }).from(founderFeedback).where(eq(founderFeedback.id, src.id)).limit(1);
    if (f) await requireRoleEdit(f.roleId);
    return;
  }
  const [r] = await db.select({ introId: outcomeReasons.introId }).from(outcomeReasons).where(eq(outcomeReasons.id, src.id)).limit(1);
  if (r) await requireIntroEdit(r.introId, "startup");
}

/** Who started a run: the student for a profile build, the role for a search. */
export async function canFollowRun(owner: { studentId?: string; roleId?: string }): Promise<boolean> {
  if (!ownerCheckOn()) return true;
  try {
    if (owner.studentId) await requireStudentRead(owner.studentId);
    else if (owner.roleId) await requireRoleEdit(owner.roleId);
    else return false;
    return true;
  } catch (e) {
    if (e instanceof NotOwnerError) return false;
    throw e;
  }
}

/* ---------------- pages ---------------- */

/**
 * For every page under /student/[id] except the preview. Someone else's profile sends the visitor to its anonymous
 * preview, and an id that doesn't exist is a 404, as before.
 */
export async function studentPage(studentId: string): Promise<"edit" | "view"> {
  if (await removed("student", studentId)) notFound();
  if (!ownerCheckOn()) return "edit";
  const a = await studentAccess(studentId);
  if (a === "none") notFound();
  if (a === "preview") redirect(`/student/${studentId}/preview`);
  return a;
}

/** For /student/[id]/preview and the layout around it: never redirects. */
export async function studentPreviewAccess(studentId: string): Promise<StudentAccess> {
  if (await removed("student", studentId)) return "none";
  if (!ownerCheckOn()) return "edit";
  return studentAccess(studentId);
}

/** For every page under /startup/[id]. Someone else's startup sends the visitor back to the list of startups. */
export async function startupPage(startupId: string): Promise<void> {
  if (await removed("startup", startupId)) notFound();
  if (!ownerCheckOn()) return;
  if ((await startupAccess(startupId)) === "edit") return;
  await ready();
  const [s] = await db.select({ id: startups.id }).from(startups).where(eq(startups.id, startupId)).limit(1);
  if (!s) notFound();
  redirect("/startup");
}

/**
 * What the layout around a student's pages needs: the access, and whether to offer the owner their edit link.
 * With the check off: edit, and no edit link, as before.
 */
export async function studentView(studentId: string): Promise<{ access: StudentAccess; owner: boolean }> {
  if (!ownerCheckOn()) return { access: "edit", owner: false };
  const access = await studentAccess(studentId);
  return { access, owner: access === "edit" && (await owns(studentId)) };
}

/** The same for a startup's pages, plus whether it is a shared sample. */
export async function startupView(startupId: string): Promise<{ access: StartupAccess; owner: boolean; sharedSample: boolean }> {
  if (!ownerCheckOn()) return { access: "edit", owner: false, sharedSample: false };
  await ready();
  const [s] = await db.select({ isSample: startups.isSample }).from(startups).where(eq(startups.id, startupId)).limit(1);
  const mine = !!s && !s.isSample && (await owns(startupId));
  const edit = mine || (!!s && !s.isSample && (await adminOpened(startupId)));
  return { access: startupAccessFor({ checkOn: true, exists: !!s, isSample: !!s?.isSample, owns: edit }), owner: mine, sharedSample: !!s?.isSample };
}

/* ---------------- keys ---------------- */

function cookieOptions() {
  return { httpOnly: true, sameSite: "lax" as const, secure: process.env.VERCEL === "1", path: "/", maxAge: COOKIE_MAX_AGE };
}

/**
 * Makes the key for a profile or startup someone just made, and puts it in their browser. Only with the check on, and
 * only inside a server action or route, where cookies can be set.
 */
export async function grantOwnership(kind: "student" | "startup", subjectId: string): Promise<void> {
  if (!ownerCheckOn()) return;
  await ready();
  const key = newOwnerKey();
  await db.insert(ownerKeys).values({ subjectId, kind, keyHash: hashOwnerKey(key) });
  (await jar()).set(ownerCookieName(subjectId), key, cookieOptions());
}

/** Puts the key from an edit link in this browser, if it is the right key. Returns where to go next. */
export async function claimOwnership(subjectId: string, key: string): Promise<string> {
  const home = subjectId.startsWith("su_") ? `/startup/${subjectId}` : `/student/${subjectId}`;
  if (!ownerCheckOn()) return home;
  const bad = new NotOwnerError("This edit link doesn't work. Check that it was copied whole, or ask whoever made the profile for theirs.");
  if (!isSubjectId(subjectId) || typeof key !== "string") throw bad;
  const hash = (await keyHashes([subjectId])).get(subjectId);
  if (!ownerKeyMatches(key, hash)) throw bad;
  (await jar()).set(ownerCookieName(subjectId), key, cookieOptions());
  return home;
}

/** The full edit link, for the owner to copy. Read from their own cookie, so only a browser that holds the key gets it. */
export async function ownerLink(subjectId: string): Promise<string> {
  if (!ownerCheckOn() || !(await owns(subjectId))) throw new NotOwnerError("Only the owner can see this edit link.");
  const key = (await jar()).get(ownerCookieName(subjectId))!.value;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}${claimPath(subjectId, key)}`;
}
