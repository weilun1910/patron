/**
 * Who may open and change what, on a copy of Patron that several people share (PATRON_REQUIRE_OWNER=1).
 *
 * The rules are in src/core/owner-keys.ts. This file reads the visitor's cookies and the owner_keys table and applies
 * them to pages, server actions and routes. Every check returns straight away when the check is off, without reading
 * a cookie or the database, so a laptop copy behaves exactly as it did before.
 *
 * - A student's writes need that student's key. Everyone sees every real profile in the list and can read its work
 *   and the card founders get (src/core/shared-profile.ts says what is left out). Its intros and preferences, and
 *   every other read of it, stay the owner's.
 * - Sample students can be read by everyone and changed by nobody.
 * - A startup's pages and writes need its key.
 * - Nobody works on a sample startup directly. Opening one gives the visitor their own copy, which this browser owns
 *   like a startup it made (src/core/sample-copies.ts). Someone else's copy opens the visitor's own copy instead.
 * - A sample student's intro from a copy belongs to the copy's owner, who may answer it as the student.
 * - A profile or startup the admin page removed has no pages and takes no changes, whether the check is on or off.
 * - Online, the admin can open one workspace at a time with edit rights from the admin page, which logs each open
 *   (src/server/admin-access.ts). That counts as edit access, never as owning it, so no edit link is offered. A
 *   visitor's copy can be opened that way too, and a sample can't.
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
  subjectOfCookie,
  type StartupAccess,
  type StudentAccess,
} from "@/core/owner-keys";
import { isCopy, mayAnswerAsSample, openPath, roleWithTitle, sampleIdOf } from "@/core/sample-copies";
import { db, ready } from "@/db/client";
import type { Seer } from "@/intros/sandbox";
import { adminOpened } from "@/server/admin-access";
import { copiesAmong, copyIsSearching, copySample, deleteCopy } from "@/server/copies";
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
export const SAMPLE_STUDENT = "Sample profiles can't be changed here. Make your own profile to try this.";
const NOT_YOURS_STARTUP = "Only the person who added this startup can change it.";
const SAMPLE_STARTUP = "Sample startups can't be changed here. Open it from the list of startups to work in your own copy.";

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
  const [s] = await db.select({ isSample: startups.isSample, sampleOf: startups.sampleOf }).from(startups).where(eq(startups.id, startupId)).limit(1);
  return startupAccessFor({ checkOn: true, exists: !!s, isSample: !!s?.isSample, isCopy: isCopy(s), owns: !!s && !s.isSample && (await mayEdit(startupId)) });
}

/**
 * Startups from a list the visitor may open: their own, plus samples. Everything when the check is off. A copy of a
 * sample is never a row of its own: the sample's row opens the visitor's copy (see `copyBySample`).
 */
export async function visibleIds<T extends { id: string; isSample: boolean; sampleOf?: string | null }>(rows: T[]): Promise<T[]> {
  const listed = rows.filter((r) => !isCopy(r));
  if (!ownerCheckOn()) return listed;
  const mine = await ownedOf(listed.filter((r) => !r.isSample).map((r) => r.id));
  return listed.filter((r) => r.isSample || mine.has(r.id));
}

/** Which of these real profiles this browser made. Empty with the check off, where nobody owns anything. */
export async function myStudents(rows: { id: string; isSample: boolean }[]): Promise<Set<string>> {
  if (!ownerCheckOn()) return new Set();
  return ownedOf(rows.filter((r) => !r.isSample).map((r) => r.id));
}

/* ---------------- copies of sample startups ---------------- */

/** The copies of sample startups this browser owns, each with the sample it was made from, newest first. */
export async function myCopies(): Promise<Map<string, string>> {
  if (!ownerCheckOn()) return new Map();
  const held = (await jar())
    .getAll()
    .map((c) => subjectOfCookie(c.name))
    .filter((id): id is string => !!id && id.startsWith("su_"));
  const copies = await copiesAmong(held);
  const owned = await ownedOf([...copies.keys()]);
  return new Map([...copies].filter(([id]) => owned.has(id)));
}

/** This browser's copy of each sample it has opened: sample id to copy id. Empty with the check off. */
export async function copyBySample(): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const [copy, sample] of await myCopies()) if (!out.has(sample)) out.set(sample, copy);
  return out;
}

/** Whose intros a page shows: this browser's copies, or null (everything) with the check off. See src/intros/sandbox.ts. */
export async function introSeer(): Promise<Seer> {
  if (!ownerCheckOn()) return null;
  return new Set((await myCopies()).keys());
}

