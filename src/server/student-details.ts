/**
 * A student's own details (server only). The rules that don't need the database (what a valid name or email is, the
 * headline opening) are in src/core/student-details.ts, so the edit form and the tests read the same ones.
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
import { eq } from "drizzle-orm";
import { db, ready } from "@/db/client";
import { students } from "@/db/schema";
import { cleanDetails, detailsProblems, swapHeadlinePrefix, type Details, type DetailsProblem } from "@/core/student-details";
import { headlinePrefix } from "@/profile/lint";
import { toStudent } from "@/profile/store";
import type { Student } from "@/core/types";
import { forgetGuardTerms } from "@/intros/intros";
import { NotOwnerError, SAMPLE_STUDENT, requireStudentEdit } from "./ownership";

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
