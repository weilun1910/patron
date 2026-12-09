/**
 * Patron's GitHub App, for private repos a student picks. Plain fetch and node:crypto, no SDK.
 *
 * The app asks for two repository permissions only, Contents: read and Metadata: read. Its private key signs a short
 * JWT (iss = client ID, under 10 minutes), which is swapped for a one-hour installation token. Every token Patron
 * reads code with is cut down to the one repo being read. A user token is used once while connecting, to prove the
 * install belongs to the person who signed in, and then revoked.
 */
import crypto from "node:crypto";

const API = "https://api.github.com";
const WEB = "https://github.com";

export interface GithubAppConfig {
  clientId: string;
  clientSecret: string;
  privateKey: string;
  slug: string;
  appId: string | null;
}

/** The app's settings from env vars, or null when any required one is missing. */
export function githubAppConfig(env: Record<string, string | undefined> = process.env): GithubAppConfig | null {
  const clientId = env.PATRON_GITHUB_APP_CLIENT_ID?.trim();
  const clientSecret = env.PATRON_GITHUB_APP_CLIENT_SECRET?.trim();
  const rawKey = env.PATRON_GITHUB_APP_PRIVATE_KEY?.trim();
  const slug = env.PATRON_GITHUB_APP_SLUG?.trim();
  if (!clientId || !clientSecret || !rawKey || !slug) return null;
  return { clientId, clientSecret, privateKey: rawKey.replace(/\\n/g, "\n"), slug, appId: env.PATRON_GITHUB_APP_ID?.trim() || null };
}

export type PrivateReposOff = "no_app" | "not_billed" | "no_owner_check";

/**
 * Private repos are on only when the GitHub App is set up, someone has said the Gemini key is billed, and, on a
 * hosted copy, the owner check is on (without it anyone could act as any student).
 */
export function privateReposState(env: Record<string, string | undefined> = process.env): { on: true; cfg: GithubAppConfig } | { on: false; off: PrivateReposOff } {
  const cfg = githubAppConfig(env);
  if (!cfg) return { on: false, off: "no_app" };
  if (env.PATRON_GEMINI_BILLED !== "1") return { on: false, off: "not_billed" };
  if (env.VERCEL && env.PATRON_REQUIRE_OWNER !== "1") return { on: false, off: "no_owner_check" };
  return { on: true, cfg };
}

/** A GitHub answer Patron didn't expect. `status` lets callers treat 403 and 404 as lost access. */
export class GithubAppError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "GithubAppError";
  }
}

const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64url");

