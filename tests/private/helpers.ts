/**
 * Shared stand-ins for the private repo tests: a stubbed GitHub (the App's endpoints and one private repo) and a
 * scripted model that answers each purpose and records every request. Nothing here reaches GitHub or Gemini.
 */
import crypto from "node:crypto";
import type { Ai, JsonRequest } from "../../src/ai/gemini";

export const REPO_ID = "4242";
export const INSTALL_ID = 77;
export const LOGIN = "sam-dev";
export const USER_ID = 9;
export const REPO_NAME = "zarnwick-ledger";
export const FULL_NAME = `${LOGIN}/${REPO_NAME}`;

/** The env vars that turn private repos on, with a key pair made for this run. */
export function privateReposEnv(): Record<string, string> {
  const { privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  return {
    PATRON_GITHUB_APP_CLIENT_ID: "Iv23test",
    PATRON_GITHUB_APP_CLIENT_SECRET: "test-secret",
    PATRON_GITHUB_APP_PRIVATE_KEY: privateKey.export({ type: "pkcs1", format: "pem" }).toString(),
    PATRON_GITHUB_APP_SLUG: "patron-test",
    PATRON_GEMINI_BILLED: "1",
  };
}

export interface FakeRepoState {
  files: Record<string, string>;
  commits: string[];
  /** What GET /app/installations/{id} says: active, suspended or gone (404). */
  install: "active" | "suspended" | "gone";
  /** Repos the install can reach; by default the one private repo. */
  repos: Array<Record<string, unknown>>;
  /** Status for GET /repositories/{id}, when not 200. */
  repoStatus?: number;
}

export function repoJson(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: Number(REPO_ID), name: REPO_NAME, full_name: FULL_NAME, private: true, fork: false, archived: false, description: null, default_branch: "main",
    created_at: "2026-02-01T00:00:00Z", pushed_at: "2026-11-01T00:00:00Z", owner: { id: USER_ID, login: LOGIN, type: "User" }, ...over,
  };
}

/** Stubs fetch with GitHub's App and repo endpoints. Returns the live state (change it between calls) and a call log. */
export function fakeGithub(init: Partial<FakeRepoState> = {}) {
  const state: FakeRepoState = { files: {}, commits: [], install: "active", repos: [repoJson()], ...init };
  const calls: Array<{ method: string; path: string }> = [];
  const fetchFn = async (url: string | URL, req: RequestInit = {}) => {
    const u = new URL(String(url));
    const method = (req.method ?? "GET").toUpperCase();
    const p = u.pathname;
    calls.push({ method, path: p });
    const j = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status, headers: { "content-type": "application/json" } });
    if (u.hostname !== "api.github.com") return j({ message: "not stubbed" }, 599);
    if (p === `/app/installations/${INSTALL_ID}/access_tokens` && method === "POST") return j({ token: "ghs_test_token", expires_at: new Date(Date.now() + 3600_000).toISOString() }, 201);
    if (p === `/app/installations/${INSTALL_ID}` && method === "DELETE") return new Response(null, { status: 204 });
    if (p === `/app/installations/${INSTALL_ID}`) {
      if (state.install === "gone") return j({ message: "Not Found" }, 404);
      return j({ id: INSTALL_ID, app_slug: "patron-test", account: { id: USER_ID, login: LOGIN, type: "User" }, repository_selection: "selected", suspended_at: state.install === "suspended" ? "2026-12-01T00:00:00Z" : null });
    }
    if (p === "/installation/repositories") return j({ total_count: state.repos.length, repositories: u.searchParams.get("page") === "1" || !u.searchParams.get("page") ? state.repos : [] });
    if (p === `/repositories/${REPO_ID}`) return state.repoStatus ? j({}, state.repoStatus) : j(repoJson());
    if (p.endsWith("/languages")) return j({ TypeScript: 9000, Shell: 100 });
    if (p.endsWith("/contributors")) return j([{ login: LOGIN, contributions: 40, type: "User" }]);
    if (p.endsWith("/commits")) return j(state.commits.map((message) => ({ commit: { message } })));
    if (p.includes("/git/trees/")) return j({ tree: Object.keys(state.files).map((path) => ({ path, type: "blob", size: state.files[path].length })), truncated: false });
    if (p.includes("/contents/")) {
      const file = decodeURIComponent(p.split("/contents/")[1]);
      return file in state.files ? new Response(state.files[file]) : j({}, 404);
    }
    return j({ message: "Not Found" }, 404);
  };
  return { state, calls, fetch: fetchFn };
}

export interface Recorded {
  purpose: string;
  system: string;
  prompt: string;
}

type Item = { claim: string; quote: string; skills?: string[] };

/**
 * A model that answers by purpose: extraction returns the items the test gives for the text it sees (private or not),
 * the private check passes everything unless told otherwise, consolidation puts every item in one work, and the
 * summary writes fixed text. Every request is recorded.
 */
