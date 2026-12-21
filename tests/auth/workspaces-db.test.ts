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
    } finally {
      await db.delete(s.pilotPasswords).where(inArray(s.pilotPasswords.email, emails.slice(0, 2)));
      await db.delete(s.pilotStartupAccounts).where(inArray(s.pilotStartupAccounts.startupId, created.length ? created : ["none"]));
      await db.delete(s.pilotSessions).where(inArray(s.pilotSessions.tokenHash, tokens.length ? tokens : ["none"]));
      if (created.length) await db.delete(s.startups).where(inArray(s.startups.id, created));
      await db.delete(s.pilotLoginLimits).where(eq(s.pilotLoginLimits.key, "email:" + core.tokenHash(emails[0])));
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
