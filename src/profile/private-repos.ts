/**
 * Private repos a student picks on GitHub: whether they're turned on here, connecting the GitHub App, the repo
 * picker, noticing when access goes away, and disconnecting. No "server-only" guard, so tests and scripts can use it;
 * the routes and server actions add the owner checks (src/server/github.ts, src/app/server-actions.ts).
 *
 * Patron reads a private repo only when the student picked it on GitHub, on their personal account, and only on a
 * copy of Patron with a billed Gemini key (Google doesn't train on paid-tier text). See docs/architecture.md,
 * "Reading a private repo".
 */
import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db, ready } from "../db/client";
import { githubConnections, sources } from "../db/schema";
import { id } from "../core/ids";
import { toSource } from "./store";
import type { Source } from "../core/types";
import { SkipSourceError, isBanned, type FetchedArtifact, type ReadContext } from "../ingest/types";
import { NoAccessError, listPrivateRepoFiles, readPrivateRepo } from "../ingest/github";
import {
  GithubAppError,
  deleteInstallation,
  exchangeCode,
  getInstallation,
  getUser,
  getUserInstallations,
  githubAppConfig,
  privateReposState,
  installationSettingsUrl,
  installationToken,
  listInstallationRepos,
  revokeUserToken,
  type GithubAppConfig,
  type GithubInstallation,
  type GithubRepo,
  type PrivateReposOff,
} from "../ingest/github-app";

type Env = Record<string, string | undefined>;

/* ---------------- the gate ---------------- */

export { privateReposState, type PrivateReposOff };

export function requirePrivateRepos(env: Env = process.env): GithubAppConfig {
  const s = privateReposState(env);
  if (!s.on) throw new Error("Private repos aren't turned on for this copy of Patron yet.");
  return s.cfg;
}

/* ---------------- the connect cookie ---------------- */

export const CONNECT_COOKIE = "patron_gh_connect";
export const CONNECT_TTL_MS = 15 * 60 * 1000;

export interface ConnectTicket {
  studentId: string;
  nonce: string;
  expiresAt: number;
  consentedAt: number;
}

function mac(secret: string, body: string): string {
  return crypto.createHmac("sha256", secret).update(body).digest("base64url");
}

/** A signed, short-lived ticket that ties the GitHub round trip to the student who pressed Connect GitHub. */
export function newConnectTicket(studentId: string, now = Date.now()): ConnectTicket {
  return { studentId, nonce: crypto.randomBytes(18).toString("base64url"), expiresAt: now + CONNECT_TTL_MS, consentedAt: now };
}

export function signConnectTicket(cfg: Pick<GithubAppConfig, "clientSecret">, t: ConnectTicket): string {
  const body = Buffer.from(JSON.stringify({ s: t.studentId, n: t.nonce, e: t.expiresAt, c: t.consentedAt })).toString("base64url");
  return `${body}.${mac(cfg.clientSecret, body)}`;
}

/** The ticket, or null when it's missing, tampered with or expired. */
export function readConnectTicket(cfg: Pick<GithubAppConfig, "clientSecret">, value: string | undefined | null, now = Date.now()): ConnectTicket | null {
  if (!value) return null;
  const [body, sig] = value.split(".");
  if (!body || !sig) return null;
  const want = Buffer.from(mac(cfg.clientSecret, body));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null;
  try {
    const j = JSON.parse(Buffer.from(body, "base64url").toString()) as { s?: unknown; n?: unknown; e?: unknown; c?: unknown };
    if (typeof j.s !== "string" || typeof j.n !== "string" || typeof j.e !== "number" || typeof j.c !== "number") return null;
    if (j.e < now) return null;
    return { studentId: j.s, nonce: j.n, expiresAt: j.e, consentedAt: j.c };
  } catch {
    return null;
  }
}

/* ---------------- finishing the connect ---------------- */

export type ConnectProblem = "cancelled" | "org" | "all" | "request" | "mismatch" | "expired" | "github_down" | "other_account";

/**
 * What the callback does with GitHub's query string. An install waiting for an organization owner stops. A missing
 * or wrong state means the code isn't used: a sign-in round trip returns a fresh code with the state (whether GitHub
 * keeps the state through an install isn't documented, and this covers both cases).
 */