/**
 * The key every copy this browser opens shares: the one it already holds for another copy, or a new one. Copies that
 * share a key are one visitor's sandbox (src/intros/sandbox.ts), so a search on one copy sees the intros of the others.
 */
async function sandboxKey(mine: Map<string, string>): Promise<string> {
  const c = await jar();
  for (const id of mine.keys()) {
    const key = c.get(ownerCookieName(id))?.value;
    if (key) return key;
  }
  return newOwnerKey();
}

/**
 * Makes a copy of a sample for this browser and puts its key in the browser. Only in a route or a server action. When
 * another request with the same key made one a moment ago, that one comes back instead (copySample).
 */
async function makeCopy(sampleId: string, key: string): Promise<string> {
  const copyId = await copySample(sampleId, hashOwnerKey(key));
  (await jar()).set(ownerCookieName(copyId), key, cookieOptions());
  return copyId;
}

/** The copy's role with the same title as `roleId`, a role of the sample or of anyone's copy of it. */
async function matchingRole(roleId: string | null | undefined, copyId: string): Promise<string | null> {
  if (!roleId) return null;
  const [from] = await db.select({ title: roles.title, startupId: roles.startupId }).from(roles).where(eq(roles.id, roleId)).limit(1);
  if (!from) return null;
  if (from.startupId === copyId) return roleId;
  const mine = await db.select({ id: roles.id, title: roles.title }).from(roles).where(eq(roles.startupId, copyId));
  return roleWithTitle(from.title, mine);
}

/**
 * Where opening a startup takes this browser (GET /startup/[id]/open). A sample, or someone else's copy of one, opens
 * this browser's own copy, made on the spot the first time. `roleId` lands on the copy's role with the same title.
 * null when there is no such startup, or when it would need a new copy of a sample the admin page removed. With the
 * check off, the startup itself.
 */
export async function openStartup(startupId: string, roleId?: string | null): Promise<string | null> {
  await ready();
  const [s] = await db.select({ id: startups.id, isSample: startups.isSample, sampleOf: startups.sampleOf }).from(startups).where(eq(startups.id, startupId)).limit(1);
  if (!s) return null;
  const sampleId = sampleIdOf(s);
  if (!ownerCheckOn() || !sampleId) return `/startup/${s.id}${roleId ? `/roles/${encodeURIComponent(roleId)}` : ""}`;
  const mine = await myCopies();
  let copyId = mine.has(s.id) ? s.id : null;
  if (!copyId) for (const [copy, sample] of mine) if (sample === sampleId) (copyId ??= copy);
  if (!copyId) {
    // A sample the admin page removed makes no new copies. A copy this browser already has still opens: it's theirs.
    if (await removed("startup", sampleId)) return null;
    copyId = await makeCopy(sampleId, await sandboxKey(mine));
  }
  const role = await matchingRole(roleId, copyId);
  return `/startup/${copyId}${role ? `/roles/${role}` : ""}`;
}

/**
 * Start over: deletes this browser's copy with everything done in it, and opens a fresh copy of the same sample.
 * Returns the fresh copy's home. Refused while a search in the copy is still going.
 */
export async function startOverCopy(copyId: string): Promise<string> {
  if (!ownerCheckOn()) throw new NotOwnerError("Start over is only for copies of sample startups.");
  const mine = await myCopies();
  const sampleId = mine.get(copyId);
  if (!sampleId) throw new NotOwnerError(NOT_YOURS_STARTUP);
  if (await copyIsSearching(copyId)) throw new NotOwnerError("A search is still running here. Start over once it finishes.");
  const key = await sandboxKey(mine);
  await deleteCopy(copyId);
  (await jar()).set(ownerCookieName(copyId), "", { ...cookieOptions(), maxAge: 0 });
  return `/startup/${await makeCopy(sampleId, key)}`;
}

/* ---------------- writes ---------------- */

export async function requireStudentEdit(studentId: string): Promise<void> {
  if (await removed("student", studentId)) throw new NotOwnerError("This profile was removed from Patron.");
  if (!ownerCheckOn()) return;
  const a = await studentAccess(studentId);
  if (a === "edit") return;
  throw new NotOwnerError(a === "view" ? SAMPLE_STUDENT : NOT_YOURS_STUDENT);
}

/** Reads that only the student (or anyone, for a sample) may make, like the lines around a quote or a run as it happens. */
export async function requireStudentRead(studentId: string): Promise<void> {
  if (!ownerCheckOn()) return;
  const a = await studentAccess(studentId);
  if (a !== "edit" && a !== "view") throw new NotOwnerError(NOT_YOURS_STUDENT_READ);
}

