/**
 * A student's own details, photo and profile: changing them, and deleting the profile (server only). The rules that
 * don't need the database (what a valid name or email is, the headline opening, who may see a photo) are in
 * src/core/student-details.ts, so the edit form and the tests read the same ones.
 *
 * Every change goes through requireStudentEdit, like the other student actions, and a sample is never changed, even on
 * a laptop with the owner check off. Deleting asks for more: the browser that made the profile, never a workspace the
 * admin page opened (the admin has Delete for good for that).
 *
 * What a name change reaches. Everything that shows a name reads it from the student's row each time: the top of
 * their pages, the student chooser and picker, the admin page, and an approved intro (identityOf in
 * src/intros/intros.ts). So a founder whose intro is approved sees the new name and email, as they saw the old one.
 * Nothing anonymous is written with the name in it, so nothing else needs changing. The identity guard's cache of
 * the old terms is dropped (forgetGuardTerms), and the next check uses the new ones. The anonymous headline starts
 * with the class year and broad field, which Patron writes from the row, so a change of year or major rebuilds that
 * opening and leaves the rest of the headline alone. Cards already on founders' shortlists are a search's snapshot and
 * keep the headline they were made with.
 */
import "server-only";
import { and, eq, gt, inArray, sql } from "drizzle-orm";
import { db, ready } from "@/db/client";
import { candidates, intros, profileRuns, runLeases, sources, students } from "@/db/schema";
import { cleanDetails, detailsProblems, mayServePhoto, swapHeadlinePrefix, type Details, type DetailsProblem } from "@/core/student-details";
import { PHOTO_MAX_BYTES, isPhotoKey, newPhotoKey, photoTypeOfKey, photoUrl, sniffPhoto } from "@/core/photo-keys";
import { headlinePrefix } from "@/profile/lint";
import { toStudent } from "@/profile/store";
import type { Student } from "@/core/types";
import { blobConfigured, deletePhoto, readPhoto, removeUploadFile, savePhoto, uploadPathname } from "@/ingest/upload-store";
import { forgetGuardTerms, founderIntroViews } from "@/intros/intros";
import { LEFT_REASON } from "@/intros/lines";
import { forgetInstallation, getConnection } from "@/profile/private-repos";
import { isAdmin } from "./admin-access";
import { NotOwnerError, SAMPLE_STUDENT, ownerCheckOn, requireStudentEdit, startupAccess, studentAccess, studentView } from "./ownership";
import { deleteRowsOf } from "./rows-of";
import { DEAD_MS } from "./run-lease";

/** A problem with the details, field by field, that the form shows under each field. */
export class DetailsError extends Error {
  constructor(readonly problems: DetailsProblem) {
    super(Object.values(problems)[0] ?? "Check your details.");
    this.name = "DetailsError";
  }
}

/** The same words intros and shortlists use for a student who is gone (src/intros/access.ts). */
const GONE = "Student no longer on Patron";

async function studentRow(studentId: string) {
  await ready();
  const [r] = await db.select().from(students).where(eq(students.id, studentId)).limit(1);
  if (!r) throw new Error("Patron couldn't find that profile. It may already be gone.");
  return r;
}

/** The guard every change here goes through: the student's own edit rights, and never a sample. */
async function editable(studentId: string) {
  await requireStudentEdit(studentId);
  const row = await studentRow(studentId);
  if (row.isSample) throw new NotOwnerError(SAMPLE_STUDENT);
  return row;
}

/* ---------------- details ---------------- */

/** Changes the name, email, class year and major. Every field is checked first, and nothing changes if one is wrong. */
export async function updateStudent(studentId: string, patch: Partial<Details>): Promise<Student> {
  const row = await editable(studentId);
  // A field left out keeps what the student has.
  const given = Object.fromEntries(Object.entries(patch ?? {}).filter(([, v]) => v !== undefined));
  const next = cleanDetails({ name: row.name, email: row.email, classYear: row.classYear, major: row.major, ...given });
  const problems = detailsProblems(next, row.classYear);
  if (Object.keys(problems).length) throw new DetailsError(problems);
  const set: Partial<typeof students.$inferInsert> = { ...next };
  if (next.classYear !== row.classYear || next.major !== row.major) {
    set.anonymizedHeadline = swapHeadlinePrefix(row.anonymizedHeadline, headlinePrefix(next.classYear, next.major));
  }
  const [r] = await db.update(students).set(set).where(eq(students.id, studentId)).returning();
  forgetGuardTerms(studentId);
  return toStudent(r);
}