export function callbackStep(
  q: { error: string | null; setupAction: string | null; code: string | null; installationId: string | null; state: string | null },
  ticket: Pick<ConnectTicket, "nonce">,
): { kind: "stop"; problem: ConnectProblem } | { kind: "authorize" } | { kind: "finish"; code: string; installationId: string | null } {
  if (q.error) return { kind: "stop", problem: "cancelled" };
  if (q.setupAction === "request") return { kind: "stop", problem: "request" };
  if (!q.code) return { kind: "stop", problem: "cancelled" };
  if (q.installationId !== null && !/^\d{1,20}$/.test(q.installationId)) return { kind: "stop", problem: "mismatch" };
  if (q.state !== ticket.nonce) return { kind: "authorize" };
  return { kind: "finish", code: q.code, installationId: q.installationId };
}

export interface ConnectionRow {
  studentId: string;
  installationId: string;
  githubUserId: string;
  githubLogin: string;
  repositorySelection: string;
  status: "active" | "suspended" | "gone";
  consentedAt: Date;
}

export interface ConnectDeps {
  /** The student's current connection and how many private repos they hold. */
  existing(studentId: string): Promise<{ githubUserId: string; privateSources: number } | null>;
  save(row: ConnectionRow): Promise<void>;
}

const dbDeps: ConnectDeps = {
  async existing(studentId) {
    await ready();
    const [c] = await db.select().from(githubConnections).where(eq(githubConnections.studentId, studentId)).limit(1);
    if (!c) return null;
    const priv = await db.select({ id: sources.id }).from(sources).where(and(eq(sources.studentId, studentId), eq(sources.access, "private")));
    return { githubUserId: c.githubUserId, privateSources: priv.length };
  },
  async save(row) {
    await ready();
    const values = { ...row, connectedAt: new Date(), checkedAt: new Date() };
    await db.insert(githubConnections).values(values).onConflictDoUpdate({ target: githubConnections.studentId, set: values });
  },
};

/**
 * Runs after GitHub sends the student back with a code. Proves the install is on the signed-in person's own account
 * (the check GitHub recommends against a faked installation_id), refuses organization installs and "All repositories",
 * stores the connection and revokes the user token. Patron reads with installation tokens only after this.
 */
export async function finishConnect(
  cfg: GithubAppConfig,
  p: { studentId: string; code: string; installationId: string | null; consentedAt: Date },
  deps: ConnectDeps = dbDeps,
): Promise<{ ok: true; login: string } | { ok: false; problem: ConnectProblem; installationId?: string }> {
  let userToken: string | null = null;
  try {
    userToken = await exchangeCode(cfg, p.code);
    const user = await getUser(userToken);
    const installs = (await getUserInstallations(userToken)).filter((i) => !i.app_slug || i.app_slug === cfg.slug);
    let inst: GithubInstallation | undefined;
    if (p.installationId) {
      inst = installs.find((i) => String(i.id) === p.installationId);
      if (!inst) return { ok: false, problem: "mismatch" };
    } else {
      inst = installs.find((i) => i.account?.type === "User" && i.account.id === user.id) ?? installs.find((i) => i.account?.type !== "User");
      if (!inst) return { ok: false, problem: "mismatch" };
    }
    if (inst.account?.type !== "User") return { ok: false, problem: "org" };
    if (inst.account.id !== user.id) return { ok: false, problem: "mismatch" };
    const fresh = await getInstallation(cfg, inst.id);
    if (!fresh) return { ok: false, problem: "mismatch" };
    if (fresh.account && (fresh.account.type !== "User" || fresh.account.id !== user.id)) return { ok: false, problem: "mismatch" };
    if (fresh.repository_selection === "all") return { ok: false, problem: "all", installationId: String(inst.id) };
    const had = await deps.existing(p.studentId);
    if (had && had.githubUserId !== String(user.id) && had.privateSources > 0) return { ok: false, problem: "other_account" };
    await deps.save({
      studentId: p.studentId,
      installationId: String(inst.id),
      githubUserId: String(user.id),
      githubLogin: user.login,
      repositorySelection: fresh.repository_selection,
      status: fresh.suspended_at ? "suspended" : "active",
      consentedAt: p.consentedAt,
    });
    return { ok: true, login: user.login };
  } catch (e) {
    if (e instanceof GithubAppError && e.status === 400) return { ok: false, problem: "expired" };
    console.error(`[github] connect failed: ${e instanceof GithubAppError ? e.message : e instanceof Error ? e.name : "error"}`);
    return { ok: false, problem: "github_down" };
  } finally {
    if (userToken) await revokeUserToken(cfg, userToken).catch(() => console.warn("[github] could not revoke a user token"));
  }
}

