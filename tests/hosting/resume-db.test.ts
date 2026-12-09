/**
 * Picking up a cut-off job, on the TEST database (TEST_DATABASE_URL), never the dev one. Skipped when no test database
 * is reachable.
 *
 * The jobs themselves are stand-ins: buildProfile, recheckSources and the search pipeline only record who started them
 * and under which lease, then write one event. Everything around them is real: the lease, the run rows, the events,
 * resumeProfileRun, resumeMatch (with its persist), and the poll route. No model calls.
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

/** Every job the stand-ins were asked to run: which, for whom, on which run, and under which lease worker. */
const started = vi.hoisted(() => [] as Array<{ job: string; owner: string; runId: string; worker: string | null }>);

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {} }), headers: async () => new Headers() }));
vi.mock("../../src/profile/build", async (orig) => {
  const real = await orig<typeof import("../../src/profile/build")>();
  return {
    ...real,
    buildProfile: async (studentId: string, runId: string) => {
      const { leaseWorker } = await import("../../src/server/run-lease");
      const { emit } = await import("../../src/server/events");
      started.push({ job: "build", owner: studentId, runId, worker: leaseWorker(runId) });
      await emit(runId, "run.started", { kind: "profile", studentId, sources: [] });
    },
  };
});
vi.mock("../../src/profile/recheck", async (orig) => {
  const real = await orig<typeof import("../../src/profile/recheck")>();
  return {
    ...real,
    recheckSources: async (studentId: string, runId: string) => {
      const { leaseWorker } = await import("../../src/server/run-lease");
      const { emit } = await import("../../src/server/events");
      started.push({ job: "recheck", owner: studentId, runId, worker: leaseWorker(runId) });
      await emit(runId, "run.started", { kind: "recheck", studentId, sources: [] });
    },
  };
});
vi.mock("../../src/match/pipeline", async (orig) => {
  const real = await orig<typeof import("../../src/match/pipeline")>();
  return {
    ...real,
    runPipeline: async (ctx: { runId: string; role: { id: string } }, deps: { emit: (t: string, d: Record<string, unknown>) => Promise<void> }) => {
      const { leaseWorker } = await import("../../src/server/run-lease");
      started.push({ job: "search", owner: ctx.role.id, runId: ctx.runId, worker: leaseWorker(ctx.runId) });
      await deps.emit("run.started", { kind: "match", roleId: ctx.role.id, pool: 0 });
      return { candidates: [], explain: [], secondLook: { ran: 0, failed: 0, lifted: 0, qualified: 0 }, pool: 0, eligible: 0, judged: 0, shortlisted: 0, filteredBy: {}, note: null, shortfall: null };
    },
  };
});

const P = "tlr";
let n = 0;
const fresh = (kind: string) => `${kind}_${P}${Date.now().toString(36)}${(n++).toString(36)}`;
const requirements = [{ id: "r1", text: "Has built data pipelines", kind: "must", weight: 3, evidenceHint: "" }];

