/**
 * Removing a private repo, and disconnecting GitHub, on the TEST database with a stubbed GitHub: its artifacts,
 * evidence, cached model answers and suggestions go; disconnecting does that for every private repo, uninstalls the
 * app and forgets the connection. Deleting a removed student for good from the admin page takes the cached answers
 * about their private repos and Patron's install on their GitHub too. Public sources stay. Skipped when no test
 * database is reachable.
 */
import "../../src/core/env";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FULL_NAME, INSTALL_ID, cleanupStudent, fakeGithub, openDb, privateReposEnv, scriptedAi, seedPrivateStudent, settleJobs, testDbReachable, type Db } from "./helpers";
import type { Ai } from "../../src/ai/gemini";

const ok = await testDbReachable();
if (ok) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

const holder = vi.hoisted(() => ({ ai: null as Ai | null }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }) }));
vi.mock("../../src/ai/gemini", async (orig) => {
  const real = (await orig()) as typeof import("../../src/ai/gemini");
  const fail = () => {
    throw new Error("no scripted model set");
  };
  return { ...real, ai: { json: (o: never) => (holder.ai ? holder.ai.json(o) : fail()), embed: (t: string[]) => (holder.ai ? holder.ai.embed(t) : fail()) } };
});

const SID = "tst_pr_removal";
const PUBLIC_TEXT = "I built a scheduling app for my dorm in TypeScript and shipped it to the residents of my floor last spring.";
const Q1 = "The tests cover every payout path and run on each push to the main branch.";