/* ---------------- the connection, the picker and adding a repo ---------------- */

export type ConnectionView = {
  login: string;
  status: "active" | "suspended" | "gone";
  settingsUrl: string;
};

export async function getConnection(studentId: string): Promise<(typeof githubConnections.$inferSelect) | null> {
  await ready();
  const [c] = await db.select().from(githubConnections).where(eq(githubConnections.studentId, studentId)).limit(1);
  return c ?? null;
}

export function connectionView(c: typeof githubConnections.$inferSelect): ConnectionView {
  return { login: c.githubLogin, status: c.status as ConnectionView["status"], settingsUrl: installationSettingsUrl(c.installationId) };
}

export interface PickableRepo {
  repoId: string;
  fullName: string;
  state: "addable" | "added" | "fork" | "public" | "not_yours";
}

/** Whether one repo from the install may be added: private, not a fork, on the connected account, not a private term. */
export function repoCheck(r: GithubRepo, githubUserId: string): PickableRepo["state"] | "banned" {
  if (isBanned(r.name) || isBanned(r.full_name) || isBanned(r.owner?.login) || isBanned(r.description)) return "banned";
  if (!r.private) return "public";
  if (r.fork) return "fork";
  if (String(r.owner?.id) !== githubUserId || r.owner?.type !== "User") return "not_yours";
  return "addable";
}

async function installRepos(cfg: GithubAppConfig, c: typeof githubConnections.$inferSelect): Promise<GithubRepo[]> {
  const token = await installationToken(cfg, c.installationId);
  return listInstallationRepos(token);
}

/** The repos the student let Patron see on GitHub, for the picker. Banned names are left out entirely. */
export async function listPickableRepos(studentId: string, cfg: GithubAppConfig = requirePrivateRepos()): Promise<PickableRepo[]> {
  const c = await getConnection(studentId);
  if (!c) throw new Error("Connect GitHub first.");
  const repos = await installRepos(cfg, c);
  const mine = await db.select({ repoId: sources.repoId }).from(sources).where(and(eq(sources.studentId, studentId), eq(sources.access, "private")));
  const added = new Set(mine.map((m) => m.repoId));
  const out: PickableRepo[] = [];
  for (const r of repos) {
    const state = repoCheck(r, c.githubUserId);
    if (state === "banned") continue;
    out.push({ repoId: String(r.id), fullName: r.full_name, state: state === "addable" && added.has(String(r.id)) ? "added" : state });
  }
  return out.sort((a, b) => a.fullName.localeCompare(b.fullName));
}

/** Paths the student unticked: at most 200 plain relative paths. */
export function cleanSkipPaths(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const out = new Set<string>();
  for (const p of input) {
    if (typeof p !== "string") continue;
    const path = p.trim();
    if (!path || path.length > 300 || path.startsWith("/") || /[\u0000-\u001f]/.test(path) || path.split("/").includes("..")) continue;
    out.add(path);
    if (out.size >= 200) break;
  }
  return [...out];
}

/**
 * The names of the files Patron would read in a repo the student is about to add, with the ones it always skips and
 * why, so they can untick any first. Only names: no file content is fetched and nothing goes to a model.
 */
