/**
 * Searches on a visitor's copy of a sample startup, with the lease that lets a cut-off search start again
 * (src/server/run-lease.ts, src/server/resume.ts), on the TEST database (TEST_DATABASE_URL), never the dev one. Skipped
 * when no test database is reachable.
 *
 * The search pipeline is a stand-in that writes one event and waits until the test lets it finish. Everything around it
 * is real: the action that starts the search, the lease, the run row, the poll route, resumeMatch with its persist, and
 * Start over. No model calls. Each "browser" is its own cookie jar swapped in under next/headers.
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

const browser = vi.hoisted(() => ({ jar: new Map<string, string>() }));
/** Searches the stand-in was asked to run, and a gate that holds each one until the test opens it. */
const searches = vi.hoisted(() => ({ started: [] as Array<{ roleId: string; runId: string; worker: string | null }>, gate: Promise.resolve() as Promise<void>, open: () => {} }));

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (browser.jar.get(name) ? { name, value: browser.jar.get(name)! } : undefined),
    getAll: () => [...browser.jar].filter(([, value]) => value).map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => void browser.jar.set(name, value),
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
vi.mock("../../src/match/pipeline", async (orig) => {
  const real = await orig<typeof import("../../src/match/pipeline")>();
  return {
    ...real,
    runPipeline: async (ctx: { runId: string; role: { id: string } }, deps: { emit: (t: string, d: Record<string, unknown>) => Promise<void> }) => {
      const { leaseWorker } = await import("../../src/server/run-lease");
      searches.started.push({ roleId: ctx.role.id, runId: ctx.runId, worker: leaseWorker(ctx.runId) });
      await deps.emit("run.started", { kind: "match", roleId: ctx.role.id, pool: 0 });
      await searches.gate;
      return { candidates: [], explain: [], secondLook: { ran: 0, failed: 0, lifted: 0, qualified: 0 }, pool: 0, eligible: 0, judged: 0, shortlisted: 0, filteredBy: {}, note: null, shortfall: null };
    },
  };
});

const P = "tscr_";
const uid = () => Math.random().toString(36).slice(2, 10);
const SPEC = { summary: "s", outcomes: [], requirements: [{ id: "r1", text: "Has shipped software people used", kind: "must", weight: 3, evidenceHint: "" }], greatLooksLike: [], notUsed: [] };