/* ---------------- photo ---------------- */

/**
 * Saves a new photo and drops the old one. The bytes must be a JPEG, PNG or WebP by their own first bytes, whatever
 * the browser says they are, and no bigger than PHOTO_MAX_BYTES. The edit form shrinks every photo to a 256 px square
 * first, so a real photo is far under that.
 */
export async function setStudentPhoto(studentId: string, bytes: Uint8Array): Promise<{ photo: string }> {
  const row = await editable(studentId);
  if (!bytes.length) throw new Error("No photo was sent.");
  if (bytes.length > PHOTO_MAX_BYTES) throw new Error(`That photo is over ${PHOTO_MAX_BYTES / 1024} KB. Try a smaller one.`);
  const ext = sniffPhoto(bytes);
  if (!ext) throw new Error("Use a JPEG, PNG or WebP photo.");
  // A hosted copy has no lasting disk, so without a Blob store the photo would vanish with the request.
  if (process.env.VERCEL && !blobConfigured()) throw new Error("This copy of Patron has nowhere to keep photos yet.");
  const key = newPhotoKey(ext);
  await savePhoto(key, bytes, process.cwd());
  await db.update(students).set({ photoKey: key }).where(eq(students.id, studentId));
  await dropPhoto(row.photoKey, studentId);
  return { photo: photoUrl(key) };
}

/** Takes the photo off. The initials show instead, even for a student with a photo on the hand-kept list. */
export async function removeStudentPhoto(studentId: string): Promise<void> {
  const row = await editable(studentId);
  await db.update(students).set({ photoKey: "" }).where(eq(students.id, studentId));
  await dropPhoto(row.photoKey, studentId);
}

async function dropPhoto(key: string | null, studentId: string): Promise<void> {
  forgetGuardTerms(studentId);
  if (!isPhotoKey(key)) return;
  try {
    await deletePhoto(key, process.cwd());
  } catch (e) {
    // The row no longer points at it, so nobody can ask for it. Only the bytes are left behind.
    console.error(`[photo] could not delete an old photo of ${studentId}:`, e instanceof Error ? e.message : e);
  }
}

/**
 * The bytes of an uploaded photo for whoever is asking, or null, which the route turns into a plain 404 whether the
 * file is missing or the person may not see it. Who may: src/core/student-details.ts (mayServePhoto).
 */
export async function photoForRequest(key: string): Promise<{ bytes: Buffer; type: string } | null> {
  if (!isPhotoKey(key)) return null;
  await ready();
  const [s] = await db.select({ id: students.id, removedAt: students.removedAt }).from(students).where(eq(students.photoKey, key)).limit(1);
  const ok = await mayServePhoto({
    exists: !!s,
    removed: !!s?.removedAt,
    admin: await isAdmin(),
    checkOn: ownerCheckOn(),
    access: () => studentAccess(s!.id),
    approvedIntro: () => founderSeesPhoto(s!.id, photoUrl(key)),
  });
  if (!ok) return null;
  const bytes = await readPhoto(key, process.cwd());
  return bytes ? { bytes, type: photoTypeOfKey(key) } : null;
}

/** Whether one of the visitor's own startups shows this photo next to the student's name on an intro right now. */
async function founderSeesPhoto(studentId: string, url: string): Promise<boolean> {
  const rows = await db.select().from(intros).where(and(eq(intros.studentId, studentId), inArray(intros.status, ["approved", "closed"])));
  const mine: typeof rows = [];
  for (const startupId of new Set(rows.map((r) => r.startupId))) {
    if ((await startupAccess(startupId)) === "edit") mine.push(...rows.filter((r) => r.startupId === startupId));
  }
  if (!mine.length) return false;
  return (await founderIntroViews(mine)).some((v) => v.revealed?.photo === url);
}

/* ---------------- delete ---------------- */

