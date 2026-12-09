/**
 * Leases on the TEST database (TEST_DATABASE_URL), never the dev one. Skipped when no test database is reachable.
 *
 * Takeovers on the database clock, races between callers, the pass limit, renewals after a takeover, and the fence
 * on what an old pass may still write: events, a profile run's ending and a search's ending. No model calls.
 */
import "../../src/core/env";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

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

// In every id this file makes, so cleanup finds them. Ids fit the match event schema (letters, one underscore).
const P = "tlz";
let n = 0;
const fresh = (kind: string) => `${kind}_${P}${Date.now().toString(36)}${(n++).toString(36)}`;

describe.skipIf(!ok)("leases (test database)", () => {
  let m: {
    db: typeof import("../../src/db/client")["db"];
    lease: typeof import("../../src/server/run-lease");
    events: typeof import("../../src/server/events");
    build: typeof import("../../src/profile/build");
    run: typeof import("../../src/match/run");
    core: typeof import("../../src/db/schema/core");
    leases: typeof import("../../src/db/schema/leases");
    profile: typeof import("../../src/db/schema/profile");
    matching: typeof import("../../src/db/schema/matching");
    orm: typeof import("drizzle-orm");
  };

  async function cleanup() {
    const { db, orm, core, leases, profile, matching } = m;
    await db.delete(leases.runLeases).where(orm.like(leases.runLeases.runId, `%_${P}%`));
    await db.delete(core.runEvents).where(orm.like(core.runEvents.runId, `%_${P}%`));
    await db.delete(profile.profileRuns).where(orm.like(profile.profileRuns.id, `%_${P}%`));
    await db.delete(matching.matchRuns).where(orm.like(matching.matchRuns.roleId, `%_${P}%`));
    await db.delete(matching.roles).where(orm.like(matching.roles.id, `%_${P}%`));
    await db.delete(matching.startups).where(orm.like(matching.startups.id, `%_${P}%`));
  }

  beforeAll(async () => {
    const client = await import("../../src/db/client");
    await client.ready();
    m = {
      db: client.db,
      lease: await import("../../src/server/run-lease"),
      events: await import("../../src/server/events"),
      build: await import("../../src/profile/build"),
      run: await import("../../src/match/run"),
      core: await import("../../src/db/schema/core"),
      leases: await import("../../src/db/schema/leases"),
      profile: await import("../../src/db/schema/profile"),
      matching: await import("../../src/db/schema/matching"),
      orm: await import("drizzle-orm"),
    };
    await cleanup();
  }, 120_000);

  afterAll(async () => {
    if (m) await cleanup();
  });

  beforeEach(() => {
    // Fencing and takeovers log a line each; the tests check the outcome instead.
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  /** Moves the last beat back past DEAD_MS, as if the job had gone quiet. */
  async function goQuiet(runId: string, ms = m.lease.DEAD_MS + 5000) {
    await m.db.execute(m.orm.sql`update run_leases set beat_at = now() - ${`${ms} milliseconds`}::interval where run_id = ${runId}`);
  }
  async function row(runId: string) {
    const [r] = await m.db.select().from(m.leases.runLeases).where(m.orm.eq(m.leases.runLeases.runId, runId));
    return r ?? null;
  }
  async function eventTypes(runId: string) {
    return (await m.events.eventsSince(runId, 0)).map((e) => e.type);
  }

  it("a lease that is still beating can't be taken over", async () => {
    const runId = fresh("run");
    const worker = await m.lease.openLease(runId);
    expect(worker).toMatch(/^wrk_/);
    expect(await m.lease.takeOverLease(runId)).toBe("alive");
    expect((await row(runId))?.worker).toBe(worker);
  });

  it("a run with no lease row is never picked up, and asking doesn't make one", async () => {
    const runId = fresh("run");
    expect(await m.lease.takeOverLease(runId)).toBe("none");
    expect(await row(runId)).toBeNull();
  });

  it("of several callers racing for a quiet lease exactly one wins each time, until the passes run out", async () => {
    const runId = fresh("run");
    await m.lease.openLease(runId);
    for (let pass = 2; pass <= m.lease.MAX_ATTEMPTS; pass++) {
      await goQuiet(runId);
      const results = await Promise.all(Array.from({ length: 5 }, () => m.lease.takeOverLease(runId)));
      const won = results.filter((r): r is { worker: string; attempt: number } => typeof r === "object");
      expect(won).toHaveLength(1);
      expect(won[0].attempt).toBe(pass);
      expect(results.filter((r) => r === "alive")).toHaveLength(4);
      const now = await row(runId);
      expect(now).toMatchObject({ worker: won[0].worker, attempts: pass });
    }
    // Every pass used: a quiet lease is now spent, and nobody takes it.
    await goQuiet(runId);
    expect(await Promise.all([m.lease.takeOverLease(runId), m.lease.takeOverLease(runId)])).toEqual(["spent", "spent"]);
    expect((await row(runId))?.attempts).toBe(m.lease.MAX_ATTEMPTS);
  });

  it("just inside DEAD_MS a lease is still alive by the database clock", async () => {
    const runId = fresh("run");
    await m.lease.openLease(runId);
    await goQuiet(runId, m.lease.DEAD_MS - 3000);
    expect(await m.lease.takeOverLease(runId)).toBe("alive");
  });

  it("the old worker's renewal after a takeover updates nothing and fences it; the new worker's renews", async () => {
    const runId = fresh("run");
    const old = (await m.lease.openLease(runId))!;
    await goQuiet(runId);
    const t = await m.lease.takeOverLease(runId);
    if (typeof t !== "object") throw new Error(`expected a takeover, got ${t}`);
    const before = (await row(runId))!.beatAt;

    expect(await m.lease.beat(runId, old)).toBe(false);
    expect(m.lease.fencedWorkers.has(old)).toBe(true);
    expect(await row(runId)).toMatchObject({ worker: t.worker, beatAt: before });

    expect(await m.lease.beat(runId, t.worker)).toBe(true);
    expect(m.lease.fencedWorkers.has(t.worker)).toBe(false);
    expect((await row(runId))!.beatAt.getTime()).toBeGreaterThanOrEqual(before.getTime());
    m.lease.fencedWorkers.delete(old);
  });

  it("leased removes its own row when the job ends, even when the job throws", async () => {
    const a = fresh("run");
    expect(await m.lease.leased(a, await m.lease.openLease(a), async () => "done")).toBe("done");
    expect(await row(a)).toBeNull();
    const b = fresh("run");
    await expect(m.lease.leased(b, await m.lease.openLease(b), async () => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    expect(await row(b)).toBeNull();
  });

  it("leased leaves the row alone when a newer worker holds it", async () => {
    const runId = fresh("run");
    let newer = "";
    await m.lease.leased(runId, await m.lease.openLease(runId), async () => {
      await goQuiet(runId);
      const t = await m.lease.takeOverLease(runId);
      if (typeof t === "object") newer = t.worker;
    });
    expect(newer).toMatch(/^wrk_/);
    expect((await row(runId))?.worker).toBe(newer);
  });

  it("after a takeover the old pass writes no events, and the new pass in the same process does", async () => {
    const runId = fresh("run");
    const old = (await m.lease.openLease(runId))!;
    let newer: { worker: string; attempt: number } | null = null;
    await m.lease.leased(runId, old, async () => {
      await m.events.emit(runId, "old.before", {});
      await goQuiet(runId);
      const t = await m.lease.takeOverLease(runId);
      if (typeof t === "object") newer = t;
      // Not fenced yet in this process (no renewal has run): the database refuses the write, which fences it.
      expect(m.lease.fencedWorkers.has(old)).toBe(false);
      await m.events.emit(runId, "old.after", {});
      expect(m.lease.fencedWorkers.has(old)).toBe(true);
      // From now on its events are dropped here, without asking the database.
      await m.events.emit(runId, "old.later", {});
    });
    expect(newer).not.toBeNull();
    // Written outside any lease, the way the poll writes it.
    await m.events.emit(runId, "run.resumed", { attempt: newer!.attempt });
    await m.lease.leased(runId, newer!.worker, () => m.events.emit(runId, "new.first", {}));
    expect(await eventTypes(runId)).toEqual(["old.before", "run.resumed", "new.first"]);
  });

  it("an emit outside any lease is never fenced (scripts write as before)", async () => {
    const runId = fresh("run");
    await m.lease.openLease(runId);
    await goQuiet(runId);
    await m.lease.takeOverLease(runId);
    await m.events.emit(runId, "script.event", {});
    expect(await eventTypes(runId)).toEqual(["script.event"]);
  });

  describe("a profile run's ending", () => {
    async function profileRun(status = "running") {
      const runId = fresh("run");
      await m.db.insert(m.profile.profileRuns).values({ id: runId, studentId: `stu_${P}x`, kind: "profile", status });
      return runId;
    }
    const status = async (runId: string) => (await m.db.select().from(m.profile.profileRuns).where(m.orm.eq(m.profile.profileRuns.id, runId)))[0];

    it("an old pass that fails after a takeover doesn't mark the run failed; the new pass's ending stands", async () => {
      const runId = await profileRun();
      const old = (await m.lease.openLease(runId))!;
      let newer = "";
      await m.lease.leased(runId, old, async () => {
        await goQuiet(runId);
        const t = await m.lease.takeOverLease(runId);
        if (typeof t === "object") newer = t.worker;
        await m.build.finishRun(runId, false, { message: "The model call failed." }, { error: "The model call failed." });
      });
      expect((await status(runId)).status).toBe("running");
      expect(await eventTypes(runId)).toEqual([]);

      await m.lease.leased(runId, newer, () => m.build.finishRun(runId, true, { nodes: 3 }));
      expect(await status(runId)).toMatchObject({ status: "done", stats: { nodes: 3 } });
      expect(await eventTypes(runId)).toEqual(["run.finished"]);
      expect(await row(runId)).toBeNull();

      // The old pass wakes up again after the run ended: still nothing.
      await m.lease.leased(runId, old, () => m.build.finishRun(runId, false, { message: "late" }, { error: "late" }));
      expect((await status(runId)).status).toBe("done");
      expect(await eventTypes(runId)).toEqual(["run.finished"]);
    });

    it("the pass that holds the lease writes its ending as before", async () => {
      const runId = await profileRun();
      await m.lease.leased(runId, await m.lease.openLease(runId), () => m.build.finishRun(runId, false, { message: "x" }, { error: "x" }));
      expect(await status(runId)).toMatchObject({ status: "failed", error: "x" });
      expect(await eventTypes(runId)).toEqual(["run.failed"]);
    });

    it("outside a lease (a script) the ending is written as before, whatever the row says", async () => {
      const runId = await profileRun("failed");
      await m.build.finishRun(runId, true, { nodes: 1 });
      expect((await status(runId)).status).toBe("done");
    });
  });

  describe("a search's ending", () => {
    // What a finished pipeline hands persist(), with nobody in it.
    const outcome = { candidates: [], explain: [], secondLook: { ran: 0, failed: 0, lifted: 0, qualified: 0 }, pool: 0, eligible: 0, judged: 0, shortlisted: 0, filteredBy: {}, note: null, shortfall: null };
    const spec = { summary: "x", outcomes: [], requirements: [{ id: "r1", text: "Has built data pipelines", kind: "must", weight: 3, evidenceHint: "" }], greatLooksLike: [], notUsed: [] };

    async function role() {
      const startupId = fresh("sup");
      const roleId = fresh("rol");
      await m.db.insert(m.matching.startups).values({ id: startupId, name: `Ledgerline ${startupId}`, domain: `${startupId}.example`, oneLiner: "Bookkeeping", stage: "seed", industry: "Fintech", verified: true });
      await m.db.insert(m.matching.roles).values({ id: roleId, startupId, title: "Data Engineer", type: "internship", location: "NYC", rawText: "x", spec: spec as never, status: "open" });
      return roleId;
    }
    const runRow = async (runId: string) => (await m.db.select().from(m.matching.matchRuns).where(m.orm.eq(m.matching.matchRuns.id, runId)))[0];
    /** Inside the job, as if the host froze it: the lease goes quiet and the poll takes the run over. */
    const takenOver = async (runId: string) => {
      await goQuiet(runId);
      const t = await m.lease.takeOverLease(runId);
      if (typeof t !== "object") throw new Error(`expected a takeover, got ${t}`);
    };

    it("a search that holds its lease saves its result", async () => {
      const { runId } = await m.run.startMatch(await role(), { trackCost: (async () => ({ result: outcome, costUsd: 0 })) as never });
      expect((await m.run.waitForRun(runId))?.status).toBe("done");
    });

    it("an old pass that finishes after a takeover saves nothing", async () => {
      let runId = "";
      const started = await m.run.startMatch(await role(), {
        trackCost: (async () => {
          await takenOver(runId);
          return { result: outcome, costUsd: 0 };
        }) as never,
      });
      runId = started.runId;
      const after = await m.run.waitForRun(runId);
      expect(after?.status).toBe("running");
      expect(await eventTypes(runId)).not.toContain("run.finished");
    });

    it("an old pass that fails after a takeover doesn't mark the run failed", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      let runId = "";
      const started = await m.run.startMatch(await role(), {
        trackCost: (async () => {
          await takenOver(runId);
          throw new Error("503 high demand");
        }) as never,
      });
      runId = started.runId;
      const after = await m.run.waitForRun(runId);
      expect(after?.status).toBe("running");
      expect((await runRow(runId)).note).toBeNull();
      expect(await eventTypes(runId)).not.toContain("run.failed");
    });
  });
});
