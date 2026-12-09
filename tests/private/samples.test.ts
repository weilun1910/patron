/**
 * The two sample private repos (Rachel Dunmore approved, Kai Brennan pending): the packs are marked private, carry
 * no secret-looking text, and read exactly like a real private repo after reading. The database part runs on the
 * TEST database with a scripted model and is skipped when no test database is reachable. Neither the seed nor the
 * eval is run here.
 */
import "../../src/core/env";
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { packToArtifact, parseSamplePack } from "../../src/ingest/samplePack";
import { redactSecrets } from "../../src/ingest/secrets";
import { cleanupStudent, openDb, scriptedAi, settleJobs, testDbReachable, type Db } from "./helpers";
import type { Ai } from "../../src/ai/gemini";

const ROOT = process.cwd();
const PACKS = {
  rachel: "fixtures/students/rachel-dunmore/artifacts/quillfeather-private.md",
  kai: "fixtures/students/kai-brennan/artifacts/tidewater-private.md",
};
const read = (p: string) => packToArtifact(parseSamplePack(fs.readFileSync(path.join(ROOT, p), "utf8")), "x");

describe("the sample private repos", () => {
  it("are marked private, name the planted terms, and hold nothing that looks like a secret", () => {
    for (const p of Object.values(PACKS)) {
      const a = read(p);
      expect(a.meta.private).toBe(true);
      expect(a.url).toBeNull();
      expect((a.meta.identifying as string[]).length).toBe(3);
      expect(redactSecrets(a.text).count).toBe(0);
    }
  });

  it("are listed in the students' fixtures as private, one approved and one pending", () => {
    const src = (id: string) => JSON.parse(fs.readFileSync(path.join(ROOT, "fixtures/students", id, "student.json"), "utf8")).sources as Array<Record<string, string>>;
    expect(src("rachel-dunmore").find((s) => s.locator === "artifacts/quillfeather-private.md")).toMatchObject({ access: "private", review: "approved" });
    expect(src("kai-brennan").find((s) => s.locator === "artifacts/tidewater-private.md")).toMatchObject({ access: "private", review: "pending" });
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

const SID = "tst_pr_samples";
const Q = "Every table that holds member data has row-level security on, keyed on the club id, so one club can never read another club's members.";

describe.skipIf(!ok)("a sample private repo, built (test database)", () => {
  let m: Db;
  let build: typeof import("../../src/profile/build");
  const script = scriptedAi({ privateItems: [{ claim: "Turned on row-level security so one group can never read another group's members", quote: Q, skills: ["Postgres"] }] });

  const seed = async () => {
    await cleanupStudent(m, SID);
    await m.db.insert(m.p.students).values({ id: SID, name: "Sample Tester", email: "sample.tester@example.edu", classYear: 2027, major: "Computer Science", isSample: true, preferences: { openTo: ["internship"], roleKinds: [], stages: [], domains: [], blockedCompanies: [], note: "" } });
    await m.db.insert(m.p.sources).values({ id: `${SID}_priv`, studentId: SID, kind: "sample_pack", label: "quillfeather (private repo)", locator: PACKS.rachel, access: "private" });
  };
  const rows = async () => (await m.db.select().from(m.p.evidence).where(m.orm.eq(m.p.evidence.studentId, SID))).filter((e) => e.isPrivate);

  beforeAll(async () => {
    holder.ai = script.ai;
    m = await openDb();
    build = await import("../../src/profile/build");
  }, 60_000);

  afterAll(async () => {
    await settleJobs();
    if (m) await cleanupStudent(m, SID);
  });

  it("reads like a real private repo: careful extraction, the hostname taken out, nothing stored, items pending", async () => {
    await seed();
    script.calls.length = 0;
    await build.buildProfile(SID, `${SID}_run1`, { ai: script.ai, allowFixtures: true });
    await settleJobs();
    const extract = script.calls.find((c) => c.purpose === "extract")!;
    expect(extract.system).toContain("PRIVATE REPOSITORY");
    expect(extract.prompt).not.toContain("qf-staging.internal");
    expect(script.calls.some((c) => c.purpose === "private:check")).toBe(true);
    const [art] = await m.db.select().from(m.p.artifacts).where(m.orm.eq(m.p.artifacts.studentId, SID));
    expect(art.isPrivate).toBe(true);
    expect(art.text).toBe("");
    const ev = await rows();
    expect(ev.length).toBeGreaterThan(0);
    expect(ev.every((e) => e.review === "pending" && e.workNodeId === null)).toBe(true);
  }, 120_000);

  it("goes straight in when the seed marks it approved", async () => {
    await seed();
    await build.buildProfile(SID, `${SID}_run2`, { ai: script.ai, allowFixtures: true, approvePrivate: [`${SID}_priv`] });
    await settleJobs();
    const ev = await rows();
    expect(ev.length).toBeGreaterThan(0);
    expect(ev.every((e) => e.review === "approved" && e.workNodeId !== null)).toBe(true);
  }, 120_000);
});
