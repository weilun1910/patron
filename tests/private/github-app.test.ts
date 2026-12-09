/** The GitHub App client with a stubbed fetch and a key pair made for the test. Nothing reaches GitHub. */
import crypto from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as app from "../../src/ingest/github-app";

const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const pem = privateKey.export({ type: "pkcs1", format: "pem" }).toString();
const cfg: app.GithubAppConfig = { clientId: "Iv23test", clientSecret: "test-secret", privateKey: pem, slug: "patron-test", appId: null };

type Call = { url: string; method: string; headers: Record<string, string>; body: unknown };
function stubFetch(answer: (c: Call) => { status?: number; json?: unknown }) {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const c: Call = { url, method: init.method ?? "GET", headers: (init.headers ?? {}) as Record<string, string>, body: init.body ? JSON.parse(String(init.body)) : undefined };
    calls.push(c);
    const a = answer(c);
    const status = a.status ?? 200;
    return new Response(status === 204 ? null : JSON.stringify(a.json ?? {}), { status });
  });
  return calls;
}
afterEach(() => vi.unstubAllGlobals());

describe("githubAppConfig", () => {
  it("is null until every required variable is set", () => {
    expect(app.githubAppConfig({})).toBeNull();
    expect(app.githubAppConfig({ PATRON_GITHUB_APP_CLIENT_ID: "a", PATRON_GITHUB_APP_CLIENT_SECRET: "b", PATRON_GITHUB_APP_SLUG: "c" })).toBeNull();
  });
  it("turns escaped newlines in the key back into real ones", () => {
    const c = app.githubAppConfig({ PATRON_GITHUB_APP_CLIENT_ID: "a", PATRON_GITHUB_APP_CLIENT_SECRET: "b", PATRON_GITHUB_APP_SLUG: "c", PATRON_GITHUB_APP_PRIVATE_KEY: pem.replace(/\n/g, "\\n") });
    expect(c?.privateKey).toBe(pem);
  });
});

describe("appJwt", () => {
  it("is signed with the app key, names the client id and expires within 10 minutes", () => {
    const now = Date.UTC(2026, 11, 9, 12);
    const jwt = app.appJwt(cfg, now);
    const [h, p, s] = jwt.split(".");
    expect(JSON.parse(Buffer.from(h, "base64url").toString())).toEqual({ alg: "RS256", typ: "JWT" });
    const payload = JSON.parse(Buffer.from(p, "base64url").toString());
    expect(payload.iss).toBe("Iv23test");
    expect(payload.exp - Math.floor(now / 1000)).toBeLessThanOrEqual(600);
    expect(payload.exp).toBeGreaterThan(payload.iat);
    expect(crypto.verify("RSA-SHA256", Buffer.from(`${h}.${p}`), publicKey, Buffer.from(s, "base64url"))).toBe(true);
  });
});

describe("installationToken", () => {
  it("asks for one repo and only Contents and Metadata read", async () => {
    const calls = stubFetch(() => ({ status: 201, json: { token: "ghs_tok" } }));
    expect(await app.installationToken(cfg, "77", "123456")).toBe("ghs_tok");
    expect(calls[0].url).toBe("https://api.github.com/app/installations/77/access_tokens");
    expect(calls[0].method).toBe("POST");
    expect(calls[0].body).toEqual({ repository_ids: [123456], permissions: { contents: "read", metadata: "read" } });
    expect(calls[0].headers.authorization).toMatch(/^Bearer ey/);
  });
  it("asks for Metadata read alone when listing repos", async () => {
    const calls = stubFetch(() => ({ status: 201, json: { token: "ghs_list" } }));
    await app.installationToken(cfg, "77");
    expect(calls[0].body).toEqual({ permissions: { metadata: "read" } });
  });
});

describe("the user token", () => {
  it("is swapped, used and revoked with the client secret", async () => {
    const calls = stubFetch((c) => {
      if (c.url.endsWith("/login/oauth/access_token")) return { json: { access_token: "ghu_user" } };
      if (c.url.endsWith("/user")) return { json: { id: 9, login: "sam", type: "User" } };
      if (c.method === "DELETE") return { status: 204 };
      return { status: 404 };
    });
    const tok = await app.exchangeCode(cfg, "code1");
    expect(await app.getUser(tok)).toEqual({ id: 9, login: "sam", type: "User" });
    await app.revokeUserToken(cfg, tok);
    const del = calls.find((c) => c.method === "DELETE")!;
    expect(del.url).toBe("https://api.github.com/applications/Iv23test/token");
    expect(del.body).toEqual({ access_token: "ghu_user" });
    expect(del.headers.authorization).toBe(`Basic ${Buffer.from("Iv23test:test-secret").toString("base64")}`);
  });
  it("says so when GitHub refuses the code, without the code in the message", async () => {
    stubFetch(() => ({ json: { error: "bad_verification_code" } }));
    await expect(app.exchangeCode(cfg, "secretcode")).rejects.toThrow(/refused the code/);
    await expect(app.exchangeCode(cfg, "secretcode")).rejects.not.toThrow(/secretcode/);
  });
});

describe("installs and repos", () => {
  it("reads an install, and null when it's gone", async () => {
    stubFetch((c) => (c.url.endsWith("/77") ? { json: { id: 77, account: { id: 9, login: "sam", type: "User" }, repository_selection: "selected", suspended_at: null } } : { status: 404 }));
    expect((await app.getInstallation(cfg, 77))?.repository_selection).toBe("selected");
    expect(await app.getInstallation(cfg, 78)).toBeNull();
  });
  it("pages through the picked repos", async () => {
    const repo = (i: number) => ({ id: i, name: `r${i}`, full_name: `sam/r${i}`, private: true, fork: false, description: null, owner: { id: 9, login: "sam", type: "User" } });
    stubFetch((c) => ({ json: { repositories: /&page=1$/.test(c.url) ? Array.from({ length: 100 }, (_, i) => repo(i)) : [repo(100)] } }));
    expect(await app.listInstallationRepos("ghs_list")).toHaveLength(101);
  });
  it("uninstalls, and treats an install that's already gone as done", async () => {
    const calls = stubFetch(() => ({ status: 404 }));
    await app.deleteInstallation(cfg, 77);
    expect(calls[0].method).toBe("DELETE");
    expect(calls[0].url).toBe("https://api.github.com/app/installations/77");
  });
  it("names the path in errors with ids taken out, never a token", async () => {
    stubFetch(() => ({ status: 500, json: { message: "boom ghs_secret" } }));
    await expect(app.installationToken(cfg, 77, 5)).rejects.toThrow("GitHub 500 on POST /app/installations/{id}/access_tokens");
  });
  it("builds the install and sign-in links with the state", () => {
    expect(app.installUrl(cfg, "n1")).toBe("https://github.com/apps/patron-test/installations/new?state=n1");
    expect(app.authorizeUrl(cfg, "n1")).toBe("https://github.com/login/oauth/authorize?client_id=Iv23test&state=n1");
  });
});
