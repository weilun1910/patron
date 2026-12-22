import { and, eq, inArray, ne } from "drizzle-orm";
import { artifacts, evidence, graphNodes, sources, students } from "../db/schema";
import type { ProfileTx } from "./invalidate-source";
import { WORK_TYPES } from "./store";

/** Match the evidence a startup can see, even while the graph is waiting to be rebuilt. */
export async function hasVisibleWork(tx: ProfileTx, studentId: string): Promise<boolean> {
  const [work] = await tx.select({ id: graphNodes.id }).from(graphNodes)
    .innerJoin(evidence, eq(evidence.workNodeId, graphNodes.id))
    .innerJoin(artifacts, eq(artifacts.id, evidence.artifactId))
    .innerJoin(sources, eq(sources.id, artifacts.sourceId))
    .where(and(
      eq(graphNodes.studentId, studentId), eq(graphNodes.visible, true), inArray(graphNodes.type, [...WORK_TYPES]),
      eq(evidence.review, "approved"), eq(sources.readAllowed, true), ne(sources.status, "no_access"),
    )).limit(1);
  return !!work;
}

/** Call under the student lock, after an edit or the final graph replacement. Only the student can publish again. */
export async function unpublishIfEmpty(tx: ProfileTx, studentId: string) {
  if (await hasVisibleWork(tx, studentId)) return;
  await tx.update(students).set({ published: false, anonymizedHeadline: null, anonymizedBullets: [], anonymizedEvidence: [] })
    .where(eq(students.id, studentId));
}
