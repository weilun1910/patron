/**
 * Owner keys on the TEST database (TEST_DATABASE_URL), never the dev one. Skipped when no test database is reachable.
 *
 * Each "browser" is its own cookie jar, swapped in under next/headers, so one test can play the owner, a teammate and
 * a stranger. The server actions, page checks and routes run as they would in Next, minus the request around them.
 * No model calls: nothing here builds a profile or runs a search.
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
    get: (name: string) => (browser.jar.has(name) ? { name, value: browser.jar.get(name)! } : undefined),
    getAll: () => [...browser.jar].map(([name, value]) => ({ name, value })),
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

/** A browser: its own cookies. `use` makes it the one the next calls come from. */
function newBrowser() {
  const jar = new Map<string, string>();
  return { jar, use: () => void (browser.jar = jar) };
}

const P = "tsto_"; // in names and emails, so cleanup can find what the tests made

describe.skipIf(!ok)("owner keys (test database)", () => {
  let m: {
    db: typeof import("../../src/db/client")["db"];
    schema: typeof import("../../src/db/schema");
    actions: typeof import("../../src/app/server-actions");
    owner: typeof import("../../src/server/ownership");
    keys: typeof import("../../src/core/owner-keys");
    runRoute: typeof import("../../src/app/api/runs/[runId]/route");
    uploadRoute: typeof import("../../src/app/api/upload/route");
    directory: typeof import("../../src/lib/directory");
    orm: typeof import("drizzle-orm");
  };
  const made = { students: new Set<string>(), startups: new Set<string>(), roles: new Set<string>(), runs: new Set<string>() };

  async function cleanup() {
    const { db, schema: s, orm } = m;
    const stu = [...made.students];
    const su = [...made.startups];
    // Anything a crashed earlier run left behind, found by the marker in its name.
    stu.push(...(await db.select({ id: s.students.id }).from(s.students).where(orm.like(s.students.name, `${P}%`))).map((r) => r.id));
    su.push(...(await db.select({ id: s.startups.id }).from(s.startups).where(orm.like(s.startups.name, `${P}%`))).map((r) => r.id));
    if (made.runs.size) {
      await db.delete(s.runEvents).where(orm.inArray(s.runEvents.runId, [...made.runs]));
      await db.delete(s.profileRuns).where(orm.inArray(s.profileRuns.id, [...made.runs]));
      await db.delete(s.matchRuns).where(orm.inArray(s.matchRuns.id, [...made.runs]));
    }
    if (stu.length) {
      for (const t of [s.evidence, s.artifacts, s.sources, s.graphNodes]) await db.delete(t).where(orm.inArray(t.studentId, stu));
      await db.delete(s.intros).where(orm.inArray(s.intros.studentId, stu));
      await db.delete(s.candidates).where(orm.inArray(s.candidates.studentId, stu));
      await db.delete(s.students).where(orm.inArray(s.students.id, stu));
    }
    if (su.length) {
      await db.delete(s.roles).where(orm.inArray(s.roles.startupId, su));
      await db.delete(s.startups).where(orm.inArray(s.startups.id, su));
    }
    const ids = [...stu, ...su];
    if (ids.length) await db.delete(s.ownerKeys).where(orm.inArray(s.ownerKeys.subjectId, ids));
  }

  beforeAll(async () => {
    vi.stubEnv("PATRON_REQUIRE_OWNER", "1"); // so ready() adds owner_keys to the test database
    const client = await import("../../src/db/client");
    await client.ready();
    m = {
      db: client.db,
      schema: await import("../../src/db/schema"),
      actions: await import("../../src/app/server-actions"),
      owner: await import("../../src/server/ownership"),
      keys: await import("../../src/core/owner-keys"),
      runRoute: await import("../../src/app/api/runs/[runId]/route"),
      uploadRoute: await import("../../src/app/api/upload/route"),
      directory: await import("../../src/lib/directory"),
      orm: await import("drizzle-orm"),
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

  async function makeStudent(name = "Avery") {
    const r = await m.actions.createStudentAction({ name: `${P}${name}`, email: `${name.toLowerCase()}@example.edu`, classYear: 2028, major: "Computer Science" });
    if ("failed" in r) throw new Error(r.failed);
    made.students.add(r.id);
    return r.id;
  }
  async function makeStartup(name = "Ledgerline") {
    const r = await m.actions.createStartupAction({ name: `${P}${name}`, domain: `${name.toLowerCase()}-${Date.now()}.example`, oneLiner: "Bookkeeping", stage: "seed", headcount: 4, industry: "Fintech" });
    if ("failed" in r) throw new Error(r.failed);
    made.startups.add(r.id);
    return r.id;
  }
  async function insertStudent(id: string, isSample: boolean, published = true) {
    await m.db.insert(m.schema.students).values({ id, name: `${P}${id}`, email: `${id}@example.edu`, classYear: 2027, major: "Economics", isSample, published, preferences: { openTo: ["internship"], roleKinds: [], stages: [], domains: [], blockedCompanies: [], note: "" } } as never);
    made.students.add(id);
  }
  async function insertRole(startupId: string) {
    const id = `role_${P}${Math.random().toString(36).slice(2, 10)}`;
    await m.db.insert(m.schema.roles).values({ id, startupId, title: "Data Engineer", type: "internship", location: "NYC", rawText: "x", spec: { summary: "", outcomes: [], requirements: [], greatLooksLike: [], notUsed: [] } as never, status: "open" });
    made.roles.add(id);
    return id;
  }
  const failed = (r: unknown) => (r && typeof r === "object" && "failed" in r ? (r as { failed: string }).failed : null);
  const fails = async (p: Promise<unknown>) => (await p.catch((e: Error) => e.message)) as string;

  it("making a profile gives this browser its key: a cookie for that profile only, httpOnly, never the key's hash", async () => {
    const owner = newBrowser();
    owner.use();
    const id = await makeStudent();
    expect(browser.sets).toHaveLength(1);
    const [set] = browser.sets;
    expect(set.name).toBe(`patron_owner_${id}`);
    expect(set.opts).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/" });
    const [row] = await m.db.select().from(m.schema.ownerKeys).where(m.orm.eq(m.schema.ownerKeys.subjectId, id));
    expect(row.kind).toBe("student");
    expect(row.keyHash).toBe(m.keys.hashOwnerKey(set.value));
    expect(row.keyHash).not.toContain(set.value);
  });

  it("only the owner can change a profile; a teammate and a stranger get a plain refusal", async () => {
    const owner = newBrowser();
    owner.use();
    const id = await makeStudent("Blake");
    expect(await m.owner.studentAccess(id)).toBe("edit");
    expect(failed(await m.actions.setPublishedAction(id, true))).toBeNull();

    for (const other of [newBrowser(), newBrowser()]) {
      other.use();
      expect(await m.owner.studentAccess(id)).toBe("shown");
      expect(failed(await m.actions.setPublishedAction(id, false))).toBe("Only the student who made this profile can change it.");
      expect(failed(await m.actions.addSourceAction(id, { kind: "url", label: "x", locator: "https://example.com" }))).toBe("Only the student who made this profile can change it.");
      expect(failed(await m.actions.startProfileBuildAction(id))).toBe("Only the student who made this profile can change it.");
    }
    const [s] = await m.db.select().from(m.schema.students).where(m.orm.eq(m.schema.students.id, id));
    expect(s.published).toBe(true);
  });

  it("checks rows reached through another id: sources, nodes, evidence, suggestions", async () => {
    const owner = newBrowser();
    owner.use();
    const id = await makeStudent("Casey");
    const src = await m.actions.addSourceAction(id, { kind: "url", label: "Site", locator: "https://example.com/casey" });
    if ("failed" in src) throw new Error(src.failed);
    await m.db.insert(m.schema.artifacts).values({ id: `art_${id}`, sourceId: src.id, studentId: id, kind: "page", title: "Site", url: "https://example.com/casey", text: "Casey built the nightly jobs for the team.", trust: "verified", contentHash: "h" } as never);
    await m.db.insert(m.schema.evidence).values({ id: `ev_${id}`, studentId: id, artifactId: `art_${id}`, claim: "Built the nightly jobs", quote: "built the nightly jobs", locator: "", kind: "built", trust: "verified", status: "done", actor: "student" } as never);
    await m.db.insert(m.schema.graphNodes).values({ id: `node_${id}`, studentId: id, type: "project", label: "Jobs", summary: "", visible: true, key: `k_${id}` } as never);

    newBrowser().use();
    expect(failed(await m.actions.setSourceReadAllowedAction(src.id, false))).toBe("Only the student who made this profile can change it.");
    expect(failed(await m.actions.removeSourceAction(src.id))).toBe("Only the student who made this profile can change it.");
    expect(failed(await m.actions.setNodeVisibleAction(`node_${id}`, false))).toBe("Only the student who made this profile can change it.");
    expect(failed(await m.actions.getEvidenceDetailAction(`ev_${id}`))).toBe("Only the student who made this profile can see this.");

    owner.use();
    const detail = await m.actions.getEvidenceDetailAction(`ev_${id}`);
    expect(failed(detail)).toBeNull();
    expect((detail as { context: string }).context).toContain("nightly jobs");
  });

  it("one browser can own several profiles and startups at once, and only those", async () => {
    const mine = newBrowser();
    mine.use();
    const a = await makeStudent("Drew");
    const b = await makeStudent("Emery");
    const su = await makeStartup("Northwind");
    expect([await m.owner.studentAccess(a), await m.owner.studentAccess(b), await m.owner.startupAccess(su)]).toEqual(["edit", "edit", "edit"]);

    const theirs = newBrowser();
    theirs.use();
    const c = await makeStudent("Finley");
    expect(await m.owner.studentAccess(a)).toBe("shown");

    mine.use();
    expect(await m.owner.studentAccess(c)).toBe("shown");
    // The list of students shows everyone's profile. The list of startups shows the samples and what this browser made.
    const listed = (await m.directory.loadStudentDirectory()).map((e) => e.id);
    expect(listed).toEqual(expect.arrayContaining([a, b, c]));
    const startups = (await m.directory.loadDirectory()).startups.map((e) => e.id);
    expect(startups).toContain(su);
    theirs.use();
    expect((await m.directory.loadDirectory()).startups.map((e) => e.id)).not.toContain(su);
  });

  it("a cleared cookie locks the owner out until they open their edit link, and a wrong or borrowed key does nothing", async () => {
    const owner = newBrowser();
    owner.use();
    const id = await makeStudent("Gray");
    const other = await makeStudent("Harper");
    const key = owner.jar.get(`patron_owner_${id}`)!;

    owner.jar.clear();
    expect(await m.owner.studentAccess(id)).toBe("shown");
    expect(failed(await m.actions.claimOwnershipAction(id, m.keys.newOwnerKey()))).toMatch(/^This edit link doesn't work/);
    expect(failed(await m.actions.claimOwnershipAction(other, key))).toMatch(/^This edit link doesn't work/);
    expect(failed(await m.actions.claimOwnershipAction("role_x", key))).toMatch(/^This edit link doesn't work/);
    expect(owner.jar.size).toBe(0);

    const r = await m.actions.claimOwnershipAction(id, key);
    expect(r).toEqual({ href: `/student/${id}` });
    expect(await m.owner.studentAccess(id)).toBe("edit");
    // The same link works in a second browser too: it is the key, not the browser.
    newBrowser().use();
    expect(await m.actions.claimOwnershipAction(id, key)).toEqual({ href: `/student/${id}` });
    expect(await m.owner.studentAccess(id)).toBe("edit");
  });

  it("the owner can get their edit link again while they hold the key; nobody else can", async () => {
    const owner = newBrowser();
    owner.use();
    const id = await makeStudent("Indigo");
    const r = await m.actions.getOwnerLinkAction(id);
    expect(r).toEqual({ link: `https://patron.example/claim/${id}#${owner.jar.get(`patron_owner_${id}`)}` });
    newBrowser().use();
    expect(failed(await m.actions.getOwnerLinkAction(id))).toBe("Only the owner can see this edit link.");
  });

  it("a profile made before keys existed belongs to nobody, until owner-link gives it a key", async () => {
    newBrowser().use();
    const id = `stu_${P}old${Date.now().toString(36)}`;
    await insertStudent(id, false);
    expect(await m.owner.studentAccess(id)).toBe("shown");
    expect(failed(await m.actions.setPublishedAction(id, false))).toBe("Only the student who made this profile can change it.");
    // What scripts/owner-link.ts does, then the owner opens the link.
    const key = m.keys.newOwnerKey();
    await m.db.insert(m.schema.ownerKeys).values({ subjectId: id, kind: "student", keyHash: m.keys.hashOwnerKey(key) });
    const owner = newBrowser();
    owner.use();
    expect(await m.actions.claimOwnershipAction(id, key)).toEqual({ href: `/student/${id}` });
    expect(await m.owner.studentAccess(id)).toBe("edit");
  });

  it("sample students: everyone can read them, nobody can change them", async () => {
    newBrowser().use();
    const id = `stu_${P}sample${Date.now().toString(36)}`;
    await insertStudent(id, true);
    expect(await m.owner.studentAccess(id)).toBe("view");
    expect(await m.owner.studentPage(id)).toBe("view");
    expect(failed(await m.actions.setPublishedAction(id, false))).toBe("Sample profiles can't be changed here. Make your own profile to try this.");
    await expect(m.owner.requireStudentRead(id)).resolves.toBeUndefined();
  });

  it("pages: someone else's profile opens read-only without its intros and preferences, someone else's startup goes back to the list", async () => {
    const owner = newBrowser();
    owner.use();
    const id = await makeStudent("Jules");
    const su = await makeStartup("Copperline");
    expect(await m.owner.studentPage(id)).toBe("edit");
    await expect(m.owner.startupPage(su)).resolves.toBeUndefined();

    newBrowser().use();
    expect(await m.owner.studentPage(id)).toBe("shown");
    expect(await fails(m.owner.studentPage(id, "own"))).toBe(`REDIRECT /student/${id}`);
    expect(await m.owner.studentPreviewAccess(id)).toBe("shown");
    expect(await fails(m.owner.startupPage(su))).toBe("REDIRECT /startup");
    expect(await fails(m.owner.studentPage("stu_nobody_here"))).toBe("NOT_FOUND");
    expect(await fails(m.owner.startupPage("su_nobody_here"))).toBe("NOT_FOUND");
    expect(await m.owner.studentView(id)).toEqual({ access: "shown", owner: false });
  });

  it("startups: the owner's alone, sample startups open as the visitor's copy, and roles and candidates follow their startup", async () => {
    const owner = newBrowser();
    owner.use();
    const su = await makeStartup("Brightpath");
    const role = await insertRole(su);
    expect(failed(await m.actions.updateRoleAction(role, { title: "Data Engineer, Platform" }))).toBeNull();

    newBrowser().use();
    expect(await m.owner.startupAccess(su)).toBe("none");
    expect(failed(await m.actions.updateRoleAction(role, { title: "Taken over" }))).toBe("Only the person who added this startup can change it.");
    expect(failed(await m.actions.findPeopleAction(role))).toBe("Only the person who added this startup can change it.");
    expect(failed(await m.actions.verifyStartupAction(su, "x@brightpath.example"))).toBe("Only the person who added this startup can change it.");

    const sample = `su_${P}sample${Date.now().toString(36)}`;
    await m.db.insert(m.schema.startups).values({ id: sample, name: `${P}Sample Co`, domain: `${sample}.example`, oneLiner: "x", stage: "seed", industry: "x", verified: true, isSample: true });
    made.startups.add(sample);
    // Nobody works on a sample directly: its pages open the visitor's own copy (tests/hosting/sample-copies-db.test.ts).
    expect(await m.owner.startupAccess(sample)).toBe("copy");
    expect(await m.owner.startupView(sample)).toEqual({ access: "copy", owner: false, copy: false });
    expect(await fails(m.owner.startupPage(sample))).toBe(`REDIRECT /startup/${sample}/open`);
    expect(failed(await m.actions.verifyStartupAction(sample, "x@sample.example"))).toBe("Sample startups can't be changed here. Open it from the list of startups to work in your own copy.");
  });

  it("the run progress route shows a run only to someone who may watch it", async () => {
    const owner = newBrowser();
    owner.use();
    const id = await makeStudent("Kit");
    const su = await makeStartup("Fernway");
    const role = await insertRole(su);
    const pr = `run_${P}p${Date.now().toString(36)}`;
    const mr = `run_${P}m${Date.now().toString(36)}`;
    await m.db.insert(m.schema.profileRuns).values({ id: pr, studentId: id, kind: "profile", status: "running" });
    await m.db.insert(m.schema.matchRuns).values({ id: mr, roleId: role, status: "running" } as never);
    made.runs.add(pr).add(mr);
    await m.db.insert(m.schema.runEvents).values({ runId: pr, seq: 1, type: "evidence.found", data: { claim: "Built the payroll export from my resume" } });

    const get = (run: string, owner: string) => m.runRoute.GET(new Request(`http://x/api/runs/${run}?owner=${owner}`), { params: Promise.resolve({ runId: run }) });
    expect((await get(pr, id)).status).toBe(200);
    expect(JSON.stringify(await (await get(pr, id)).json())).toContain("payroll export");
    expect((await get(mr, role)).status).toBe(200);

    newBrowser().use();
    for (const [run, who] of [[pr, id], [mr, role]]) {
      const res = await get(run, who);
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ events: [], status: "missing", stalled: false });
    }
  });

  it("the upload route takes a file only for the visitor's own profile", async () => {
    const owner = newBrowser();
    owner.use();
    const id = await makeStudent("Lane");
    const upload = (studentId: string) => {
      const form = new FormData();
      form.set("studentId", studentId);
      form.set("file", new File([new Uint8Array(100)], "resume.pdf", { type: "application/pdf" }));
      return m.uploadRoute.POST(new Request("http://x/api/upload", { method: "POST", body: form }));
    };
    vi.stubEnv("BLOB_STORE_ID", "store_test"); // a stand-in store, so nothing lands on disk
    expect((await upload(id)).status).toBe(200);
    newBrowser().use();
    const res = await upload(id);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Only the student who made this profile can change it." });
  });

  describe("with the check off", () => {
    beforeEach(() => vi.stubEnv("PATRON_REQUIRE_OWNER", ""));

    it("making a profile sets no cookie and stores no key, and anyone can change anything, as before", async () => {
      newBrowser().use();
      const id = await makeStudent("Morgan");
      expect(browser.sets).toEqual([]);
      expect(await m.db.select().from(m.schema.ownerKeys).where(m.orm.eq(m.schema.ownerKeys.subjectId, id))).toEqual([]);
      newBrowser().use();
      expect(await m.owner.studentAccess(id)).toBe("edit");
      expect(await m.owner.studentPage(id)).toBe("edit");
      expect(failed(await m.actions.setPublishedAction(id, true))).toBeNull();
      expect(await m.owner.studentView(id)).toEqual({ access: "edit", owner: false });
    });

    it("a profile another browser owns opens for everyone again", async () => {
      vi.stubEnv("PATRON_REQUIRE_OWNER", "1");
      newBrowser().use();
      const id = await makeStudent("Noel");
      vi.stubEnv("PATRON_REQUIRE_OWNER", "");
      newBrowser().use();
      expect(await m.owner.studentAccess(id)).toBe("edit");
      expect(failed(await m.actions.setPublishedAction(id, true))).toBeNull();
      const sample = `stu_${P}s2${Date.now().toString(36)}`;
      await insertStudent(sample, true);
      expect(failed(await m.actions.setPublishedAction(sample, true))).toBeNull();
    });
  });
});
