/**
 * Making and removing a visitor's copy of a sample startup (rules in src/core/sample-copies.ts). Plain database
 * work, no cookies: src/server/ownership.ts decides whose copy it is and sets the cookie.
 */
import { and, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { id as newId } from "../core/ids";
import { copyOfRole, copyOfStartup } from "../core/sample-copies";
import { db, ready } from "../db/client";
import { ownerKeys } from "../db/schema/core";
import { matchRuns, roles, startups } from "../db/schema/matching";
import { deleteRowsOf } from "./rows-of";

/**
 * Copies a sample startup and its roles (no searches, no notes, no feedback) and stores the owner key's hash for the
 * copy, in one transaction. Returns the copy's id. Throws when `sampleId` is not a sample, or is one the admin page
 * removed.
 *
 * Two opens of the same sample at the same instant with the same key make one copy: a lock held until the end of the
 * transaction, on the key and the sample, makes the second wait, and it then finds and returns the first one's copy.
 */
export async function copySample(sampleId: string, keyHash: string): Promise<string> {
  await ready();
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`copy:${keyHash}:${sampleId}`}, 0))`);
    const [had] = await tx
      .select({ id: startups.id })
      .from(startups)
      .innerJoin(ownerKeys, eq(ownerKeys.subjectId, startups.id))
      .where(and(eq(startups.sampleOf, sampleId), eq(ownerKeys.keyHash, keyHash), isNull(startups.removedAt)))
      .orderBy(desc(startups.createdAt))
      .limit(1);
    if (had) return had.id;
    const [s] = await tx.select().from(startups).where(eq(startups.id, sampleId)).limit(1);
    if (!s || !s.isSample || s.removedAt) throw new Error("Only a sample startup can be copied.");
    const copyId = newId("su");
    await tx.insert(startups).values(copyOfStartup(s, copyId));
    const rs = await tx.select().from(roles).where(eq(roles.startupId, sampleId));
    if (rs.length) await tx.insert(roles).values(rs.map((r) => copyOfRole(r, newId("role"), copyId)));
    await tx.insert(ownerKeys).values({ subjectId: copyId, kind: "startup", keyHash });
    return copyId;
  });
}

/** The copies among these startup ids that are still on Patron, with the sample each was made from, newest first. */
export async function copiesAmong(ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  await ready();
  const rows = await db
    .select({ id: startups.id, sampleOf: startups.sampleOf })
    .from(startups)
    .where(and(inArray(startups.id, ids), isNotNull(startups.sampleOf), isNull(startups.removedAt)))
    .orderBy(desc(startups.createdAt));
  return new Map(rows.map((r) => [r.id, r.sampleOf!]));
}

/**
 * Deletes a copy and everything that hangs off it, found the same way as the admin page's Delete for good
 * (src/server/rows-of.ts): roles, searches with their progress and leases, cards, feedback, the reasons and notes
 * Patron learned from them, intros with their check-ins, outcomes and endings, view and withdrawal rows, and its owner
 * key. Refuses anything that isn't a copy. Returns the rows deleted per table.
 */
export async function deleteCopy(copyId: string): Promise<Record<string, number>> {
  await ready();
  return db.transaction(async (tx) => {
    const [s] = await tx.select({ sampleOf: startups.sampleOf }).from(startups).where(eq(startups.id, copyId)).limit(1);
    if (!s) return {};
    if (!s.sampleOf) throw new Error("Only a copy of a sample startup can be deleted this way.");
    return deleteRowsOf(tx, "startup", copyId);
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
