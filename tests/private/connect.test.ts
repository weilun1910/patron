/**
 * Connecting GitHub: the gate, the signed ticket, the callback's decisions and finishConnect's checks, with a stubbed
 * fetch and an in-memory store. Nothing reaches GitHub.
 */
import crypto from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GithubAppConfig } from "../../src/ingest/github-app";
import { callbackStep, finishConnect, newConnectTicket, privateReposState, readConnectTicket, signConnectTicket, type ConnectDeps, type ConnectionRow } from "../../src/profile/private-repos";

const { privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const cfg: GithubAppConfig = { clientId: "Iv23test", clientSecret: "test-secret", privateKey: privateKey.export({ type: "pkcs1", format: "pem" }).toString(), slug: "patron-test", appId: null };
const ENV = { PATRON_GITHUB_APP_CLIENT_ID: "a", PATRON_GITHUB_APP_CLIENT_SECRET: "b", PATRON_GITHUB_APP_PRIVATE_KEY: "k", PATRON_GITHUB_APP_SLUG: "s" };

afterEach(() => vi.unstubAllGlobals());

describe("privateReposState", () => {
  it("is off without the app, without a billed key, and on a hosted copy without the owner check", () => {
    expect(privateReposState({})).toEqual({ on: false, off: "no_app" });
    expect(privateReposState({ ...ENV })).toEqual({ on: false, off: "not_billed" });
    expect(privateReposState({ ...ENV, PATRON_GEMINI_BILLED: "1", VERCEL: "1" })).toEqual({ on: false, off: "no_owner_check" });
    expect(privateReposState({ ...ENV, PATRON_GEMINI_BILLED: "1" }).on).toBe(true);
    expect(privateReposState({ ...ENV, PATRON_GEMINI_BILLED: "1", VERCEL: "1", PATRON_REQUIRE_OWNER: "1" }).on).toBe(true);
  });
});

describe("the connect ticket", () => {
  const now = Date.UTC(2026, 11, 9, 12);
  it("round-trips while fresh", () => {
    const t = newConnectTicket("stu_a", now);
    expect(readConnectTicket(cfg, signConnectTicket(cfg, t), now + 60_000)).toEqual(t);
  });
  it("is refused when expired, tampered with, signed with another secret or missing", () => {
    const t = newConnectTicket("stu_a", now);
    const v = signConnectTicket(cfg, t);
    expect(readConnectTicket(cfg, v, now + 16 * 60_000)).toBeNull();
    const [body, sig] = v.split(".");
    const forged = Buffer.from(JSON.stringify({ s: "stu_b", n: t.nonce, e: t.expiresAt, c: t.consentedAt })).toString("base64url");
    expect(readConnectTicket(cfg, `${forged}.${sig}`, now)).toBeNull();
    expect(readConnectTicket({ clientSecret: "other" }, `${body}.${sig}`, now)).toBeNull();
    expect(readConnectTicket(cfg, undefined, now)).toBeNull();
  });
});

describe("callbackStep", () => {
  const q = { error: null, setupAction: "install", code: "c1", installationId: "77", state: "n1" };
  it("finishes the good case", () => expect(callbackStep(q, { nonce: "n1" })).toEqual({ kind: "finish", code: "c1", installationId: "77" }));
  it("sends the student through sign-in when the state is missing or wrong", () => {
    expect(callbackStep({ ...q, state: null }, { nonce: "n1" })).toEqual({ kind: "authorize" });
    expect(callbackStep({ ...q, state: "other" }, { nonce: "n1" })).toEqual({ kind: "authorize" });
  });
  it("stops on a cancel, an install waiting for an owner, or a strange installation id", () => {
    expect(callbackStep({ ...q, error: "access_denied", code: null }, { nonce: "n1" })).toEqual({ kind: "stop", problem: "cancelled" });
    expect(callbackStep({ ...q, setupAction: "request" }, { nonce: "n1" })).toEqual({ kind: "stop", problem: "request" });
    expect(callbackStep({ ...q, installationId: "77;drop" }, { nonce: "n1" })).toEqual({ kind: "stop", problem: "mismatch" });
  });
});

describe("finishConnect", () => {
  const user = { id: 9, login: "sam", type: "User" };
  const personal = { id: 77, app_slug: "patron-test", account: { id: 9, login: "sam", type: "User" }, repository_selection: "selected", suspended_at: null };
  function world(o: { installs?: unknown[]; install?: unknown; existing?: Awaited<ReturnType<ConnectDeps["existing"]>> } = {}) {
    const saved: ConnectionRow[] = [];
    const revoked: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
      const j = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status });
      if (url.endsWith("/login/oauth/access_token")) return j({ access_token: "ghu_once" });
      if (url.endsWith("/user")) return j(user);
      if (url.includes("/user/installations")) return j({ installations: o.installs ?? [personal] });
      if (/\/app\/installations\/\d+$/.test(url) && (init.method ?? "GET") === "GET") return o.install === null ? j({}, 404) : j(o.install ?? personal);
      if (url.includes("/applications/") && init.method === "DELETE") {
        revoked.push(JSON.parse(String(init.body)).access_token);
        return new Response(null, { status: 204 });
      }
      return j({}, 404);
    });
    const deps: ConnectDeps = { existing: async () => o.existing ?? null, save: async (r) => void saved.push(r) };
    return { saved, revoked, deps };
  }
  const p = { studentId: "stu_a", code: "c1", installationId: "77", consentedAt: new Date(0) };

  it("stores the connection for an install on the student's own account and revokes the user token", async () => {
    const w = world();
    expect(await finishConnect(cfg, p, w.deps)).toEqual({ ok: true, login: "sam" });
    expect(w.saved).toEqual([{ studentId: "stu_a", installationId: "77", githubUserId: "9", githubLogin: "sam", repositorySelection: "selected", status: "active", consentedAt: new Date(0) }]);
    expect(w.revoked).toEqual(["ghu_once"]);
  });
  it("finds the install through /user/installations when GitHub sent no installation id", async () => {
    const w = world();
    expect((await finishConnect(cfg, { ...p, installationId: null }, w.deps)).ok).toBe(true);
  });
  it("refuses an organization install", async () => {
    const org = { ...personal, id: 78, account: { id: 500, login: "acme", type: "Organization" } };
    const w = world({ installs: [org] });
    expect(await finishConnect(cfg, { ...p, installationId: "78" }, w.deps)).toEqual({ ok: false, problem: "org" });
    expect(await finishConnect(cfg, { ...p, installationId: null }, w.deps)).toEqual({ ok: false, problem: "org" });
    expect(w.saved).toEqual([]);
    expect(w.revoked.length).toBe(2);
  });
  it("refuses an install that isn't in the signed-in person's list (a faked installation id)", async () => {
    const w = world();
    expect(await finishConnect(cfg, { ...p, installationId: "99" }, w.deps)).toEqual({ ok: false, problem: "mismatch" });
  });
  it("refuses an install on a different user's account", async () => {
    const w = world({ installs: [{ ...personal, account: { id: 10, login: "other", type: "User" } }] });
    expect(await finishConnect(cfg, p, w.deps)).toEqual({ ok: false, problem: "mismatch" });
  });
  it("refuses All repositories and says which install to fix", async () => {
    const w = world({ install: { ...personal, repository_selection: "all" } });
    expect(await finishConnect(cfg, p, w.deps)).toEqual({ ok: false, problem: "all", installationId: "77" });
  });
  it("refuses an install that's gone by the time the app looks", async () => {
    const w = world({ install: null });
    expect(await finishConnect(cfg, p, w.deps)).toEqual({ ok: false, problem: "mismatch" });
  });
  it("refuses a second GitHub account on a profile that still holds private repos, and allows it on one that doesn't", async () => {
    expect(await finishConnect(cfg, p, world({ existing: { githubUserId: "10", privateSources: 2 } }).deps)).toEqual({ ok: false, problem: "other_account" });
    expect((await finishConnect(cfg, p, world({ existing: { githubUserId: "10", privateSources: 0 } }).deps)).ok).toBe(true);
  });
  it("records a paused install as suspended", async () => {
    const w = world({ install: { ...personal, suspended_at: "2026-12-01T00:00:00Z" } });
    await finishConnect(cfg, p, w.deps);
    expect(w.saved[0].status).toBe("suspended");
  });
  it("says GitHub didn't answer on a network failure, and logs no token", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("fetch failed");
    });
    expect(await finishConnect(cfg, p, { existing: async () => null, save: async () => {} })).toEqual({ ok: false, problem: "github_down" });
    expect(JSON.stringify(err.mock.calls)).not.toContain("ghu_");
    err.mockRestore();
  });
});
