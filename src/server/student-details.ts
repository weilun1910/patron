/**
 * A student's own details and photo (server only). The rules that don't need the database (what a valid name or email
 * is, the headline opening, who may see a photo) are in src/core/student-details.ts, so the edit form and the tests
 * read the same ones.
 *
 * Every change goes through requireStudentEdit, like the other student actions, and a sample is never changed, even on
 * a laptop with the owner check off.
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
import { and, eq, inArray } from "drizzle-orm";
import { db, ready } from "@/db/client";
import { intros, students } from "@/db/schema";
import { cleanDetails, detailsProblems, mayServePhoto, swapHeadlinePrefix, type Details, type DetailsProblem } from "@/core/student-details";
import { PHOTO_MAX_BYTES, isPhotoKey, newPhotoKey, photoTypeOfKey, photoUrl, sniffPhoto } from "@/core/photo-keys";
import { headlinePrefix } from "@/profile/lint";
import { toStudent } from "@/profile/store";
import type { Student } from "@/core/types";
import { blobConfigured, deletePhoto, readPhoto, savePhoto } from "@/ingest/upload-store";
import { forgetGuardTerms, founderIntroViews } from "@/intros/intros";
import { isAdmin } from "./admin-access";
import { NotOwnerError, SAMPLE_STUDENT, ownerCheckOn, requireStudentEdit, startupAccess, studentAccess } from "./ownership";

/** A problem with the details, field by field, that the form shows under each field. */
export class DetailsError extends Error {
  constructor(readonly problems: DetailsProblem) {
    super(Object.values(problems)[0] ?? "Check your details.");
    this.name = "DetailsError";
  }
}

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
