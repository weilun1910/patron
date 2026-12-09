/**
 * Owner keys for what Patron learns, on the TEST database (TEST_DATABASE_URL), never the dev one. Skipped when no test
 * database is reachable. Every new action checks that this browser added the startup, the same way the actions
 * around it do (src/server/ownership.ts). No model calls: a refused action stops before any.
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

const browser = vi.hoisted(() => ({ jar: new Map<string, string>() }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (browser.jar.has(name) ? { name, value: browser.jar.get(name)! } : undefined),
    set: (name: string, value: string) => void browser.jar.set(name, value),
  }),
  headers: async () => new Headers({ host: "patron.example", "x-forwarded-proto": "https" }),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@vercel/blob", () => ({ put: async () => ({}), get: async () => null, del: async () => {} }));

function newBrowser() {
  const jar = new Map<string, string>();
  return { jar, use: () => void (browser.jar = jar) };
}

const P = "tlown_";
const NOT_YOURS = "Only the person who added this startup can change it.";

describe.skipIf(!ok)("owner keys for what Patron learns (test database)", () => {
  let m: {
    db: typeof import("../../src/db/client")["db"];
    s: typeof import("../../src/db/schema");
    actions: typeof import("../../src/app/server-actions");
    owner: typeof import("../../src/server/ownership");
    orm: typeof import("drizzle-orm");
  };
  const made = { startups: new Set<string>() };

  async function cleanup() {
    const { db, s, orm } = m;
    const su = [...made.startups, ...(await db.select({ id: s.startups.id }).from(s.startups).where(orm.like(s.startups.name, `${P}%`))).map((r) => r.id)];
    if (!su.length) return;
    await db.delete(s.learningNotes).where(orm.inArray(s.learningNotes.startupId, su));
    const ins = (await db.select({ id: s.intros.id }).from(s.intros).where(orm.inArray(s.intros.startupId, su))).map((r) => r.id);
    if (ins.length) await db.delete(s.outcomeReasons).where(orm.inArray(s.outcomeReasons.introId, ins));
    await db.delete(s.intros).where(orm.inArray(s.intros.startupId, su));
    await db.delete(s.roles).where(orm.inArray(s.roles.startupId, su));
    await db.delete(s.startups).where(orm.inArray(s.startups.id, su));
    await db.delete(s.ownerKeys).where(orm.inArray(s.ownerKeys.subjectId, su));
  }

  beforeAll(async () => {
    vi.stubEnv("PATRON_REQUIRE_OWNER", "1");
    const client = await import("../../src/db/client");
    await client.ready();
    const have = await client.sqlClient()`select table_name from information_schema.tables where table_schema = 'public' and table_name in ('outcome_reasons', 'learning_notes')`;
    const col = await client.sqlClient()`select 1 from information_schema.columns where table_name = 'founder_feedback' and column_name = 'not_listed'`;
    if (have.length < 2 || !col.length) await (await import("../../src/db/push")).pushSchemaNow();
    m = {
      db: client.db,
      s: await import("../../src/db/schema"),
      actions: await import("../../src/app/server-actions"),
      owner: await import("../../src/server/ownership"),
      orm: await import("drizzle-orm"),
    };
    await cleanup();
  }, 120_000);

  afterAll(async () => {
    if (m) await cleanup();
    vi.unstubAllEnvs();
  });
  beforeEach(() => vi.stubEnv("PATRON_REQUIRE_OWNER", "1"));
  afterEach(() => vi.unstubAllEnvs());

  const failed = (r: unknown) => (r && typeof r === "object" && "failed" in r ? (r as { failed: string }).failed : null);

  it("only the startup's owner can end an intro, give a hire's reason, or change a note or a suggestion", async () => {
    const owner = newBrowser();
    owner.use();
    const r = await m.actions.createStartupAction({ name: `${P}Brightpath`, domain: `brightpath-${Date.now()}.example`, oneLiner: "Bookkeeping", stage: "seed", headcount: 4, industry: "Fintech" });
    if ("failed" in r) throw new Error(r.failed);
    const su = r.id;
    made.startups.add(su);
    const roleId = `role_${P}${Math.random().toString(36).slice(2, 10)}`;
    await m.db.insert(m.s.roles).values({ id: roleId, startupId: su, title: "Data Engineer", type: "internship", location: "NYC", rawText: "x", spec: { summary: "", outcomes: [], requirements: [], greatLooksLike: [], notUsed: [] } as never, status: "open" });
    const introId = `intro_${P}${Math.random().toString(36).slice(2, 10)}`;
    await m.db.insert(m.s.intros).values({ id: introId, candidateId: "cand_none", roleId, startupId: su, studentId: "stu_none", status: "approved", stage: "hired", respondedAt: new Date() });
    const hiredReason = `or_${P}${Math.random().toString(36).slice(2, 8)}`;
    await m.db.insert(m.s.outcomeReasons).values({ id: hiredReason, introId, kind: "hired", stage: "hired", reason: "They had shipped a tool people used", why: "Patron could not check this reason right now, so it is saved but not used in matching." });
    const reading = `note_${P}r${Math.random().toString(36).slice(2, 8)}`;
    const suggestion = `note_${P}s${Math.random().toString(36).slice(2, 8)}`;
    await m.db.insert(m.s.learningNotes).values([
      { id: reading, startupId: su, roleId, kind: "reading", direction: "stricter", status: "on", text: "This founder reads work this way.", sources: [] },
      { id: suggestion, startupId: su, roleId, kind: "missing", direction: "stricter", status: "open", text: "This founder needs tests.", suggestion: { action: "add", text: "Has written tests" }, sources: [] },
    ]);

    newBrowser().use();
    expect(failed(await m.actions.endIntroAction(introId, "startup", "x", ""))).toBe(NOT_YOURS);
    expect(failed(await m.actions.undoEndingAction(introId))).toBe(NOT_YOURS);
    expect(failed(await m.actions.saveHireReasonAction(introId, "x", ""))).toBe(NOT_YOURS);
    expect(failed(await m.actions.editNoteAction(reading, "This founder reads it differently."))).toBe(NOT_YOURS);
    expect(failed(await m.actions.setNoteOnAction(reading, false))).toBe(NOT_YOURS);
    expect(failed(await m.actions.deleteNoteAction(reading))).toBe(NOT_YOURS);
    expect(failed(await m.actions.applySuggestionAction(suggestion))).toBe(NOT_YOURS);
    expect(failed(await m.actions.dismissSuggestionAction(suggestion))).toBe(NOT_YOURS);
    expect(failed(await m.actions.learnFromReasonAction("hired", hiredReason))).toBe(NOT_YOURS);
    expect(failed(await m.actions.learnFromReasonAction("feedback; drop", hiredReason))).toBe("Unknown reason.");
    const rows = await m.db.select().from(m.s.learningNotes).where(m.orm.eq(m.s.learningNotes.startupId, su));
    expect(rows.map((n) => [n.id, n.status, n.text]).sort()).toEqual(
      [
        [reading, "on", "This founder reads work this way."],
        [suggestion, "open", "This founder needs tests."],
      ].sort(),
    );

    owner.use();
    expect(failed(await m.actions.setNoteOnAction(reading, false))).toBeNull();
    expect(failed(await m.actions.dismissSuggestionAction(suggestion))).toBeNull();
    expect(failed(await m.actions.deleteNoteAction(reading))).toBeNull();
    const left = await m.db.select().from(m.s.learningNotes).where(m.orm.eq(m.s.learningNotes.startupId, su));
    expect(left.map((n) => [n.id, n.status])).toEqual([[suggestion, "dismissed"]]);
  });
});
