/**
 * Every row that belongs to one student or startup, found by column so a table added later is covered too: any
 * table with a student_id (or, for a startup, a startup_id, role_id, match_run_id, candidate_id or intro_id) that
 * points at it, and any table with a run_id that points at one of its runs (their progress events and leases). Plus
 * its owner key and the row itself, and for a student the cached model answers about their private repos. Never
 * touched otherwise: the admin's own log (admin_actions keeps the name), and the model ledger and cache (llm_calls,
 * llm_cache), which aren't filed by person or startup.
 *
 * Three callers: the admin page's Delete for good (src/server/admin.ts), Start over on a visitor's copy of a sample
 * startup (deleteCopy in src/server/copies.ts), and a student's own Delete my profile (src/server/student-details.ts).
 * The last one keeps the founder's side of the student's intros and shortlist cards (FOUNDER_SIDE), so a founder's
 * records stay whole and can say the student left.
 */
import { sql, type SQL } from "drizzle-orm";
import { db } from "../db/client";

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type SubjectKind = "student" | "startup";

const NEVER = new Set(["admin_actions", "llm_calls", "llm_cache", "llm_slots", "llm_model_state"]);
type Target = { table: string; column: string; values: string[] };

/**
 * What a student leaving keeps: the startup's records of them. Their intros (and the check-ins, outcomes and reasons
 * filed by intro), the cards in founders' searches and the feedback founders gave on those cards. Everything else with
 * the student's id goes, a table added later included.
 */
export const FOUNDER_SIDE = new Set(["intros", "candidates", "founder_feedback"]);

async function deletionTargets(q: Tx | typeof db, kind: SubjectKind | "leaving", id: string): Promise<Target[]> {
  const cols = (await q.execute(
    sql`select table_name, column_name from information_schema.columns where table_schema = current_schema() and column_name in ('student_id', 'startup_id', 'role_id', 'match_run_id', 'candidate_id', 'intro_id', 'run_id')`,
  )) as unknown as Array<{ table_name: string; column_name: string }>;
  const tablesWith = (column: string) => cols.filter((c) => c.column_name === column && !NEVER.has(c.table_name)).map((c) => c.table_name);
  const ids = async (query: SQL) => ((await q.execute(query)) as unknown as Array<{ id: string }>).map((r) => r.id);
  const by = (column: string, values: string[]) => tablesWith(column).map((table) => ({ table, column, values }));

  if (kind === "leaving") {
    const [runIds, sourceIds] = await Promise.all([ids(sql`select id from profile_runs where student_id = ${id}`), ids(sql`select id from sources where student_id = ${id}`)]);
    return [
      ...by("student_id", [id]).filter((t) => !FOUNDER_SIDE.has(t.table)),
      { table: "llm_cache", column: "source_id", values: sourceIds },
      ...by("run_id", runIds),
      { table: "owner_keys", column: "subject_id", values: [id] },
      { table: "students", column: "id", values: [id] },
    ];
  }
  if (kind === "student") {
    const [introIds, cardIds, runIds, sourceIds] = await Promise.all([
      ids(sql`select id from intros where student_id = ${id}`),
      ids(sql`select id from candidates where student_id = ${id}`),
      ids(sql`select id from profile_runs where student_id = ${id}`),
      ids(sql`select id from sources where student_id = ${id}`),
    ]);
    return [
      ...by("intro_id", introIds),
      ...by("candidate_id", cardIds),
      ...by("student_id", [id]),
      // Cached model answers about a private repo carry its source id, so they go with the student too.
      { table: "llm_cache", column: "source_id", values: sourceIds },
      ...by("run_id", runIds),
      { table: "owner_keys", column: "subject_id", values: [id] },
      { table: "students", column: "id", values: [id] },
    ];
  }
  const roleIds = await ids(sql`select id from roles where startup_id = ${id}`);
  const inRoles = roleIds.length ? sql`role_id in (${sql.join(roleIds.map((r) => sql`${r}`), sql`, `)})` : sql`false`;
  const [introIds, cardIds, runIds] = await Promise.all([
    ids(sql`select id from intros where startup_id = ${id} or ${inRoles}`),
    ids(sql`select id from candidates where ${inRoles}`),
    ids(sql`select id from match_runs where ${inRoles}`),
  ]);
  return [
    ...by("intro_id", introIds),
    ...by("candidate_id", cardIds),
    ...by("match_run_id", runIds),
    ...by("role_id", roleIds),
    ...by("startup_id", [id]),
    ...by("run_id", runIds),
    { table: "owner_keys", column: "subject_id", values: [id] },
    { table: "startups", column: "id", values: [id] },
  ];
}

/** One WHERE per table, so a row reached two ways is counted and deleted once. */
async function byTable(q: Tx | typeof db, kind: SubjectKind | "leaving", id: string): Promise<Map<string, SQL>> {
  const out = new Map<string, SQL[]>();
  for (const t of await deletionTargets(q, kind, id)) {
    if (!t.values.length) continue;
    const cond = sql`${sql.identifier(t.column)} in (${sql.join(t.values.map((v) => sql`${v}`), sql`, `)})`;
    out.set(t.table, [...(out.get(t.table) ?? []), cond]);
  }
  return new Map([...out].map(([table, conds]) => [table, sql.join(conds, sql` or `)]));
}

/** How many rows per table `deleteRowsOf` would delete, leaving out tables with none. */
export async function countRowsOf(q: Tx | typeof db, kind: SubjectKind | "leaving", id: string): Promise<Record<string, number>> {
  const rows: Record<string, number> = {};
  for (const [table, where] of await byTable(q, kind, id)) {
    const [r] = (await q.execute(sql`select count(*)::int as n from ${sql.identifier(table)} where ${where}`)) as unknown as Array<{ n: number }>;
    if (r.n) rows[table] = r.n;
  }
  return rows;
}

/** Deletes them, inside the caller's transaction. Returns the rows deleted per table, leaving out tables with none. */
export async function deleteRowsOf(tx: Tx, kind: SubjectKind | "leaving", id: string): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const [table, where] of await byTable(tx, kind, id)) {
    const [r] = (await tx.execute(sql`with gone as (delete from ${sql.identifier(table)} where ${where} returning 1) select count(*)::int as n from gone`)) as unknown as Array<{ n: number }>;
    if (r.n) out[table] = r.n;
  }
  return out;
}