/**
 * Deletes the student's own profile for good: their sources, uploaded files, photo, work, evidence, graph,
 * preferences, suggestions, profile builds and edit key, and their GitHub connection.
 *
 * What startups keep is their own record, handled like the admin page's Remove (src/server/admin.ts) and a student
 * withdrawing from a startup (withdrawFromStartup in src/intros/intros.ts). A request the student hadn't answered
 * becomes withdrawn, an approved intro is closed, and both say "They left Patron." in place of the name. Shortlist
 * cards are retired as "Student no longer on Patron". The name, email and photo go with the row, so no founder sees
 * them again, and the career office stops counting the student (withoutRemoved in src/server/ocs.ts).
 *
 * Only the student who made it may delete it: with the owner check on, the browser holding its key. They type the
 * name to confirm, like the admin's Delete for good. A profile build that is running right now has to finish first.
 */
export async function deleteStudent(studentId: string, typedName: string): Promise<void> {
  const row = await editable(studentId);
  if (ownerCheckOn() && !(await studentView(studentId)).owner) throw new NotOwnerError("Only the student who made this profile can delete it.");
  const typed = String(typedName ?? "").trim().replace(/\s+/g, " ");
  if (typed !== row.name.trim().replace(/\s+/g, " ")) throw new Error("Type your name exactly as it's shown to delete your profile.");
  if (await buildRunning(studentId)) throw new Error("Your profile is building. Delete it once the build finishes.");

  const files = (await db.select({ locator: sources.locator }).from(sources).where(and(eq(sources.studentId, studentId), eq(sources.kind, "pdf"))))
    .map((r) => r.locator.trim())
    .filter((l) => !!uploadPathname(l));
  const github = await getConnection(studentId);

  await db.transaction(async (tx) => {
    const now = new Date();
    // Wait for anything else answering this student's intros, which locks the same row (src/intros/intros.ts).
    await tx.execute(sql`select id from students where id = ${studentId} for update`);
    await tx
      .update(intros)
      .set({ status: "withdrawn", respondedAt: now, closedReason: LEFT_REASON, closedAt: now })
      .where(and(eq(intros.studentId, studentId), eq(intros.status, "requested")));
    await tx
      .update(intros)
      .set({ status: "closed", closedReason: LEFT_REASON, closedAt: now })
      .where(and(eq(intros.studentId, studentId), eq(intros.status, "approved")));
    await tx
      .update(candidates)
      .set({ verdict: "withdrawn", filterReason: GONE, withdrawnAt: now })
      .where(and(eq(candidates.studentId, studentId), inArray(candidates.verdict, ["shortlisted", "qualified_not_selected"])));
    await deleteRowsOf(tx, "leaving", studentId);
  });
  forgetGuardTerms(studentId);

  // Files go after the rows, so a failure here leaves no profile pointing at a missing file.
  for (const f of files) {
    try {
      await removeUploadFile(f, process.cwd());
    } catch (e) {
      console.error(`[delete] could not delete an uploaded file of ${studentId}:`, e instanceof Error ? e.message : e);
    }
  }
  await dropPhoto(row.photoKey, studentId);
  if (github) {
    try {
      await forgetInstallation(github.installationId);
    } catch (e) {
      console.error(`[delete] could not take Patron off the GitHub account of ${studentId}:`, e instanceof Error ? e.message : e);
    }
  }
}

/**
 * A profile build or re-check that is still working: its lease beat lately (src/server/run-lease.ts), or, for a run
 * without one, it started in the last ten minutes. A run cut off long ago doesn't stop a delete.
 */
async function buildRunning(studentId: string): Promise<boolean> {
  const runs = await db.select({ id: profileRuns.id, startedAt: profileRuns.startedAt }).from(profileRuns).where(and(eq(profileRuns.studentId, studentId), eq(profileRuns.status, "running")));
  if (!runs.length) return false;
  try {
    const alive = await db
      .select({ id: runLeases.runId })
      .from(runLeases)
      .where(and(inArray(runLeases.runId, runs.map((r) => r.id)), gt(runLeases.beatAt, sql`now() - ${sql.raw(`interval '${DEAD_MS} milliseconds'`)}`)));
    if (alive.length) return true;
  } catch {
    // No lease table: fall back to the start time.
  }
  return runs.some((r) => Date.now() - r.startedAt.getTime() < 10 * 60_000);
}