export async function requireStartupEdit(startupId: string): Promise<void> {
  if (await removed("startup", startupId)) throw new NotOwnerError("This startup was removed from Patron.");
  if (!ownerCheckOn()) return;
  const a = await startupAccess(startupId);
  if (a !== "edit") throw new NotOwnerError(a === "copy" ? SAMPLE_STARTUP : NOT_YOURS_STARTUP);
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
  if (side === "student") {
    if (await answersAsSample(i)) return;
    await requireStudentEdit(i.studentId);
  } else await requireStartupEdit(i.startupId);
}

/** True when this browser may answer an intro as the sample student it went to: it came from this browser's copy. */
async function answersAsSample(i: { studentId: string; startupId: string }): Promise<boolean> {
  const [stu] = await db.select({ isSample: students.isSample }).from(students).where(eq(students.id, i.studentId)).limit(1);
  if (!stu?.isSample) return false;
  const [su] = await db.select({ sampleOf: startups.sampleOf }).from(startups).where(eq(startups.id, i.startupId)).limit(1);
  if (!isCopy(su) || (await removed("startup", i.startupId))) return false;
  return mayAnswerAsSample({ startupId: i.startupId, fromCopy: true }, true, await ownedOf([i.startupId]));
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
 * preview, and an id that doesn't exist is a 404, as before. Someone else's real profile opens its work read-only
 * ("shown": the page must cut the graph with sharedGraph). Its `own` pages (intros, preferences) send anyone but the
 * owner back to the work.
 */
export async function studentPage(studentId: string, part: "work" | "own" = "work"): Promise<"edit" | "view" | "shown"> {
  if (await removed("student", studentId)) notFound();
  if (!ownerCheckOn()) return "edit";
  const a = await studentAccess(studentId);
  if (a === "none") notFound();
  if (a === "preview") redirect(`/student/${studentId}/preview`);
  if (a === "shown") {
    if (part === "own") redirect(`/student/${studentId}`);
    return "shown";
  }
  return a;
}

/** For /student/[id]/preview and the layout around it: never redirects. */
export async function studentPreviewAccess(studentId: string): Promise<StudentAccess> {
  if (await removed("student", studentId)) return "none";
  if (!ownerCheckOn()) return "edit";
  return studentAccess(studentId);
}

/**
 * For every page under /startup/[id]. Someone else's startup sends the visitor back to the list of startups. A sample,
 * or someone else's copy of one, opens the visitor's own copy, on the role with the same title when `roleId` is given.
 */
export async function startupPage(startupId: string, roleId?: string): Promise<void> {
  if (await removed("startup", startupId)) notFound();
  if (!ownerCheckOn()) return;
  const a = await startupAccess(startupId);
  if (a === "edit") return;
  await ready();
  const [s] = await db.select({ id: startups.id, isSample: startups.isSample, sampleOf: startups.sampleOf }).from(startups).where(eq(startups.id, startupId)).limit(1);
  if (!s) notFound();
  const sampleId = sampleIdOf(s);
  if (a === "copy" && sampleId) redirect(openPath(sampleId, roleId));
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

/** The same for a startup's pages, plus whether it is the visitor's own copy of a sample, which has no edit link. */
export async function startupView(startupId: string): Promise<{ access: StartupAccess; owner: boolean; copy: boolean }> {
  if (!ownerCheckOn()) return { access: "edit", owner: false, copy: false };
  await ready();
  const [s] = await db.select({ isSample: startups.isSample, sampleOf: startups.sampleOf }).from(startups).where(eq(startups.id, startupId)).limit(1);
  const mine = !!s && !s.isSample && (await owns(startupId));
  const copy = isCopy(s);
  // The admin page can open a startup (a visitor's copy included) with edit rights, never a sample, and never as its
  // owner, so it gets no edit link and no Start over.
  const edit = mine || (!!s && !s.isSample && (await adminOpened(startupId)));
  return { access: startupAccessFor({ checkOn: true, exists: !!s, isSample: !!s?.isSample, isCopy: copy, owns: edit }), owner: mine && !copy, copy: mine && copy };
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
  // A copy of a sample belongs to the browser that opened it. Its key opens every copy that browser made.
  if ((await copiesAmong([subjectId])).size) throw new NotOwnerError("A copy of a sample startup has no edit link.");
  const key = (await jar()).get(ownerCookieName(subjectId))!.value;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}${claimPath(subjectId, key)}`;
}
