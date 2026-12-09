/**
 * Visitors' own copies of sample startups on the TEST database (TEST_DATABASE_URL), never the dev one. Skipped when no
 * test database is reachable. No model calls: searches and intros are written as rows, the way a search leaves them.
 *
 * Each "browser" is its own cookie jar swapped in under next/headers, so one test can play two visitors.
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

type CookieSet = { name: string; value: string; opts: Record<string, unknown> };
const browser = vi.hoisted(() => ({ jar: new Map<string, string>(), sets: [] as CookieSet[] }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (browser.jar.has(name) && browser.jar.get(name) ? { name, value: browser.jar.get(name)! } : undefined),
    getAll: () => [...browser.jar].filter(([, value]) => value).map(([name, value]) => ({ name, value })),
    set: (name: string, value: string, opts: Record<string, unknown>) => {
      browser.jar.set(name, value);
      browser.sets.push({ name, value, opts });
    },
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
vi.mock("@vercel/blob", () => ({ put: async () => ({}), get: async () => null, del: async () => {} }));

function newBrowser() {
  const jar = new Map<string, string>();
  return { jar, use: () => void (browser.jar = jar) };
}

const P = "tssc_"; // in names, so cleanup can find what the tests made
const uid = () => Math.random().toString(36).slice(2, 10);
const PREFS = { openTo: ["internship", "full_time"], roleKinds: [], stages: [], domains: [], blockedCompanies: [], note: "" };
const SPEC = { summary: "s", outcomes: [], requirements: [{ id: "r1", text: "Has shipped software people used", kind: "must", weight: 3, evidenceHint: "" }], greatLooksLike: [], notUsed: [] };

describe.skipIf(!ok)("copies of sample startups (test database)", () => {
  let m: {
    db: typeof import("../../src/db/client")["db"];
    schema: typeof import("../../src/db/schema");
    actions: typeof import("../../src/app/server-actions");
    owner: typeof import("../../src/server/ownership");
    copies: typeof import("../../src/server/copies");
    rowsOf: typeof import("../../src/server/rows-of");
    notes: typeof import("../../src/learning/notes");
    admin: typeof import("../../src/server/admin");
    feed: typeof import("../../src/server/admin-feed");
    sandbox: typeof import("../../src/intros/sandbox");
    intros: typeof import("../../src/intros/intros");
    store: typeof import("../../src/match/store");
    ocs: typeof import("../../src/server/ocs");
    directory: typeof import("../../src/lib/directory");
    openRoute: typeof import("../../src/app/startup/[id]/open/route");
    keys: typeof import("../../src/core/owner-keys");
    orm: typeof import("drizzle-orm");
    nextServer: typeof import("next/server");
  };

  async function cleanup() {
    const { db, schema: s, orm } = m;
    const su = await db.select({ id: s.startups.id, sampleOf: s.startups.sampleOf }).from(s.startups).where(orm.like(s.startups.name, `${P}%`));
    const stu = (await db.select({ id: s.students.id }).from(s.students).where(orm.like(s.students.name, `${P}%`))).map((r) => r.id);
    // Copies first, then the samples and students, each with everything that hangs off it.
    for (const c of [...su].sort((x, y) => Number(!x.sampleOf) - Number(!y.sampleOf))) await db.transaction((tx) => m.rowsOf.deleteRowsOf(tx, "startup", c.id));
    for (const id of stu) await db.transaction((tx) => m.rowsOf.deleteRowsOf(tx, "student", id));
    await db.delete(s.adminActions).where(orm.like(s.adminActions.subjectName, `${P}%`));
  }

  beforeAll(async () => {
    vi.stubEnv("PATRON_REQUIRE_OWNER", "1");
    const client = await import("../../src/db/client");
    await client.ready();
    m = {
      db: client.db,
      schema: await import("../../src/db/schema"),
      actions: await import("../../src/app/server-actions"),
      owner: await import("../../src/server/ownership"),
      copies: await import("../../src/server/copies"),
      rowsOf: await import("../../src/server/rows-of"),
      notes: await import("../../src/learning/notes"),
      admin: await import("../../src/server/admin"),
      feed: await import("../../src/server/admin-feed"),
      sandbox: await import("../../src/intros/sandbox"),
      intros: await import("../../src/intros/intros"),
      store: await import("../../src/match/store"),
      ocs: await import("../../src/server/ocs"),
      directory: await import("../../src/lib/directory"),
      openRoute: await import("../../src/app/startup/[id]/open/route"),
      keys: await import("../../src/core/owner-keys"),
      orm: await import("drizzle-orm"),
      nextServer: await import("next/server"),
    };
    await cleanup();
  }, 120_000);

  afterAll(async () => {
    if (m) await cleanup();
    vi.unstubAllEnvs();
  });

  beforeEach(() => {
    vi.stubEnv("PATRON_REQUIRE_OWNER", "1");
    browser.sets.length = 0;
  });
  afterEach(() => vi.unstubAllEnvs());

  const failed = (r: unknown) => (r && typeof r === "object" && "failed" in r ? (r as { failed: string }).failed : null);
  const fails = async (p: Promise<unknown>) => (await p.catch((e: Error) => e.message)) as string;
  const copyOf = (path: string | null) => path!.split("/")[2];

  /** A sample startup with two roles, the way the seed leaves one (no searches here). */
  async function makeSample(name = "Sola") {
    const id = `su_${P}${uid()}`;
    await m.db.insert(m.schema.startups).values({ id, name: `${P}${name}`, domain: `${id}.example`, website: null, oneLiner: "Agents for ops", stage: "seed", headcount: 12, industry: "AI", verified: true, isSample: true, fixtureKey: `${P}${name}` });
    const roles = [];
    for (const [k, title] of [["a", "Forward Deployed Engineer"], ["b", "Product Designer"]] as const) {
      const rid = `role_${P}${k}${uid()}`;
      await m.db.insert(m.schema.roles).values({ id: rid, startupId: id, title, type: "full_time", location: "SF", rawText: `${title} posting`, spec: SPEC as never, status: "matched", foldedHash: "fh", fixtureKey: `${P}${name}/${title}` });
      roles.push(rid);
    }
    return { id, roles };
  }
  async function makeStudent(isSample: boolean) {
    const id = `stu_${P}${uid()}`;
    await m.db.insert(m.schema.students).values({ id, name: `${P}${id}`, email: `${id}@example.edu`, classYear: 2027, major: "Economics", isSample, published: true, preferences: PREFS } as never);
    return id;
  }
  /** An intro row from a startup's role to a student, the way requestIntro leaves one (plus a role of its own, so one student can have many). */
  async function intro(startupId: string, studentId: string, status: string, roleId?: string) {
    const role = roleId ?? `role_${P}x${uid()}`;
    if (!roleId) await m.db.insert(m.schema.roles).values({ id: role, startupId, title: `Role ${role}`, type: "full_time", location: "SF", rawText: "x", spec: SPEC as never, status: "matched" });
    const id = `intro_${P}${uid()}`;
    const cand = `cand_${P}${uid()}`;
    await m.db.insert(m.schema.candidates).values({ id: cand, matchRunId: `run_${P}${uid()}`, roleId: role, studentId, alias: "Candidate A", rank: 1, score: 80, workFit: 80, verdict: "shortlisted" } as never);
    await m.db.insert(m.schema.intros).values({ id, candidateId: cand, roleId: role, startupId, studentId, status, respondedAt: status === "requested" ? null : new Date() });
    return id;
  }

  it("opening a sample makes this browser's own copy once: the startup and its roles, no searches, owned by this browser", async () => {
    const sample = await makeSample();
    const a = newBrowser();
    a.use();
    const path = await m.owner.openStartup(sample.id);
    const copy = copyOf(path);
    expect(path).toBe(`/startup/${copy}`);
    expect(copy).not.toBe(sample.id);

    const [row] = await m.db.select().from(m.schema.startups).where(m.orm.eq(m.schema.startups.id, copy));
    expect(row).toMatchObject({ isSample: false, sampleOf: sample.id, verified: true, fixtureKey: null, domain: `${sample.id}.example`, name: `${P}Sola` });
    const roles = await m.db.select().from(m.schema.roles).where(m.orm.eq(m.schema.roles.startupId, copy));
    expect(roles.map((r) => r.title).sort()).toEqual(["Forward Deployed Engineer", "Product Designer"]);
    for (const r of roles) {
      expect(sample.roles).not.toContain(r.id);
      expect(r).toMatchObject({ status: "open", fixtureKey: null, foldedHash: "fh", spec: SPEC });
    }
    expect(await m.db.select().from(m.schema.matchRuns).where(m.orm.inArray(m.schema.matchRuns.roleId, roles.map((r) => r.id)))).toHaveLength(0);

    // The key is in a cookie for the copy, httpOnly, and the database holds only its hash.
    const set = browser.sets.find((c) => c.name === `patron_owner_${copy}`)!;
    expect(set.opts).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/" });
    const [key] = await m.db.select().from(m.schema.ownerKeys).where(m.orm.eq(m.schema.ownerKeys.subjectId, copy));
    expect(key.keyHash).toBe(m.keys.hashOwnerKey(set.value));

    // Opening it again finds the same copy, and a role link lands on the copy's role with the same title.
    expect(await m.owner.openStartup(sample.id)).toBe(`/startup/${copy}`);
    const designer = roles.find((r) => r.title === "Product Designer")!.id;
    expect(await m.owner.openStartup(sample.id, sample.roles[1])).toBe(`/startup/${copy}/roles/${designer}`);
    expect(await m.owner.openStartup(sample.id, "role_nobody")).toBe(`/startup/${copy}`);

    // In the copy, the visitor is the founder, with no edit link to save.
    expect(await m.owner.startupAccess(copy)).toBe("edit");
    expect(await m.owner.startupView(copy)).toEqual({ access: "edit", owner: false, copy: true });
    expect(failed(await m.actions.getOwnerLinkAction(copy))).toBe("A copy of a sample startup has no edit link.");
    expect(failed(await m.actions.updateRoleAction(designer, { title: "Product Designer" }))).toBeNull();
    // The sample itself stays untouched and sends its pages to the copy.
    expect(await fails(m.owner.startupPage(sample.id, sample.roles[0]))).toBe(`REDIRECT /startup/${sample.id}/open?role=${sample.roles[0]}`);
    expect(failed(await m.actions.updateRoleAction(sample.roles[0], { title: "Taken over" }))).toBe("Sample startups can't be changed here. Open it from the list of startups to work in your own copy.");

    // Lists show the sample once, never the copy, and the sample's row leads to the copy.
    const listed = (await m.directory.loadDirectory()).startups.filter((e) => e.name === `${P}Sola`);
    expect(listed).toEqual([expect.objectContaining({ id: sample.id, href: `/startup/${copy}`, fullLoad: false, copyId: copy })]);
  });

  it("two visitors get two copies, and neither can open or change the other's", async () => {
    const sample = await makeSample("Letta");
    const a = newBrowser();
    a.use();
    const copyA = copyOf(await m.owner.openStartup(sample.id));
    const b = newBrowser();
    b.use();
    // Before B opens it, B's row for the sample leads to the route that makes a copy.
    expect((await m.directory.loadDirectory()).startups.find((e) => e.id === sample.id)).toMatchObject({ href: `/startup/${sample.id}/open`, fullLoad: true, copyId: null });
    const copyB = copyOf(await m.owner.openStartup(copyA)); // someone else's copy link opens B's own copy
    expect(copyB).not.toBe(copyA);
    expect(await m.owner.openStartup(sample.id)).toBe(`/startup/${copyB}`);
    expect(await m.owner.startupAccess(copyA)).toBe("copy");
    expect(await fails(m.owner.startupPage(copyA))).toBe(`REDIRECT /startup/${sample.id}/open`);
    const roleA = (await m.db.select().from(m.schema.roles).where(m.orm.eq(m.schema.roles.startupId, copyA)))[0].id;
    expect(failed(await m.actions.findPeopleAction(roleA))).toBe("Sample startups can't be changed here. Open it from the list of startups to work in your own copy.");
    expect(failed(await m.actions.startOverAction(copyA))).toBe("Only the person who added this startup can change it.");
    expect((await m.directory.loadDirectory()).startups.map((e) => e.id)).not.toContain(copyA);
  });

  it("one browser's copies share one key, so they are one sandbox", async () => {
    const s1 = await makeSample("Sapien");
    const s2 = await makeSample("Eragon");
    const a = newBrowser();
    a.use();
    const c1 = copyOf(await m.owner.openStartup(s1.id));
    const c2 = copyOf(await m.owner.openStartup(s2.id));
    expect(a.jar.get(`patron_owner_${c1}`)).toBe(a.jar.get(`patron_owner_${c2}`));
    expect(await m.sandbox.sandboxOf(c1)).toEqual(new Set([c1, c2]));
    expect(await m.owner.introSeer()).toEqual(new Set([c1, c2]));
    newBrowser().use();
    const c3 = copyOf(await m.owner.openStartup(s1.id));
    expect(await m.sandbox.sandboxOf(c3)).toEqual(new Set([c3]));
    expect(await m.sandbox.sandboxOf(s1.id)).toEqual(new Set());
  });

  it("the open route makes a copy on a real visit and nothing on a prefetch", async () => {
    const sample = await makeSample("Morph");
    newBrowser().use();
    const { NextRequest } = m.nextServer;
    const params = Promise.resolve({ id: sample.id });
    const pre = await m.openRoute.GET(new NextRequest(`https://patron.example/startup/${sample.id}/open`, { headers: { "next-router-prefetch": "1" } }), { params });
    expect(pre.status).toBe(204);
    expect(browser.sets).toHaveLength(0);
    expect(await m.db.select().from(m.schema.startups).where(m.orm.eq(m.schema.startups.sampleOf, sample.id))).toHaveLength(0);

    const res = await m.openRoute.GET(new NextRequest(`https://patron.example/startup/${sample.id}/open?role=${sample.roles[0]}`), { params });
    expect(res.status).toBe(303);
    const [copy] = await m.db.select().from(m.schema.startups).where(m.orm.eq(m.schema.startups.sampleOf, sample.id));
    expect(res.headers.get("location")).toMatch(new RegExp(`^/startup/${copy.id}/roles/role_`));
    expect(res.headers.get("cache-control")).toBe("no-store");
    const missing = await m.openRoute.GET(new NextRequest("https://patron.example/startup/su_nobody_here/open"), { params: Promise.resolve({ id: "su_nobody_here" }) });
    expect(missing.status).toBe(404);
  });

  it("Start over deletes the copy with everything done in it and opens a fresh one", async () => {
    const sample = await makeSample("Phinity");
    const kai = await makeStudent(true);
    const a = newBrowser();
    a.use();
    const old = copyOf(await m.owner.openStartup(sample.id));
    const key = a.jar.get(`patron_owner_${old}`);
    const [role] = await m.db.select().from(m.schema.roles).where(m.orm.eq(m.schema.roles.startupId, old));
    // What a search, a request, a check-in and a reveal leave behind.
    const run = `run_${P}${uid()}`;
    await m.db.insert(m.schema.matchRuns).values({ id: run, roleId: role.id, status: "done" } as never);
    await m.db.insert(m.schema.runEvents).values({ runId: run, seq: 1, type: "run.done", data: {} });
    await m.db.insert(m.schema.candidates).values({ id: `cand_${P}${uid()}`, matchRunId: run, roleId: role.id, studentId: kai, alias: "Candidate A", rank: 1, score: 80, workFit: 80, verdict: "shortlisted" } as never);
    await m.db.insert(m.schema.founderFeedback).values({ id: `fb_${P}${uid()}`, candidateId: `cand_${P}${uid()}`, roleId: role.id, studentId: kai, verdict: "not_a_fit", reason: "x" });
    const i = await intro(old, kai, "approved", role.id);
    await m.db.insert(m.schema.checkIns).values({ id: `ci_${P}${uid()}`, introId: i, side: "student", worthContinuing: true });
    await m.db.insert(m.schema.outcomes).values({ id: `oc_${P}${uid()}`, introId: i, stage: "conversation" });
    await m.db.insert(m.schema.viewLogs).values({ id: `view_${P}${uid()}`, studentId: kai, startupId: old, roleId: role.id, what: "full_profile" });
    // What an ending and the note Patron learned from its reason leave behind, and a search's leftover lease.
    await m.db.insert(m.schema.outcomeReasons).values({ id: `or_${P}${uid()}`, introId: i, kind: "ended", stage: "conversation", endedBy: "startup", reason: "Wanted more backend work" });
    await m.db.insert(m.schema.learningNotes).values({ id: `ln_${P}${uid()}`, startupId: old, roleId: role.id, kind: "reading", direction: "stricter", text: "Look for backend work people used.", status: "on", sources: [{ kind: "ended", id: i }] });
    await m.db.insert(m.schema.runLeases).values({ runId: run, worker: "wrk_test" });
    await m.db.update(m.schema.matchRuns).set({ status: "running" }).where(m.orm.eq(m.schema.matchRuns.id, run));
    expect(failed(await m.actions.startOverAction(old))).toBe("A search is still running here. Start over once it finishes.");
    await m.db.update(m.schema.matchRuns).set({ status: "done" }).where(m.orm.eq(m.schema.matchRuns.id, run));

    // It ends by sending the browser to the fresh copy, so Back never leads to the deleted one.
    const sent = await fails(m.actions.startOverAction(old));
    expect(sent).toMatch(/^REDIRECT \/startup\/su_[a-z0-9]+$/);
    const fresh = copyOf(sent.slice("REDIRECT ".length));
    expect(fresh).not.toBe(old);
    const { schema: s, orm, db } = m;
    const left = await Promise.all([
      db.select().from(s.startups).where(orm.eq(s.startups.id, old)),
      db.select().from(s.roles).where(orm.eq(s.roles.startupId, old)),
      db.select().from(s.matchRuns).where(orm.eq(s.matchRuns.id, run)),
      db.select().from(s.runEvents).where(orm.eq(s.runEvents.runId, run)),
      db.select().from(s.candidates).where(orm.eq(s.candidates.matchRunId, run)),
      db.select().from(s.founderFeedback).where(orm.eq(s.founderFeedback.roleId, role.id)),
      db.select().from(s.intros).where(orm.eq(s.intros.startupId, old)),
      db.select().from(s.checkIns).where(orm.eq(s.checkIns.introId, i)),
      db.select().from(s.outcomes).where(orm.eq(s.outcomes.introId, i)),
      db.select().from(s.viewLogs).where(orm.eq(s.viewLogs.startupId, old)),
      db.select().from(s.ownerKeys).where(orm.eq(s.ownerKeys.subjectId, old)),
      db.select().from(s.outcomeReasons).where(orm.eq(s.outcomeReasons.introId, i)),
      db.select().from(s.learningNotes).where(orm.eq(s.learningNotes.startupId, old)),
      db.select().from(s.runLeases).where(orm.eq(s.runLeases.runId, run)),
    ]);
    expect(left.map((rows) => rows.length)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    // The old cookie is cleared; the fresh copy has the same sandbox key, its roles, and nothing else.
    expect(a.jar.get(`patron_owner_${old}`)).toBe("");
    expect(a.jar.get(`patron_owner_${fresh}`)).toBe(key);
    expect(await m.owner.startupAccess(fresh)).toBe("edit");
    expect(await m.db.select().from(s.roles).where(orm.eq(s.roles.startupId, fresh))).toHaveLength(2);
    expect(await m.db.select().from(s.learningNotes).where(orm.eq(s.learningNotes.startupId, fresh))).toHaveLength(0);
    expect(await m.owner.openStartup(sample.id)).toBe(`/startup/${fresh}`);
    // The sample is untouched.
    expect(await db.select().from(s.roles).where(orm.eq(s.roles.startupId, sample.id))).toHaveLength(2);
  });

  it("two opens of the same sample at the same instant make one copy", async () => {
    const sample = await makeSample("Mesa");
    const other = await makeSample("Orbit");
    const a = newBrowser();
    a.use();
    // A browser that already holds a key, from a copy of another sample, opening this one in two tabs at once.
    copyOf(await m.owner.openStartup(other.id));
    // Open enough connections first that the opens below really run side by side, not one after another.
    const warm = () => Promise.all(Array.from({ length: 8 }, () => m.db.execute(m.orm.sql`select pg_sleep(0.05)`)));
    await warm();
    const paths = await Promise.all([m.owner.openStartup(sample.id), m.owner.openStartup(sample.id), m.owner.openStartup(sample.id, sample.roles[1])]);
    const made = await m.db.select().from(m.schema.startups).where(m.orm.eq(m.schema.startups.sampleOf, sample.id));
    expect(made).toHaveLength(1);
    expect(new Set(paths.map(copyOf))).toEqual(new Set([made[0].id]));
    // The same straight at the database: many at once with one key, one copy.
    const hash = m.keys.hashOwnerKey(m.keys.newOwnerKey());
    await warm();
    const ids = await Promise.all(Array.from({ length: 6 }, () => m.copies.copySample(other.id, hash)));
    expect(new Set(ids).size).toBe(1);
    // Another key still gets its own.
    expect(await m.copies.copySample(other.id, m.keys.hashOwnerKey(m.keys.newOwnerKey()))).not.toBe(ids[0]);
  });

  it("a note Patron learned in a copy is read by that copy's searches only, and a fresh copy starts with none", async () => {
    const sample = await makeSample("Recall");
    // The seed's made-up note on the sample itself.
    await m.db.insert(m.schema.learningNotes).values({ id: `ln_${P}${uid()}`, startupId: sample.id, roleId: sample.roles[0], kind: "reading", direction: "stricter", text: "Sample note.", status: "on", sources: [{ kind: "seed", id: "x" }] });
    const a = newBrowser();
    a.use();
    const copyA = copyOf(await m.owner.openStartup(sample.id));
    const b = newBrowser();
    b.use();
    const copyB = copyOf(await m.owner.openStartup(sample.id));
    const roleOf = async (startupId: string) => (await m.db.select().from(m.schema.roles).where(m.orm.and(m.orm.eq(m.schema.roles.startupId, startupId), m.orm.eq(m.schema.roles.title, "Forward Deployed Engineer"))))[0];
    const [rA, rB, rS] = [await roleOf(copyA), await roleOf(copyB), await roleOf(sample.id)];
    const inputs = (r: typeof rA) => m.notes.searchInputs({ id: r.id, startupId: r.startupId, spec: r.spec as never });
    const none = { feedback: [], companyNotes: [], noteIds: [] };

    // Fresh copies have no notes, so their first search sends what a search sent before notes existed.
    expect(await m.db.select().from(m.schema.learningNotes).where(m.orm.inArray(m.schema.learningNotes.startupId, [copyA, copyB]))).toHaveLength(0);
    expect(await inputs(rA)).toEqual(none);
    expect(await inputs(rB)).toEqual(none);

    // A reason given in A's copy teaches A's copy.
    const note = `ln_${P}${uid()}`;
    await m.db.insert(m.schema.learningNotes).values({ id: note, startupId: copyA, roleId: rA.id, requirementId: "r1", requirementText: SPEC.requirements[0].text, kind: "reading", direction: "stricter", text: "Shipped software means people outside class used it.", status: "on", sources: [{ kind: "feedback", id: "fb_x" }] });
    expect((await inputs(rA)).noteIds).toEqual([note]);
    const otherA = (await m.db.select().from(m.schema.roles).where(m.orm.eq(m.schema.roles.startupId, copyA))).find((r) => r.id !== rA.id)!;
    expect((await inputs(otherA)).companyNotes.map((n) => n.text)).toEqual(["Shipped software means people outside class used it."]);
    // Never the sample, and never B's copy.
    expect((await inputs(rS)).noteIds).not.toContain(note);
    expect(await inputs(rB)).toEqual(none);
    expect((await m.notes.loadReadingNotes(sample.id)).map((n) => n.id)).not.toContain(note);
    expect(await m.notes.loadReadingNotes(copyB)).toEqual([]);
    // A copy made after the note still starts with none.
    newBrowser().use();
    const copyC = copyOf(await m.owner.openStartup(sample.id));
    expect(await inputs(await roleOf(copyC))).toEqual(none);
  });

  it("an ending on an intro from a copy shows only in that copy's sandbox and never in anyone else's numbers", async () => {
    const sample = await makeSample("Finch");
    const kai = await makeStudent(true);
    const a = newBrowser();
    a.use();
    const copyA = copyOf(await m.owner.openStartup(sample.id));
    const mine = await intro(copyA, kai, "approved");
    // The visitor, as the copy's founder, says the student ended it: no reason, so nothing to learn and no model call.
    expect(failed(await m.actions.endIntroAction(mine, "student", "", ""))).toBeNull();
    const [ended] = await m.db.select().from(m.schema.outcomeReasons).where(m.orm.eq(m.schema.outcomeReasons.introId, mine));
    expect(ended).toMatchObject({ kind: "ended", endedBy: "student", stage: "none" });

    const seenA = await m.intros.getIntrosForStudent(kai, await m.owner.introSeer());
    expect(seenA.find((x) => x.id === mine)?.ending).toEqual({ endedBy: "student", stage: "none" });
    const endedFor = async () => (await m.ocs.getOcsStats(await m.owner.introSeer())).ended.none;
    const withA = await endedFor();

    const b = newBrowser();
    b.use();
    copyOf(await m.owner.openStartup(sample.id));
    expect((await m.intros.getIntrosForStudent(kai, await m.owner.introSeer())).map((x) => x.id)).not.toContain(mine);
    expect(await endedFor()).toBe(withA - 1);
    newBrowser().use();
    expect(await endedFor()).toBe(withA - 1);
    // With the check off there is no visitor, and no copy counts.
    vi.stubEnv("PATRON_REQUIRE_OWNER", "0");
    expect((await m.ocs.getOcsStats(null)).ended.none).toBe(withA - 1);
  });

  it("a removed sample makes no new copies, a copy already made still opens, and a removed copy gives way to a fresh one", async () => {
    const sample = await makeSample("Quill");
    const a = newBrowser();
    a.use();
    const copyA = copyOf(await m.owner.openStartup(sample.id));
    await m.admin.removeSubject("startup", sample.id);
    expect(await m.owner.openStartup(sample.id)).toBe(`/startup/${copyA}`);
    newBrowser().use();
    expect(await m.owner.openStartup(sample.id)).toBeNull();
    expect(await m.owner.openStartup(copyA)).toBeNull();
    expect(await fails(m.copies.copySample(sample.id, "h"))).toBe("Only a sample startup can be copied.");
    await m.admin.putBackSubject("startup", sample.id);

    a.use();
    await m.admin.removeSubject("startup", copyA);
    expect(await m.owner.introSeer()).toEqual(new Set());
    const fresh = copyOf(await m.owner.openStartup(sample.id));
    expect(fresh).not.toBe(copyA);
    expect(await fails(m.owner.startupPage(copyA))).toBe("NOT_FOUND");
  });

  it("the admin page lists each sample once with a count of visitors' copies, and the feed says when a line is in a copy", async () => {
    const sample = await makeSample("Letta");
    const kai = await makeStudent(true);
    const a = newBrowser();
    a.use();
    const copyA = copyOf(await m.owner.openStartup(sample.id));
    const b = newBrowser();
    b.use();
    const copyB = copyOf(await m.owner.openStartup(sample.id));
    const i = await intro(copyB, kai, "requested");

    const all = await m.admin.adminStartups("live");
    expect(all.filter((r) => r.sampleOf)).toEqual([]);
    expect(all.filter((r) => [sample.id, copyA, copyB].includes(r.id))).toEqual([expect.objectContaining({ id: sample.id, copies: 2, sampleOf: null })]);
    const detail = (await m.admin.adminStartup(sample.id))!;
    expect(detail.copyList.map((c) => c.id).sort()).toEqual([copyA, copyB].sort());
    expect(detail.copyList.find((c) => c.id === copyB)).toMatchObject({ sampleOf: sample.id, intros: 1, roles: 3 });
    expect((await m.admin.adminStartup(copyA))!).toMatchObject({ sampleOf: sample.id, copyList: [] });
    expect((await m.admin.adminStudent(kai))!.intros.map((x) => x.startupName)).toEqual([`a visitor's copy of ${P}Letta`]);

    const lines = (await m.feed.activityFeed({ who: copyB, limit: 100 })).items;
    const made = lines.find((x) => x.key === `d-startup:${copyB}`)!;
    expect(made.text).toBe("A visitor opened {0} and got their own copy.");
    expect(made.subjects[0]).toMatchObject({ id: copyB, copy: false, isSample: true });
    expect(lines.find((x) => x.key === `g-asked:${i}`)?.subjects[0]).toMatchObject({ id: copyB, copy: true });
    // No line for the copy's edit key, or for each role it was made with; a role added later gets one.
    expect(lines.filter((x) => x.kind === "keys")).toEqual([]);
    expect(lines.filter((x) => x.key.startsWith("e-role:")).map((x) => x.text)).toEqual([expect.stringMatching(/^\{0\} posted a full-time role, Role role_/)]);
    expect((await m.feed.feedSubjects()).map((x) => x.id)).not.toContain(copyA);

    await m.admin.removeSubject("startup", copyA);
    const removed = (await m.feed.activityFeed({ who: copyA, kind: "admin" })).items[0];
    expect(removed).toMatchObject({ text: "You removed {0}.", subjects: [expect.objectContaining({ copy: true })] });
    expect((await m.admin.adminStartups("removed")).find((r) => r.id === copyA)).toMatchObject({ sampleOf: sample.id });
    expect((await m.admin.adminStartups("live")).find((r) => r.id === sample.id)?.copies).toBe(1);
  });

  it("a request to a sample student shows only to the visitor whose copy sent it, who may answer it as the student", async () => {
    const sample = await makeSample("Magic");
    const kai = await makeStudent(true);
    const a = newBrowser();
    a.use();
    const copyA = copyOf(await m.owner.openStartup(sample.id));
    const mine = await intro(copyA, kai, "requested");
    await m.db.insert(m.schema.viewLogs).values({ id: `view_${P}${uid()}`, studentId: kai, startupId: copyA, roleId: (await m.db.select().from(m.schema.roles).where(m.orm.eq(m.schema.roles.startupId, copyA)))[0].id, what: "anonymized_summary" });
    const shared = await intro(sample.id, kai, "approved", sample.roles[0]);
    const b = newBrowser();
    b.use();
    const copyB = copyOf(await m.owner.openStartup(sample.id));
    const theirs = await intro(copyB, kai, "requested");

    a.use();
    const seenA = await m.intros.getIntrosForStudent(kai, await m.owner.introSeer());
    expect(seenA.map((x) => x.id).sort()).toEqual([mine, shared].sort());
    expect(seenA.find((x) => x.id === mine)).toMatchObject({ fromCopy: true, startup: expect.objectContaining({ isSample: true }) });
    expect(seenA.find((x) => x.id === shared)).toMatchObject({ fromCopy: false });
    expect((await m.intros.getViewLog(kai, await m.owner.introSeer())).map((v) => v.startupId)).toEqual([copyA]);
    // A answers its own request as the student, and nothing else.
    expect(failed(await m.actions.respondToIntroAction(theirs, true))).toBe("Sample profiles can't be changed here. Make your own profile to try this.");
    expect(failed(await m.actions.respondToIntroAction(shared, false))).toBe("Sample profiles can't be changed here. Make your own profile to try this.");
    expect(failed(await m.actions.respondToIntroAction(mine, true))).toBeNull();
    expect(failed(await m.actions.submitCheckInAction(mine, "student", true, ""))).toBeNull();
    expect(failed(await m.actions.withdrawFromStartupAction(kai, copyA))).toBe("Sample profiles can't be changed here. Make your own profile to try this.");

    b.use();
    const seenB = await m.intros.getIntrosForStudent(kai, await m.owner.introSeer());
    expect(seenB.map((x) => x.id).sort()).toEqual([shared, theirs].sort());
    expect(await m.intros.getViewLog(kai, await m.owner.introSeer())).toEqual([]);
    expect(failed(await m.actions.submitCheckInAction(mine, "student", false, ""))).toBe("Sample profiles can't be changed here. Make your own profile to try this.");

    // Someone with no copies sees only the shared one; a real student's intros are unaffected.
    newBrowser().use();
    expect((await m.intros.getIntrosForStudent(kai, await m.owner.introSeer())).map((x) => x.id)).toEqual([shared]);
  });

  it("a sample student's limit of five counts only what each visitor sees, in the pool and when approving", async () => {
    const sample = await makeSample("Extend");
    const kai = await makeStudent(true);
    const real = await makeStudent(false);
    const b = newBrowser();
    b.use();
    const copyB = copyOf(await m.owner.openStartup(sample.id));
    for (let k = 0; k < 5; k++) await intro(copyB, kai, "approved");
    const sixth = await intro(copyB, kai, "requested");
    const [roleB] = await m.db.select().from(m.schema.roles).where(m.orm.and(m.orm.eq(m.schema.roles.startupId, copyB), m.orm.eq(m.schema.roles.title, "Product Designer")));

    const a = newBrowser();
    a.use();
    const copyA = copyOf(await m.owner.openStartup(sample.id));
    const [roleA] = await m.db.select().from(m.schema.roles).where(m.orm.and(m.orm.eq(m.schema.roles.startupId, copyA), m.orm.eq(m.schema.roles.title, "Product Designer")));
    const mine = await intro(copyA, kai, "requested");

    // A sees none of B's five: the student is free, and A may approve its own request.
    const seenA = await m.intros.getIntrosForStudent(kai, await m.owner.introSeer());
    expect(seenA.map((x) => x.id)).toEqual([mine]);
    expect(seenA[0]).toMatchObject({ activeIntros: 0, canApprove: true });
    const poolA = await m.store.loadPool(roleA.id);
    expect(poolA.find((p) => p.id === kai)?.activeIntros).toBe(0);
    expect(failed(await m.actions.respondToIntroAction(mine, true))).toBeNull();
    expect((await m.store.loadPool(roleA.id)).find((p) => p.id === kai)?.activeIntros).toBe(1);

    // B sees its own five: a search on B's copy finds the student at the limit, and a sixth can't be approved.
    b.use();
    expect((await m.store.loadPool(roleB.id)).find((p) => p.id === kai)?.activeIntros).toBe(5);
    const seenB = await m.intros.getIntrosForStudent(kai, await m.owner.introSeer());
    expect(seenB.find((x) => x.id === sixth)).toMatchObject({ activeIntros: 5, canApprove: false });
    expect(failed(await m.actions.respondToIntroAction(sixth, true))).toBe("You already have 5 active introductions. Close one before approving another.");

    // A startup outside every sandbox (here, the sample's own role) counts none of the copies' intros.
    expect((await m.store.loadPool(sample.roles[0])).find((p) => p.id === kai)?.activeIntros).toBe(0);
    // A real student's intros count everywhere, whoever sent them.
    await intro(copyB, real, "approved");
    expect((await m.store.loadPool(roleA.id)).find((p) => p.id === real)?.activeIntros).toBe(1);
  });

  it("the career office page leaves out other visitors' copies and names this visitor's own", async () => {
    const sample = await makeSample("Laurel");
    const a = newBrowser();
    a.use();
    const copyA = copyOf(await m.owner.openStartup(sample.id));
    const b = newBrowser();
    b.use();
    const copyB = copyOf(await m.owner.openStartup(sample.id));
    a.use();
    const stats = await m.ocs.getOcsStats(await m.owner.introSeer());
    const names = stats.byStartup.map((x) => x.startupId);
    expect(names).toContain(sample.id);
    expect(names).toContain(copyA);
    expect(names).not.toContain(copyB);
    expect(stats.byStartup.find((x) => x.startupId === copyA)?.name).toBe(`Your copy of ${P}Laurel`);
  });

  it("with the check off nothing changes: no copies are made, pages show every intro, and a sample search still leaves copies out", async () => {
    const sample = await makeSample("Harvey");
    const kai = await makeStudent(true);
    const a = newBrowser();
    a.use();
    const copyA = copyOf(await m.owner.openStartup(sample.id));
    await intro(copyA, kai, "approved");
    vi.stubEnv("PATRON_REQUIRE_OWNER", "0");
    newBrowser().use();
    expect(await m.owner.openStartup(sample.id)).toBe(`/startup/${sample.id}`);
    expect(await m.owner.openStartup(sample.id, sample.roles[0])).toBe(`/startup/${sample.id}/roles/${sample.roles[0]}`);
    expect(await m.db.select().from(m.schema.startups).where(m.orm.eq(m.schema.startups.sampleOf, sample.id))).toHaveLength(1);
    expect(await m.owner.startupAccess(sample.id)).toBe("edit");
    expect(await m.owner.startupPage(sample.id)).toBeUndefined();
    expect(await m.owner.introSeer()).toBeNull();
    expect((await m.intros.getIntrosForStudent(kai, await m.owner.introSeer())).map((x) => x.startup.id)).toEqual([copyA]);
    // A seed or eval run with the check off against a database that has copies (the online one, say) must not let a
    // visitor's intros change a sample's search. Patron's own seer doesn't depend on the check.
    expect(await m.sandbox.seerForRole(sample.roles[0])).toEqual(new Set());
    expect((await m.store.loadPool(sample.roles[0])).find((p) => p.id === kai)?.activeIntros).toBe(0);
    const [copyRole] = await m.db.select().from(m.schema.roles).where(m.orm.eq(m.schema.roles.startupId, copyA));
    expect((await m.store.loadPool(copyRole.id)).find((p) => p.id === kai)?.activeIntros).toBe(1);
  });

  it("with the check off, an intro whose startup is gone still counts, as it always did", async () => {
    const kai = await makeStudent(true);
    const gone = `su_${P}gone${uid()}`;
    await intro(gone, kai, "approved");
    vi.stubEnv("PATRON_REQUIRE_OWNER", "0");
    expect(await m.sandbox.activeIntrosFor(kai, new Set())).toBe(1);
    vi.stubEnv("PATRON_REQUIRE_OWNER", "1");
    expect(await m.sandbox.activeIntrosFor(kai, new Set())).toBe(0);
    await m.db.delete(m.schema.intros).where(m.orm.eq(m.schema.intros.startupId, gone));
    await m.db.delete(m.schema.roles).where(m.orm.eq(m.schema.roles.startupId, gone));
  });
});