/** The app's JWT: RS256, iss = client ID, issued a minute early for clock drift, expiring after 9 minutes. */
export function appJwt(cfg: Pick<GithubAppConfig, "clientId" | "privateKey">, nowMs = Date.now()): string {
  const now = Math.floor(nowMs / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = b64url(JSON.stringify({ iat: now - 60, exp: now + 9 * 60, iss: cfg.clientId }));
  const signature = crypto.sign("RSA-SHA256", Buffer.from(`${header}.${payload}`), cfg.privateKey);
  return `${header}.${payload}.${b64url(signature)}`;
}

function apiHeaders(auth?: string): Record<string, string> {
  const h: Record<string, string> = { accept: "application/vnd.github+json", "user-agent": "patron-reader", "x-github-api-version": "2022-11-28" };
  if (auth) h.authorization = auth;
  return h;
}

/** Path only in errors: never a token, never a response body (it can echo what was sent). */
async function call<T>(method: string, url: string, auth: string | undefined, body?: unknown): Promise<T | null> {
  const res = await fetch(url, {
    method,
    headers: { ...apiHeaders(auth), ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  if (res.status === 204) return null;
  if (!res.ok) throw new GithubAppError(`GitHub ${res.status} on ${method} ${new URL(url).pathname.replace(/\/\d+/g, "/{id}")}`, res.status);
  return (await res.json()) as T;
}

export interface GithubAccount {
  id: number;
  login: string;
  type: string; // User | Organization
}

export interface GithubInstallation {
  id: number;
  account: GithubAccount | null;
  app_id?: number;
  app_slug?: string;
  client_id?: string;
  repository_selection: "all" | "selected";
  suspended_at: string | null;
}

export interface GithubRepo {
  id: number;
  name: string;
  full_name: string;
  private: boolean;
  fork: boolean;
  description: string | null;
  owner: { id: number; login: string; type: string };
  default_branch?: string;
}

/** Where Connect GitHub sends the student: install the app and pick repos. */
export function installUrl(cfg: Pick<GithubAppConfig, "slug">, state: string): string {
  return `${WEB}/apps/${encodeURIComponent(cfg.slug)}/installations/new?state=${encodeURIComponent(state)}`;
}

/** Sign-in only, for when GitHub came back from the install without our state: returns a fresh code with it. */
export function authorizeUrl(cfg: Pick<GithubAppConfig, "clientId">, state: string, redirectUri?: string): string {
  const q = new URLSearchParams({ client_id: cfg.clientId, state });
  if (redirectUri) q.set("redirect_uri", redirectUri);
  return `${WEB}/login/oauth/authorize?${q}`;
}

/** Where the student changes which repos the app can see. */
export function installationSettingsUrl(installationId: string | number): string {
  return `${WEB}/settings/installations/${encodeURIComponent(String(installationId))}`;
}

/** Swaps the code from the callback for a user token. */
export async function exchangeCode(cfg: GithubAppConfig, code: string): Promise<string> {
  const res = await fetch(`${WEB}/login/oauth/access_token`, {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json", "user-agent": "patron-reader" },
    body: JSON.stringify({ client_id: cfg.clientId, client_secret: cfg.clientSecret, code }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new GithubAppError(`GitHub ${res.status} swapping the code`, res.status);
  const j = (await res.json()) as { access_token?: string; error?: string };
  if (!j.access_token) throw new GithubAppError(`GitHub refused the code (${j.error ?? "no token"})`, 400);
  return j.access_token;
}

export async function getUser(userToken: string): Promise<GithubAccount> {
  const u = await call<GithubAccount>("GET", `${API}/user`, `Bearer ${userToken}`);
  if (!u) throw new GithubAppError("GitHub returned no user", 500);
  return { id: u.id, login: u.login, type: u.type };
}

/** The installs of this app the signed-in user can reach. */
export async function getUserInstallations(userToken: string): Promise<GithubInstallation[]> {
  const out: GithubInstallation[] = [];
  for (let page = 1; page <= 10; page++) {
    const j = await call<{ installations: GithubInstallation[] }>("GET", `${API}/user/installations?per_page=100&page=${page}`, `Bearer ${userToken}`);
    const list = j?.installations ?? [];
    out.push(...list);
    if (list.length < 100) break;
  }
  return out;
}

/** The install as the app sees it, or null when it's gone (uninstalled). */
export async function getInstallation(cfg: GithubAppConfig, installationId: string | number): Promise<GithubInstallation | null> {
  try {
    return await call<GithubInstallation>("GET", `${API}/app/installations/${encodeURIComponent(String(installationId))}`, `Bearer ${appJwt(cfg)}`);
  } catch (e) {
    if (e instanceof GithubAppError && e.status === 404) return null;
    throw e;
  }
}

/**
 * A one-hour installation token. With a repo id it can read only that repo's contents and metadata. Without one it
 * gets metadata only, which is enough to list the repos the student picked.
 */
export async function installationToken(cfg: GithubAppConfig, installationId: string | number, repoId?: string | number): Promise<string> {
  const body =
    repoId !== undefined
      ? { repository_ids: [Number(repoId)], permissions: { contents: "read", metadata: "read" } }
      : { permissions: { metadata: "read" } };
  const j = await call<{ token: string }>("POST", `${API}/app/installations/${encodeURIComponent(String(installationId))}/access_tokens`, `Bearer ${appJwt(cfg)}`, body);
  if (!j?.token) throw new GithubAppError("GitHub returned no installation token", 500);
  return j.token;
}

/** The repos the student picked for this install. */
export async function listInstallationRepos(token: string): Promise<GithubRepo[]> {
  const out: GithubRepo[] = [];
  for (let page = 1; page <= 10; page++) {
    const j = await call<{ repositories: GithubRepo[] }>("GET", `${API}/installation/repositories?per_page=100&page=${page}`, `token ${token}`);
    const list = j?.repositories ?? [];
    out.push(...list);
    if (list.length < 100) break;
  }
  return out;
}

/** Revokes a user token so Patron keeps nothing but the install. */
export async function revokeUserToken(cfg: GithubAppConfig, userToken: string): Promise<void> {
  const basic = Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString("base64");
  await call<null>("DELETE", `${API}/applications/${encodeURIComponent(cfg.clientId)}/token`, `Basic ${basic}`, { access_token: userToken });
}

/** Uninstalls the app from the student's account (Disconnect GitHub). A 404 means it's already gone. */
export async function deleteInstallation(cfg: GithubAppConfig, installationId: string | number): Promise<void> {
  try {
    await call<null>("DELETE", `${API}/app/installations/${encodeURIComponent(String(installationId))}`, `Bearer ${appJwt(cfg)}`);
  } catch (e) {
    if (e instanceof GithubAppError && e.status === 404) return;
    throw e;
  }
}