export function scriptedAi(script: { publicItems?: Item[]; privateItems?: Item[]; check?: (claim: string) => { supported: boolean; namesSomething: boolean }; echo?: boolean }) {
  const calls: Recorded[] = [];
  const embedded: string[] = [];
  const evidence = (items: Item[], workKey: string) =>
    items.map((it) => ({ workKey, claim: it.claim, anonClaim: it.claim, quote: it.quote, locator: "README.md", kind: "built", status: "done", actor: "student", skills: it.skills ?? ["TypeScript"], signals: [], domains: [] }));
  const ai: Ai = {
    async embed(texts) {
      embedded.push(...texts);
      return texts.map(() => {
        const v = new Array(768).fill(0);
        v[0] = 1;
        return v;
      });
    },
    async json<T>(o: JsonRequest<T>): Promise<T> {
      calls.push({ purpose: o.purpose, system: o.system ?? "", prompt: o.prompt });
      const echo = script.echo ? ` ${o.prompt.slice(0, 4000)}` : "";
      if (o.purpose === "extract") {
        const priv = (o.system ?? "").includes("PRIVATE REPOSITORY");
        const items = priv ? (script.privateItems ?? []) : (script.publicItems ?? []);
        const label = priv ? "A payments backend" : "Dorm scheduling app";
        return { works: [{ key: "w1", label, type: "project", summary: `${label}.`, org: null, role: null, timeframe: null, teamSize: null }], evidence: evidence(items, "w1") } as T;
      }
      if (o.purpose === "private:check") {
        const lines = o.prompt.split("\n").filter((l) => /^\d+ \| /.test(l));
        return { items: lines.map((l) => ({ i: Number(l.split(" | ")[0]), ...(script.check?.(l.split(" | ")[1]) ?? { supported: true, namesSomething: false }) })) } as T;
      }
      if (o.purpose === "consolidate") {
        const after = o.prompt.split(/\nEVIDENCE[^\n]*\n/)[1] ?? "";
        const ids = after.split("\n").map((l) => l.split(" | ")[0].trim()).filter(Boolean);
        return { works: [{ label: "Backend and scheduling work", type: "project", summary: `Backend work.${echo}`, org: null, role: null, timeframe: null, evidenceIds: ids }], claimGroups: [], skills: [{ name: "TypeScript", evidenceIds: ids }], interests: [], drop: [] } as T;
      }
      if (o.purpose === "summary") {
        const refs = [...o.prompt.matchAll(/^(e\d+)\b/gm)].map((m) => m[1]);
        return { headlineTail: `Builds backend systems.${echo}`, bullets: [`Has built backend systems.${echo}`], evidence: refs.map((ref) => ({ ref, description: `Built backend work.${echo}` })) } as T;
      }
      if (o.purpose === "summary:fix") return { fixes: [] } as T;
      throw new Error(`scriptedAi: no answer for ${o.purpose}`);
    },
  };
  return { ai, calls, embedded };
}

/** Waits for every background job the profile service started (graph rebuilds, summary rewrites). */
export async function settleJobs(): Promise<void> {
  const g = globalThis as unknown as { __patronJobs?: Map<string, Promise<unknown>> };
  for (let i = 0; i < 20; i++) {
    const open = [...(g.__patronJobs?.values() ?? [])];
    if (!open.length) return;
    await Promise.allSettled(open);
  }
}

/* ---------------- the test database ---------------- */

/** True when TEST_DATABASE_URL answers and isn't the dev database. Point DATABASE_URL at it before the client opens. */
export async function testDbReachable(): Promise<boolean> {
  const url = process.env.TEST_DATABASE_URL;
  if (!url || url === process.env.DATABASE_URL) return false;
  const { default: postgres } = await import("postgres");
  try {
    const s = postgres(url, { max: 1, connect_timeout: 3, onnotice: () => {} });
    await s`select 1`;
    await s.end();
    return true;
  } catch {
    return false;
  }
}

export interface Db {
  db: typeof import("../../src/db/client")["db"];
  p: typeof import("../../src/db/schema/profile");
  g: typeof import("../../src/db/schema/github");
  core: typeof import("../../src/db/schema/core");
  orm: typeof import("drizzle-orm");
}

export async function openDb(): Promise<Db> {
  const client = await import("../../src/db/client");
  await client.ready();
  return { db: client.db, p: await import("../../src/db/schema/profile"), g: await import("../../src/db/schema/github"), core: await import("../../src/db/schema/core"), orm: await import("drizzle-orm") };
}

/** Deletes everything a test student left, including cached answers tagged with its sources. */
export async function cleanupStudent(m: Db, sid: string): Promise<void> {
  const { db, p, g, core, orm } = m;
  const srcs = await db.select({ id: p.sources.id }).from(p.sources).where(orm.eq(p.sources.studentId, sid));
  if (srcs.length) await db.delete(core.llmCache).where(orm.inArray(core.llmCache.sourceId, srcs.map((s) => s.id)));
  for (const t of [p.evidence, p.artifacts, p.sources, p.graphNodes, p.graphEdges, p.suggestions, p.profileRuns]) await db.delete(t).where(orm.eq(t.studentId, sid));
  await db.delete(g.githubConnections).where(orm.eq(g.githubConnections.studentId, sid));
  await db.delete(p.students).where(orm.eq(p.students.id, sid));
}

/** A student with one public text source, one private repo source and an active GitHub connection. */
export async function seedPrivateStudent(m: Db, sid: string, publicText: string): Promise<{ pub: string; priv: string }> {
  const { db, p, g } = m;
  await db.insert(p.students).values({ id: sid, name: "Sam Tester", email: "sam.tester@example.edu", classYear: 2027, major: "Computer Science", isSample: false, preferences: { openTo: ["internship"], roleKinds: [], stages: [], domains: [], blockedCompanies: [], note: "" } });
  await db.insert(p.sources).values({ id: `${sid}_pub`, studentId: sid, kind: "text", label: "Dorm app", locator: publicText });
  await db.insert(p.sources).values({ id: `${sid}_priv`, studentId: sid, kind: "github_repo", label: FULL_NAME, locator: FULL_NAME, access: "private", repoId: REPO_ID });
  await db.insert(g.githubConnections).values({ studentId: sid, installationId: String(INSTALL_ID), githubUserId: String(USER_ID), githubLogin: LOGIN, repositorySelection: "selected", consentedAt: new Date(), checkedAt: new Date() });
  return { pub: `${sid}_pub`, priv: `${sid}_priv` };
}
