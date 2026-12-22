/** Account isolation checks on a separate test database. No email or model calls. */
import "../../src/core/env";
import postgres from "postgres";
import { describe, expect, it, vi } from "vitest";

const url = process.env.TEST_DATABASE_URL;
async function reachable() {
  if (!url || url === process.env.DATABASE_URL) return false;
  try {
    const sql = postgres(url, { max: 1, connect_timeout: 3, onnotice: () => {} });
    await sql`select 1`;
    await sql.end();
    return true;
  } catch { return false; }
}
const ok = await reachable();
if (ok) process.env.DATABASE_URL = url;
const browser = vi.hoisted(() => ({ token: "" }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: browser.token }) }) }));

describe.skipIf(!ok)("verified workspace access", () => {
  it("shares company workspaces by domain and isolates the test mailbox", async () => {
    const auth = await import("../../src/server/pilot-auth");
    const core = await import("../../src/core/pilot-auth");
    const { db, closeDb, ready } = await import("../../src/db/client");
    const s = await import("../../src/db/schema");
    const { eq, inArray } = await import("drizzle-orm");
    await ready();
    const marker = `test-${core.tokenHash(core.newToken()).slice(0, 12)}`;
    const domain = `${marker}.invalid`;
    const emails = [`one@${domain}`, `two@${domain}`, core.STARTUP_TEST_EMAIL];
    const tokens: string[] = [];
    const created: string[] = [];
    const issue = async (email: string) => {
      const token = core.newToken();
      tokens.push(core.tokenHash(token));
      await db.insert(s.pilotSessions).values({ tokenHash: core.tokenHash(token), email, role: "startups", expiresAt: new Date(Date.now() + 60_000) });
      browser.token = token;
    };
    const create = async (email: string) => {
      const id = `${marker}-${created.length}`;
      const result = await auth.createPilotWorkspace("startups", async (_email, writer) => {
        await writer.insert(s.startups).values({ id, name: marker, domain: email.split("@")[1], oneLiner: "Test", stage: "seed", industry: "Test", isSample: false, verified: true });
        created.push(id);
        return { id };
      });
      return result.id;
    };
    try {
      await issue(emails[0]);
      const company = await create(emails[0]);
      await issue(emails[1]);
      expect((await auth.pilotSession())?.subjectId).toBe(company);
      expect(await create(emails[1])).toBe(company);
      await issue(emails[2]);
      const existing = (await auth.pilotSession())?.subjectId;
      if (existing) throw new Error("Test mailbox already has a workspace in the test database.");
      const test = await create(emails[2]);
      expect(test).not.toBe(company);
      expect((await auth.pilotSession())?.subjectId).toBe(test);
      await auth.setPilotPassword({ email: emails[0], role: "startups", subjectId: company }, "a test password long enough");
      const login = await auth.passwordSignIn("startups", emails[1], "a test password long enough");
      expect(login).toBeNull();
      const first = await auth.passwordSignIn("startups", emails[0], "a test password long enough");
      expect(first?.path).toBe(`/startup/${company}`);
      if (first) tokens.push(core.tokenHash(first.token));

      await db.update(s.startups).set({ removedAt: new Date() }).where(inArray(s.startups.id, created));
      for (const email of [emails[1], emails[2]]) {
        await issue(email);
        expect(await auth.pilotSession()).toBeNull();
        await expect(create(email)).rejects.toThrow("Sign in");
      }
      expect(created).toHaveLength(2);
      const active = marker + "-active";
      await db.insert(s.startups).values({ id: active, name: marker, domain, oneLiner: "Test", stage: "seed", industry: "Test", isSample: false, verified: true });
      created.push(active);
      await issue(emails[1]);
      expect((await auth.pilotSession())?.subjectId).toBe(active);
      expect(await create(emails[1])).toBe(active);
    } finally {
      await db.delete(s.pilotPasswords).where(inArray(s.pilotPasswords.email, emails.slice(0, 2)));
      await db.delete(s.pilotStartupAccounts).where(inArray(s.pilotStartupAccounts.startupId, created.length ? created : ["none"]));
      await db.delete(s.pilotSessions).where(inArray(s.pilotSessions.tokenHash, tokens.length ? tokens : ["none"]));
      if (created.length) await db.delete(s.startups).where(inArray(s.startups.id, created));
      await db.delete(s.pilotLoginLimits).where(eq(s.pilotLoginLimits.key, "email:" + core.tokenHash(emails[0])));
      await closeDb();
    }
  });
  it.each(["students", "startups"] as const)("requires a fresh link to replace a %s password and revokes prior access", async (role) => {
    const auth = await import("../../src/server/pilot-auth");
    const core = await import("../../src/core/pilot-auth");
    const { POST: verify } = await import("../../src/app/api/auth/verify/route");
    const { db, ready, closeDb } = await import("../../src/db/client");
    const s = await import("../../src/db/schema");
    const { eq } = await import("drizzle-orm");
    const origin = "https://patron.example";
    vi.stubEnv("PATRON_APP_URL", origin);
    const email = `test-${crypto.randomUUID()}@${role === "students" ? "yale.edu" : "example.invalid"}`;
    const oldPass = "old fictional password";
    const password = "new fictional password";
    const account = { role, email, subjectId: null };
    const issue = async (ttl = 60_000) => {
      const token = core.newToken();
      await db.insert(s.pilotChallenges).values({ role, email, tokenHash: core.tokenHash(token), expiresAt: new Date(Date.now() + ttl) });
      return token;
    };
    const post = (body: object) => verify(new Request(origin + "/api/auth/verify", {
      method: "POST", headers: { origin }, body: JSON.stringify(body),
    }));
    const reset = (token?: string) => post({ intent: "reset", token, password });
    try {
      await ready();
      const first = await issue();
      expect(await auth.pilotResetEmail(first)).toBeNull();
      expect((await reset(first)).status).toBe(400);
      expect((await auth.consumePilotLink(first))?.path).toBe("/account/password");
      await auth.setPilotPassword(account, oldPass);
      const login = await auth.passwordSignIn(role, email, oldPass);
      browser.token = login!.token;
      expect(await auth.pilotSession()).toEqual(account);
      await expect(auth.setPilotPassword(account, password)).rejects.toThrow("already have a password");
      expect((await reset()).status).toBe(400);
      expect((await reset(browser.token)).status).toBe(400);
      expect((await reset(first)).status).toBe(400);
      expect((await reset(await issue(-1000))).status).toBe(400);
      const usual = await auth.consumePilotLink(await issue());
      expect(usual?.path).toBe(auth.dashboardPath(account));
      const token = await issue();
      const other = await issue();
      const options = await post({ intent: "reset-options", token });
      expect(options.headers.get("cache-control")).toBe("no-store");
      expect(await options.json()).toEqual({ email });
      expect((await post({ token, password })).status).toBe(400);
      expect((await post({ token, intent: "reset", password: "short" })).status).toBe(422);
      expect(await auth.pilotSession()).toEqual(account);
      const attempts = await Promise.all([reset(token), reset(other)]);
      expect(attempts.map((r) => r.status).sort()).toEqual([200, 400]);
      expect(await attempts.find((r) => r.ok)!.json()).toEqual({ path: auth.dashboardPath(account) });
      expect((await reset(token)).status).toBe(400);
      expect(await auth.consumePilotLink(other)).toBeNull();
      expect(await auth.pilotSession()).toBeNull();
      browser.token = usual!.token;
      expect(await auth.pilotSession()).toBeNull();
      expect(await auth.passwordSignIn(role, email, oldPass)).toBeNull();
      expect((await auth.passwordSignIn(role, email, password))?.path).toBe(auth.dashboardPath(account));
    } finally {
      browser.token = "";
      vi.unstubAllEnvs();
      await db.delete(s.pilotChallenges).where(eq(s.pilotChallenges.email, email));
      await db.delete(s.pilotSessions).where(eq(s.pilotSessions.email, email));
      await db.delete(s.pilotPasswords).where(eq(s.pilotPasswords.email, email));
      await db.delete(s.pilotLoginLimits).where(eq(s.pilotLoginLimits.key, "email:" + core.tokenHash(email)));
      await closeDb();
    }
  });

  it("verifies an emailed link before setting a password for a Yale student", async () => {
    const auth = await import("../../src/server/pilot-auth");
    const core = await import("../../src/core/pilot-auth");
    const { db, closeDb } = await import("../../src/db/client");
    const s = await import("../../src/db/schema");
    const { eq, inArray } = await import("drizzle-orm");
    const email = `test-${core.tokenHash(core.newToken()).slice(0, 12)}@yale.edu`;
    const tokens: string[] = [];
    let sent = "";
    vi.stubEnv("PATRON_EMAIL_PROVIDER", "resend");
    vi.stubEnv("RESEND_API_KEY", "test-key");
    vi.stubEnv("PATRON_AUTH_FROM", "Patron <test@example.invalid>");
    vi.stubEnv("PATRON_APP_URL", "https://patron.example");
    vi.stubGlobal("fetch", async (_url: unknown, init: RequestInit) => {
      sent = String(init.body);
      return new Response(null, { status: 200 });
    });
    try {
      expect((await auth.requestPilotLink(email, "students")).status).toBe(200);
      const message = JSON.parse(sent) as { to: string[]; text: string };
      expect(message.to).toEqual([email]);
      const link = /https:\/\/patron\.example\/login\/verify#([A-Za-z0-9_-]{43})/.exec(message.text);
      expect(link).not.toBeNull();
      const verified = await auth.consumePilotLink(link![1]);
      expect(verified?.path).toBe("/account/password");
      expect(await auth.consumePilotLink(link![1])).toBeNull();
      browser.token = verified!.token;
      tokens.push(core.tokenHash(browser.token));
      const session = await auth.pilotSession();
      expect(session?.email).toBe(email);
      expect(await auth.setPilotPassword(session!, "a long student password")).toBe("/student/new");
      const login = await auth.passwordSignIn("students", email, "a long student password");
      expect(login?.path).toBe("/student/new");
      if (login) tokens.push(core.tokenHash(login.token));
      expect(await auth.passwordSignIn("students", email, "wrong student password")).toBeNull();
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
      await db.delete(s.pilotPasswords).where(eq(s.pilotPasswords.email, email));
      await db.delete(s.pilotChallenges).where(eq(s.pilotChallenges.email, email));
      if (tokens.length) await db.delete(s.pilotSessions).where(inArray(s.pilotSessions.tokenHash, tokens));
      await db.delete(s.pilotLoginLimits).where(eq(s.pilotLoginLimits.key, "email:" + core.tokenHash(email)));
      await closeDb();
    }
  });

});

