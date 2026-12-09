/**
 * Leases without a database: the alive, dead and spent rule, the renewal timer inside `leased`, and what happens when
 * the table is missing. The SQL itself is tested on a real database in run-lease-db.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A stand-in for the few drizzle calls run-lease.ts makes. `renewal` decides what each renewal finds.
const fake = vi.hoisted(() => ({
  renewal: [] as Array<"mine" | "taken" | "error">,
  renewals: 0,
  deletes: 0,
  fail: null as null | { code?: string; message: string },
}));
vi.mock("../../src/db/client", () => {
  const boom = () => {
    if (fake.fail) throw Object.assign(new Error(fake.fail.message), { code: fake.fail.code });
  };
  return {
    ready: async () => {},
    db: {
      insert: () => ({ values: () => ({ onConflictDoUpdate: async () => boom() }) }),
      execute: async () => {
        boom();
        return [];
      },
      update: () => ({
        set: () => ({
          where: () => ({
            returning: async () => {
              fake.renewals += 1;
              const next = fake.renewal.shift() ?? "mine";
              if (next === "error") throw new Error("connection reset");
              return next === "mine" ? [{ runId: "r" }] : [];
            },
          }),
        }),
      }),
      delete: () => ({
        where: async () => {
          fake.deletes += 1;
        },
      }),
    },
  };
});

import { BEAT_MS, DEAD_MS, MAX_ATTEMPTS, fencedWorkers, leaseHeld, leaseState, leaseWorker, leased, openLease, takeOverLease } from "../../src/server/run-lease";

const at = (ms: number) => new Date(Date.UTC(2026, 11, 9, 12, 0, 0) + ms);

/** A job that runs until the test lets it finish. */
function pending() {
  let finish!: () => void;
  const done = new Promise<void>((r) => (finish = r));
  return { done, finish };
}

beforeEach(() => {
  fake.renewal = [];
  fake.renewals = 0;
  fake.deletes = 0;
  fake.fail = null;
  fencedWorkers.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the alive, dead and spent rule", () => {
  const beatAt = at(0);
  it("a lease is alive up to DEAD_MS after its last beat, counting the edge", () => {
    expect(leaseState({ beatAt, attempts: 1 }, at(0))).toBe("alive");
    expect(leaseState({ beatAt, attempts: 1 }, at(DEAD_MS))).toBe("alive");
  });
  it("past DEAD_MS it is dead while passes remain", () => {
    expect(leaseState({ beatAt, attempts: 1 }, at(DEAD_MS + 1))).toBe("dead");
    expect(leaseState({ beatAt, attempts: MAX_ATTEMPTS - 1 }, at(DEAD_MS + 1))).toBe("dead");
  });
  it("past DEAD_MS with every pass used it is spent", () => {
    expect(leaseState({ beatAt, attempts: MAX_ATTEMPTS }, at(DEAD_MS + 1))).toBe("spent");
    expect(leaseState({ beatAt, attempts: MAX_ATTEMPTS + 3 }, at(60 * 60_000))).toBe("spent");
  });
  it("a lease that is still beating is alive however many passes it has had", () => {
    expect(leaseState({ beatAt, attempts: MAX_ATTEMPTS }, at(1000))).toBe("alive");
  });
  it("the constants leave room for three beats before a job counts as gone", () => {
    expect([BEAT_MS, DEAD_MS, MAX_ATTEMPTS]).toEqual([10_000, 35_000, 6]);
    expect(DEAD_MS / BEAT_MS).toBeGreaterThan(3);
  });
});

describe("leased", () => {
  it("with no worker it only runs the job: no context, no timer, no row to remove", async () => {
    const spy = vi.spyOn(globalThis, "setInterval");
    expect(await leased("run_a", null, async () => leaseWorker("run_a"))).toBeNull();
    expect(spy).not.toHaveBeenCalled();
    expect(fake.deletes).toBe(0);
  });

  it("the job sees its own worker for its own run only, and an ending write gets a lease condition", async () => {
    const seen = await leased("run_a", "wrk_a", async () => ({ mine: leaseWorker("run_a"), other: leaseWorker("run_b"), held: !!leaseHeld("run_a"), heldOther: !!leaseHeld("run_b") }));
    expect(seen).toEqual({ mine: "wrk_a", other: null, held: true, heldOther: false });
    expect(leaseWorker("run_a")).toBeNull();
    expect(leaseHeld("run_a")).toBeUndefined();
  });

  it("renews every BEAT_MS, and a renewal that finds the run taken over fences this worker and stops renewing", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    fake.renewal = ["mine", "taken"];
    const job = pending();
    let ended = false;
    const run = leased("run_a", "wrk_old", () => job.done).then(() => (ended = true));

    await vi.advanceTimersByTimeAsync(BEAT_MS);
    expect(fake.renewals).toBe(1);
    expect(fencedWorkers.has("wrk_old")).toBe(false);

    await vi.advanceTimersByTimeAsync(BEAT_MS);
    expect(fake.renewals).toBe(2);
    expect(fencedWorkers.has("wrk_old")).toBe(true);

    // No more renewals, and the job itself is left to run to its end.
    await vi.advanceTimersByTimeAsync(BEAT_MS * 5);
    expect(fake.renewals).toBe(2);
    expect(ended).toBe(false);
    job.finish();
    await run;
    expect(fencedWorkers.has("wrk_old")).toBe(false);
  });

  it("a renewal the database doesn't answer fences nothing, and the next beat tries again", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    fake.renewal = ["error", "mine"];
    const job = pending();
    const run = leased("run_a", "wrk_a", () => job.done);
    await vi.advanceTimersByTimeAsync(BEAT_MS * 2);
    expect(fake.renewals).toBe(2);
    expect(fencedWorkers.has("wrk_a")).toBe(false);
    job.finish();
    await run;
  });

  it("the beat doesn't keep a script or test running", async () => {
    const spy = vi.spyOn(globalThis, "setInterval");
    const job = pending();
    const run = leased("run_a", "wrk_a", () => job.done);
    const handle = spy.mock.results[0]?.value as NodeJS.Timeout;
    expect(handle.hasRef()).toBe(false);
    job.finish();
    await run;
  });

  it("a job that throws still stops the beat and removes its row, and the error reaches the caller", async () => {
    const spy = vi.spyOn(globalThis, "clearInterval");
    await expect(leased("run_a", "wrk_a", async () => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    expect(spy).toHaveBeenCalled();
    expect(fake.deletes).toBe(1);
  });
});

describe("when the table is missing", () => {
  it("no lease is opened or taken over, and the log says so once", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    fake.fail = { code: "42P01", message: 'relation "run_leases" does not exist' };
    // The warning is once per process, so earlier tests in this file must not have used it up.
    const before = warn.mock.calls.length;
    expect(await openLease("run_a")).toBeNull();
    expect(await openLease("run_b")).toBeNull();
    expect(await takeOverLease("run_a")).toBe("none");
    expect(warn.mock.calls.length - before).toBe(1);
    expect(String(warn.mock.calls[before][0])).toContain("npm run db:push");
  });

  it("any other failure is logged each time, and the job still runs without a lease", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    fake.fail = { message: "connection refused" };
    const worker = await openLease("run_a");
    expect(worker).toBeNull();
    expect(await leased("run_a", worker, async () => "ran")).toBe("ran");
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