describe.skipIf(!ok)("picking up a cut-off job (test database)", () => {
  let m: {
    db: typeof import("../../src/db/client")["db"];
    lease: typeof import("../../src/server/run-lease");
    resume: typeof import("../../src/server/resume");
    events: typeof import("../../src/server/events");
    route: typeof import("../../src/app/api/runs/[runId]/route");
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
      resume: await import("../../src/server/resume"),
      events: await import("../../src/server/events"),
      route: await import("../../src/app/api/runs/[runId]/route"),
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
    started.length = 0;
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  /** A run whose job went quiet: its lease row is older than DEAD_MS. `attempts` passes so far. */
  async function quietLease(runId: string, attempts = 1) {
    await m.lease.openLease(runId);
    await m.db.execute(m.orm.sql`update run_leases set beat_at = now() - interval '40 seconds', attempts = ${attempts} where run_id = ${runId}`);
  }
  async function profileRun(kind: "profile" | "recheck", status = "running") {
    const runId = fresh("run");
    const studentId = fresh("stu");
    await m.db.insert(m.profile.profileRuns).values({ id: runId, studentId, kind, status });
    return { runId, studentId };
  }
  async function searchRun(opts: { snapshot?: typeof requirements } = {}) {
    const startupId = fresh("sup");
    const roleId = fresh("rol");
    const spec = { summary: "x", outcomes: [], requirements, greatLooksLike: [], notUsed: [] };
    await m.db.insert(m.matching.startups).values({ id: startupId, name: `Ledgerline ${startupId}`, domain: `${startupId}.example`, oneLiner: "Bookkeeping", stage: "seed", industry: "Fintech", verified: true });
    await m.db.insert(m.matching.roles).values({ id: roleId, startupId, title: "Data Engineer", type: "internship", location: "NYC", rawText: "x", spec: spec as never, status: "open" });
    const runId = fresh("run");
    await m.db.insert(m.matching.matchRuns).values({ id: runId, roleId, status: "running", stats: { requirements: opts.snapshot ?? requirements, shortlistSize: 3 } });
    return { runId, roleId };
  }
  const leaseRow = async (runId: string) => (await m.db.select().from(m.leases.runLeases).where(m.orm.eq(m.leases.runLeases.runId, runId)))[0] ?? null;
  const events = (runId: string) => m.events.eventsSince(runId, 0);
  const types = async (runId: string) => (await events(runId)).map((e) => e.type);
  /** The resumed job runs in the background; it is over once it has let go of its lease. */
  const jobOver = (runId: string) => vi.waitFor(async () => expect(await leaseRow(runId)).toBeNull(), { timeout: 5000, interval: 20 });

  for (const kind of ["profile", "recheck"] as const) {
    it(`a quiet ${kind === "profile" ? "profile build" : "re-check"} starts again once, under the same run id, and says so first`, async () => {
      const { runId, studentId } = await profileRun(kind);
      await quietLease(runId);
      // Two tabs polling the same run at the same moment.
      const results = await Promise.all([
        m.resume.resumeIfAbandoned({ runId, kind, owner: studentId }),
        m.resume.resumeIfAbandoned({ runId, kind, owner: studentId }),
      ]);
      expect(results.sort()).toEqual([false, true]);
      await jobOver(runId);
      expect(started).toHaveLength(1);
      expect(started[0]).toMatchObject({ job: kind === "profile" ? "build" : "recheck", owner: studentId, runId });
      expect(started[0].worker).toMatch(/^wrk_/);
      const evs = await events(runId);
      expect(evs.map((e) => e.type)).toEqual(["run.resumed", "run.started"]);
      expect(evs[0].data).toEqual({ attempt: 2 });
    });
  }

  it("a quiet search starts again once, under the same run id, and the new pass saves its result", async () => {
    const { runId, roleId } = await searchRun();
    await quietLease(runId, 2);
    const results = await Promise.all([0, 1, 2].map(() => m.resume.resumeIfAbandoned({ runId, kind: "match", owner: roleId })));
    expect(results.filter(Boolean)).toHaveLength(1);
    await jobOver(runId);
    expect(started).toEqual([{ job: "search", owner: roleId, runId, worker: expect.stringMatching(/^wrk_/) }]);
    const evs = await events(runId);
    expect(evs.map((e) => e.type)).toEqual(["run.resumed", "run.started", "run.finished"]);
    expect(evs[0].data).toEqual({ attempt: 3 });
    const [run] = await m.db.select().from(m.matching.matchRuns).where(m.orm.eq(m.matching.matchRuns.id, runId));
    expect(run.status).toBe("done");
  });

  it("a profile run cut off on every pass is marked failed with a plain message, and its lease is removed", async () => {
    const { runId, studentId } = await profileRun("profile");
    await quietLease(runId, m.lease.MAX_ATTEMPTS);
    expect(await m.resume.resumeIfAbandoned({ runId, kind: "profile", owner: studentId })).toBe(true);
    // A second tab asking right after finds nothing left to do.
    expect(await m.resume.resumeIfAbandoned({ runId, kind: "profile", owner: studentId })).toBe(false);
    const [run] = await m.db.select().from(m.profile.profileRuns).where(m.orm.eq(m.profile.profileRuns.id, runId));
    expect(run).toMatchObject({ status: "failed", error: m.resume.CUT_OFF_MESSAGE });
    const evs = await events(runId);
    expect(evs.map((e) => [e.type, e.data])).toEqual([["run.failed", { message: m.resume.CUT_OFF_MESSAGE }]]);
    expect(await leaseRow(runId)).toBeNull();
    expect(started).toEqual([]);
  });

  it("a search cut off on every pass is marked failed, with the message kept for a reload", async () => {
    const { runId, roleId } = await searchRun();
    await quietLease(runId, m.lease.MAX_ATTEMPTS);
    expect(await m.resume.resumeIfAbandoned({ runId, kind: "match", owner: roleId })).toBe(true);
    const [run] = await m.db.select().from(m.matching.matchRuns).where(m.orm.eq(m.matching.matchRuns.id, runId));
    expect(run).toMatchObject({ status: "failed", note: m.resume.CUT_OFF_MESSAGE });
    expect(await types(runId)).toEqual(["run.failed"]);
    expect(started).toEqual([]);
  });

  it("a run that already finished is left alone, and its leftover lease is removed", async () => {
    const { runId, studentId } = await profileRun("profile", "done");
    await quietLease(runId);
    expect(await m.resume.resumeIfAbandoned({ runId, kind: "profile", owner: studentId })).toBe(false);
    expect(await types(runId)).toEqual([]);
    expect(started).toEqual([]);
    expect(await leaseRow(runId)).toBeNull();
  });

  it("a search whose requirements changed since it started is left alone, and never picked up again", async () => {
    const { runId, roleId } = await searchRun({ snapshot: [{ ...requirements[0], text: "Has run a nightly ETL job" }] });
    await quietLease(runId);
    expect(await m.resume.resumeIfAbandoned({ runId, kind: "match", owner: roleId })).toBe(false);
    expect(await types(runId)).toEqual([]);
    expect(started).toEqual([]);
    expect(await leaseRow(runId)).toBeNull();
    const [run] = await m.db.select().from(m.matching.matchRuns).where(m.orm.eq(m.matching.matchRuns.id, runId));
    expect(run.status).toBe("running");
  });

  it("a run whose job is still beating, or that has no lease (a script's), is left alone", async () => {
    const beating = await profileRun("profile");
    await m.lease.openLease(beating.runId);
    const script = await profileRun("profile");
    expect(await m.resume.resumeIfAbandoned({ runId: beating.runId, kind: "profile", owner: beating.studentId })).toBe(false);
    expect(await m.resume.resumeIfAbandoned({ runId: script.runId, kind: "profile", owner: script.studentId })).toBe(false);
    expect(await types(beating.runId)).toEqual([]);
    expect(await types(script.runId)).toEqual([]);
    expect(started).toEqual([]);
  });

  describe("the poll route", () => {
    const poll = async (runId: string, owner: string, after: number) => {
      const res = await m.route.GET(new Request(`http://patron.test/api/runs/${runId}?after=${after}&owner=${owner}`), { params: Promise.resolve({ runId }) });
      return (await res.json()) as { events: Array<{ seq: number; type: string }>; status: string; stalled: boolean };
    };

    it("a poll that brings nothing new picks up a quiet run instead of calling it stalled, and the next poll gets the new pass", async () => {
      const { runId, studentId } = await profileRun("profile");
      // The first pass got some way, then went silent long enough ago that the old rule would call it stopped.
      await m.events.emit(runId, "run.started", { kind: "profile", studentId, sources: [] });
      await m.events.emit(runId, "source.reading", { sourceId: "src_x", label: "x" });
      await m.db.execute(m.orm.sql`update run_events set at = now() - interval '10 minutes' where run_id = ${runId}`);
      await m.db.execute(m.orm.sql`update profile_runs set started_at = now() - interval '11 minutes' where id = ${runId}`);
      await quietLease(runId);

      const first = await poll(runId, studentId, 2);
      expect(first).toEqual({ events: [], status: "running", stalled: false });
      await jobOver(runId);
      const next = await poll(runId, studentId, 2);
      expect(next.events.map((e) => e.type)).toEqual(["run.resumed", "run.started"]);
      expect(started).toHaveLength(1);
    });

    it("a poll that brings events doesn't try to pick the run up", async () => {
      const { runId, studentId } = await profileRun("profile");
      await m.events.emit(runId, "run.started", { kind: "profile", studentId, sources: [] });
      await quietLease(runId);
      const res = await poll(runId, studentId, 0);
      expect(res.events.map((e) => e.type)).toEqual(["run.started"]);
      expect(started).toEqual([]);
      expect((await leaseRow(runId))?.attempts).toBe(1);
    });

    it("a quiet run with no lease still goes stalled after 5 minutes, as before", async () => {
      const { runId, studentId } = await profileRun("profile");
      await m.db.execute(m.orm.sql`update profile_runs set started_at = now() - interval '6 minutes' where id = ${runId}`);
      expect(await poll(runId, studentId, 0)).toEqual({ events: [], status: "running", stalled: true });
      expect(started).toEqual([]);
    });
  });
});