describe.skipIf(!ok)("hosted sign-in with Gmail", () => {
  it.each(["students", "startups"])("lets %s retry a failed send and sign in once", async (role) => {
    const { NextResponse } = await import("next/server");
    const { POST: requestLink } = await import("../../src/app/api/auth/request/route");
    const { POST: verifyLink } = await import("../../src/app/api/auth/verify/route");
    const { PILOT_COOKIE } = await import("../../src/core/pilot-auth");
    const { pilotSession } = await import("../../src/server/pilot-auth");
    const { db, closeDb, ready } = await import("../../src/db/client");
    const { pilotChallenges, pilotSessions } = await import("../../src/db/schema");
    const { eq } = await import("drizzle-orm");

    const origin = "https://patron.example";
    const marker = crypto.randomUUID();
    const email = role === "students" ? `test-${marker}@yale.edu` : `founder@${marker}.invalid`;
    const post = (path: string, body: object) => new Request(`${origin}/api/auth/${path}`, {
      method: "POST", headers: { origin, host: "internal.invalid", "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", role === "students" ? "patron.example" : "other.example");
    vi.stubEnv("PATRON_APP_URL", role === "students" ? undefined : origin);
    vi.stubEnv("PATRON_EMAIL_PROVIDER", "gmail");
    vi.stubEnv("PATRON_GMAIL_FROM", "patron-test@gmail.com");
    vi.stubEnv("GMAIL_CLIENT_ID", "test-client");
    vi.stubEnv("GMAIL_CLIENT_SECRET", "test-secret");
    vi.stubEnv("GMAIL_REFRESH_TOKEN", "test-refresh");
    const messages: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (url === "https://oauth2.googleapis.com/token") return Response.json({ access_token: "test-access" });
      if (url !== "https://gmail.googleapis.com/gmail/v1/users/me/messages/send"
        || new Headers(init.headers).get("authorization") !== "Bearer test-access") throw new Error("Unexpected request");
      const { raw } = JSON.parse(String(init.body));
      messages.push(Buffer.from(raw, "base64url").toString());
      return new Response(null, { status: messages.length === 1 ? 503 : 200 });
    });

    try {
      await ready();
      const send = () => requestLink(post("request", { email, role }));
      expect((await send()).status).toBe(503);
      expect(messages).toHaveLength(1);
      expect(await db.select().from(pilotChallenges).where(eq(pilotChallenges.email, email))).toEqual([]);

      const sent = await send();
      expect(sent.status).toBe(200);
      expect(await sent.json()).toMatchObject({ localInbox: false });
      expect(messages).toHaveLength(2);
      const [headers, encoded] = messages[1].split("\r\n\r\n");
      expect(headers.split("\r\n")).toContain(`To: ${email}`);
      const text = Buffer.from(encoded, "base64").toString();
      const link = text.match(/^https:\/\/patron\.example\/login\/verify#([\w-]{43})$/m);
      expect(link).not.toBeNull();
      const verify = () => verifyLink(post("verify", { token: link![1] }));
      const verified = await verify();
      expect(verified.status).toBe(200);
      expect(await verified.json()).toEqual({ path: "/account/password" });
      if (!(verified instanceof NextResponse)) throw new Error("Missing session cookie");
      const cookie = verified.cookies.get(PILOT_COOKIE);
      expect(cookie).toMatchObject({ secure: true, httpOnly: true });
      browser.token = cookie!.value;
      expect(await pilotSession()).toEqual({ email, role, subjectId: null });
      expect((await verify()).status).toBe(400);
    } finally {
      browser.token = "";
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
      await db.delete(pilotChallenges).where(eq(pilotChallenges.email, email));
      await db.delete(pilotSessions).where(eq(pilotSessions.email, email));
      await closeDb();
    }
  });
});
