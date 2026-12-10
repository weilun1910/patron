/**
 * Your details and your photo, on the TEST database (TEST_DATABASE_URL), never the dev one. Skipped when no test
 * database is reachable. Every guard is checked three ways: the owner may, someone else may not, and a sample may not.
 * The photo route is checked for who it lets in and who it turns away. No model calls.
 *
 * Each "browser" is its own cookie jar, swapped in under next/headers, as in tests/hosting/ownership-db.test.ts.
 * Photos go to data/photos under the working folder and are deleted at the end. Every row carries the tsdt_ marker.
 */
import "../../src/core/env";
import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const TEST_URL = process.env.TEST_DATABASE_URL;
const DEV_URL = process.env.DATABASE_URL;

async function reachable(): Promise<boolean> {
  if (!TEST_URL || TEST_URL === DEV_URL) return false;
  try {
    const s = postgres(TEST_URL, { max: 1, connect_timeout: 3, onnotice: () => {} });
    await s`select 1`;
    // The photo column is new. Added here the same way a push adds it, so this file runs on a test database that
    // predates it without a full schema push, which could drop what other branches added.
    await s`alter table if exists students add column if not exists photo_key text`;
    await s.end();
    return true;
  } catch {
    return false;
  }
}
const ok = await reachable();
if (ok) process.env.DATABASE_URL = TEST_URL; // before the db client opens its pool

