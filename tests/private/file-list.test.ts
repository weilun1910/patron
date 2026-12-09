/**
 * The file list a student sees before Patron reads a private repo: names only (no file content is fetched and no
 * model is asked), files Patron always skips come with a reason, and a file the student unticks is never opened or
 * named, on the first read or any later one. The database part runs on the TEST database with a stubbed GitHub and a
 * scripted model, and is skipped when no test database is reachable.
 */
import "../../src/core/env";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { planPrivateFiles } from "../../src/ingest/github";
import { cleanSkipPaths } from "../../src/profile/private-repos";
import { REPO_ID, cleanupStudent, fakeGithub, openDb, privateReposEnv, scriptedAi, seedPrivateStudent, settleJobs, testDbReachable, type Db } from "./helpers";
import type { Ai } from "../../src/ai/gemini";

const code = (mark: string) => `export function run() {\n${`  // ${mark} handles one payout step and logs it\n`.repeat(20)}}\n`;
const blob = (path: string, size = 900) => ({ path, type: "blob" as const, size });

describe("which files Patron would open", () => {
  const tree = [blob("README.md"), blob("package.json", 300), blob("src/payouts.ts"), blob("src/retry.ts"), blob(".env", 80), blob("data/users.csv"), blob("notes/explore.ipynb"), blob("node_modules/x/.env", 10)];

  it("lists the README, manifests and telling files, and greys out the ones it always skips with a reason", () => {
    const plan = planPrivateFiles(tree);
    expect(plan.wouldRead).toEqual(expect.arrayContaining(["README.md", "package.json", "src/payouts.ts", "src/retry.ts"]));
    const skipped = Object.fromEntries(plan.skipped.map((s) => [s.path, s.reason]));
    expect(skipped[".env"]).toMatch(/keys or passwords/);
    expect(skipped["data/users.csv"]).toMatch(/data files/);
    expect(skipped["notes/explore.ipynb"]).toMatch(/notebooks/);
    expect(skipped["node_modules/x/.env"]).toBeUndefined(); // junk folders aren't listed at all
    for (const p of [".env", "data/users.csv", "notes/explore.ipynb"]) expect(plan.tree.map((t) => t.path)).not.toContain(p);
  });

  it("leaves an unticked file out of everything, and doesn't pick another file in its place", () => {
    const all = planPrivateFiles(tree);
    const plan = planPrivateFiles(tree, ["src/payouts.ts", "README.md"]);
    expect(plan.telling).not.toContain("src/payouts.ts");
    expect(plan.telling).toEqual(all.telling.filter((p) => p !== "src/payouts.ts"));
    expect(plan.readme).toBeNull();
    expect(plan.tree.map((t) => t.path)).not.toContain("src/payouts.ts");
    expect(plan.wouldRead).toEqual(all.wouldRead); // the list the student saw stays the same
  });

  it("keeps only plain relative paths from what the browser sends", () => {
    expect(cleanSkipPaths(["src/a.ts", " src/b.ts ", "../etc/passwd", "/abs", "a\u0000b", 7, "src/a.ts"])).toEqual(["src/a.ts", "src/b.ts"]);
    expect(cleanSkipPaths("src/a.ts")).toEqual([]);
  });
});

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

const SID = "tst_pr_files";
const Q1 = "The tests cover every payout path and run on each push to the main branch.";

describe.skipIf(!ok)("the file list before a private read (test database)", () => {
  let m: Db;
  let access: typeof import("../../src/profile/private-repos");
  let build: typeof import("../../src/profile/build");
  const gh = fakeGithub({
    files: { "README.md": `# Ledger\n\n${Q1}\n`, "src/payouts.ts": code("ZEBRA_UNTICKED"), "src/retry.ts": code("retry"), ".env": "STRIPE_KEY=sk_live_x" },
  });
  const script = scriptedAi({ privateItems: [{ claim: "Wrote tests that cover every payout path of a payments backend", quote: Q1 }] });

  beforeAll(async () => {
    for (const [k, v] of Object.entries(privateReposEnv())) vi.stubEnv(k, v);
    vi.stubGlobal("fetch", gh.fetch);
    holder.ai = script.ai;
    m = await openDb();
    access = await import("../../src/profile/private-repos");
    build = await import("../../src/profile/build");
    await cleanupStudent(m, SID);
    await seedPrivateStudent(m, SID, "I built a scheduling app for my dorm in TypeScript and shipped it to the residents of my floor.");
  }, 60_000);

  afterAll(async () => {
    await settleJobs();
    if (m) await cleanupStudent(m, SID);
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("fetches names only, and the student sees what Patron would read and what it skips", async () => {
    gh.calls.length = 0;
    script.calls.length = 0;
    const list = await access.previewPrivateRepoFiles(SID, REPO_ID);
    expect(list.wouldRead).toEqual(expect.arrayContaining(["README.md", "src/payouts.ts", "src/retry.ts"]));
    expect(list.skipped.map((s) => s.path)).toContain(".env");
    expect(gh.calls.some((c) => c.path.includes("/contents/"))).toBe(false);
    expect(script.calls).toHaveLength(0);
  });

  it("never opens or names an unticked file, on the first read and on a later one", async () => {
    await access.addPrivateRepo(SID, REPO_ID, undefined, ["src/payouts.ts"]);
    expect((await access.previewPrivateRepoFiles(SID, REPO_ID)).unticked).toEqual(["src/payouts.ts"]);
    for (const run of ["run1", "run2"]) {
      gh.calls.length = 0;
      script.calls.length = 0;
      await build.buildProfile(SID, `${SID}_${run}`, { ai: script.ai });
      await settleJobs();
      expect(gh.calls.some((c) => c.path.includes("/contents/src/payouts.ts"))).toBe(false);
      expect(gh.calls.some((c) => c.path.includes("/contents/src/retry.ts"))).toBe(true);
      const sent = script.calls.map((c) => `${c.system}\n${c.prompt}`).join("\n");
      expect(sent).not.toContain("payouts.ts");
      expect(sent).not.toContain("ZEBRA_UNTICKED");
    }
  }, 120_000);
});
