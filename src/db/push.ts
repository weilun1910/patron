/**
 * Idempotent schema push. Runs the drizzle-kit CLI (`drizzle-kit push --force`, config in drizzle.config.ts)
 * under a Postgres advisory lock so two scripts pushing at once don't race. Node scripts only, never imported by Next.
 * (drizzle-kit's programmatic pushSchema exits the process on postgres-js introspection, so the CLI is used.)
 */
import "../core/env";
import { spawnSync } from "node:child_process";
import path from "node:path";
import postgres from "postgres";

export async function pushSchemaNow(): Promise<{ output: string }> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await sql`select pg_advisory_lock(424242)`;
    const bin = path.resolve(process.cwd(), "node_modules/.bin/drizzle-kit");
    const r = spawnSync(bin, ["push", "--force"], { env: process.env, encoding: "utf8", cwd: process.cwd() });
    const output = `${r.stdout ?? ""}${r.stderr ?? ""}`.replace(/\r/g, "\n");
    if (r.status !== 0) throw new Error(`drizzle-kit push failed:\n${output}`);
    return { output };
  } finally {
    try {
      await sql`select pg_advisory_unlock(424242)`;
    } catch {}
    await sql.end({ timeout: 5 });
  }
}
