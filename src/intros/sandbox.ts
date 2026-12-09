/**
 * Which intros count for whom, once visitors work in their own copies of sample startups (src/core/sample-copies.ts).
 *
 * A "seer" is the set of copies someone owns. On a page it comes from the browser's cookies (src/server/ownership.ts,
 * `introSeer`). When Patron itself acts for a copy, as in a search on one of its roles or an approval of an intro it
 * sent, it is the copy's sandbox: every copy that shares the copy's owner key, which is every copy one browser opened.
 *
 * null means "no sandbox filter": removed startups are hidden from every seer. Patron's own seer (the
 * two functions below) is never null. It doesn't depend on the check, so a seed or eval run with the check off against
 * a database that has copies still leaves the copies' intros out of every sample search. With no copies it changes
 * nothing.
 *
 * Plain database reads, no cookies, so the match pool, the intros service and scripts can all use it.
 */
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { ownerCheckOn } from "../core/owner-keys";
import { introsSeenBy } from "../core/sample-copies";
import { db } from "../db/client";
import { ownerKeys } from "../db/schema/core";
import { intros, roles, startups } from "../db/schema/matching";
import { students } from "../db/schema/profile";

export type Seer = ReadonlySet<string> | null;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Q = typeof db | Tx;

/** The copies that share a copy's owner key: one visitor's sandbox. Empty when the startup isn't a copy. */
export async function sandboxOf(startupId: string, q: Q = db): Promise<Set<string>> {
  const [s] = await q.select({ sampleOf: startups.sampleOf }).from(startups).where(eq(startups.id, startupId)).limit(1);
  if (!s?.sampleOf) return new Set();
  const rows = await q
    .select({ id: startups.id })
    .from(startups)
    .innerJoin(ownerKeys, eq(ownerKeys.subjectId, startups.id))
    .where(and(isNotNull(startups.sampleOf), sql`${ownerKeys.keyHash} = (select key_hash from owner_keys where subject_id = ${startupId})`));
  return new Set([startupId, ...rows.map((r) => r.id)]);
}

/** Who Patron acts for on this startup: its sandbox when it is a copy, nobody's otherwise. */
export async function seerForStartup(startupId: string, q: Q = db): Promise<Seer> {
  return sandboxOf(startupId, q);
}

/** The same, for a role's startup. */
export async function seerForRole(roleId: string, q: Q = db): Promise<Seer> {
  const [r] = await q.select({ startupId: roles.startupId }).from(roles).where(eq(roles.id, roleId)).limit(1);
  return r ? sandboxOf(r.startupId, q) : new Set();
}

/**
 * The intros `seer` may see, in the order given. Removed startups are left out before applying the copy rules. With
 * the check on, an intro whose startup no longer exists counts as a copy's, so a copy deleted halfway through
 * something never shows. With it off nothing gets deleted that way, and such an intro counts as it always did.
 */
export async function introsSeen<T extends { studentId: string; startupId: string }>(rows: T[], seer: Seer, q: Q = db): Promise<T[]> {
  if (!rows.length) return rows;
  const startupIds = [...new Set(rows.map((r) => r.startupId))];
  const known = await q.select({ id: startups.id, sampleOf: startups.sampleOf, removedAt: startups.removedAt }).from(startups).where(inArray(startups.id, startupIds));
  const removed = new Set(known.filter((s) => s.removedAt).map((s) => s.id));
  const visible = rows.filter((r) => !removed.has(r.startupId));
  if (!seer || !visible.length) return visible;
  const studentIds = [...new Set(visible.map((r) => r.studentId))];
  const samples = new Set(
    (await q.select({ id: students.id }).from(students).where(and(inArray(students.id, studentIds), eq(students.isSample, true)))).map((r) => r.id),
  );
  if (!samples.size) return visible;
  const plain = new Set(known.filter((k) => !k.sampleOf).map((k) => k.id));
  const copies = new Set(ownerCheckOn() ? startupIds.filter((id) => !plain.has(id)) : known.filter((k) => k.sampleOf).map((k) => k.id));
  return introsSeenBy(visible, samples, copies, seer);
}

/** A student's approved intros as `seer` sees them: what the five-at-once limit counts. */
export async function activeIntrosFor(studentId: string, seer: Seer, q: Q = db): Promise<number> {
  const rows = await q.select({ studentId: intros.studentId, startupId: intros.startupId }).from(intros).where(and(eq(intros.studentId, studentId), eq(intros.status, "approved")));
  return (await introsSeen(rows, seer, q)).length;
}
