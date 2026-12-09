/**
 * The Live tab's two routes are admin only. A search recording holds evidence for people who never made a shortlist,
 * so without the admin grant both answer not found, the same as a run that doesn't exist. The owner check is on here,
 * the way a shared copy of Patron runs. The key is a made-up test value, and the recorder is stubbed, so no database.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => ({ value: undefined as string | undefined }));
const calls = vi.hoisted(() => ({ list: 0, record: [] as string[] }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (name: string) => (name === "patron_admin" && jar.value ? { value: jar.value } : undefined) }) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("../../src/server/recorder", () => ({
  recentRuns: async () => {
    calls.list++;
    return [{ runId: "run_x", kind: "search", status: "done", startedAt: "2026-12-09T15:00:00.000Z", finishedAt: null, student: null, startup: { id: "su_x", name: "Letta", isSample: false, copy: true }, role: { id: "role_x", title: "Research Engineer" } }];
  },
  recordRun: async (id: string) => {
    calls.record.push(id);
    return id === "run_x" ? { version: 1, kind: "search", runId: "run_x", steps: [] } : null;
  },
}));

import { adminToken } from "../../src/core/admin-key";
import { GET as list } from "../../src/app/api/admin/live/route";
import { GET as one } from "../../src/app/api/admin/live/[runId]/route";

const KEY = "made-up-test-key";
const get = (runId: string) => one(new Request(`http://localhost/api/admin/live/${runId}`), { params: Promise.resolve({ runId }) });

afterEach(() => {
  vi.unstubAllEnvs();
  jar.value = undefined;
  calls.list = 0;
  calls.record = [];
});

describe("the Live tab's routes", () => {
  it("are not found online without the admin grant, and never build a recording", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("PATRON_ADMIN_KEY", KEY);
    vi.stubEnv("PATRON_REQUIRE_OWNER", "1");
    for (const cookie of [undefined, adminToken("an-old-key"), KEY]) {
      jar.value = cookie;
      const a = await list();
      expect(a.status).toBe(404);
      expect(await a.text()).toBe("Not found");
      const b = await get("run_x");
      expect(b.status).toBe(404);
      expect(await b.text()).toBe("Not found");
    }
    expect(calls.list).toBe(0);
    expect(calls.record).toEqual([]);
  });

  it("are not found online when no admin key is set at all", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("PATRON_ADMIN_KEY", "");
    vi.stubEnv("PATRON_REQUIRE_OWNER", "1");
    jar.value = adminToken("");
    expect((await list()).status).toBe(404);
    expect((await get("run_x")).status).toBe(404);
    expect(calls.record).toEqual([]);
  });

  it("answer with the grant, and a missing or odd run id is not found", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("PATRON_ADMIN_KEY", KEY);
    vi.stubEnv("PATRON_REQUIRE_OWNER", "1");
    jar.value = adminToken(KEY);
    const a = await list();
    expect(a.status).toBe(200);
    expect(a.headers.get("cache-control")).toBe("no-store");
    expect((await a.json()).runs[0].startup).toMatchObject({ name: "Letta", copy: true });
    const b = await get("run_x");
    expect(b.status).toBe(200);
    expect((await b.json()).runId).toBe("run_x");
    expect((await get("run_missing")).status).toBe(404);
    expect((await get("../etc")).status).toBe(404);
    expect(calls.record).toEqual(["run_x", "run_missing"]);
  });
});
