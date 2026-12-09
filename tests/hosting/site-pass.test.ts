import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { passToken, passTokenMatches, passcodeMatches, safeNext, sitePasscode } from "../../src/core/site-pass";
import { proxy } from "../../src/proxy";
import { POST as enter } from "../../src/app/api/enter/route";

afterEach(() => vi.unstubAllEnvs());

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined) }),
}));

const req = (path: string, init: { method?: string; cookie?: string; action?: boolean } = {}) =>
  new NextRequest(`https://patron.example${path}`, {
    method: init.method ?? "GET",
    headers: { ...(init.cookie ? { cookie: init.cookie } : {}), ...(init.action ? { "next-action": "abc" } : {}) },
  });
const passes = (res: Response) => res.headers.get("x-middleware-next") === "1";

describe("the passcode itself", () => {
  it("is off unless PATRON_SITE_PASSCODE has something in it", () => {
    expect(sitePasscode({})).toBeNull();
    expect(sitePasscode({ PATRON_SITE_PASSCODE: "  " })).toBeNull();
    expect(sitePasscode({ PATRON_SITE_PASSCODE: " blue heron " })).toBe("blue heron");
  });

  it("matches only the right passcode, ignoring spaces around it", () => {
    expect(passcodeMatches("blue heron", "blue heron")).toBe(true);
    expect(passcodeMatches(" blue heron\n", "blue heron")).toBe(true);
    expect(passcodeMatches("blue", "blue heron")).toBe(false);
    expect(passcodeMatches("", "blue heron")).toBe(false);
    expect(passcodeMatches(null, "blue heron")).toBe(false);
    expect(passcodeMatches("x".repeat(600), "x".repeat(600))).toBe(false);
  });

  it("puts a hash in the cookie, which stops working when the passcode changes", () => {
    const t = passToken("blue heron");
    expect(t).toMatch(/^[0-9a-f]{64}$/);
    expect(t).not.toContain("heron");
    expect(passTokenMatches(t, "blue heron")).toBe(true);
    expect(passTokenMatches(t, "green heron")).toBe(false);
    expect(passTokenMatches("blue heron", "blue heron")).toBe(false);
    expect(passTokenMatches(undefined, "blue heron")).toBe(false);
  });

  it("only ever sends people on to a page of this site", () => {
    expect(safeNext("/student/stu_abc?x=1")).toBe("/student/stu_abc?x=1");
    for (const bad of ["//evil.example", "/\\evil.example", "https://evil.example", "evil", "", null, "/a b", `/${"a".repeat(3000)}`]) {
      expect(safeNext(bad), String(bad)).toBe("/");
    }
  });
});

describe("the proxy", () => {
  it("lets everything through when there is no passcode", () => {
    expect(passes(proxy(req("/student/stu_abc")))).toBe(true);
    expect(passes(proxy(req("/api/upload", { method: "POST" })))).toBe(true);
  });

  it("sends a visitor without the cookie to /enter, keeping where they were going", () => {
    vi.stubEnv("PATRON_SITE_PASSCODE", "blue heron");
    const res = proxy(req("/student/stu_abc/preview?x=1"));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("https://patron.example/enter?next=%2Fstudent%2Fstu_abc%2Fpreview%3Fx%3D1");
    expect(proxy(req("/")).headers.get("location")).toBe("https://patron.example/enter");
  });

  it("answers API calls and server actions without the cookie with a 401", async () => {
    vi.stubEnv("PATRON_SITE_PASSCODE", "blue heron");
    for (const r of [req("/api/runs/run_x?owner=stu_a"), req("/api/upload", { method: "POST" }), req("/student/stu_a", { method: "POST", action: true })]) {
      const res = proxy(r);
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "Type the team passcode first." });
    }
  });

  it("lets in a browser with the right cookie, and always lets the passcode page through", () => {
    vi.stubEnv("PATRON_SITE_PASSCODE", "blue heron");
    expect(passes(proxy(req("/student/stu_abc", { cookie: `patron_site=${passToken("blue heron")}` })))).toBe(true);
    expect(passes(proxy(req("/student/stu_abc", { cookie: `patron_site=${passToken("old one")}` })))).toBe(false);
    expect(passes(proxy(req("/enter")))).toBe(true);
    expect(passes(proxy(req("/api/enter", { method: "POST" })))).toBe(true);
  });
});

describe("POST /api/enter", () => {
  const post = (fields: Record<string, string>) => {
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.set(k, v);
    return enter(new Request("https://patron.example/api/enter", { method: "POST", body: form }));
  };

  it("sets the cookie and goes on for the right passcode", async () => {
    vi.stubEnv("PATRON_SITE_PASSCODE", "blue heron");
    const res = await post({ passcode: "blue heron", next: "/startup" });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/startup");
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toContain(`patron_site=${passToken("blue heron")}`);
    expect(cookie.toLowerCase()).toContain("httponly");
  });

  it("goes back to the form for a wrong passcode, sets nothing, and never follows a link off the site", async () => {
    vi.stubEnv("PATRON_SITE_PASSCODE", "blue heron");
    vi.useFakeTimers();
    const pending = post({ passcode: "red heron", next: "//evil.example" });
    await vi.advanceTimersByTimeAsync(1000);
    const res = await pending;
    vi.useRealTimers();
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/enter?wrong=1");
    expect(res.headers.get("set-cookie")).toBeNull();
  });
});

describe("server actions", () => {
  it("refuse to run without the passcode cookie, before touching anything", async () => {
    vi.stubEnv("PATRON_SITE_PASSCODE", "blue heron");
    const { setPublishedAction } = await import("../../src/app/server-actions");
    const { loadStudentDirectory } = await import("../../src/lib/directory");
    jar.clear();
    expect(await setPublishedAction("stu_anyone", true)).toEqual({ failed: "Type the team passcode first. Reload the page to get to it." });
    expect(await loadStudentDirectory()).toEqual([]);
  });
});
