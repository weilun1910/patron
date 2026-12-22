import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PilotSession } from "@/server/pilot-auth";

const state = vi.hoisted(() => ({
  session: vi.fn<() => Promise<PilotSession | null>>(),
  password: vi.fn<() => Promise<boolean>>(),
  hash: "",
}));
vi.mock("server-only", () => ({}));
vi.mock("@/db/client", () => ({ db: {}, ready: () => { throw Error("Unexpected database call"); } }));
vi.mock("next/headers", () => ({ headers: () => new Headers({ host: "patron.example" }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({}),
  redirect: (url: string) => { throw Error("REDIRECT " + url); },
}));
vi.mock("@/server/pilot-auth", async (original) => ({
  ...await original<typeof import("@/server/pilot-auth")>(),
  pilotSession: state.session,
  hasPilotPassword: state.password,
}));
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useSyncExternalStore: () => state.hash,
}));

import { pilotLinkDelivery, requestPilotLink } from "@/server/pilot-auth";
import { PilotLogin, VerifyPilotLink } from "@/components/pilot-login";
import PasswordPage from "@/app/account/password/page";
import LoginPage from "@/app/login/[role]/page";
import { POST as requestLink } from "@/app/api/auth/request/route";
import { POST as passwordLogin } from "@/app/api/auth/password/login/route";
import { POST as passwordSetup } from "@/app/api/auth/password/setup/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { POST as verify } from "@/app/api/auth/verify/route";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("pilot account recovery", () => {
  it("lets a signed-out visitor choose a role", async () => {
    state.session.mockResolvedValue(null);
    await expect(PasswordPage()).rejects.toThrow(/^REDIRECT \/$/);
    expect(state.password).not.toHaveBeenCalled();
  });

  it.each(["students", "startups"] as const)("only shows initial password setup once for %s", async (role) => {
    state.session.mockResolvedValue({ email: "person@example.com", role, subjectId: "test" });
    state.password.mockResolvedValue(false);
    expect(renderToStaticMarkup(await PasswordPage())).toContain("Set your password");
    state.password.mockResolvedValue(true);
    await expect(PasswordPage()).rejects.toThrow("REDIRECT /" + role.slice(0, -1) + "/test");
  });

  it.each(["students", "startups"] as const)("keeps samples on %s sign-in and requires a real email at sign-up", (role) => {
    const signup = renderToStaticMarkup(createElement(PilotLogin, { role, mode: "signup", delivery: "email" }));
    expect(signup).not.toMatch(/sample|noValidate|type="password"/i);
    expect(signup).toMatch(/type="email"[^>]*required/);
    const signin = renderToStaticMarkup(createElement(PilotLogin, { role, delivery: "email" }));
    expect(signin).toContain('href="/sample/' + role + '"');
    expect(signin).toMatch(/type="password"[^>]*required/);
    expect(signin).toContain("Forgot your password?");
    if (role === "students") {
      for (const page of [signin, signup]) expect(page).toContain("same Yale email");
    }
  });

  it("reports a missing sender before and after submission without claiming delivery", async () => {
    vi.stubEnv("PATRON_APP_URL", "https://patron.example");
    vi.stubEnv("PATRON_EMAIL_PROVIDER", "resend");
    vi.stubEnv("RESEND_API_KEY", "");
    const delivery = await pilotLinkDelivery();
    expect(delivery).toBe("unavailable");
    const html = renderToStaticMarkup(createElement(PilotLogin, { role: "students", mode: "signup", delivery }));
    expect(html).toContain("can’t send email links");
    expect(html).toMatch(/type="submit"[^>]*disabled/);
    expect((await requestPilotLink("student@yale.edu", "students")).status).toBe(503);
  });

  it("offers all roles for an incomplete link and opens email mode for a replacement", async () => {
    state.hash = "incomplete";
    const page = renderToStaticMarkup(createElement(VerifyPilotLink));
    expect(page).not.toContain("Confirm sign-in");
    expect(page).toContain('href="/login/ocs"');
    vi.stubEnv("PATRON_APP_URL", "https://patron.example");
    vi.stubEnv("PATRON_EMAIL_PROVIDER", "resend");
    vi.stubEnv("RESEND_API_KEY", "test");
    vi.stubEnv("PATRON_AUTH_FROM", "test@example.com");
    for (const role of ["students", "startups"]) {
      expect(page).toContain('href="/login/' + role + '?method=link"');
      const next = await LoginPage({ params: Promise.resolve({ role }), searchParams: Promise.resolve({ method: "link" }) });
      expect(renderToStaticMarkup(next)).toContain("Send sign-in link");
    }
  });

  it("rejects missing or mismatched origins and directs the visitor to the configured site", async () => {
    const origin = "https://patron.example";
    vi.stubEnv("PATRON_APP_URL", origin);
    for (const endpoint of [requestLink, passwordLogin, passwordSetup, verify, logout]) {
      for (const bad of ["", "https://another.invalid"]) {
        const response = await endpoint(new Request(origin, { method: "POST", headers: { host: "another.invalid", ...(bad && { origin: bad }) } }));
        expect(response.status).toBe(403);
        const message = await response.text();
        expect(message).toContain(origin);
        expect(message).not.toContain("another.invalid");
      }
    }
  });

  it("distinguishes a bad link from a failed verification service", async () => {
    const origin = "https://patron.example";
    vi.stubEnv("PATRON_APP_URL", origin);
    const attempt = (token: string) => verify(new Request(origin + "/api/auth/verify", {
      method: "POST", headers: { origin }, body: JSON.stringify({ token }),
    }));
    expect((await attempt("invalid")).status).toBe(400);
    expect((await attempt("a".repeat(43))).status).toBe(503);
  });
});
