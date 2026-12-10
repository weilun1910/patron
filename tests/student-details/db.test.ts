/**
 * Your details, on the TEST database (TEST_DATABASE_URL), never the dev one. Skipped when no test database is
 * reachable. The guard is checked three ways: the owner may, someone else may not, and a sample may not. No model calls.
 *
 * Each "browser" is its own cookie jar, swapped in under next/headers, as in tests/hosting/ownership-db.test.ts.
 * Every row carries the tsdt_ marker.
 */
import "../../src/core/env";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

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

const browser = vi.hoisted(() => ({ jar: new Map<string, string>() }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (browser.jar.has(name) ? { name, value: browser.jar.get(name)! } : undefined),
    getAll: () => [...browser.jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => void browser.jar.set(name, value),
    delete: (name: string) => void browser.jar.delete(name),
  }),
  headers: async () => new Headers({ host: "patron.example", "x-forwarded-proto": "https" }),
}));
vi.mock("next/navigation", () => ({
  RedirectType: { push: "push", replace: "replace" },
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));

function newBrowser() {
  const jar = new Map<string, string>();
  return { jar, use: () => void (browser.jar = jar) };
}

const P = "tsdt_";
const failed = (v: unknown) => (v && typeof v === "object" && "failed" in v ? (v as { failed: string }).failed : null);

describe.skipIf(!ok)("your details (test database)", () => {
  let m: {
    db: typeof import("../../src/db/client")["db"];
    s: typeof import("../../src/db/schema");
    orm: typeof import("drizzle-orm");
    actions: typeof import("../../src/app/server-actions");
    directory: typeof import("../../src/lib/directory");
  };
  const owner = newBrowser();
  const stranger = newBrowser();
  const made = { students: new Set<string>() };
  const SAMPLE = `stu_${P}sample`;

  async function cleanup() {
    const { db, s, orm } = m;
    const stu = [...made.students, SAMPLE, ...(await db.select({ id: s.students.id }).from(s.students).where(orm.like(s.students.name, `${P}%`))).map((r) => r.id)];
    await db.delete(s.ownerKeys).where(orm.inArray(s.ownerKeys.subjectId, stu));
    await db.delete(s.students).where(orm.inArray(s.students.id, stu));
  }

  /** A fresh real student, made by the owner's browser like the onboarding form does. */
  async function makeStudent(name = "Ada Quill"): Promise<string> {
    owner.use();
    const st = await m.actions.createStudentAction({ name: `${P}${name}`, email: `${P}ada@example.edu`, classYear: 2027, major: "Computer Science" });
    if (failed(st)) throw new Error(failed(st)!);
    const id = (st as { id: string }).id;
    made.students.add(id);
    return id;
  }
  const row = async (id: string) => (await m.db.select().from(m.s.students).where(m.orm.eq(m.s.students.id, id)))[0];

  beforeAll(async () => {
    vi.stubEnv("PATRON_REQUIRE_OWNER", "1");
    const client = await import("../../src/db/client");
    await client.ready();
    m = {
      db: client.db,
      s: await import("../../src/db/schema"),
      orm: await import("drizzle-orm"),
      actions: await import("../../src/app/server-actions"),
      directory: await import("../../src/lib/directory"),
    };
    await cleanup();
    await m.db.insert(m.s.students).values({ id: SAMPLE, name: `${P}Sam Sample`, email: `${P}sam@example.edu`, classYear: 2028, major: "Economics", isSample: true, published: false, preferences: { openTo: [], roleKinds: [], stages: [], domains: [], blockedCompanies: [], note: "" } } as never);
  }, 120_000);

  afterEach(() => {
    vi.stubEnv("PATRON_REQUIRE_OWNER", "1");
  });

  afterAll(async () => {
    if (m) await cleanup();
    vi.unstubAllEnvs();
  });

  it("lets the owner change their details, and only them", async () => {
    const id = await makeStudent();
    await m.db.update(m.s.students).set({ anonymizedHeadline: "Senior, engineering. Built a payments ledger used by two clubs." }).where(m.orm.eq(m.s.students.id, id));

    owner.use();
    const done = await m.actions.updateStudentAction(id, { name: `  ${P}Ada   Q. Quill `, email: ` ${P.toUpperCase()}ADA@Yale.EDU `, classYear: 2028, major: "Economics" });
    expect(failed(done)).toBeNull();
    const r = await row(id);
    expect(r).toMatchObject({ name: `${P}Ada Q. Quill`, email: `${P}ada@yale.edu`, classYear: 2028, major: "Economics" });
    // The opening Patron writes follows the new year and major; the model's sentence stays.
    expect(r.anonymizedHeadline).toMatch(/^(Junior|Sophomore|Senior|First-year), economics\. Built a payments ledger used by two clubs\.$/);
    // Where the name shows, the new one shows.
    expect((await m.directory.loadStudentDirectory()).find((e) => e.id === id)?.name).toBe(`${P}Ada Q. Quill`);

    expect(failed(await m.actions.updateStudentAction(id, { email: "not an email" }))).toBe("That doesn't look like an email address.");
    expect(failed(await m.actions.updateStudentAction(id, { name: "   " }))).toBe("Add your name. Startups only see it after you approve an intro.");
    expect(failed(await m.actions.updateStudentAction(id, { classYear: 2031 }))).toBe("Pick 2027 or 2028.");
    expect((await row(id)).name).toBe(`${P}Ada Q. Quill`);

    stranger.use();
    expect(failed(await m.actions.updateStudentAction(id, { name: `${P}Someone Else` }))).toBe("Only the student who made this profile can change it.");
    expect((await row(id)).name).toBe(`${P}Ada Q. Quill`);
  });

  it("never changes a sample, with the owner check on or off", async () => {
    stranger.use();
    const msg = "Sample profiles can't be changed here. Make your own profile to try this.";
    expect(failed(await m.actions.updateStudentAction(SAMPLE, { name: `${P}Changed` }))).toBe(msg);
    vi.stubEnv("PATRON_REQUIRE_OWNER", "");
    expect(failed(await m.actions.updateStudentAction(SAMPLE, { name: `${P}Changed` }))).toBe(msg);
    expect(await row(SAMPLE)).toMatchObject({ name: `${P}Sam Sample` });
  });
});
