/**
 * Makes a new edit link for a student profile or a startup, and prints it once.
 *
 *   npm run owner-link -- <stu_... or su_...> [--url https://your-copy.vercel.app]
 *
 * For a profile made before owner keys existed (it belongs to nobody until it has one), or for someone who lost
 * their link and cleared their cookies. Any old link for it stops working. Uses DATABASE_URL, so point that at the
 * database whose copy of Patron the link is for. Samples are left alone: nobody owns them.
 */
import "../src/core/env";
import { eq, sql } from "drizzle-orm";
import { db, ready, closeDb } from "../src/db/client";
import { ownerKeys, startups, students } from "../src/db/schema";
import { claimPath, hashOwnerKey, isSubjectId, newOwnerKey } from "../src/core/owner-keys";

async function main() {
  const args = process.argv.slice(2);
  const urlAt = args.indexOf("--url");
  const urlArg = args.find((a) => a.startsWith("--url="))?.slice(6) ?? (urlAt >= 0 ? args[urlAt + 1] : undefined);
  const id = args.find((a, i) => !a.startsWith("--") && !(urlAt >= 0 && i === urlAt + 1)) ?? "";
  const base = (urlArg ?? process.env.PATRON_PUBLIC_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  if (!isSubjectId(id)) throw new Error("Give a student id (stu_...) or a startup id (su_...).");

  await ready();
  const have = await db.execute<{ n: number }>(sql`select count(*)::int as n from information_schema.tables where table_schema = 'public' and table_name = 'owner_keys'`);
  if (!have[0]?.n) throw new Error("This database has no owner_keys table yet. Run `npm run db:push` against it first.");

  const kind = id.startsWith("su_") ? "startup" : "student";
  const table = kind === "startup" ? startups : students;
  const [row] = await db.select({ name: table.name, isSample: table.isSample }).from(table).where(eq(table.id, id)).limit(1);
  if (!row) throw new Error(`No ${kind} with id ${id} in this database.`);
  if (row.isSample) throw new Error(`${row.name} is a sample, and samples don't have owners.`);

  const key = newOwnerKey();
  const keyHash = hashOwnerKey(key);
  await db.insert(ownerKeys).values({ subjectId: id, kind, keyHash }).onConflictDoUpdate({ target: ownerKeys.subjectId, set: { keyHash, createdAt: new Date() } });
  console.log(`Edit link for ${row.name}. It's shown only this once, and any older link for it no longer works:\n`);
  console.log(`  ${base}${claimPath(id, key)}\n`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
