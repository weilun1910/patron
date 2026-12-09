/**
 * Making and removing a visitor's copy of a sample startup (rules in src/core/sample-copies.ts). Plain database
 * work, no cookies: src/server/ownership.ts decides whose copy it is and sets the cookie.
 */
import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { id as newId } from "../core/ids";
import { copyOfRole, copyOfStartup } from "../core/sample-copies";
import { db, ready } from "../db/client";
import { ownerKeys, runEvents } from "../db/schema/core";
import { runLeases } from "../db/schema/leases";
import { candidates, checkIns, founderFeedback, intros, matchRuns, outcomes, roles, startups, viewLogs, withdrawals } from "../db/schema/matching";

/**
 * Copies a sample startup and its roles (no searches) and stores the owner key's hash for the copy, in one
 * transaction. Returns the copy's id. Throws when `sampleId` is not a sample.
 */
export async function copySample(sampleId: string, keyHash: string): Promise<string> {
  await ready();
  return db.transaction(async (tx) => {
    const [s] = await tx.select().from(startups).where(eq(startups.id, sampleId)).limit(1);
    if (!s || !s.isSample) throw new Error("Only a sample startup can be copied.");
    const copyId = newId("su");
    await tx.insert(startups).values(copyOfStartup(s, copyId));
    const rs = await tx.select().from(roles).where(eq(roles.startupId, sampleId));
    if (rs.length) await tx.insert(roles).values(rs.map((r) => copyOfRole(r, newId("role"), copyId)));
    await tx.insert(ownerKeys).values({ subjectId: copyId, kind: "startup", keyHash });
    return copyId;
  });
}

/** The copies among these startup ids, with the sample each was made from. */
export async function copiesAmong(ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  await ready();
  const rows = await db
    .select({ id: startups.id, sampleOf: startups.sampleOf })
    .from(startups)
    .where(and(inArray(startups.id, ids), isNotNull(startups.sampleOf)))
    .orderBy(desc(startups.createdAt));
  return new Map(rows.map((r) => [r.id, r.sampleOf!]));
}

/**
 * Deletes a copy and everything that hangs off it: roles, searches and their progress, cards, feedback, intros with
 * their check-ins and outcomes, view and withdrawal rows, and its owner key. Refuses anything that isn't a copy.
 */
export async function deleteCopy(copyId: string): Promise<void> {
  await ready();
  await db.transaction(async (tx) => {
    const [s] = await tx.select({ sampleOf: startups.sampleOf }).from(startups).where(eq(startups.id, copyId)).limit(1);
    if (!s) return;
    if (!s.sampleOf) throw new Error("Only a copy of a sample startup can be deleted this way.");
    const roleIds = (await tx.select({ id: roles.id }).from(roles).where(eq(roles.startupId, copyId))).map((r) => r.id);
    const runIds = roleIds.length ? (await tx.select({ id: matchRuns.id }).from(matchRuns).where(inArray(matchRuns.roleId, roleIds))).map((r) => r.id) : [];
    const introIds = (await tx.select({ id: intros.id }).from(intros).where(eq(intros.startupId, copyId))).map((r) => r.id);
    if (introIds.length) {
      await tx.delete(checkIns).where(inArray(checkIns.introId, introIds));
      await tx.delete(outcomes).where(inArray(outcomes.introId, introIds));
      await tx.delete(intros).where(inArray(intros.id, introIds));
    }
    if (runIds.length) {
      await tx.delete(runEvents).where(inArray(runEvents.runId, runIds));
      // run_leases is optional (src/db/schema/leases.ts): a failed statement would end the whole transaction.
      const [{ leases }] = await tx.execute<{ leases: string | null }>(sql`select to_regclass('public.run_leases')::text as leases`);
      if (leases) await tx.delete(runLeases).where(inArray(runLeases.runId, runIds));
    }
    if (roleIds.length) {
      await tx.delete(founderFeedback).where(inArray(founderFeedback.roleId, roleIds));
      await tx.delete(candidates).where(inArray(candidates.roleId, roleIds));
      await tx.delete(matchRuns).where(inArray(matchRuns.roleId, roleIds));
      await tx.delete(roles).where(inArray(roles.id, roleIds));
    }
    await tx.delete(viewLogs).where(eq(viewLogs.startupId, copyId));
    await tx.delete(withdrawals).where(eq(withdrawals.startupId, copyId));
    await tx.delete(ownerKeys).where(eq(ownerKeys.subjectId, copyId));
    await tx.delete(startups).where(eq(startups.id, copyId));
  });
}

/** True while a search on one of the copy's roles is still going. */
export async function copyIsSearching(copyId: string): Promise<boolean> {
  await ready();
  const [r] = await db
    .select({ id: matchRuns.id })
    .from(matchRuns)
    .innerJoin(roles, eq(roles.id, matchRuns.roleId))
    .where(and(eq(roles.startupId, copyId), eq(matchRuns.status, "running")))
    .limit(1);
  return !!r;
}
