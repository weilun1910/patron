/**
 * Hosting flows on the TEST database (TEST_DATABASE_URL), never the dev one. Skipped when no test database is
 * reachable. No model calls: nothing here builds a profile. Blob is a stand-in, so nothing reaches Vercel.
 */
import "../../src/core/env";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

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

const blob = vi.hoisted(() => ({ deleted: [] as string[], failNext: false }));
vi.mock("@vercel/blob", () => ({
  del: async (pathname: string) => {
    if (blob.failNext) {
      blob.failNext = false;
      throw new Error("Vercel Blob: network error");
    }
    blob.deleted.push(pathname);
  },
}));

const P = "tst_h_";

describe.skipIf(!ok)("hosting flows (test database)", () => {
  let m: {
    db: typeof import("../../src/db/client")["db"];
    p: typeof import("../../src/db/schema/profile");
    service: typeof import("../../src/profile/service");
    eq: typeof import("drizzle-orm")["eq"];
    like: typeof import("drizzle-orm")["like"];
  };

  async function cleanup() {
    const { db, p, like } = m;
    for (const t of [p.evidence, p.artifacts, p.sources, p.graphNodes]) await db.delete(t).where(like(t.studentId, `${P}%`));
    await db.delete(p.students).where(like(p.students.id, `${P}%`));
  }

  beforeAll(async () => {
    const client = await import("../../src/db/client");
    await client.ready();
    const orm = await import("drizzle-orm");
    m = {
      db: client.db,
      p: await import("../../src/db/schema/profile"),
      service: await import("../../src/profile/service"),
      eq: orm.eq,
      like: orm.like,
    };
    await cleanup();
  }, 120_000);

  afterAll(async () => {
    if (m) await cleanup();
  });

  beforeEach(() => {
    blob.deleted.length = 0;
    blob.failNext = false;
    vi.stubEnv("BLOB_STORE_ID", "store_test");
  });
  afterEach(() => vi.unstubAllEnvs());

  async function student(suffix: string) {
    return m.service.createStudent({ id: P + suffix, name: "Rowan Test", email: `rowan.${suffix}@example.edu`, classYear: 2028, major: "Computer Science" });
  }

  describe("removing an uploaded PDF", () => {
    it("deletes its blob along with the source", async () => {
      const s = await student("rm1");
      const src = await m.service.addSource(s.id, { kind: "pdf", label: "Resume", locator: `data/uploads/${s.id}/1-resume.pdf` });
      await m.service.removeSource(src.id);
      expect(blob.deleted).toEqual([`data/uploads/${s.id}/1-resume.pdf`]);
      expect(await m.db.select().from(m.p.sources).where(m.eq(m.p.sources.id, src.id))).toEqual([]);
    });

    it("keeps the source when the blob can't be deleted, so the student can try again", async () => {
      const s = await student("rm2");
      const src = await m.service.addSource(s.id, { kind: "pdf", label: "Resume", locator: `data/uploads/${s.id}/1-resume.pdf` });
      blob.failNext = true;
      await expect(m.service.removeSource(src.id)).rejects.toThrow();
      expect((await m.db.select().from(m.p.sources).where(m.eq(m.p.sources.id, src.id))).length).toBe(1);
      await m.service.removeSource(src.id);
      expect(blob.deleted).toEqual([`data/uploads/${s.id}/1-resume.pdf`]);
    });

    it("keeps a blob that another source still points at, and deletes it with the last one", async () => {
      const s = await student("rm3");
      const locator = `data/uploads/${s.id}/1-shared.pdf`;
      const a = await m.service.addSource(s.id, { kind: "pdf", label: "A", locator });
      const b = await m.service.addSource(s.id, { kind: "pdf", label: "B", locator });
      await m.service.removeSource(a.id);
      expect(blob.deleted).toEqual([]);
      await m.service.removeSource(b.id);
      expect(blob.deleted).toEqual([locator]);
    });

    it("touches no blob for other kinds of source, or with Blob off", async () => {
      const s = await student("rm4");
      const link = await m.service.addSource(s.id, { kind: "url", label: "Site", locator: "https://example.com" });
      await m.service.removeSource(link.id);
      vi.stubEnv("BLOB_STORE_ID", "");
      const pdf = await m.service.addSource(s.id, { kind: "pdf", label: "Resume", locator: `data/uploads/${s.id}/2-resume.pdf` });
      await m.service.removeSource(pdf.id);
      expect(blob.deleted).toEqual([]);
    });
  });
});
