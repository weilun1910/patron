/**
 * Database flows on the TEST database (TEST_DATABASE_URL), never the dev one: search start rules, the requirement
 * snapshot on runs, and withdrawal / block / unpublish against real rows. Skipped when no test database is reachable.
 * The model is stubbed; nothing here calls Gemini.
 */
import "../../src/core/env";
import postgres from "postgres";
import type { Ai, JsonRequest } from "../../src/ai/gemini";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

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

const P = "tst_b_";
const spec = {
  summary: "Builds bookkeeping software.",
  outcomes: [],
  requirements: [{ id: "r1", text: "Has built data pipelines that ran on a schedule", kind: "must", weight: 3, evidenceHint: "pipeline jobs" }],
  greatLooksLike: [],
  notUsed: [],
};

describe.skipIf(!ok)("database flows (test database)", () => {
  let m: {
    db: typeof import("../../src/db/client")["db"];
    s: typeof import("../../src/db/schema/matching");
    p: typeof import("../../src/db/schema/profile");
    run: typeof import("../../src/match/run");
    intros: typeof import("../../src/intros/intros");
    startups: typeof import("../../src/server/startups");
    eq: typeof import("drizzle-orm")["eq"];
    like: typeof import("drizzle-orm")["like"];
  };

  async function cleanup() {
    const { db, s, p, like } = m;
    for (const t of [s.checkIns, s.outcomes, s.viewLogs, s.founderFeedback, s.withdrawals]) await db.delete(t).where(like(t.id, `${P}%`));
    // Check-ins and outcomes written through the API get generated ids: find them through the test intros.
    const { inArray: inA } = await import("drizzle-orm");
    const introIds = (await db.select({ id: s.intros.id }).from(s.intros).where(like(s.intros.roleId, `${P}%`))).map((r) => r.id);
    if (introIds.length) {
      await db.delete(s.checkIns).where(inA(s.checkIns.introId, introIds));
      await db.delete(s.outcomes).where(inA(s.outcomes.introId, introIds));
    }
    await db.delete(s.intros).where(like(s.intros.roleId, `${P}%`));
    await db.delete(s.candidates).where(like(s.candidates.roleId, `${P}%`));
    const { runEvents } = await import("../../src/db/schema/core");
    const { inArray } = await import("drizzle-orm");
    const runIds = (await db.select({ id: s.matchRuns.id }).from(s.matchRuns).where(like(s.matchRuns.roleId, `${P}%`))).map((r) => r.id);
    if (runIds.length) await db.delete(runEvents).where(inArray(runEvents.runId, runIds));
    await db.delete(runEvents).where(like(runEvents.runId, `${P}%`));
    await db.delete(s.matchRuns).where(like(s.matchRuns.roleId, `${P}%`));
    await db.delete(s.viewLogs).where(like(s.viewLogs.roleId, `${P}%`));
    await db.delete(s.withdrawals).where(like(s.withdrawals.studentId, `${P}%`));
    await db.delete(s.roles).where(like(s.roles.id, `${P}%`));
    await db.delete(s.startups).where(like(s.startups.id, `${P}%`));
    for (const t of [p.evidence, p.artifacts, p.sources, p.graphNodes]) await db.delete(t).where(like(t.studentId, `${P}%`));
    await db.delete(p.students).where(like(p.students.id, `${P}%`));
  }

  beforeAll(async () => {
    const client = await import("../../src/db/client");
    await client.ready();
    const orm = await import("drizzle-orm");
    m = {
      db: client.db,
      s: await import("../../src/db/schema/matching"),
      p: await import("../../src/db/schema/profile"),
      run: await import("../../src/match/run"),
      intros: await import("../../src/intros/intros"),
      startups: await import("../../src/server/startups"),
      eq: orm.eq,
      like: orm.like,
    };
    await cleanup();
  }, 120_000);

  afterAll(async () => {
    if (m) await cleanup();
  });

  async function seedStartup(id: string, verified: boolean) {
    await m.db.insert(m.s.startups).values({ id: P + id, name: `Ledgerline ${id}`, domain: `${id}.example`, oneLiner: "Bookkeeping", stage: "seed", industry: "Fintech", verified });
    await m.db.insert(m.s.roles).values({ id: P + "role_" + id, startupId: P + id, title: "Data Engineer", type: "internship", location: "NYC", rawText: "x", spec: spec as never, status: "open" });
    return { startupId: P + id, roleId: P + "role_" + id };
  }

  async function seedStudent(id: string) {
    const sid = P + id;
    await m.db.insert(m.p.students).values({
      id: sid,
      name: "Quinn Zephyrine",
      email: `quinn.${id}@example.edu`, // the local part must not appear in test ids, or the leak guard withholds the row
      classYear: 2028,
      major: "Computer Science",
      published: true,
      preferences: { openTo: ["internship", "full_time"], roleKinds: [], stages: [], domains: [], blockedCompanies: [], note: "" },
    });
    await m.db.insert(m.p.sources).values({ id: sid + "_src", studentId: sid, kind: "github_repo", label: "github.com/quinnz/ledger", locator: "quinnz/ledger", readAllowed: true, status: "read" } as never);
    await m.db.insert(m.p.artifacts).values({ id: sid + "_art", sourceId: sid + "_src", studentId: sid, kind: "repo", title: "ledger", url: "https://github.com/quinnz/ledger", text: "", trust: "verified", contentHash: "h" } as never);
    await m.db.insert(m.p.graphNodes).values({ id: sid + "_node", studentId: sid, type: "project", label: "Ledger", summary: "", visible: true, key: sid + "_ledger" } as never);
    await m.db.insert(m.p.evidence).values({ id: sid + "_ev", studentId: sid, artifactId: sid + "_art", claim: "Built the nightly ETL jobs", quote: "built the nightly ETL jobs", locator: "README", kind: "built", trust: "verified", status: "done", actor: "student", workNodeId: sid + "_node" } as never);
    return sid;
  }

  async function seedCard(roleId: string, studentId: string, runId: string) {
    await m.db.insert(m.s.matchRuns).values({ id: runId, roleId, status: "done", finishedAt: new Date() });
    const id = runId + "_cand";
    await m.db.insert(m.s.candidates).values({
      id,
      matchRunId: runId,
      roleId,
      studentId,
      alias: "Candidate A",
      rank: 1,
      score: 80,
      workFit: 80,
      verdict: "shortlisted",
      headline: "Junior, engineering. Built nightly data jobs.",
      why: [{ text: "Built the nightly data jobs for a bookkeeping app.", evidenceIds: [studentId + "_ev"] }],
      gaps: [],
      requirementResults: [{ requirementId: "r1", level: 2, evidenceIds: [studentId + "_ev"], note: "Built nightly data jobs." }],
      // Card text never names the work (the repo is called "ledger"): the final leak check would withhold it.
      previews: { [studentId + "_ev"]: { kind: "built", trust: "verified", description: "A repo for a bookkeeping app", sourceType: "public repo" } },
    } as never);
    return id;
  }

  it("4: refuses to search for an unverified startup, and a second click returns the running search", async () => {
    const a = await seedStartup("unver", false);
    await expect(m.run.startMatch(a.roleId)).rejects.toThrow("Verify your work email before searching.");
    const b = await seedStartup("ver", true);
    await m.db.insert(m.s.matchRuns).values({ id: P + "running", roleId: b.roleId, status: "running" });
    const r = await m.run.startMatch(b.roleId);
    expect(r.runId).toBe(P + "running");
    const runs = await m.db.select().from(m.s.matchRuns).where(m.eq(m.s.matchRuns.roleId, b.roleId));
    expect(runs).toHaveLength(1);
  });

  it("7: a silent run is marked failed and replaced; a long but live run is reused (same rule as the poll route)", async () => {
    const { runEvents } = await import("../../src/db/schema/core");
    const stub = { embed: async (t: string[]) => t.map(() => [1, 0, 0]), json: async () => { throw new Error("stub"); } };
    const deps = { ai: stub as never, emit: async () => {}, flush: async () => {}, trackCost: async <T,>(fn: () => Promise<T>) => ({ result: await fn(), costUsd: 0 }) };
    const dead = await seedStartup("dead", true);
    await m.db.insert(m.s.matchRuns).values({ id: P + "dead_run", roleId: dead.roleId, status: "running", startedAt: new Date(Date.now() - 6 * 60_000) });
    const r1 = await m.run.startMatch(dead.roleId, deps as never);
    expect(r1.runId).not.toBe(P + "dead_run");
    const [old] = await m.db.select().from(m.s.matchRuns).where(m.eq(m.s.matchRuns.id, P + "dead_run"));
    expect(old.status).toBe("failed");
    expect(old.note).toBe(m.run.ABANDONED_NOTE);
    await m.run.waitForRun(r1.runId);

    const live = await seedStartup("live", true);
    await m.db.insert(m.s.matchRuns).values({ id: P + "live_run", roleId: live.roleId, status: "running", startedAt: new Date(Date.now() - 20 * 60_000) });
    await m.db.insert(runEvents).values({ runId: P + "live_run", seq: 1, at: new Date(Date.now() - 60_000), type: "candidate.judging", data: {} } as never);
    const r2 = await m.run.startMatch(live.roleId, deps as never);
    expect(r2.runId).toBe(P + "live_run");
  });

  it("6: relaxRequirement checks the text and the last must-have under the lock, keeps other edits, and starts a search on the new list", async () => {
    const stub = { embed: async (t: string[]) => t.map(() => [1, 0, 0]), json: async () => { throw new Error("stub"); } };
    const deps = { ai: stub as never, emit: async () => {}, flush: async () => {}, trackCost: async <T,>(fn: () => Promise<T>) => ({ result: await fn(), costUsd: 0 }) };
    const su = await seedStartup("relax", true);
    const [row] = await m.db.select().from(m.s.roles).where(m.eq(m.s.roles.id, su.roleId));
    const spec = row.spec as { requirements: Array<{ id: string; text: string; kind: string; weight: number }> };
    const two = { ...spec, requirements: [...spec.requirements, { id: "r2", text: "Has shipped a product that real people used", kind: "must", weight: 2 }] };
    await m.db.update(m.s.roles).set({ title: "Edited elsewhere", spec: two as never }).where(m.eq(m.s.roles.id, su.roleId));
    // A running search on the old list is not reused for the new one.
    await m.db.insert(m.s.matchRuns).values({ id: P + "old_list", roleId: su.roleId, status: "running", stats: { requirements: two.requirements } } as never);
    const text = spec.requirements[0].text;
    await expect(m.startups.relaxRequirement(su.roleId, "r1", "Some older wording", deps as never)).rejects.toThrow(/edited or removed/);
    const out = await m.startups.relaxRequirement(su.roleId, "r1", text, deps as never);
    expect(out.role.spec.requirements.find((q) => q.id === "r1")?.kind).toBe("nice");
    expect(out.role.title).toBe("Edited elsewhere");
    expect(out.runId).not.toBe(P + "old_list");
    const [old] = await m.db.select().from(m.s.matchRuns).where(m.eq(m.s.matchRuns.id, P + "old_list"));
    expect(old.status).toBe("failed");
    expect(old.note).toBe(m.run.SUPERSEDED_NOTE);
    const done = await m.run.waitForRun(out.runId);
    expect(done?.requirements?.find((q) => q.id === "r1")?.kind).toBe("nice");
    await expect(m.startups.relaxRequirement(su.roleId, "r2", undefined, deps as never)).rejects.toThrow(/only must have/);
    await expect(m.startups.relaxRequirement(su.roleId, "r9", undefined, deps as never)).rejects.toThrow(/edited or removed/);
  });

  it("5: a run keeps the requirements it judged, even after the founder edits them", async () => {
    const c = await seedStartup("snap", true);
    const stub = {
      embed: async (t: string[]) => t.map(() => [1, 0, 0]),
      json: async () => {
        throw new Error("no model calls expected with an empty pool");
      },
    };
    const run = await m.run.runMatch(c.roleId, { ai: stub as never, emit: async () => {}, flush: async () => {}, trackCost: async (fn) => ({ result: await fn(), costUsd: 0 }) });
    expect(run.status).toBe("done");
    expect(run.requirements?.map((r) => r.text)).toEqual(["Has built data pipelines that ran on a schedule"]);
    await m.db
      .update(m.s.roles)
      .set({ spec: { ...spec, requirements: [{ ...spec.requirements[0], text: "Has run production data jobs for paying customers" }] } as never })
      .where(m.eq(m.s.roles.id, c.roleId));
    const again = await m.startups.getMatchRun(run.id);
    expect(again.requirements?.[0].text).toBe("Has built data pipelines that ran on a schedule");
    // The size the founder asked for is kept with the run too.
    const [roleRow] = await m.db.select().from(m.s.roles).where(m.eq(m.s.roles.id, c.roleId));
    expect(run.shortlistSize).toBe(roleRow.shortlistSize);
    await m.db.update(m.s.roles).set({ shortlistSize: roleRow.shortlistSize + 2 }).where(m.eq(m.s.roles.id, c.roleId));
    expect((await m.startups.getMatchRun(run.id)).shortlistSize).toBe(roleRow.shortlistSize);
  });

  it("a founder can't learn a student's other picks by editing the role or searching again", async () => {
    const { roleId } = await seedStartup("wants", true);
    const sid = await seedStudent("wants");
    const [stu] = await m.db.select().from(m.p.students).where(m.eq(m.p.students.id, sid));
    await m.db.update(m.p.students).set({ preferences: { ...(stu.preferences as object), activities: ["customers", "data", "writing"] } as never }).where(m.eq(m.p.students.id, sid));
    const store = await import("../../src/match/store");
    const pool = (await store.loadPool(roleId)).filter((s) => s.id === sid);
    const load = vi.spyOn(store, "loadPool").mockImplementation(async () => structuredClone(pool));
    const ai: Ai = {
      embed: async (texts) => texts.map(() => [1, 0]),
      async json<T>(req: JsonRequest<T>): Promise<T> {
        if (req.purpose === "match:judge") return req.schema.parse({ results: [{ requirementId: "r1", level: 2, evidence: ["E1"], note: "Built the nightly jobs." }] });
        if (req.purpose === "match:explain") return req.schema.parse({ headline: "Built data jobs that run every night", why: [{ text: "Built the data jobs that run every night.", evidence: ["E1"] }], gaps: [], about: [] });
        if (req.purpose === "match:support") return req.schema.parse({ lines: [1, 2].map((index) => ({ index, supported: true, problem: "" })) });
        if (req.purpose === "match:explain-fix") return req.schema.parse({ replacements: [] });
        throw new Error("Unexpected call: " + req.purpose);
      },
    };
    const pick = (activities: string[]) => m.db.update(m.s.roles).set({ spec: { ...spec, activities } as never }).where(m.eq(m.s.roles.id, roleId));
    const search = async () => expect(await m.run.runMatch(roleId, { ai })).toMatchObject({ status: "done", shortlisted: 1 });
    const shown = async () => {
      const { candidates } = await m.startups.getShortlist(roleId);
      expect(candidates).toHaveLength(1);
      return candidates[0].wants;
    };
    try {
      await pick(["customers", "building"]);
      await search();
      expect(await shown()).toEqual(["customers"]);
      await pick(["customers", "data", "writing"]);
      expect(await shown()).toEqual(["customers"]);
      await search();
      expect(await shown()).toEqual(["customers"]);
      await pick(["data", "writing"]);
      await search();
      expect(await shown()).toBeNull();
      // A third search still remembers the first, not the one before it.
      await pick(["customers", "data"]);
      await search();
      expect(await shown()).toEqual(["customers"]);
    } finally {
      load.mockRestore();
    }
  });

  it("saves citations mid-judge and publishes exactly the uninterrupted rows after lease takeover", async () => {
    const { roleId } = await seedStartup("stream", true);
    const ids = [await seedStudent("streama"), await seedStudent("streamb")];
    await m.db.update(m.p.evidence).set({ claim: "Built an hourly export of invoices" }).where(m.eq(m.p.evidence.studentId, ids[1]));
    const store = await import("../../src/match/store");
    const pool = (await store.loadPool(roleId)).filter((s) => ids.includes(s.id));
    const load = vi.spyOn(store, "loadPool").mockImplementation(async () => structuredClone(pool));
    vi.stubEnv("PATRON_JUDGE_CONCURRENCY", "1");
    const { takeOverLease } = await import("../../src/server/run-lease");
    const { recordRun } = await import("../../src/server/recorder");
    const { sql } = await import("drizzle-orm");
    const rows = (runId: string) => m.db.select().from(m.s.candidates).where(m.eq(m.s.candidates.matchRunId, runId)).orderBy(m.s.candidates.studentId);
    const views = () => m.db.select().from(m.s.viewLogs).where(m.eq(m.s.viewLogs.roleId, roleId));
    const answers = new Map<string, unknown>();
    let cacheHits = 0;
    type Pass = "first" | "resume" | "uninterrupted" | "failure";
    const interrupted = Promise.withResolvers<void>();
    const resumeBlocked = Promise.withResolvers<void>();
    const releaseFirst = Promise.withResolvers<void>();
    const releaseResume = Promise.withResolvers<void>();
    const model = (pass: Pass): Ai => {
      let judges = 0;
      return {
        embed: async (texts) => texts.map(() => [1, 0]),
        async json<T>(req: JsonRequest<T>): Promise<T> {
          if (req.purpose === "match:judge") {
            judges++;
            if (pass === "resume" && answers.has(req.prompt)) {
              cacheHits++;
              return req.schema.parse(answers.get(req.prompt));
            }
            if (judges === 2) {
              if (pass === "failure") throw new Error("test judge stopped");
              if (pass === "first") {
                interrupted.resolve();
                await releaseFirst.promise;
                // This worker woke after takeover. Its different answer must never become visible.
                return req.schema.parse({ results: [{ requirementId: "r1", level: 0, evidence: [], note: "Old pass" }] });
              }
              if (pass === "resume") {
                resumeBlocked.resolve();
                await releaseResume.promise;
              }
            }
            const answer = { results: [{ requirementId: "r1", level: 2, evidence: ["E1"], note: "Built the export jobs." }] };
            if (pass === "first") answers.set(req.prompt, answer);
            return req.schema.parse(answer);
          }
          if (req.purpose === "match:explain") return req.schema.parse({
            headline: "Built export jobs that run every night",
            why: [{ text: "Built the export jobs that run every night.", evidence: ["E1"] }], gaps: [], about: [],
          });
          if (req.purpose === "match:support") return req.schema.parse({ lines: [1, 2].map((index) => ({ index, supported: true, problem: "" })) });
          if (req.purpose === "match:explain-fix") return req.schema.parse({ replacements: [] });
          throw new Error("Unexpected call: " + req.purpose);
        },
      };
    };
    let first: ReturnType<typeof m.run.waitForRun> | undefined;
    let resumed: ReturnType<typeof m.run.waitForRun> | undefined;
    try {
      const { runId } = await m.run.startMatch(roleId, { ai: model("first") });
      first = m.run.waitForRun(runId);
      expect(await Promise.race([interrupted.promise.then(() => "judging"), first.then((r) => r?.status)])).toBe("judging");
      const partial = await rows(runId);
      expect(partial).toHaveLength(1);
      const [card] = partial;
      expect(card.requirementResults).toEqual([{ requirementId: "r1", level: 2, evidenceIds: [card.studentId + "_ev"], note: "Built the export jobs." }]);
      const recording = await recordRun(runId);
      expect(recording?.status).toBe("running");
      expect(recording?.steps).toContainEqual(expect.objectContaining({
        kind: "level", alias: card.alias, level: 2, cited: [expect.objectContaining({ evidenceId: card.studentId + "_ev" })],
      }));
      expect(await m.startups.getShortlist(roleId)).toMatchObject({ shortlistRun: null, candidates: [] });
      expect(await views()).toHaveLength(0);

      await m.db.execute(sql`update run_leases set beat_at = now() - interval '1 minute' where run_id = ${runId}`);
      const takeover = await takeOverLease(runId);
      if (typeof takeover !== "object") throw new Error("Expected a lease takeover, got " + takeover);
      await m.run.resumeMatch(runId, takeover.worker, { ai: model("resume") });
      resumed = m.run.waitForRun(runId);
      expect(await Promise.race([resumeBlocked.promise.then(() => "judging"), resumed.then((r) => r?.status)])).toBe("judging");
      expect(cacheHits).toBe(1);
      releaseFirst.resolve();
      await first;
      expect(await rows(runId)).toEqual(partial);
      expect(await m.startups.getMatchRun(runId)).toMatchObject({ status: "running" });
      releaseResume.resolve();
      expect(await resumed).toMatchObject({ status: "done", judged: 2, shortlisted: 2 });
      const final = await rows(runId);
      expect(final.map((c) => c.studentId)).toEqual(ids);
      expect(final.find((c) => c.studentId === card.studentId)?.id).toBe(card.id);
      expect((await views()).map((v) => v.studentId).sort()).toEqual(ids);

      const announced: string[] = [];
      const reference = await m.run.runMatch(roleId, {
        ai: model("uninterrupted"),
        emit: async (id, type) => {
          if (type === "shortlist.ready") announced.push((await m.startups.getMatchRun(id)).status);
        },
      });
      expect(announced).toEqual(["done"]);
      // Independent searches generate their own ids and timestamps. Compare every other stored column.
      const contents = (cs: typeof final) => cs.map((c) => ({ ...c, id: null, matchRunId: null, createdAt: null }));
      expect(contents(final)).toEqual(contents(await rows(reference.id)));
      const shortlist = await m.startups.getShortlist(roleId);
      expect(shortlist.candidates).toHaveLength(2);
      const failed = await m.run.runMatch(roleId, { ai: model("failure") });
      expect(failed.status).toBe("failed");
      expect(await rows(failed.id)).toHaveLength(1);
      expect(await m.startups.getShortlist(roleId)).toMatchObject({ shortlistRun: { id: reference.id }, candidates: shortlist.candidates });
      expect(await views()).toHaveLength(4);
    } finally {
      releaseFirst.resolve();
      releaseResume.resolve();
      await Promise.allSettled([first, resumed]);
      load.mockRestore();
      vi.unstubAllEnvs();
    }
  });

  it("1, 2c, 2d: withdrawal, blocking and unpublishing stop what founders see, on real rows", async () => {
    const su = await seedStartup("wd", true);
    const stu = await seedStudent("wd");
    const cand = await seedCard(su.roleId, stu, P + "run_wd");
    await m.db.insert(m.s.intros).values({ id: P + "intro_wd", candidateId: cand, roleId: su.roleId, startupId: su.startupId, studentId: stu, status: "approved", respondedAt: new Date() } as never);
    let rows = await m.intros.getIntrosForStartup(su.startupId);
    expect(rows[0].revealed?.email).toBe("quinn.wd@example.edu");
    expect((await m.intros.getRevealedProfile(P + "intro_wd")).student.name).toBe("Quinn Zephyrine");
    await m.intros.withdrawFromStartup(stu, su.startupId);
    rows = await m.intros.getIntrosForStartup(su.startupId);
    expect(rows[0].status).toBe("closed");
    expect(rows[0].revealed).toBeNull();
    expect(JSON.stringify(rows)).not.toMatch(/Quinn|quinn\.wd|quinnz|github\.com|ETL/i);
    await expect(m.intros.getRevealedProfile(P + "intro_wd")).rejects.toThrow(/no longer available|not approved/);

    // Block list without a withdrawal record: an approved intro stops revealing.
    const su2 = await seedStartup("blk", true);
    const stu2 = await seedStudent("blk");
    const cand2 = await seedCard(su2.roleId, stu2, P + "run_blk");
    await m.db.insert(m.s.intros).values({ id: P + "intro_blk", candidateId: cand2, roleId: su2.roleId, startupId: su2.startupId, studentId: stu2, status: "approved", respondedAt: new Date() } as never);
    await m.db
      .update(m.p.students)
      .set({ preferences: { openTo: ["internship", "full_time"], roleKinds: [], stages: [], domains: [], blockedCompanies: ["blk.example"], note: "" } })
      .where(m.eq(m.p.students.id, stu2));
    const blocked = await m.intros.getIntrosForStartup(su2.startupId);
    expect(blocked[0].revealed).toBeNull();
    await expect(m.intros.getRevealedProfile(P + "intro_blk")).rejects.toThrow(/no longer available/);
    expect((await m.startups.getShortlist(su2.roleId)).candidates).toEqual([]);

    // A pending intro stops serving its reasons after the student unpublishes; the card cannot be requested again.
    const su3 = await seedStartup("pub", true);
    const stu3 = await seedStudent("pub");
    const cand3 = await seedCard(su3.roleId, stu3, P + "run_pub");
    expect((await m.startups.getShortlist(su3.roleId)).candidates).toHaveLength(1);
    await m.intros.requestIntro(cand3);
    await m.db.update(m.p.students).set({ published: false }).where(m.eq(m.p.students.id, stu3));
    const pending = await m.intros.getIntrosForStartup(su3.startupId);
    expect(pending[0].status).toBe("requested");
    expect(pending[0].candidate.why).toEqual([]);
    expect(pending[0].unavailable).toBeTruthy();
    expect((await m.startups.getShortlist(su3.roleId)).candidates).toEqual([]);
    // Unpublishing is not permanent: once the student publishes again, the card is back.
    await m.db.update(m.p.students).set({ published: true }).where(m.eq(m.p.students.id, stu3));
    expect((await m.startups.getShortlist(su3.roleId)).candidates).toHaveLength(1);
  });

  it("keeps priorities and dealbreakers on the student's side, and shows them against what the company says", async () => {
    const su = await seedStartup("style", true);
    const stu = await seedStudent("style");
    const { updatePreferences } = await import("../../src/profile/service");
    const base = { openTo: ["internship" as const, "full_time" as const], roleKinds: [], stages: [], domains: [], blockedCompanies: [], note: "" };
    await updatePreferences(stu, { ...base, priorities: ["remote", "own_projects"], dealbreakers: ["in_person", "remote"], blockedDomains: ["gambling"] });
    const card = await seedCard(su.roleId, stu, P + "run_style");
    await m.startups.updateWorkStyle(su.startupId, { practices: [{ id: "in_person", status: "now", example: "" }], notFor: "" }).then(
      () => { throw new Error("a sample was edited"); },
      (e: Error) => expect(e.message).toContain("Sample startups"),
    );
    await m.db.update(m.s.startups).set({ isSample: false }).where(m.eq(m.s.startups.id, su.startupId));
    expect((await m.startups.updateWorkStyle(su.startupId, { practices: [{ id: "in_person", status: "now", example: "" }, { id: "own_projects", status: "now", example: "" }], notFor: "" })).workStyle?.practices).toHaveLength(2);

    const shortlist = await m.startups.getShortlist(su.roleId);
    expect(shortlist.candidates).toHaveLength(1);
    await m.intros.requestIntro(card);
    const founderSide = JSON.stringify([shortlist, await m.startups.getIntrosForStartup(su.startupId)]);
    for (const word of ["dealbreaker", "priorities", "blockedDomains", "gambling", "in_person", "ruled out"]) expect(founderSide).not.toContain(word);

    const [intro] = await m.intros.getIntrosForStudent(stu);
    expect(intro.company.mismatches).toEqual(["Work environment: they say In person, which you ruled out."]);
    expect(intro.company.interest).toEqual(["Projects: One person owns each project, which you want."]);

    await m.intros.respondToIntro(intro.id, true);
    const after = JSON.stringify([await m.startups.getIntrosForStartup(su.startupId), await m.startups.getRevealedProfile(intro.id)]);
    for (const word of ["dealbreakers", "blockedDomains", "gambling", "in_person"]) expect(after).not.toContain(word);
  });
  it("2a: a card drops out and cannot be requested once the student's stages exclude the startup", async () => {
    const su = await seedStartup("stg", true);
    const stu = await seedStudent("stg");
    const cand = await seedCard(su.roleId, stu, P + "run_stg");
    await m.db
      .update(m.p.students)
      .set({ preferences: { openTo: ["internship", "full_time"], roleKinds: [], stages: ["growth"], domains: [], blockedCompanies: [], note: "" } })
      .where(m.eq(m.p.students.id, stu));
    expect((await m.startups.getShortlist(su.roleId)).candidates).toEqual([]);
    await expect(m.intros.requestIntro(cand)).rejects.toThrow(/Only shortlisted|no longer available/);
  });

  it("request intro: a founder note that names one of the student's work labels still creates the intro and lists it", async () => {
    const su = await seedStartup("note", true);
    const stu = await seedStudent("note");
    const cand = await seedCard(su.roleId, stu, P + "run_note");
    const note = "Your Ledger work is close to what we are building. Would love 20 minutes.";
    const fi = await m.intros.requestIntro(cand, note);
    expect(fi?.id).toBeTruthy();
    expect(fi.founderNote).toBe(note);
    const list = await m.intros.getIntrosForStartup(su.startupId);
    expect(list.map((x) => x.id)).toContain(fi.id);
    expect(list.find((x) => x.id === fi.id)!.founderNote).toBe(note);
    const again = await m.intros.requestIntro(cand, note);
    expect(again.id).toBe(fi.id);
  });

  it("7b: a replaced search that wakes up writes nothing, and a failed search keeps a readable reason", async () => {
    const stub = { embed: async (t: string[]) => t.map(() => [1, 0, 0]), json: async () => { throw new Error("stub"); } };
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const slow = { ai: stub as never, emit: async () => {}, flush: async () => {}, trackCost: async <T,>(fn: () => Promise<T>) => { await gate; return { result: await fn(), costUsd: 0 }; } };
    const su = await seedStartup("wake", true);
    const stu = await seedStudent("wake");
    void stu;
    const { runId } = await m.run.startMatch(su.roleId, slow as never);
    await m.db.update(m.s.matchRuns).set({ status: "failed", note: m.run.ABANDONED_NOTE, finishedAt: new Date() }).where(m.eq(m.s.matchRuns.id, runId));
    release();
    const after = await m.run.waitForRun(runId);
    expect(after?.status).toBe("failed");
    expect(after?.note).toBe(m.run.ABANDONED_NOTE);
    expect(await m.db.select().from(m.s.candidates).where(m.eq(m.s.candidates.matchRunId, runId))).toEqual([]);

    const quota = { ai: stub as never, emit: async () => {}, flush: async () => {}, trackCost: async () => { throw new Error("gemini: out of quota for today"); } };
    const su2 = await seedStartup("quota", true);
    const r2 = await m.run.startMatch(su2.roleId, quota as never);
    const failed = await m.run.waitForRun(r2.runId);
    expect(failed?.status).toBe("failed");
    expect(failed?.note).toBe("Matching paused: Patron’s AI quota for today is used up. It resets at midnight Pacific time (3 AM Eastern).");
  });

  it("undoOutcome steps back one stage at a time, reopens only a hire it closed, and never goes below a check-in", async () => {
    const { intros: I, db, s: S, eq } = m;
    const stageOf = async (id: string) => (await db.select().from(S.intros).where(eq(S.intros.id, id)))[0];
    const outs = async (id: string) => (await db.select().from(S.outcomes).where(eq(S.outcomes.introId, id))).map((o) => o.stage).sort();
    const tick = () => new Promise((r) => setTimeout(r, 5)); // distinct outcome timestamps
    const make = async (tag: string) => {
      const su = await seedStartup("undo" + tag, true);
      const stu = await seedStudent("undo" + tag);
      const cand = await seedCard(su.roleId, stu, P + "run_undo" + tag);
      const fi = await I.requestIntro(cand);
      await I.respondToIntro(fi.id, true);
      return fi.id;
    };

    // Undo offer goes back to interviewed; a second undo steps back again; nothing left is a no-op.
    const a = await make("a");
    await I.recordOutcome(a, "interviewed");
    await tick();
    await I.recordOutcome(a, "offer");
    await I.undoOutcome(a);
    expect((await stageOf(a)).stage).toBe("interviewed");
    expect(await outs(a)).toEqual(["interviewed"]);
    await I.undoOutcome(a);
    expect((await stageOf(a)).stage).toBe("none");
    await I.undoOutcome(a);
    expect((await stageOf(a)).stage).toBe("none");

    // Undo hired reopens the intro the hire closed.
    const b = await make("b");
    await I.recordOutcome(b, "offer");
    await tick();
    await I.recordOutcome(b, "hired");
    expect((await stageOf(b)).status).toBe("closed");
    await I.undoOutcome(b);
    const rb = await stageOf(b);
    expect([rb.stage, rb.status, rb.closedReason, rb.closedAt]).toEqual(["offer", "approved", null, null]);

    // Never below what a check-in established, and an intro closed for another reason stays closed.
    const c = await make("c");
    await I.submitCheckIn(c, "student", true, "Good call.");
    await tick();
    await I.recordOutcome(c, "interviewed");
    await tick();
    await I.submitCheckIn(c, "startup", false, "Not the right time.");
    expect((await stageOf(c)).status).toBe("closed");
    await I.undoOutcome(c);
    const rc = await stageOf(c);
    expect([rc.stage, rc.status]).toEqual(["conversation", "closed"]);
    await I.undoOutcome(c);
    expect((await stageOf(c)).stage).toBe("conversation");
    expect(await outs(c)).toEqual(["conversation"]);

    // Declined or withdrawn: refused, nothing changes.
    const d = await make("d");
    await I.recordOutcome(d, "offer");
    await db.update(S.intros).set({ status: "withdrawn" }).where(eq(S.intros.id, d));
    await expect(I.undoOutcome(d)).rejects.toThrow(/approves/);
    expect([(await stageOf(d)).stage, await outs(d)]).toEqual(["offer", ["offer"]]);
    const e = await make("e");
    await db.update(S.intros).set({ status: "declined" }).where(eq(S.intros.id, e));
    await expect(I.undoOutcome(e)).rejects.toThrow(/approves/);
    expect((await stageOf(e)).stage).toBe("none");
  });

  it("undo keeps a hire's intro closed when the student is at the cap, withdrew, or said no since; reopens otherwise", async () => {
    const { intros: I, db, s: S, eq } = m;
    const row = async (id: string) => (await db.select().from(S.intros).where(eq(S.intros.id, id)))[0];
    const outs = async (id: string) => (await db.select().from(S.outcomes).where(eq(S.outcomes.introId, id))).map((o) => o.stage).sort();
    const stu = await seedStudent("capu");
    const ids: string[] = [];
    for (let k = 0; k < 6; k++) {
      const su = await seedStartup(`capu${k}`, true);
      const cand = await seedCard(su.roleId, stu, P + `run_capu${k}`);
      ids.push((await I.requestIntro(cand)).id);
    }
    for (const id of ids.slice(0, 5)) await I.respondToIntro(id, true);
    await expect(I.respondToIntro(ids[5], true)).rejects.toThrow();
    // Hire on the first frees a slot; the sixth takes it; undoing the hire must not make six.
    await I.recordOutcome(ids[0], "offer");
    await I.recordOutcome(ids[0], "hired");
    await I.respondToIntro(ids[5], true);
    await I.undoOutcome(ids[0], "hired");
    const r0 = await row(ids[0]);
    expect([r0.status, r0.stage, r0.closedReason]).toEqual(["closed", "offer", I.HIRE_UNDONE_AT_CAP]);
    expect(await outs(ids[0])).toEqual(["offer"]);
    const view = (await I.getIntrosForStartup(P + "capu0")).find((x) => x.id === ids[0])!;
    expect(view.closedNote).toBe(I.HIRE_UNDONE_AT_CAP_LINE);

    // Withdrew after the hire: the outcome is corrected, the intro stays closed.
    await I.recordOutcome(ids[1], "hired");
    await I.withdrawFromStartup(stu, P + "capu1");
    await I.undoOutcome(ids[1]);
    const r1 = await row(ids[1]);
    expect([r1.status, r1.stage, r1.closedReason]).toEqual(["closed", "none", "student withdrew"]);

    // A "no" check-in after the hire: stays closed with that reason.
    await I.recordOutcome(ids[2], "hired");
    await I.submitCheckIn(ids[2], "startup", false, "Did not work out.");
    await I.undoOutcome(ids[2]);
    const r2 = await row(ids[2]);
    expect([r2.status, r2.stage, r2.closedReason]).toEqual(["closed", "conversation", "startup said not worth continuing"]);

    // Two tabs marking hired at once: one outcome, closed once; one undo reopens with a stage below hired.
    await Promise.all([I.recordOutcome(ids[3], "hired"), I.recordOutcome(ids[3], "hired")]);
    expect(await outs(ids[3])).toEqual(["hired"]);
    await I.recordOutcome(ids[3], "hired");
    expect(await outs(ids[3])).toEqual(["hired"]);
    await I.undoOutcome(ids[3]);
    const r3 = await row(ids[3]);
    expect([r3.status, r3.stage, r3.closedReason]).toEqual(["approved", "none", null]);
  });

  it("undo with the stage the founder saw does nothing once that stage is no longer the latest", async () => {
    const { intros: I, db, s: S, eq } = m;
    const su = await seedStartup("undostage", true);
    const stu = await seedStudent("undostage");
    const cand = await seedCard(su.roleId, stu, P + "run_undostage");
    const id = (await I.requestIntro(cand)).id;
    await I.respondToIntro(id, true);
    await I.recordOutcome(id, "interviewed");
    await new Promise((r) => setTimeout(r, 5));
    await I.recordOutcome(id, "offer");
    const stage = async () => (await db.select().from(S.intros).where(eq(S.intros.id, id)))[0].stage;
    await I.undoOutcome(id, "interviewed");
    expect(await stage()).toBe("offer");
    await I.undoOutcome(id, "offer");
    expect(await stage()).toBe("interviewed");
    await I.undoOutcome(id, "offer"); // the second tab, still showing "offer"
    expect(await stage()).toBe("interviewed");
  });

  it("a stale Undo cannot remove a stage recorded again, and undo picks the current stage's row, not the newest by time", async () => {
    const { intros: I, db, s: S, eq } = m;
    const su = await seedStartup("undoid", true);
    const stu = await seedStudent("undoid");
    const cand = await seedCard(su.roleId, stu, P + "run_undoid");
    const id = (await I.requestIntro(cand)).id;
    await I.respondToIntro(id, true);
    await I.recordOutcome(id, "hired");
    const view = async () => (await I.getIntrosForStartup(su.startupId)).find((x) => x.id === id)!;
    const tabTwo = (await view()).stageOutcomeId;
    expect(tabTwo).toBeTruthy();
    // Tab one undoes the hire and records it again.
    await I.undoOutcome(id, "hired", tabTwo);
    await I.recordOutcome(id, "hired");
    const fresh = (await view()).stageOutcomeId;
    expect(fresh).not.toBe(tabTwo);
    // Tab two's Undo still shows "hired" but names the old row: nothing happens.
    await I.undoOutcome(id, "hired", tabTwo);
    const row = async () => (await db.select().from(S.intros).where(eq(S.intros.id, id)))[0];
    expect((await row()).stage).toBe("hired");
    await I.undoOutcome(id, "hired", fresh);
    expect((await row()).stage).toBe("none");
    expect((await view()).stageOutcomeId).toBeNull();

    // An offer row stamped later than the hire (a transaction's now() is its start) does not hide the hire from undo.
    await I.recordOutcome(id, "offer");
    await I.recordOutcome(id, "hired");
    const outs = await db.select().from(S.outcomes).where(eq(S.outcomes.introId, id));
    const hired = outs.find((o) => o.stage === "hired")!;
    await db.update(S.outcomes).set({ at: new Date(Date.now() + 60_000) }).where(eq(S.outcomes.id, outs.find((o) => o.stage === "offer")!.id));
    await I.undoOutcome(id, "hired", hired.id);
    expect((await row()).stage).toBe("offer");
    expect((await db.select().from(S.outcomes).where(eq(S.outcomes.introId, id))).map((o) => o.stage)).toEqual(["offer"]);
    // One row per stage, enforced by the database.
    await expect(db.insert(S.outcomes).values({ id: P + "out_dup", introId: id, stage: "offer" })).rejects.toThrow();
  });

  it("a check-in is final: a second submission keeps the first answer and returns it", async () => {
    const { intros: I, db, s: S, eq } = m;
    const { and } = await import("drizzle-orm");
    const su = await seedStartup("chkonce", true);
    const stu = await seedStudent("chkonce");
    const cand = await seedCard(su.roleId, stu, P + "run_chkonce");
    const id = (await I.requestIntro(cand)).id;
    await I.respondToIntro(id, true);
    const first = await I.submitCheckIn(id, "startup", false, "Not the right time.");
    expect(first.worthContinuing).toBe(false);
    const second = await I.submitCheckIn(id, "startup", true, "Actually yes.");
    expect(second).toEqual(first);
    const rows = await db.select().from(S.checkIns).where(and(eq(S.checkIns.introId, id), eq(S.checkIns.side, "startup")));
    expect(rows.map((r) => [r.worthContinuing, r.note])).toEqual([[false, "Not the right time."]]);
    const [i] = await db.select().from(S.intros).where(eq(S.intros.id, id));
    expect(i.status).toBe("closed");
  });

  it("a request on one role and a decline on another for the same student settle in one order", async () => {
    const { intros: I, db, s: S, eq } = m;
    const su = await seedStartup("race", true);
    const role2 = su.roleId + "_2";
    await db.insert(S.roles).values({ id: role2, startupId: su.startupId, title: "Data Analyst", type: "internship", location: "NYC", rawText: "x", spec: spec as never, status: "open" });
    const stu = await seedStudent("race");
    const c1 = await seedCard(su.roleId, stu, P + "run_race1");
    const c2 = await seedCard(role2, stu, P + "run_race2");
    const fi = await I.requestIntro(c1);
    const [decline, request] = await Promise.allSettled([I.respondToIntro(fi.id, false), I.requestIntro(c2)]);
    expect(decline.status).toBe("fulfilled");
    const second = await db.select().from(S.intros).where(eq(S.intros.candidateId, c2));
    // Either the request went first (it stands, as a pending request does) or the decline did (the request is refused).
    if (request.status === "fulfilled") expect(second.length).toBe(1);
    else {
      expect(String(request.reason)).toMatch(/no longer available/);
      expect(second.length).toBe(0);
    }
  });

  it("a card on another role cannot be requested or shown after the student declined this startup", async () => {
    const { intros: I, db, s: S, eq } = m;
    const su = await seedStartup("decl", true);
    const role2 = su.roleId + "_2";
    await db.insert(S.roles).values({ id: role2, startupId: su.startupId, title: "Data Analyst", type: "internship", location: "NYC", rawText: "x", spec: spec as never, status: "open" });
    const stu = await seedStudent("decl");
    const c1 = await seedCard(su.roleId, stu, P + "run_decl1");
    const c2 = await seedCard(role2, stu, P + "run_decl2");
    const fi = await I.requestIntro(c1);
    await I.respondToIntro(fi.id, false);
    await expect(I.requestIntro(c2)).rejects.toThrow(/no longer available/);
    const [startupRow] = await db.select().from(S.startups).where(eq(S.startups.id, su.startupId));
    const [card2] = await db.select().from(S.candidates).where(eq(S.candidates.id, c2));
    expect(await I.recheckConsent([card2], I.toStartup(startupRow))).toEqual([]);
    // The declined intro's own card is untouched.
    const [card1] = await db.select().from(S.candidates).where(eq(S.candidates.id, c1));
    expect((await I.recheckConsent([card1], I.toStartup(startupRow))).length).toBe(1);
  });

  // The role-closing tests seed published students, so they run after the searches that expect an empty pool.
  it("restores the exact status across duplicate close and reopen calls, including drafts", async () => {
    const { startupId, roleId } = await seedStartup("restore", true);
    await m.db.update(m.s.startups).set({ isSample: false }).where(m.eq(m.s.startups.id, startupId));
    for (const status of ["draft", "open", "matched"] as const) {
      await m.db.update(m.s.roles).set({ status }).where(m.eq(m.s.roles.id, roleId));
      const closed = await Promise.all([m.startups.closeRole(roleId), m.startups.closeRole(roleId)]);
      expect(closed.map((r) => r.status)).toEqual(["closed", "closed"]);
      await expect(m.startups.updateRole(roleId, { title: "Stale edit" })).rejects.toThrow("Reopen this role before editing it.");
      await expect(m.startups.openRole(roleId)).rejects.toThrow(/Reopen/);
      await expect(m.startups.relaxRequirement(roleId, "r1", spec.requirements[0].text)).rejects.toThrow(/Reopen/);
      const reopened = await Promise.all([m.startups.reopenRole(roleId), m.startups.reopenRole(roleId)]);
      expect(reopened.map((r) => r.status)).toEqual([status, status]);
      expect(reopened[0].title).toBe("Data Engineer");
    }
    // A pre-feature closed role can still reopen.
    await m.db.update(m.s.roles).set({ status: "closed", statusBeforeClose: null }).where(m.eq(m.s.roles.id, roleId));
    expect((await m.startups.reopenRole(roleId)).status).toBe("open");
    await m.db.insert(m.s.matchRuns).values({ id: P + "restore_done", roleId, status: "done" });
    await m.db.update(m.s.roles).set({ status: "closed" }).where(m.eq(m.s.roles.id, roleId));
    expect((await m.startups.reopenRole(roleId)).status).toBe("matched");
  });

  it("keeps the shortlist and approved intros, withdraws only this role's unanswered requests, and never reveals their students", async () => {
    const { db, s, eq, intros, startups, run } = m;
    const { startupId, roleId } = await seedStartup("close", true);
    await db.update(s.startups).set({ isSample: false }).where(eq(s.startups.id, startupId));
    await db.update(s.roles).set({ status: "matched" }).where(eq(s.roles.id, roleId));
    const waiting = await seedStudent("closewaiting");
    const met = await seedStudent("closemet");
    const metCard = await seedCard(roleId, met, P + "close_old_run");
    const lastRun = P + "close_done";
    const waitingCard = await seedCard(roleId, waiting, lastRun);
    const pending = await intros.requestIntro(waitingCard);
    const approved = await intros.requestIntro(metCard);
    await intros.respondToIntro(approved.id, true);
    const other = await seedStartup("unrelated", true);
    const otherRequest = await intros.requestIntro(await seedCard(other.roleId, waiting, P + "unrelated_run"));
    const unfinished = P + "close_running";
    await db.insert(s.matchRuns).values({ id: unfinished, roleId, status: "running" });

    await startups.closeRole(roleId);
    expect(await startups.getShortlist(roleId)).toMatchObject({
      run: { id: unfinished, status: "failed", note: "This search stopped when the role closed." },
      shortlistRun: { id: lastRun, status: "done" }, candidates: [{ id: waitingCard, revealed: null }],
    });
    await expect(run.startMatch(roleId)).rejects.toThrow("Reopen this role before searching for people.");
    await expect(intros.requestIntro(waitingCard)).rejects.toThrow("Reopen this role before requesting an intro.");
    await expect(intros.respondToIntro(pending.id, true)).rejects.toThrow("The startup closed this role before you answered.");
    const founders = await startups.getIntrosForStartup(startupId);
    expect(founders.find((row) => row.id === pending.id)).toMatchObject({ status: "withdrawn", revealed: null, canViewProfile: false, closedNote: "You closed the role before they answered." });
    expect(founders.find((row) => row.id === approved.id)).toMatchObject({ status: "approved", revealed: { email: "quinn.closemet@example.edu" } });
    await expect(startups.getRevealedProfile(pending.id)).rejects.toThrow();
    const inbox = await startups.getIntrosForStudent(waiting);
    const ended = inbox.find((row) => row.id === pending.id)!;
    const { studentEndingLine } = await import("../../src/intros/lines");
    expect(ended).toMatchObject({ status: "closed", canApprove: false, respondedAt: null });
    expect(studentEndingLine(ended.startup.name, ended.ending!)).toBe("Ledgerline close closed the role before you answered");
    expect(inbox.find((row) => row.id === otherRequest.id)?.status).toBe("requested");

    expect((await startups.reopenRole(roleId)).status).toBe("matched");
    const [saved] = await db.select().from(s.intros).where(eq(s.intros.id, pending.id));
    expect(saved).toMatchObject({ status: "withdrawn", respondedAt: null, closedReason: "role closed" });
    const fresh = await seedStudent("closereopened");
    const freshCard = await seedCard(roleId, fresh, P + "close_reopened");
    expect((await intros.requestIntro(freshCard)).status).toBe("requested");
  });

  it("only replaces an unanswered cancellation on a fresh request and rejects stale answers", async () => {
    const { db, s, p, eq, intros, startups } = m;
    const { startupId, roleId } = await seedStartup("renew", true);
    await db.update(s.startups).set({ isSample: false }).where(eq(s.startups.id, startupId));
    const student = await seedStudent("renew");
    const card = await seedCard(roleId, student, P + "renew_card");
    const first = await intros.requestIntro(card, "Original note");
    await startups.closeRole(roleId);
    await startups.reopenRole(roleId);
    const { loadPool } = await import("../../src/match/store");
    expect((await loadPool(roleId)).find((x) => x.id === student)?.introducedForRole).toBe(false);
    expect((await startups.getShortlist(roleId)).candidates[0]).toMatchObject({ intro: null, revealed: null });
    expect((await intros.getIntrosForStudent(student))[0]).toMatchObject({ id: first.id, status: "closed" });
    await db.update(p.students).set({ published: false }).where(eq(p.students.id, student));
    await expect(intros.requestIntro(card)).rejects.toThrow(/no longer available/);
    await db.update(p.students).set({ published: true }).where(eq(p.students.id, student));
    const latest = await seedCard(roleId, student, P + "renew_new_card");
    await expect(intros.requestIntro(card)).rejects.toThrow(/no longer available/);
    const [a, b] = await Promise.all([intros.requestIntro(latest), intros.requestIntro(latest)]);
    expect(a.id).not.toBe(first.id);
    expect(b.id).toBe(a.id);
    expect(a).toMatchObject({ status: "requested", revealed: null, founderNote: null });
    await expect(intros.respondToIntro(first.id, true)).rejects.toThrow();
    expect(await db.select().from(s.intros).where(eq(s.intros.roleId, roleId))).toMatchObject([
      { id: a.id, status: "requested", candidateId: latest, respondedAt: null, closedAt: null, closedReason: null },
    ]);
    await intros.respondToIntro(a.id, false);
    await startups.closeRole(roleId);
    await startups.reopenRole(roleId);
    expect(await intros.requestIntro(latest)).toMatchObject({ id: a.id, status: "declined", revealed: null });
    expect((await loadPool(roleId)).find((x) => x.id === student)?.introducedForRole).toBe(true);
  });

  it("respects a decline on another role after an unanswered request was cancelled", async () => {
    const { db, s, eq, intros, startups } = m;
    const { startupId, roleId } = await seedStartup("declinerenew", true);
    await db.update(s.startups).set({ isSample: false }).where(eq(s.startups.id, startupId));
    const student = await seedStudent("declinerenew");
    const card = await seedCard(roleId, student, P + "declinerenew_first");
    await intros.requestIntro(card);
    await startups.closeRole(roleId);
    const other = roleId + "_2";
    await db.insert(s.roles).values({ id: other, startupId, title: "Analyst", type: "internship", location: "NYC", rawText: "x", spec: spec as never, status: "open" });
    const declined = await intros.requestIntro(await seedCard(other, student, P + "declinerenew_other"));
    await intros.respondToIntro(declined.id, false);
    await startups.reopenRole(roleId);
    expect((await startups.getShortlist(roleId)).candidates).toEqual([]);
    await expect(intros.requestIntro(card)).rejects.toThrow(/no longer available/);
  });

  it("serializes a close with a request and an answer from stale tabs", async () => {
    const { db, s, eq, intros, startups } = m;
    const { startupId, roleId } = await seedStartup("closingrace", true);
    await db.update(s.startups).set({ isSample: false }).where(eq(s.startups.id, startupId));
    const requested = await intros.requestIntro(await seedCard(roleId, await seedStudent("raceanswer"), P + "run_raceanswer"));
    const card = await seedCard(roleId, await seedStudent("racerequest"), P + "run_racerequest");
    const [close, ask, answer] = await Promise.allSettled([
      startups.closeRole(roleId), intros.requestIntro(card), intros.respondToIntro(requested.id, true),
    ]);
    expect(close.status).toBe("fulfilled");
    const rows = await db.select().from(s.intros).where(eq(s.intros.roleId, roleId));
    expect(rows.find((row) => row.id === requested.id)?.status).toBe(answer.status === "fulfilled" ? "approved" : "withdrawn");
    expect(rows.filter((row) => row.candidateId === card).map((row) => row.status)).toEqual(ask.status === "fulfilled" ? ["withdrawn"] : []);
    if (ask.status === "rejected") expect(ask.reason.message).toBe("Reopen this role before requesting an intro.");
    if (answer.status === "rejected") expect(answer.reason.message).toBe("The startup closed this role before you answered.");
  });

  it("discards a late search result even after the role reopens", async () => {
    const { db, s, eq, startups, run } = m;
    const { startupId, roleId } = await seedStartup("latematch", true);
    await db.update(s.startups).set({ isSample: false }).where(eq(s.startups.id, startupId));
    const scanning = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const pool = vi.spyOn(await import("../../src/match/store"), "loadPool").mockImplementation(async () => {
      scanning.resolve();
      await release.promise;
      return [];
    });
    const ai = { embed: async () => [], json: async () => { throw new Error("Unexpected model call"); } };
    const worker = run.runMatch(roleId, { ai, emit: async () => {}, flush: async () => {} });
    try {
      await Promise.race([scanning.promise, worker.then(() => { throw new Error("Search finished early"); })]);
      await startups.closeRole(roleId);
      expect((await startups.reopenRole(roleId)).status).toBe("open");
      release.resolve();
      expect(await worker).toMatchObject({ status: "failed", note: "This search stopped when the role closed." });
      expect((await startups.getStartup(startupId)).roles[0].status).toBe("open");
      expect((await startups.getShortlist(roleId)).shortlistRun).toBeNull();
    } finally {
      release.resolve();
      pool.mockRestore();
    }
  });

  it("a preference block revokes pending and approved intros without barring new roles after unblock", async () => {
    const { updatePreferences } = await import("../../src/profile/service");
    const company = await seedStartup("pref", true);
    const student = await seedStudent("pref");
    const prefs = (await m.db.select().from(m.p.students).where(m.eq(m.p.students.id, student)))[0].preferences;
    const ask = async (roleId: string) => {
      if (roleId !== company.roleId) await m.db.insert(m.s.roles).values({ id: roleId, startupId: company.startupId, title: "Engineer", type: "internship", location: "NYC", rawText: "x", spec: spec as never, status: "open" });
      return m.intros.requestIntro(await seedCard(roleId, student, roleId + "_run"), "Private conversation");
    };
    const pending = await ask(company.roleId);
    const approved = await ask(P + "pref2");
    await m.intros.respondToIntro(approved.id, true);
    const past = await ask(P + "prefPast");
    await m.intros.respondToIntro(past.id, true);
    await m.intros.submitCheckIn(past.id, "startup", false, "Private conversation");
    const priorClosure = async () => (await m.db.select().from(m.s.intros).where(m.eq(m.s.intros.id, past.id)))[0];
    const before = await priorClosure();
    await updatePreferences(student, { ...prefs, blockedCompanies: ["pref.example"] });
    await expect(m.intros.respondToIntro(pending.id, true)).rejects.toThrow("blocked");
    const rows = await m.intros.getIntrosForStudent(student);
    expect(rows.map((i) => i.status).sort()).toEqual(["closed", "closed", "withdrawn"]);
    expect(rows.every((i) => !i.canApprove && !i.activeIntros)).toBe(true);
    await updatePreferences(student, prefs);
    await expect(m.intros.respondToIntro(pending.id, true)).rejects.toThrow("withdrawn");
    const founder = await m.intros.getIntrosForStartup(company.startupId);
    expect(await priorClosure()).toEqual(before);
    expect(founder).toHaveLength(3);
    expect(founder.every((i) => !i.revealed && !!i.unavailable && !i.candidate.why.length)).toBe(true);
    expect(JSON.stringify(founder)).not.toMatch(/Quinn|quinnz|github\.com|ETL|Private conversation|blocked/i);
    expect((await ask(P + "pref3")).status).toBe("requested");
  });
});