const browser = vi.hoisted(() => ({ jar: new Map<string, string>() }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (browser.jar.has(name) ? { name, value: browser.jar.get(name)! } : undefined),
    getAll: () => [...browser.jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => void browser.jar.set(name, value),
    delete: (name: string) => void browser.jar.delete(name),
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
vi.mock("@vercel/blob", () => ({ put: async () => ({}), get: async () => null, del: async () => {} }));

function newBrowser() {
  const jar = new Map<string, string>();
  return { jar, use: () => void (browser.jar = jar) };
}

const P = "tsdt_";
const ROOT = process.cwd();
// A real 1 x 1 PNG, and a GIF and an SVG dressed up as photos.
const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));
const GIF = new TextEncoder().encode("GIF89a\x01\x00\x01\x00\x00\x00\x00;");
const SVG = new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>");
const form = (bytes: Uint8Array, type = "image/png") => {
  const f = new FormData();
  f.set("photo", new Blob([Buffer.from(bytes)], { type }), "me.png");
  return f;
};
const failed = (v: unknown) => (v && typeof v === "object" && "failed" in v ? (v as { failed: string }).failed : null);

describe.skipIf(!ok)("your details and photo (test database)", () => {
  let m: {
    db: typeof import("../../src/db/client")["db"];
    s: typeof import("../../src/db/schema");
    orm: typeof import("drizzle-orm");
    actions: typeof import("../../src/app/server-actions");
    route: typeof import("../../src/app/api/photo/[key]/route");
    directory: typeof import("../../src/lib/directory");
    photos: typeof import("../../src/core/photos");
  };
  const owner = newBrowser();
  const stranger = newBrowser();
  const made = { students: new Set<string>(), keys: new Set<string>() };
  const SAMPLE = `stu_${P}sample`;

  async function cleanup() {
    const { db, s, orm } = m;
    const stu = [...made.students, SAMPLE, ...(await db.select({ id: s.students.id }).from(s.students).where(orm.like(s.students.name, `${P}%`))).map((r) => r.id)];
    for (const k of (await db.select({ k: s.students.photoKey }).from(s.students).where(orm.inArray(s.students.id, stu))).map((r) => r.k)) if (k) made.keys.add(k);
    await db.delete(s.ownerKeys).where(orm.inArray(s.ownerKeys.subjectId, stu));
    await db.delete(s.students).where(orm.inArray(s.students.id, stu));
    for (const k of made.keys) fs.rmSync(path.join(ROOT, "data/photos", k), { force: true });
  }

  /** A fresh real student, made by the owner's browser like the onboarding form does. */
  async function makeStudent(name = "Ada Quill"): Promise<string> {
    owner.use();
    const st = await m.actions.createStudentAction({ name: `${P}${name}`, email: `${P}ada@example.edu`, classYear: 2027, major: "Computer Science" });
    if (failed(st)) throw new Error(failed(st)!);
    const id = (st as { id: string }).id;
    made.students.add(id);
    return id;
  }
  const row = async (id: string) => (await m.db.select().from(m.s.students).where(m.orm.eq(m.s.students.id, id)))[0];
  const fetchPhoto = async (key: string) => m.route.GET(new Request(`https://patron.example/api/photo/${key}`), { params: Promise.resolve({ key }) });

  beforeAll(async () => {
    vi.stubEnv("PATRON_REQUIRE_OWNER", "1");
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("PATRON_SITE_PASSCODE", "");
    const client = await import("../../src/db/client");
    await client.ready();
    m = {
      db: client.db,
      s: await import("../../src/db/schema"),
      orm: await import("drizzle-orm"),
      actions: await import("../../src/app/server-actions"),
      route: await import("../../src/app/api/photo/[key]/route"),
      directory: await import("../../src/lib/directory"),
      photos: await import("../../src/core/photos"),
    };
    await cleanup();
    await m.db.insert(m.s.students).values({ id: SAMPLE, name: `${P}Sam Sample`, email: `${P}sam@example.edu`, classYear: 2028, major: "Economics", isSample: true, published: false, preferences: { openTo: [], roleKinds: [], stages: [], domains: [], blockedCompanies: [], note: "" } } as never);
  }, 120_000);

  afterEach(() => {
    vi.stubEnv("PATRON_REQUIRE_OWNER", "1");
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("PATRON_SITE_PASSCODE", "");
  });

  afterAll(async () => {
    if (m) await cleanup();
    vi.unstubAllEnvs();
  });

  /* ---------------- details ---------------- */

  it("lets the owner change their details, and only them", async () => {
    const id = await makeStudent();
    await m.db.update(m.s.students).set({ anonymizedHeadline: "Senior, engineering. Built a payments ledger used by two clubs." }).where(m.orm.eq(m.s.students.id, id));

    owner.use();
    const done = await m.actions.updateStudentAction(id, { name: `  ${P}Ada   Q. Quill `, email: ` ${P.toUpperCase()}ADA@Yale.EDU `, classYear: 2028, major: "Economics" });
    expect(failed(done)).toBeNull();
    const r = await row(id);
    expect(r).toMatchObject({ name: `${P}Ada Q. Quill`, email: `${P}ada@yale.edu`, classYear: 2028, major: "Economics" });
    // The opening Patron writes follows the new year and major; the model's sentence stays.
    expect(r.anonymizedHeadline).toMatch(/^(Junior|Sophomore|Senior|First-year), economics\. Built a payments ledger used by two clubs\.$/);
    // Where the name shows, the new one shows.
    expect((await m.directory.loadStudentDirectory()).find((e) => e.id === id)?.name).toBe(`${P}Ada Q. Quill`);

    expect(failed(await m.actions.updateStudentAction(id, { email: "not an email" }))).toBe("That doesn't look like an email address.");
    expect(failed(await m.actions.updateStudentAction(id, { name: "   " }))).toBe("Add your name. Startups only see it after you approve an intro.");
    expect(failed(await m.actions.updateStudentAction(id, { classYear: 2031 }))).toBe("Pick 2027 or 2028.");
    expect((await row(id)).name).toBe(`${P}Ada Q. Quill`);

    stranger.use();
    expect(failed(await m.actions.updateStudentAction(id, { name: `${P}Someone Else` }))).toBe("Only the student who made this profile can change it.");
    expect((await row(id)).name).toBe(`${P}Ada Q. Quill`);
  });

  it("never changes a sample, with the owner check on or off", async () => {
    stranger.use();
    const msg = "Sample profiles can't be changed here. Make your own profile to try this.";
    expect(failed(await m.actions.updateStudentAction(SAMPLE, { name: `${P}Changed` }))).toBe(msg);
    vi.stubEnv("PATRON_REQUIRE_OWNER", "");
    expect(failed(await m.actions.updateStudentAction(SAMPLE, { name: `${P}Changed` }))).toBe(msg);
    expect(failed(await m.actions.setStudentPhotoAction(SAMPLE, form(PNG)))).toBe(msg);
    expect(failed(await m.actions.removeStudentPhotoAction(SAMPLE))).toBe(msg);
    expect(await row(SAMPLE)).toMatchObject({ name: `${P}Sam Sample`, photoKey: null });
  });

  /* ---------------- photo ---------------- */

  it("lets the owner add, change and remove a photo, and only them", async () => {
    const id = await makeStudent("Bea Photo");
    owner.use();
    const added = await m.actions.setStudentPhotoAction(id, form(PNG));
    expect(failed(added)).toBeNull();
    const first = (await row(id)).photoKey!;
    made.keys.add(first);
    expect((added as { photo: string }).photo).toBe(`/api/photo/${first}`);
    expect(first).toMatch(/^[A-Za-z0-9_-]{32}\.png$/);
    expect(first).not.toContain(id.slice(4));
    expect(fs.readFileSync(path.join(ROOT, "data/photos", first))).toEqual(Buffer.from(PNG));
    // Every place that shows the name gets the upload through photoOf.
    expect(m.photos.photoOf(await row(id))).toBe(`/api/photo/${first}`);
    expect((await m.directory.loadStudentDirectory()).find((e) => e.id === id)?.photo).toBe(`/api/photo/${first}`);

    // Refused: a GIF, an SVG claiming to be a PNG, an empty file, one over the limit.
    expect(failed(await m.actions.setStudentPhotoAction(id, form(GIF, "image/gif")))).toBe("Use a JPEG, PNG or WebP photo.");
    expect(failed(await m.actions.setStudentPhotoAction(id, form(SVG, "image/png")))).toBe("Use a JPEG, PNG or WebP photo.");
    expect(failed(await m.actions.setStudentPhotoAction(id, form(new Uint8Array())))).toBe("No photo was sent.");
    const big = new Uint8Array(600 * 1024);
    big.set(PNG);
    expect(failed(await m.actions.setStudentPhotoAction(id, form(big)))).toBe("That photo is over 512 KB. Try a smaller one.");
    expect((await row(id)).photoKey).toBe(first);

    stranger.use();
    expect(failed(await m.actions.setStudentPhotoAction(id, form(PNG)))).toBe("Only the student who made this profile can change it.");
    expect(failed(await m.actions.removeStudentPhotoAction(id))).toBe("Only the student who made this profile can change it.");
    expect((await row(id)).photoKey).toBe(first);

    owner.use();
    expect(failed(await m.actions.setStudentPhotoAction(id, form(PNG)))).toBeNull();
    const second = (await row(id)).photoKey!;
    made.keys.add(second);
    expect(second).not.toBe(first);
    expect(fs.existsSync(path.join(ROOT, "data/photos", first))).toBe(false);

    expect(failed(await m.actions.removeStudentPhotoAction(id))).toBeNull();
    expect((await row(id)).photoKey).toBe("");
    expect(fs.existsSync(path.join(ROOT, "data/photos", second))).toBe(false);
    expect(m.photos.photoOf(await row(id))).toBeNull();
  });

  it("sends a photo only to someone who may see the name, and a plain 404 to everyone else", async () => {
    const id = await makeStudent("Cal Route");
    owner.use();
    await m.actions.setStudentPhotoAction(id, form(PNG));
    const key = (await row(id)).photoKey!;
    made.keys.add(key);
    // Online, without the admin key: the admin page is off, so nobody gets in as the admin.
    vi.stubEnv("VERCEL", "1");

    owner.use();
    const res = await fetchPhoto(key);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("cache-control")).toBe("private, max-age=600");
    expect(Buffer.from(await res.arrayBuffer())).toEqual(Buffer.from(PNG));
    // A teammate on the shared copy sees this profile's name at the top of its shared view, so the photo too.
    stranger.use();
    expect((await fetchPhoto(key)).status).toBe(200);

    // A file name that isn't one, or one nobody has: the same 404, with nothing in it.
    for (const bad of ["../../.env.local", `${id}.png`, `${"A".repeat(32)}.png`, `${key}x`, key.replace(/\.png$/, ".svg")]) {
      const r = await fetchPhoto(bad);
      expect(r.status, bad).toBe(404);
      expect(await r.text()).toBe("Not found");
    }

    // A profile the admin page removed: nobody but the admin.
    await m.db.update(m.s.students).set({ removedAt: new Date() }).where(m.orm.eq(m.s.students.id, id));
    owner.use();
    expect((await fetchPhoto(key)).status).toBe(404);
    vi.stubEnv("VERCEL", ""); // a laptop, where the admin page is open
    expect((await fetchPhoto(key)).status).toBe(200);
    vi.stubEnv("VERCEL", "1");
    await m.db.update(m.s.students).set({ removedAt: null }).where(m.orm.eq(m.s.students.id, id));

    // Without the team passcode, nothing at all.
    vi.stubEnv("PATRON_SITE_PASSCODE", "open sesame");
    expect((await fetchPhoto(key)).status).toBe(404);
    vi.stubEnv("PATRON_SITE_PASSCODE", "");

    // An old file name stops working once the photo changes.
    vi.stubEnv("VERCEL", "");
    owner.use();
    await m.actions.setStudentPhotoAction(id, form(PNG));
    made.keys.add((await row(id)).photoKey!);
    vi.stubEnv("VERCEL", "1");
    expect((await fetchPhoto(key)).status).toBe(404);
  });
});
