/**
 * Opening a workspace with edit rights from the admin page, on the TEST database (TEST_DATABASE_URL), never the dev
 * one. Skipped when no test database is reachable. Every row is made up and carries the tsop_ marker, and the admin key
 * is a made-up test value. Cookies live in a stand-in jar.
 */
import "../../src/core/env";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TEST_URL = process.env.TEST_DATABASE_URL;
const DEV_URL = process.env.DATABASE_URL;

async function reachable(): Promise<boolean> {
  if (!TEST_URL || TEST_URL === DEV_URL) return false;
  try {
    const s = postgres(TEST_URL, { max: 1, connect_timeout: 3, onnotice: () => {} });
    await s`select 1`;
    await s.end();
    return true;
  } catch {
    return false;
  }
}
const ok = await reachable();
if (ok) process.env.DATABASE_URL = TEST_URL; // before the db client opens its pool

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));

const P = "tsop_";
const KEY = "made-up-test-key";
const A = `stu_${P}a`;
const B = `stu_${P}b`;
const SAMPLE = `stu_${P}sample`;
const GONE = `stu_${P}gone`;
const SU = `su_${P}a`;

describe.skipIf(!ok)("opening a workspace from the admin page (test database)", () => {
  let m: {
    db: typeof import("../../src/db/client")["db"];
    s: typeof import("../../src/db/schema");
    orm: typeof import("drizzle-orm");
    admin: typeof import("../../src/server/admin");
    actions: typeof import("../../src/app/admin/actions");
    owner: typeof import("../../src/server/ownership");
    key: typeof import("../../src/core/admin-key");
  };

  async function cleanup() {
    const { db, s, orm } = m;
    await db.delete(s.students).where(orm.like(s.students.id, `stu_${P}%`));
    await db.delete(s.startups).where(orm.like(s.startups.id, `su_${P}%`));
    await db.delete(s.adminActions).where(orm.like(s.adminActions.subjectId, `%_${P}%`));
  }

  beforeAll(async () => {
    const client = await import("../../src/db/client");
    await client.ready();
    m = {
      db: client.db,
      s: await import("../../src/db/schema"),
      orm: await import("drizzle-orm"),
      admin: await import("../../src/server/admin"),
      actions: await import("../../src/app/admin/actions"),
      owner: await import("../../src/server/ownership"),
      key: await import("../../src/core/admin-key"),
    };
    await cleanup();
    const prefs = { openTo: ["internship"], roleKinds: [], stages: ["growth"], domains: [], blockedCompanies: [], note: "" };
    type Row = typeof m.s.students.$inferInsert;
    const student = (id: string, name: string, extra: Partial<Row> = {}): Row => ({ id, name, email: `${id}@example.edu`, classYear: 2027, major: "History", isSample: false, published: true, preferences: prefs as Row["preferences"], ...extra });
    await m.db.insert(m.s.students).values([student(A, "Juno Ashgrove"), student(B, "Otto Brennan"), student(SAMPLE, "Sample Sela", { isSample: true }), student(GONE, "Gone Gale", { removedAt: new Date() })]);
    await m.db.insert(m.s.startups).values({ id: SU, name: "Marrowfield", domain: "marrowfield.example", oneLiner: "x", stage: "growth", industry: "x", verified: true, isSample: false });
  }, 120_000);

  afterAll(async () => {
    if (m) await cleanup();
  });

  beforeEach(() => {
    jar.clear();
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("PATRON_ADMIN_KEY", KEY);
    vi.stubEnv("PATRON_REQUIRE_OWNER", "1");
  });
  afterEach(() => vi.unstubAllEnvs());

  const opens = async (id: string) => (await m.admin.adminActionsFor(id)).filter((a) => a.action === "open_workspace").length;

  it("gives edit rights to the one workspace opened, logs it, and never makes the admin the owner", async () => {
    expect(await m.owner.studentAccess(A)).toBe("preview");
    jar.set(m.key.ADMIN_COOKIE, m.key.adminToken(KEY));
    // The admin cookie alone opens nothing.
    expect(await m.owner.studentAccess(A)).toBe("preview");

    expect(await m.actions.openWorkspaceAction(A)).toEqual({ path: `/student/${A}`, granted: true });
    expect(await opens(A)).toBe(1);
    expect(await m.owner.studentAccess(A)).toBe("edit");
    await expect(m.owner.requireStudentEdit(A)).resolves.toBeUndefined();
    await expect(m.owner.studentPage(A)).resolves.toBe("edit");
    expect(await m.owner.studentView(A)).toEqual({ access: "edit", owner: false });
    await expect(m.owner.ownerLink(A)).rejects.toThrow("Only the owner");
    expect(await m.owner.studentAccess(B)).toBe("preview");

    // Opening the startup replaces the grant.
    expect(await m.actions.openWorkspaceAction(SU)).toEqual({ path: `/startup/${SU}`, granted: true });
    expect(await m.owner.startupAccess(SU)).toBe("edit");
    expect((await m.owner.startupView(SU)).owner).toBe(false);
    expect(await m.owner.studentAccess(A)).toBe("preview");
    expect(await opens(SU)).toBe(1);
  });

  it("stops working without the admin cookie, or once the key changes", async () => {
    jar.set(m.key.ADMIN_COOKIE, m.key.adminToken(KEY));
    await m.actions.openWorkspaceAction(B);
    expect(await m.owner.studentAccess(B)).toBe("edit");
    vi.stubEnv("PATRON_ADMIN_KEY", "a-new-made-up-key");
    expect(await m.owner.studentAccess(B)).toBe("preview");
    vi.stubEnv("PATRON_ADMIN_KEY", KEY);
    jar.delete(m.key.ADMIN_COOKIE);
    expect(await m.owner.studentAccess(B)).toBe("preview");
    // A grant copied onto another id doesn't count.
    jar.set(m.key.ADMIN_COOKIE, m.key.adminToken(KEY));
    jar.set(m.key.ADMIN_OPEN_COOKIE, m.key.openGrant(KEY, B).replace(B, A));
    expect(await m.owner.studentAccess(A)).toBe("preview");
  });

  it("refuses without the admin cookie, and only goes there for samples, removed rows and laptops", async () => {
    await expect(m.actions.openWorkspaceAction(A)).rejects.toThrow("NOT_FOUND");
    jar.set(m.key.ADMIN_COOKIE, m.key.adminToken(KEY));
    expect(await m.actions.openWorkspaceAction(SAMPLE)).toEqual({ path: `/student/${SAMPLE}`, granted: false });
    expect(await opens(SAMPLE)).toBe(0);
    expect(await m.owner.studentAccess(SAMPLE)).toBe("view");
    expect(await m.actions.openWorkspaceAction(GONE)).toEqual({ failed: "Put it back first. A removed profile or startup has no pages." });

    // On a laptop the admin page is open and nothing is granted or logged.
    vi.stubEnv("VERCEL", "");
    jar.clear();
    const before = await opens(A);
    expect(await m.actions.openWorkspaceAction(A)).toEqual({ path: `/student/${A}`, granted: false });
    expect(jar.size).toBe(0);
    expect(await opens(A)).toBe(before);
    expect(await m.owner.studentAccess(A)).toBe("preview");
  });
});