export async function previewPrivateRepoFiles(
  studentId: string,
  repoId: string,
  cfg: GithubAppConfig = requirePrivateRepos(),
): Promise<{ fullName: string; wouldRead: string[]; skipped: Array<{ path: string; reason: string }>; unticked: string[] }> {
  const { c, r } = await addableRepo(studentId, repoId, cfg);
  let token: string;
  try {
    token = await installationToken(cfg, c.installationId, repoId);
  } catch (e) {
    if (e instanceof GithubAppError && [401, 403, 404, 422].includes(e.status)) throw new Error("Patron can't see that repo anymore. Pick it again on GitHub.");
    throw e;
  }
  const files = await listPrivateRepoFiles({ token, login: c.githubLogin, repoId });
  const [had] = await db.select({ skipPaths: sources.skipPaths }).from(sources).where(and(eq(sources.studentId, studentId), eq(sources.repoId, repoId))).limit(1);
  return { fullName: r.full_name, ...files, unticked: had?.skipPaths ?? [] };
}

async function addableRepo(studentId: string, repoId: string, cfg: GithubAppConfig) {
  if (!/^\d{1,20}$/.test(repoId)) throw new Error("Patron couldn't find that repo.");
  const c = await getConnection(studentId);
  if (!c) throw new Error("Connect GitHub first.");
  if (c.status !== "active") throw new Error("Patron is paused on your GitHub account, so it can't add repos right now.");
  const r = (await installRepos(cfg, c)).find((x) => String(x.id) === repoId);
  if (!r) throw new Error("Patron can't see that repo anymore. Pick it again on GitHub.");
  const state = repoCheck(r, c.githubUserId);
  if (state === "fork") throw new Error("Patron doesn't read forks, because most of the code in them is someone else's.");
  if (state === "public") throw new Error("This one's public, so add it in the box above.");
  if (state !== "addable") throw new Error("Patron couldn't add that repo.");
  return { c, r };
}

/**
 * Adds a picked repo as a private source, after checking again that it's in the install and may be read. `skipPaths`
 * are the files the student unticked in the file list; adding a repo that's already there updates them.
 */
export async function addPrivateRepo(studentId: string, repoId: string, cfg: GithubAppConfig = requirePrivateRepos(), skipPaths: string[] = []): Promise<Source> {
  const { r } = await addableRepo(studentId, repoId, cfg);
  const skip = cleanSkipPaths(skipPaths);
  const [had] = await db.select().from(sources).where(and(eq(sources.studentId, studentId), eq(sources.repoId, repoId))).limit(1);
  if (had) {
    if (JSON.stringify(had.skipPaths ?? []) === JSON.stringify(skip)) return toSource(had);
    const [row] = await db.update(sources).set({ skipPaths: skip, status: had.status === "no_access" ? had.status : "pending" }).where(eq(sources.id, had.id)).returning();
    return toSource(row);
  }
  const [row] = await db
    .insert(sources)
    .values({ id: id("src"), studentId, kind: "github_repo", label: r.full_name, locator: r.full_name, access: "private", repoId, readAllowed: true, status: "pending", skipPaths: skip })
    .returning();
  return toSource(row);
}

/* ---------------- noticing when access goes away ---------------- */

const CHECK_EVERY_MS = 10 * 60 * 1000;

/**
 * Asks GitHub whether the install is still there and which of the student's private repos it can still see. Marks
 * the connection gone or suspended, and each private source it can't open `no_access` (founders stop seeing its
 * evidence right away). A source that's back gets `pending` again. Updates a renamed repo's name. Nothing is deleted.
 * With `onlyIfStale`, it does nothing if the last check was under 10 minutes ago.
 */