describe.skipIf(!ok)("removing a private repo (test database)", () => {
  let m: Db;
  let service: typeof import("../../src/profile/service");
  let build: typeof import("../../src/profile/build");
  let access: typeof import("../../src/profile/private-repos");
  let src = { pub: "", priv: "" };
  const gh = fakeGithub({ files: { "README.md": `# Ledger\n\n${Q1}\n\nMore notes on how the ledger is laid out and tested.\n` } });
  const script = scriptedAi({
    publicItems: [{ claim: "Built a dorm scheduling app in TypeScript", quote: "I built a scheduling app for my dorm in TypeScript" }],
    privateItems: [{ claim: "Wrote tests that cover every payout path of a payments backend", quote: Q1 }],
  });

  async function seed() {
    await cleanupStudent(m, SID);
    await m.db.delete(m.core.llmCache).where(m.orm.like(m.core.llmCache.key, `${SID}_cache_%`));
    src = await seedPrivateStudent(m, SID, PUBLIC_TEXT);
    // A second private repo, so disconnecting has two to remove.
    await m.db.insert(m.p.sources).values({ id: `${SID}_priv2`, studentId: SID, kind: "github_repo", label: `${FULL_NAME}-two`, locator: `${FULL_NAME}-two`, access: "private", repoId: "5151" });
    await build.buildProfile(SID, `${SID}_run_${Date.now()}`, { ai: script.ai });
    await service.keepPrivateFindings(src.priv, []);
    await settleJobs();
    for (const s of [src.priv, `${SID}_priv2`, src.pub]) {
      await m.db.insert(m.core.llmCache).values({ key: `${SID}_cache_${s}`, model: "test", purpose: "extract", response: { note: s }, sourceId: s === src.pub ? null : s });
      for (const status of ["open", "dismissed"]) {
        await m.db.insert(m.p.suggestions).values({ id: `${SID}_sug_${s}_${status}`, studentId: SID, kind: "new_evidence", title: "t", detail: "d", payload: { sourceId: s, items: [{ claim: "c", quote: "q" }] }, status });
      }
    }
  }
  const count = async () => {
    const { db, p, core, orm } = m;
    const arts = await db.select().from(p.artifacts).where(orm.eq(p.artifacts.studentId, SID));
    return {
      privArts: arts.filter((a) => a.isPrivate).length,
      pubArts: arts.filter((a) => !a.isPrivate).length,
      privEv: (await db.select().from(p.evidence).where(orm.eq(p.evidence.studentId, SID))).filter((e) => e.isPrivate).length,
      cache: (await db.select().from(core.llmCache).where(orm.like(core.llmCache.key, `${SID}_cache_%`))).map((r) => r.key).sort(),
      sugs: (await db.select().from(p.suggestions).where(orm.eq(p.suggestions.studentId, SID))).map((r) => r.id).sort(),
    };
  };

  beforeAll(async () => {
    for (const [k, v] of Object.entries(privateReposEnv())) vi.stubEnv(k, v);
    vi.stubGlobal("fetch", gh.fetch);
    holder.ai = script.ai;
    m = await openDb();
    service = await import("../../src/profile/service");
    build = await import("../../src/profile/build");
    access = await import("../../src/profile/private-repos");
  }, 120_000);
  beforeEach(seed, 120_000);

  afterAll(async () => {
    await settleJobs();
    if (m) {
      await cleanupStudent(m, SID);
      const { adminActions } = await import("../../src/db/schema/admin");
      await m.db.delete(adminActions).where(m.orm.eq(adminActions.subjectId, SID));
      await m.db.delete(m.core.llmCache).where(m.orm.like(m.core.llmCache.key, `${SID}_cache_%`));
    }
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("deletes a removed repo's artifacts, evidence, cached answers and suggestions, and leaves the rest", async () => {
    const before = await count();
    expect(before.privArts).toBe(1); // the second repo id isn't in the stub, so it reads as no_access
    expect(before.privEv).toBe(1);
    await service.removeSource(src.priv);
    await settleJobs();
    const after = await count();
    expect(after.privArts).toBe(0);
    expect(after.privEv).toBe(0);
    expect(after.pubArts).toBe(1);
    expect(after.cache).toEqual([`${SID}_cache_${SID}_priv2`, `${SID}_cache_${SID}_pub`].sort());
    expect(after.sugs.some((x) => x.includes(`_sug_${src.priv}_`))).toBe(false);
    expect(after.sugs.filter((x) => x.includes(`_sug_${src.pub}_`))).toHaveLength(2);
  });

  it("turning a private repo off forgets its cached answers and suggestions too", async () => {
    await service.setSourceReadAllowed(src.priv, false);
    await settleJobs();
    const after = await count();
    expect(after.privEv).toBe(0);
    expect(after.cache).not.toContain(`${SID}_cache_${src.priv}`);
    expect(after.sugs.some((x) => x.includes(`_sug_${src.priv}_`))).toBe(false);
  });

  it("disconnecting removes every private repo, uninstalls the app and forgets the connection", async () => {
    gh.calls.length = 0;
    const s = access.privateReposState();
    if (!s.on) throw new Error("private repos should be on in this test");
    await access.disconnectGithub(SID, service.removeSource, s.cfg);
    await settleJobs();
    const after = await count();
    expect(after.privArts).toBe(0);
    expect(after.privEv).toBe(0);
    expect(after.pubArts).toBe(1);
    expect(after.cache).toEqual([`${SID}_cache_${SID}_pub`]);
    const left = await m.db.select().from(m.p.sources).where(m.orm.eq(m.p.sources.studentId, SID));
    expect(left.map((x) => x.id)).toEqual([src.pub]);
    expect(await access.getConnection(SID)).toBeNull();
    expect(gh.calls).toContainEqual({ method: "DELETE", path: `/app/installations/${INSTALL_ID}` });
  });

  it("deleting a removed student for good takes the cached answers about their private repos and the install with it", async () => {
    gh.calls.length = 0;
    const admin = await import("../../src/server/admin");
    await m.db.update(m.p.students).set({ removedAt: new Date() }).where(m.orm.eq(m.p.students.id, SID));
    await admin.deleteForGood("student", SID, "Sam Tester");
    const after = await count();
    // The public row has no source id, like every cached answer about public work.
    expect(after.cache).toEqual([`${SID}_cache_${SID}_pub`]);
    expect(await access.getConnection(SID)).toBeNull();
    expect(gh.calls).toContainEqual({ method: "DELETE", path: `/app/installations/${INSTALL_ID}` });
  });
});