describe.skipIf(!ok)("searches on a copy of a sample startup (test database)", () => {
  let m: {
    db: typeof import("../../src/db/client")["db"];
    s: typeof import("../../src/db/schema");
    orm: typeof import("drizzle-orm");
    actions: typeof import("../../src/app/server-actions");
    owner: typeof import("../../src/server/ownership");
    rowsOf: typeof import("../../src/server/rows-of");
    lease: typeof import("../../src/server/run-lease");
    events: typeof import("../../src/server/events");
    route: typeof import("../../src/app/api/runs/[runId]/route");
  };

  async function cleanup() {
    const { db, s, orm } = m;
    const su = await db.select({ id: s.startups.id, sampleOf: s.startups.sampleOf }).from(s.startups).where(orm.like(s.startups.name, `${P}%`));
    for (const c of [...su].sort((x, y) => Number(!x.sampleOf) - Number(!y.sampleOf))) await db.transaction((tx) => m.rowsOf.deleteRowsOf(tx, "startup", c.id));
  }

  beforeAll(async () => {
    vi.stubEnv("PATRON_REQUIRE_OWNER", "1");
    const client = await import("../../src/db/client");
    await client.ready();
    m = {
      db: client.db,
      s: await import("../../src/db/schema"),
      orm: await import("drizzle-orm"),
      actions: await import("../../src/app/server-actions"),
      owner: await import("../../src/server/ownership"),
      rowsOf: await import("../../src/server/rows-of"),
      lease: await import("../../src/server/run-lease"),
      events: await import("../../src/server/events"),
      route: await import("../../src/app/api/runs/[runId]/route"),
    };
    await cleanup();
  }, 120_000);

  afterAll(async () => {
    searches.open();
    if (m) await cleanup();
    vi.unstubAllEnvs();
  });

  beforeEach(() => {
    vi.stubEnv("PATRON_REQUIRE_OWNER", "1");
    searches.started.length = 0;
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  const failed = (r: unknown) => (r && typeof r === "object" && "failed" in r ? (r as { failed: string }).failed : null);
  const newBrowser = () => {
    const jar = new Map<string, string>();
    return { jar, use: () => void (browser.jar = jar) };
  };
  /** Holds every search the stand-in starts until `open` is called. */
  function hold() {
    let open!: () => void;
    searches.gate = new Promise<void>((r) => (open = r));
    searches.open = open;
    return open;
  }
  const leaseRow = async (runId: string) => (await m.db.select().from(m.s.runLeases).where(m.orm.eq(m.s.runLeases.runId, runId)))[0] ?? null;
  const runRow = async (runId: string) => (await m.db.select().from(m.s.matchRuns).where(m.orm.eq(m.s.matchRuns.id, runId)))[0];
  const poll = async (runId: string, owner: string, after = 0) => {
    const res = await m.route.GET(new Request(`https://patron.example/api/runs/${runId}?after=${after}&owner=${owner}`), { params: Promise.resolve({ runId }) });
    return { code: res.status, ...((await res.json()) as { events: Array<{ type: string }>; status: string; stalled: boolean }) };
  };

  /** A sample with one role, opened by a fresh browser: returns the copy and its role. */
  async function openCopy() {
    const id = `su_${P}${uid()}`;
    await m.db.insert(m.s.startups).values({ id, name: `${P}Sola`, domain: `${id}.example`, website: null, oneLiner: "x", stage: "seed", headcount: 5, industry: "AI", verified: true, isSample: true, fixtureKey: `${P}${id}` });
    await m.db.insert(m.s.roles).values({ id: `role_${P}${uid()}`, startupId: id, title: "Data Engineer", type: "internship", location: "NYC", rawText: "x", spec: SPEC as never, status: "matched", foldedHash: "fh" });
    const b = newBrowser();
    b.use();
    const copy = (await m.owner.openStartup(id))!.split("/")[2];
    const [role] = await m.db.select().from(m.s.roles).where(m.orm.eq(m.s.roles.startupId, copy));
    return { browser: b, sample: id, copy, role: role.id };
  }

  it("a search on a copy starts under a lease, only its visitor can follow it, and it ends normally", async () => {
    const { browser: a, copy, role } = await openCopy();
    const open = hold();
    const started = await m.actions.findPeopleAction(role);
    expect(failed(started)).toBeNull();
    const { runId } = started as { runId: string };
    await vi.waitFor(() => expect(searches.started).toHaveLength(1), { timeout: 5000, interval: 20 });
    expect(searches.started[0]).toEqual({ roleId: role, runId, worker: expect.stringMatching(/^wrk_/) });
    expect((await leaseRow(runId))?.worker).toBe(searches.started[0].worker);

    // The visitor follows it; another browser can't see it at all.
    const seen = await poll(runId, role);
    expect(seen).toMatchObject({ code: 200, status: "running", stalled: false });
    expect(seen.events.map((e) => e.type)).toEqual(["run.started"]);
    newBrowser().use();
    expect((await poll(runId, role)).code).toBe(404);
    a.use();
    // Not while it runs.
    expect(failed(await m.actions.startOverAction(copy))).toBe("A search is still running here. Start over once it finishes.");

    open();
    await vi.waitFor(async () => expect(await leaseRow(runId)).toBeNull(), { timeout: 5000, interval: 20 });
    expect((await runRow(runId)).status).toBe("done");
    expect((await poll(runId, role, 1)).status).toBe("done");
    expect((await m.events.eventsSince(runId, 0)).map((e) => e.type)).toEqual(["run.started", "run.finished"]);
  });

  it("a search on a copy that was cut off is picked up by its visitor's next poll and finishes", async () => {
    const { role } = await openCopy();
    const runId = `run_${P}${uid()}`;
    await m.db.insert(m.s.matchRuns).values({ id: runId, roleId: role, status: "running", stats: { requirements: SPEC.requirements, shortlistSize: 3 } });
    await m.lease.openLease(runId);
    await m.db.execute(m.orm.sql`update run_leases set beat_at = now() - interval '40 seconds' where run_id = ${runId}`);
    hold()();

    expect(await poll(runId, role)).toMatchObject({ code: 200, status: "running", stalled: false });
    await vi.waitFor(async () => expect(await leaseRow(runId)).toBeNull(), { timeout: 5000, interval: 20 });
    expect(searches.started).toEqual([{ roleId: role, runId, worker: expect.stringMatching(/^wrk_/) }]);
    expect((await runRow(runId)).status).toBe("done");
    expect((await m.events.eventsSince(runId, 0)).map((e) => e.type)).toEqual(["run.resumed", "run.started", "run.finished"]);
  });

  it("Start over removes the copy's lease rows with its searches", async () => {
    const { browser: a, copy, role } = await openCopy();
    hold()();
    const { runId } = (await m.actions.findPeopleAction(role)) as { runId: string };
    await vi.waitFor(async () => expect((await runRow(runId)).status).toBe("done"), { timeout: 5000, interval: 20 });
    // A lease left behind by a pass that ended without letting go, and one for an earlier search.
    const earlier = `run_${P}${uid()}`;
    await m.db.insert(m.s.matchRuns).values({ id: earlier, roleId: role, status: "failed" });
    await m.lease.openLease(runId);
    await m.lease.openLease(earlier);
    a.use();
    const sent = (await m.actions.startOverAction(copy).catch((e: Error) => e.message)) as string;
    expect(sent).toMatch(/^REDIRECT \/startup\/su_/);
    expect(await leaseRow(runId)).toBeNull();
    expect(await leaseRow(earlier)).toBeNull();
    expect(await m.db.select().from(m.s.matchRuns).where(m.orm.inArray(m.s.matchRuns.id, [runId, earlier]))).toEqual([]);
    expect(await m.db.select().from(m.s.runEvents).where(m.orm.eq(m.s.runEvents.runId, runId))).toEqual([]);
  });
});