export async function refreshPrivateAccess(studentId: string, opts: { onlyIfStale?: boolean; cfg?: GithubAppConfig } = {}): Promise<{ changed: boolean }> {
  const s = privateReposState();
  const cfg = opts.cfg ?? (s.on ? s.cfg : null);
  if (!cfg) return { changed: false };
  const c = await getConnection(studentId);
  if (!c) return { changed: false };
  if (opts.onlyIfStale && c.checkedAt && Date.now() - c.checkedAt.getTime() < CHECK_EVERY_MS) return { changed: false };
  const priv = await db.select().from(sources).where(and(eq(sources.studentId, studentId), eq(sources.access, "private")));
  let status: ConnectionView["status"] = "active";
  let visible = new Map<string, GithubRepo>();
  try {
    const inst = await getInstallation(cfg, c.installationId);
    if (!inst) status = "gone";
    else if (inst.suspended_at) status = "suspended";
    else visible = new Map((await installRepos(cfg, c)).map((r) => [String(r.id), r]));
  } catch (e) {
    if (e instanceof GithubAppError && (e.status === 403 || e.status === 404)) status = "gone";
    else {
      console.warn(`[github] access check skipped: ${e instanceof GithubAppError ? e.message : "no answer"}`);
      return { changed: false };
    }
  }
  await db.update(githubConnections).set({ status, checkedAt: new Date() }).where(eq(githubConnections.studentId, studentId));
  let changed = false;
  for (const src of priv) {
    const r = status === "active" && src.repoId ? visible.get(src.repoId) : undefined;
    const ok = !!r && repoCheck(r, c.githubUserId) === "addable";
    if (!ok && src.status !== "no_access") {
      await db.update(sources).set({ status: "no_access", error: null }).where(eq(sources.id, src.id));
      changed = true;
    } else if (ok && src.status === "no_access") {
      await db.update(sources).set({ status: "pending", contentHash: null }).where(eq(sources.id, src.id));
      changed = true;
    }
    if (ok && r && r.full_name !== src.locator) await db.update(sources).set({ locator: r.full_name, label: r.full_name }).where(eq(sources.id, src.id));
  }
  // The caller rebuilds the profile when something changed, so founders stop (or start again) seeing the work.
  return { changed };
}

/** Marks one private source `no_access` (a 403 or 404 while reading a repo Patron could read before). */
export async function markNoAccess(sourceId: string): Promise<void> {
  await ready();
  await db.update(sources).set({ status: "no_access", error: null }).where(eq(sources.id, sourceId));
}

/* ---------------- disconnecting ---------------- */

/**
 * Removes every private source (and everything found in them), uninstalls the app from the student's account and
 * deletes the connection. `removeSource` is passed in so this file doesn't import the service (which imports this).
 */
export async function disconnectGithub(studentId: string, removeSource: (sourceId: string) => Promise<void>, cfg?: GithubAppConfig | null): Promise<void> {
  const c = await getConnection(studentId);
  const priv = await db.select({ id: sources.id }).from(sources).where(and(eq(sources.studentId, studentId), eq(sources.access, "private")));
  for (const s of priv) await removeSource(s.id);
  if (c) await forgetInstallation(c.installationId, cfg);
  await db.delete(githubConnections).where(eq(githubConnections.studentId, studentId));
}

/** Uninstalls the app from a student's account, as far as GitHub lets it. A failure is logged and never thrown. */
export async function forgetInstallation(installationId: string, cfg?: GithubAppConfig | null): Promise<void> {
  const conf = cfg === undefined ? githubAppConfig() : cfg;
  if (!conf) return;
  await deleteInstallation(conf, installationId).catch(() => console.warn("[github] could not uninstall the app; the student can remove it on GitHub"));
}

/* ---------------- reading a private repo ---------------- */

/**
 * Mints a one-hour token that can open only this repo and reads it with care (readPrivateRepo). A repo the install
 * can't reach anymore, a paused or removed install, or a missing connection all throw NoAccessError, which marks the
 * source `no_access`.
 */
export async function readPrivateSource(src: { studentId: string; repoId: string | null; skipPaths?: string[] | null }, ctx: ReadContext): Promise<FetchedArtifact[]> {
  const s = privateReposState();
  if (!s.on) throw new SkipSourceError("Private repos aren't turned on for this copy of Patron yet.");
  const c = await getConnection(src.studentId);
  if (!c || c.status !== "active" || !src.repoId) throw new NoAccessError();
  let token: string;
  try {
    token = await installationToken(s.cfg, c.installationId, src.repoId);
  } catch (e) {
    if (e instanceof GithubAppError && [401, 403, 404, 422].includes(e.status)) throw new NoAccessError();
    throw e;
  }
  return readPrivateRepo({ ...ctx, github: { token, login: c.githubLogin, repoId: src.repoId, skipPaths: src.skipPaths ?? [] } });
}
