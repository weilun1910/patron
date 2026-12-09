/**
 * Who may use the admin page: open on a laptop, a passcode online, and nothing at all online without a key. The key
 * here is a made-up test value. No database.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => ({ value: undefined as string | undefined }));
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

import { adminKeyMatches, adminMode, adminNext, adminToken, adminTokenMatches } from "../../src/core/admin-key";

const KEY = "made-up-test-key";

afterEach(() => {
  vi.unstubAllEnvs();
  jar.value = undefined;
});

describe("admin key", () => {
  it("is open on a laptop, asks online with a key, and is off online without one", () => {
    expect(adminMode({})).toBe("open");
    expect(adminMode({ PATRON_ADMIN_KEY: KEY })).toBe("open");
    expect(adminMode({ VERCEL: "1", PATRON_ADMIN_KEY: KEY })).toBe("passcode");
    expect(adminMode({ VERCEL: "1", PATRON_ADMIN_KEY: "   " })).toBe("off");
    expect(adminMode({ VERCEL: "1" })).toBe("off");
  });

  it("matches the key and its cookie, and nothing else", () => {
    expect(adminKeyMatches(KEY, KEY)).toBe(true);
    expect(adminKeyMatches(` ${KEY} `, KEY)).toBe(true);
    for (const wrong of ["", "made-up", `${KEY}x`, null, 42, "x".repeat(600)]) expect(adminKeyMatches(wrong, KEY)).toBe(false);
    const token = adminToken(KEY);
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(token).not.toContain(KEY);
    expect(adminTokenMatches(token, KEY)).toBe(true);
    expect(adminTokenMatches(adminToken("another"), KEY)).toBe(false);
    expect(adminTokenMatches(KEY, KEY)).toBe(false);
    expect(adminTokenMatches(undefined, KEY)).toBe(false);
  });

  it("only goes on to an admin page", () => {
    expect(adminNext("/admin/students")).toBe("/admin/students");
    expect(adminNext("/admin/activity?kind=intros")).toBe("/admin/activity?kind=intros");
    for (const bad of ["//evil.example", "/student/stu_x", "https://evil.example/admin", "/admin/enter", "/adminx", null]) expect(adminNext(bad)).toBe("/admin");
  });
});

describe("admin pages and actions", () => {
  const access = () => import("../../src/server/admin-access");

  it("on a laptop, lets everyone in", async () => {
    vi.stubEnv("VERCEL", "");
    const a = await access();
    await expect(a.adminPage()).resolves.toBeUndefined();
    await expect(a.requireAdmin()).resolves.toBeUndefined();
  });

  it("online with a key, sends pages to the passcode and refuses actions until the cookie matches", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("PATRON_ADMIN_KEY", KEY);
    const a = await access();
    await expect(a.adminPage()).rejects.toThrow("REDIRECT /admin/enter");
    await expect(a.requireAdmin()).rejects.toThrow("NOT_FOUND");
    jar.value = adminToken("an-old-key");
    await expect(a.requireAdmin()).rejects.toThrow("NOT_FOUND");
    jar.value = adminToken(KEY);
    await expect(a.adminPage()).resolves.toBeUndefined();
    await expect(a.requireAdmin()).resolves.toBeUndefined();
  });

  it("online without a key, every page and action is not found, even with an old cookie", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("PATRON_ADMIN_KEY", "");
    jar.value = adminToken(KEY);
    const a = await access();
    await expect(a.adminPage()).rejects.toThrow("NOT_FOUND");
    await expect(a.requireAdmin()).rejects.toThrow("NOT_FOUND");
    const page = (await import("../../src/app/admin/enter/page")).default;
    await expect(page({ searchParams: Promise.resolve({}) })).rejects.toThrow("NOT_FOUND");
  });
});

describe("the passcode form", () => {
  const post = async (fields: Record<string, string>) => {
    const { POST } = await import("../../src/app/api/admin/enter/route");
    const body = new FormData();
    for (const [k, v] of Object.entries(fields)) body.set(k, v);
    return POST(new Request("http://localhost/api/admin/enter", { method: "POST", body }));
  };

  it("sets an httpOnly cookie holding a hash for the right key", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("PATRON_ADMIN_KEY", KEY);
    const res = await post({ passcode: KEY, next: "/admin/activity" });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/admin/activity");
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toContain(`patron_admin=${adminToken(KEY)}`);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Secure/i);
    expect(cookie).toMatch(/SameSite=lax/i);
    expect(cookie).toContain("Path=/");
    expect(cookie).not.toContain(KEY + ";");
  });

  it("waits and goes back to the form for a wrong key", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("PATRON_ADMIN_KEY", KEY);
    const started = Date.now();
    const res = await post({ passcode: "a-wrong-guess", next: "/admin/students" });
    expect(Date.now() - started).toBeGreaterThanOrEqual(950);
    expect(res.headers.get("location")).toBe("/admin/enter?wrong=1");
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("is not found online without a key", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("PATRON_ADMIN_KEY", "");
    const res = await post({ passcode: KEY });
    expect(res.status).toBe(404);
    expect(res.headers.get("set-cookie")).toBeNull();
  });
});
