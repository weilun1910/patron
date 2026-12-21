/**
 * Drizzle over postgres-js. One pool per process, kept on globalThis so Next hot reload reuses it.
 * Works the same from the dev server, scripts and tests (they all talk to the same Postgres server).
 */
import "../core/env";
import postgres from "postgres";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "./schema";

type Db = PostgresJsDatabase<typeof schema>;
type G = { __patronSql?: postgres.Sql; __patronDb?: Db; __patronReady?: Promise<void> };
const g = globalThis as unknown as G;

function url(): string {
  const u = process.env.DATABASE_URL;
  if (!u) throw new Error("DATABASE_URL is not set. Run `npm run db` and see .env.example.");
  return u;
}

/**
 * Pool size and how long an unused connection stays open. On Vercel (which sets VERCEL=1) a function can be paused
 * between requests, and a connection left open across a pause may be dead when it wakes up, so idle connections
 * close after 5 seconds and fewer are kept. The hosted database also sits behind a pooler of its own.
 */
export function poolOptions(env: Record<string, string | undefined> = process.env): { max: number; idle_timeout: number } {
  return env.VERCEL ? { max: 5, idle_timeout: 5 } : { max: 10, idle_timeout: 30 };
}

export function sqlClient(): postgres.Sql {
  if (!g.__patronSql) {
    g.__patronSql = postgres(url(), { ...poolOptions(), onnotice: () => {} });
  }
  return g.__patronSql;
}

function makeDb(): Db {
  if (!g.__patronDb) g.__patronDb = drizzle(sqlClient(), { schema });
  return g.__patronDb;
}

/** The drizzle instance. Created lazily on first use so importing this file never opens a connection. */
export const db: Db = new Proxy({} as Db, {
  get(_t, prop, _r) {
    const real = makeDb() as unknown as Record<string | symbol, unknown>;
    const v = real[prop];
    return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(real) : v;
  },
});

const REQUIRED_TABLES = ["llm_calls", "llm_cache", "run_events", "llm_slots", "llm_model_state", "students", "sources", "artifacts", "evidence", "graph_nodes", "graph_edges", "suggestions", "profile_runs", "profile_publications", "admin_actions", "pilot_challenges", "pilot_sessions", "pilot_startup_accounts", "pilot_passwords", "pilot_login_limits"];

/**
 * Makes sure the schema exists. Outside Next it applies the schema (idempotent push) if tables are missing.
 * Inside Next it only checks and tells you to run `npm run db:push`, so drizzle-kit never gets bundled.
 */
export async function ready(): Promise<void> {
  if (!g.__patronReady) {
    g.__patronReady = (async () => {
      const sql = sqlClient();
      const rows = await sql<{ table_name: string }[]>`select table_name from information_schema.tables where table_schema = 'public'`;
      const have = new Set(rows.map((r) => r.table_name));
      // owner_keys is only read when the owner check is on, so a laptop without it keeps working as before.
      const required = process.env.PATRON_REQUIRE_OWNER === "1" ? [...REQUIRED_TABLES, "owner_keys"] : REQUIRED_TABLES;
      const missing = required.filter((t) => !have.has(t));
      if (missing.length === 0) return;
      if (process.env.NEXT_RUNTIME) {
        throw new Error(`Database schema missing tables (${missing.join(", ")}). Run \`npm run db:push\`.`);
      }
      const { pushSchemaNow } = await import("./push");
      await pushSchemaNow();
    })().catch((e) => {
      g.__patronReady = undefined;
      throw e;
    });
  }
  return g.__patronReady;
}

export async function closeDb(): Promise<void> {
  if (g.__patronSql) {
    await g.__patronSql.end({ timeout: 5 });
    g.__patronSql = undefined;
    g.__patronDb = undefined;
    g.__patronReady = undefined;
  }
}
