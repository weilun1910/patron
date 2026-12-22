import { beforeEach, describe, expect, it, vi } from "vitest";

// A fake profile_runs table and build jobs that never finish on their own, so the tests see only what the start
// functions do before they return. No network, no Postgres.
type Run = { id: string; studentId: string; kind: string; status: string; startedAt: Date; error?: string | null };
const state = vi.hoisted(() => ({ runs: new Map<string, Run>(), stalled: new Set<string>(), leases: [] as Array<{ runId: string; worker: string | null }> }));

vi.mock("../../src/db/client", () => {
  // Conditions are recorded as plain objects by the drizzle-orm mock below and checked here.
  type Cond = { op: "eq"; col: string; val: unknown } | { op: "and"; parts: Cond[] };
  const match = (r: Run, c: Cond | undefined): boolean =>
    !c ? true : c.op === "and" ? c.parts.every((p) => match(r, p)) : (r as unknown as Record<string, unknown>)[c.col] === c.val;
  const query = {
    insert: () => ({
      values: async (v: Run) => { state.runs.set(v.id, { ...v, startedAt: new Date() }); },
    }),
    select: () => ({
      from: () => ({
        where: (c: Cond) => ({
          for: async () => [],
          orderBy: async () => [...state.runs.values()].filter((r) => match(r, c)).sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime()),
        }),
      }),
    }),
    update: () => ({
      set: (patch: Partial<Run>) => ({
        where: async (c: Cond) => {
          for (const r of state.runs.values()) if (match(r, c)) Object.assign(r, patch);
        },
      }),
    }),
  };
  return { ready: async () => {}, db: { ...query, transaction: (fn: (tx: typeof query) => unknown) => fn(query) } };
});
vi.mock("drizzle-orm", async (orig) => {
  const real = await orig<typeof import("drizzle-orm")>();
  const colName = (col: unknown) => String((col as { name?: string }).name ?? "").replace(/_([a-z])/g, (_m, c: string) => c.toUpperCase());
  return {
    ...real,
    eq: (col: unknown, val: unknown) => ({ op: "eq", col: colName(col), val }),
    and: (...parts: unknown[]) => ({ op: "and", parts }),
    desc: (x: unknown) => x,
  };
});
vi.mock("../../src/match/activity", () => ({ runIsStalled: async (r: { id: string }) => state.stalled.has(r.id) }));
vi.mock("../../src/profile/build", () => ({
  buildProfile: () => new Promise(() => {}),
  rebuildGraph: vi.fn(async () => ({})),
  refreshSummary: () => new Promise(() => {}),
}));
vi.mock("../../src/profile/recheck", () => ({
  recheckSources: () => new Promise(() => {}),
  applySuggestion: async () => {},
}));
// Leases are tested in tests/hosting/run-lease.test.ts and run-lease-db.test.ts. Here they only record what was asked.
vi.mock("../../src/server/run-lease", () => ({
  openLease: async (runId: string) => `wrk_${runId}`,
  leased: (runId: string, worker: string | null, job: () => Promise<unknown>) => {
    state.leases.push({ runId, worker });
    return job();
  },
}));

import { rebuildGraph } from "../../src/profile/build";
import { STALLED_RUN_ERROR, startProfileBuild, startRecheck, privateAccessChanged } from "../../src/profile/service";

beforeEach(() => {
  state.stalled.clear();
  state.leases.length = 0;
});

describe("run ids", () => {
  it("a build's run row exists when startProfileBuild resolves", async () => {
    const { runId } = await startProfileBuild("stu_test_build");
    expect(state.runs.get(runId)).toMatchObject({ id: runId, studentId: "stu_test_build", kind: "profile", status: "running" });
  });
  it("a recheck's run row exists when startRecheck resolves", async () => {
    const { runId } = await startRecheck("stu_test_recheck");
    expect(state.runs.get(runId)).toMatchObject({ id: runId, studentId: "stu_test_recheck", kind: "recheck", status: "running" });
  });
});

describe("leases", () => {
  it("a build and a recheck started from the app each run inside a lease on their own run", async () => {
    const build = await startProfileBuild("stu_lease_build");
    const recheck = await startRecheck("stu_lease_recheck");
    expect(state.leases).toEqual([
      { runId: build.runId, worker: `wrk_${build.runId}` },
      { runId: recheck.runId, worker: `wrk_${recheck.runId}` },
    ]);
  });
  it("does not schedule a second graph job while the run ID is part of the build key", async () => {
    await startProfileBuild("stu_active");
    await privateAccessChanged("stu_active");
    expect(rebuildGraph).not.toHaveBeenCalled();
  });
  it("a second click on a running build opens no second lease", async () => {
    const a = await startProfileBuild("stu_lease_twice");
    const b = await startProfileBuild("stu_lease_twice");
    expect(b.runId).toBe(a.runId);
    expect(state.leases).toHaveLength(1);
  });
});

describe("one live run at a time", () => {
  it("a second recheck click gets the recheck already running", async () => {
    const a = await startRecheck("stu_twice");
    const b = await startRecheck("stu_twice");
    expect(b.runId).toBe(a.runId);
  });
  it("returns a live run started by another process instead of starting a second one", async () => {
    state.runs.set("run_other", { id: "run_other", studentId: "stu_other_proc", kind: "recheck", status: "running", startedAt: new Date() });
    expect((await startRecheck("stu_other_proc")).runId).toBe("run_other");
  });
  it("marks a run that went silent for 5 minutes failed, then starts a new one", async () => {
    state.runs.set("run_dead", { id: "run_dead", studentId: "stu_dead", kind: "profile", status: "running", startedAt: new Date(Date.now() - 3_600_000) });
    state.stalled.add("run_dead");
    const { runId } = await startProfileBuild("stu_dead");
    expect(runId).not.toBe("run_dead");
    expect(state.runs.get("run_dead")).toMatchObject({ status: "failed", error: STALLED_RUN_ERROR });
    expect(state.runs.get(runId)?.status).toBe("running");
  });
});
