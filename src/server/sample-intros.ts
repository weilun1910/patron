import "server-only";
import { eq } from "drizzle-orm";
import { db, ready } from "@/db/client";
import { intros, students } from "@/db/schema";
import { respondToIntro } from "@/intros/intros";

/** Call only after checking that the signed-in startup owns the intro. */
export async function approveSampleIntro(introId: string) {
  await ready();
  const [row] = await db.select({ sample: students.isSample, status: intros.status }).from(intros)
    .innerJoin(students, eq(students.id, intros.studentId)).where(eq(intros.id, introId)).limit(1);
  if (!row?.sample || row.status !== "requested") throw new Error("Only pending fictional introductions can be simulated.");
  const intro = await respondToIntro(introId, true);
  return { status: intro.status };
}
