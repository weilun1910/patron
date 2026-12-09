/**
 * Losing access to a private repo, on the TEST database with a stubbed GitHub and a scripted model: a repo missing
 * from the install, a 404 while reading, a paused install and a removed app each mark the source no_access, its
 * evidence leaves the graph and the summary, and nothing is deleted. Skipped when no test database is reachable.
 */
import "../../src/core/env";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanupStudent, fakeGithub, openDb, privateReposEnv, repoJson, scriptedAi, seedPrivateStudent, settleJobs, testDbReachable, type Db } from "./helpers";
import type { Ai } from "../../src/ai/gemini";

const ok = await testDbReachable();
if (ok) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

const holder = vi.hoisted(() => ({ ai: null as Ai | null }));
vi.mock("../../src/ai/gemini", async (orig) => {
  const real = (await orig()) as typeof import("../../src/ai/gemini");
  const fail = () => {
    throw new Error("no scripted model set");
  };
  return { ...real, ai: { json: (o: never) => (holder.ai ? holder.ai.json(o) : fail()), embed: (t: string[]) => (holder.ai ? holder.ai.embed(t) : fail()) } };
});

const SID = "tst_pr_access";
const PUBLIC_TEXT = "I built a scheduling app for my dorm in TypeScript and shipped it to the residents of my floor last spring.";
const Q1 = "The tests cover every payout path and run on each push to the main branch.";

describe.skipIf(!ok)("losing access to a private repo (test database)", () => {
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

  const status = async () => (await m.db.select().from(m.p.sources).where(m.orm.eq(m.p.sources.id, src.priv)))[0].status;
  const privRows = async () => (await m.db.select().from(m.p.evidence).where(m.orm.eq(m.p.evidence.studentId, SID))).filter((e) => e.isPrivate);
  const shown = async () => (await service.getAnonymizedPreview(SID)).evidence.map((e) => e.evidenceId);

  beforeAll(async () => {
    for (const [k, v] of Object.entries(privateReposEnv())) vi.stubEnv(k, v);
    vi.stubGlobal("fetch", gh.fetch);
    holder.ai = script.ai;
    m = await openDb();
    service = await import("../../src/profile/service");
    build = await import("../../src/profile/build");
    access = await import("../../src/profile/private-repos");
    await cleanupStudent(m, SID);
    src = await seedPrivateStudent(m, SID, PUBLIC_TEXT);
    await build.buildProfile(SID, `${SID}_run1`, { ai: script.ai });
    const [row] = await privRows();
    await service.keepPrivateFindings(src.priv, []);
    await settleJobs();
    expect((await privRows())[0].workNodeId).not.toBeNull();
    expect(await shown()).toContain(row.id);
  }, 120_000);

  afterAll(async () => {
    await settleJobs();
    if (m) await cleanupStudent(m, SID);
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  async function expectLost() {
    expect(await status()).toBe("no_access");
    const rows = await privRows();
    expect(rows).toHaveLength(1); // kept, so it comes back if access does
    expect(await shown()).not.toContain(rows[0].id); // gone from founders' preview at once
    await service.privateAccessChanged(SID);
    await settleJobs();
    expect((await privRows())[0].workNodeId).toBeNull();
  }
  async function restore() {
    gh.state.install = "active";
    gh.state.repos = [repoJson()];
    gh.state.repoStatus = undefined;
    expect((await access.refreshPrivateAccess(SID)).changed).toBe(true);
    expect(await status()).toBe("pending");
    await build.buildProfile(SID, `${SID}_run_${Date.now()}`, { ai: script.ai });
    expect((await privRows())[0].workNodeId).not.toBeNull();
  }

  it("marks a repo the install no longer reaches as no_access", async () => {
    gh.state.repos = [];
    expect((await access.refreshPrivateAccess(SID)).changed).toBe(true);
    await expectLost();
    await restore();
  });

  it("marks every repo no_access when the install is paused or the app is removed", async () => {
    gh.state.install = "suspended";
    await access.refreshPrivateAccess(SID);
    expect((await access.getConnection(SID))?.status).toBe("suspended");
    await expectLost();
    await restore();

    gh.state.install = "gone";
    await access.refreshPrivateAccess(SID);
    expect((await access.getConnection(SID))?.status).toBe("gone");
    await expectLost();
    await restore();
  });

  it("marks the repo no_access when GitHub answers 404 while reading it", async () => {
    gh.state.repoStatus = 404;
    await build.buildProfile(SID, `${SID}_run404`, { ai: script.ai });
    expect(await status()).toBe("no_access");
    const rows = await privRows();
    expect(rows).toHaveLength(1);
    expect(rows[0].workNodeId).toBeNull(); // the build's own rebuild left it out
    expect(await shown()).not.toContain(rows[0].id);
    await restore();
  });
});
