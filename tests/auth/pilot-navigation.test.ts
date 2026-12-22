/**
 * Where a signed-in pilot user can go from the first-run setup pages and their own dashboard. In the pilot, /student
 * and /startup only send someone to their own dashboard, so an "All students" or "All startups" link from those pages
 * leads back to where they are. Fictional sessions and rows, no database and no email.
 */
import fs from "node:fs";
import path from "node:path";
import { createElement, type ReactNode, isValidElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  path: "/",
  session: { email: "student@yale.edu", role: "students" as "students" | "startups" | "ocs", subjectId: null as string | null },
  student: { id: "stu_test", name: "Alex Example", email: "student@yale.edu", classYear: 2027, major: "History", isSample: false, photoKey: null },
  startup: { id: "su_test", name: "Acme", domain: "acme.co", logo: null, isSample: false, sampleOf: null },
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  usePathname: () => state.path,
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
}));
vi.mock("@/server/pilot-auth", () => ({
  pageRole: async (role: string) => {
    if (state.session.role !== role) throw new Error("NOT_FOUND");
    return state.session;
  },
  dashboardPath: (s: { role: string; subjectId: string | null }) =>
    s.role === "students" ? (s.subjectId ? `/student/${s.subjectId}` : "/student/new") : s.role === "startups" ? (s.subjectId ? `/startup/${s.subjectId}` : "/startup/new") : "/ocs",
  pilotSession: async () => state.session,
}));
vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, children, ...rest }: { href: string; children?: ReactNode }) => createElement("a", { href, ...rest }, children) };
});
vi.mock("@/components/student/onboarding-form", () => ({ OnboardingForm: () => null }));
vi.mock("@/components/startup/picker-add-startup", () => ({ AddStartupForm: () => null }));
vi.mock("@/components/student/edit-details", () => ({ EditDetails: () => null }));
vi.mock("@/components/owner-link", () => ({ ViewOnlyNote: ({ children }: { children: unknown }) => children }));
vi.mock("@/server/students", () => ({ listStudents: async () => [state.student] }));
vi.mock("@/server/startups", () => ({
  getIntrosForStudent: async () => [],
  getIntrosForStartup: async () => [],
  getStartup: async () => state.startup,
}));
vi.mock("@/server/ownership", () => ({
  studentView: async () => ({ access: "edit", owner: true }),
  startupView: async () => ({ access: "edit", owner: true, copy: false }),
  introSeer: async () => new Set(),
  ownerCheckOn: () => false,
}));

import Home from "../../src/app/page";
import { DemoHeader } from "../../src/components/demo-header";
import { Closing } from "../../src/components/home/after";
import { HeroFilm, HeroPicture } from "../../src/components/home/hero-film";
import { PilotLogin } from "../../src/components/pilot-login";
import NewStudent from "../../src/app/student/new/page";
import NewStartup from "../../src/app/startup/new/page";
import StudentLayout from "../../src/app/student/[id]/layout";
import StartupLayout from "../../src/app/startup/[id]/layout";
import { PilotHeader } from "../../src/components/pilot-header";

const ROOT = path.resolve(__dirname, "../..");
const FILES = ["src/app/student/new/page.tsx", "src/app/startup/new/page.tsx", "src/app/student/[id]/layout.tsx", "src/app/startup/[id]/layout.tsx", "src/components/pilot-header.tsx"];
const SIGN_OUT = /<form action="\/api\/auth\/logout" method="post">/;

/** How many spans are still open where the first form starts. A form inside a span is invalid HTML. */
function spansOpenAtForm(html: string): number {
  const before = html.slice(0, html.indexOf("<form"));
  return (before.match(/<span\b/g) ?? []).length - (before.match(/<\/span>/g) ?? []).length;
}

/** Every link and every bit of text in an element tree, without rendering the components in it. */
type Found = { hrefs: string[]; text: string[]; eyebrows: number };
function scan(node: unknown, found: Found = { hrefs: [], text: [], eyebrows: 0 }): Found {
  if (typeof node === "string" || typeof node === "number") found.text.push(String(node));
  else if (Array.isArray(node)) for (const n of node) scan(n, found);
  else if (isValidElement(node)) {
    const props = node.props as Record<string, unknown>;
    if (props.eyebrow != null) found.eyebrows++;
    for (const [key, value] of Object.entries(props)) {
      if (key === "className" || key === "style") continue;
      if (key === "href" && typeof value === "string") found.hrefs.push(value);
      else if (key === "items" && Array.isArray(value)) {
        for (const item of value as Array<{ href?: unknown } | null>) {
          const href = item?.href;
          if (typeof href === "string") found.hrefs.push(href);
        }
      } else scan(value, found);
    }
  }
  return found;
}

beforeEach(() => {
  state.path = "/";
  state.session = { email: "student@yale.edu", role: "students", subjectId: null };
});

describe("public entry points", () => {
  it("offers the same demo from sign-in and the film while keeping sign-in separate", () => {
    const home = renderToStaticMarkup(createElement(Home));
    const film = renderToStaticMarkup(createElement(HeroFilm, { film: { poster: null, dissolve: 0, shots: [] }, paused: true }));
    const closing = renderToStaticMarkup(createElement(Closing));
    for (const href of ["/login/students", "/login/startups", "/login/ocs", "/privacy", "/demo"]) {
      expect(home).toContain(`href="${href}"`);
    }
    for (const href of ["/demo/student?tab=setup", "/demo/student?tab=work", "/demo/startup?tab=setup", "/demo/startup?tab=role"]) {
      for (const page of [home, film, closing]) expect(page).toContain(`href="${href}"`);
    }
    for (const page of [home, film, closing]) {
      expect(page).toContain("Try student setup");
      expect(page).toContain("Try startup setup");
    }
    for (const page of [home, closing]) {
      expect(page).toContain("Open Maya’s sample profile");
      expect(page).toContain("Open the sample shortlist");
    }
    expect(film).toContain("Student setup");
    expect(film).toContain("Startup setup");
    for (const page of [home, closing]) expect(page).toContain('href="/demo/ocs"');
    expect(film).toMatch(/<a (?![^>]*aria-label)[^>]*href="\/demo\/student\?tab=work"[^>]*>Maya’s profile/);
    expect(film).toContain("Try the demo without an account.");
    expect(film).toContain("Sample shortlist");
  });

  it("keeps the four steps and secondary links together below the film", () => {
    const film = renderToStaticMarkup(createElement(HeroFilm, { film: { poster: null, dissolve: 0, shots: [] }, paused: true }));
    const picture = renderToStaticMarkup(createElement(HeroPicture));
    for (const marker of ['aria-label="How Patron works"', 'href="#how"', 'href="/demo/ocs"', 'href="#runs"']) {
      expect(picture).toContain(marker);
      expect(film).not.toContain(marker);
    }
  });

  it.each(["student", "startup", "ocs"])("links from the %s demo to the other roles, demo home and sign-in", (role) => {
    state.path = `/demo/${role}`;
    const header = renderToStaticMarkup(createElement(DemoHeader));
    for (const href of ["/", "/demo", "/demo/student?person=maya", "/demo/startup?person=maya", "/demo/ocs?person=maya"]) {
      expect(header).toContain(`href="${href}"`);
    }
    if (role === "student") expect(header).toContain('aria-label="Viewing as Maya Ferreira"');
    else expect(header).not.toContain("Maya Ferreira");
    if (role === "startup") {
      expect(header).toContain("Sample startup");
      expect(header).toContain(">Patron</p>");
      expect(header).not.toContain("aria-expanded");
    }
  });

  it.each(["students", "startups", "ocs"] as const)("keeps the separate %s sample available", (role) => {
    const html = renderToStaticMarkup(createElement(PilotLogin, { role }));
    expect(html).toContain(`href="/sample/${role}"`);
    expect(html).toContain("separate from the demo");
  });
});

describe("first-run setup pages", () => {
  it("shows a new student which account they are using and a way to switch, with no link back to a list", async () => {
    const html = renderToStaticMarkup(await NewStudent());
    expect(html).toContain("Signed in as");
    expect(html).toContain("student@yale.edu");
    expect(html).toMatch(/<form action="\/api\/auth\/logout" method="post">/);
    expect(html).toContain("Sign out and use another email");
    expect(html).not.toMatch(/href="\/student"/);
    expect(html).not.toMatch(/All students|passcode|list of students|Fill in four things/i);
    expect(html).toContain("until you publish");
    expect(html).toContain("after you approve an intro");
  });

  it("puts the sign out form in a block, never inside a span", async () => {
    for (const session of [
      { email: "student@yale.edu", role: "students" as const, subjectId: null },
      { email: "founder@acme.co", role: "startups" as const, subjectId: null },
    ]) {
      state.session = session;
      const html = renderToStaticMarkup(await (session.role === "students" ? NewStudent() : NewStartup()));
      expect(html).toMatch(/<div[^>]*><span[^>]*>Signed in as/);
      expect(spansOpenAtForm(html)).toBe(0);
    }
  });

  it("sends a student who already has a profile to it", async () => {
    state.session = { email: "student@yale.edu", role: "students", subjectId: "stu_test" };
    await expect(NewStudent()).rejects.toThrow("REDIRECT /student/stu_test");
  });

  it("tells a new founder who will share the workspace, with no link back to a list", async () => {
    state.session = { email: "founder@acme.co", role: "startups", subjectId: null };
    const html = renderToStaticMarkup(await NewStartup());
    expect(html).toContain("founder@acme.co");
    expect(html).toMatch(/<form action="\/api\/auth\/logout" method="post">/);
    expect(html).toContain("will share this workspace with you");
    expect(html).toMatch(/work email at <span[^>]*>acme\.co<\/span>/);
    expect(html).not.toMatch(/href="\/startup"/);
    expect(html).not.toMatch(/All startups|passcode/i);
  });

  it("does not describe the authorized test mailbox as a shared company domain", async () => {
    const { STARTUP_TEST_EMAIL } = await import("../../src/core/pilot-auth");
    state.session = { email: STARTUP_TEST_EMAIL, role: "startups", subjectId: null };
    const html = renderToStaticMarkup(await NewStartup());
    expect(html).toContain("Only this test account");
    expect(html).not.toContain("will share this workspace");
  });

  it("sends a founder whose domain already has a workspace to it", async () => {
    state.session = { email: "founder@acme.co", role: "startups", subjectId: "su_test" };
    await expect(NewStartup()).rejects.toThrow("REDIRECT /startup/su_test");
  });
});

describe("pilot header", () => {
  const header = (session: typeof state.session | null) => renderToStaticMarkup(PilotHeader({ session }));

  it.each([
    { email: "student@yale.edu", role: "students" as const, subjectId: null },
    { email: "founder@acme.co", role: "startups" as const, subjectId: null },
  ])("gives a new $role account sign out and no Dashboard link back to setup", (session) => {
    const html = header(session);
    expect(html).not.toContain("Dashboard");
    expect(html).not.toMatch(/href="\/(student|startup)\/new"/);
    expect(html).toMatch(SIGN_OUT);
    expect(html).toContain("Sign out");
    expect(spansOpenAtForm(html)).toBe(0);
  });

  it.each([
    [{ email: "student@yale.edu", role: "students" as const, subjectId: "stu_test" }, "/student/stu_test"],
    [{ email: "founder@acme.co", role: "startups" as const, subjectId: "su_test" }, "/startup/su_test"],
    [{ email: "ocs@yale.edu", role: "ocs" as const, subjectId: null }, "/ocs"],
  ])("links an account that has a dashboard to it", (session, href) => {
    const html = header(session);
    expect(html).toContain(`href="${href}"`);
    expect(html).toContain("Dashboard");
    expect(html).toMatch(SIGN_OUT);
  });

  it("shows no account controls before sign in", () => {
    const html = header(null);
    expect(html).not.toContain("Dashboard");
    expect(html).not.toMatch(SIGN_OUT);
  });
});

describe("dashboard layouts", () => {
  it("keeps a student's tabs on their own pages and drops the way back to a list", async () => {
    state.session = { email: "student@yale.edu", role: "students", subjectId: "stu_test" };
    const found = scan(await StudentLayout({ children: "page", params: Promise.resolve({ id: "stu_test" }) }));
    expect(found.eyebrows).toBe(0);
    expect(found.hrefs.length).toBeGreaterThan(0);
    for (const href of found.hrefs) expect(href.startsWith("/student/stu_test")).toBe(true);
    expect(found.text.join(" ")).not.toMatch(/All students/);
  });

  it("drops the way back to a list from a startup's pages", async () => {
    state.session = { email: "founder@acme.co", role: "startups", subjectId: "su_test" };
    const found = scan(await StartupLayout({ children: "page", params: Promise.resolve({ id: "su_test" }) }));
    expect(found.eyebrows).toBe(0);
    expect(found.hrefs).not.toContain("/startup");
    expect(found.text.join(" ")).not.toMatch(/All startups/);
  });
});

describe("the source", () => {
  it.each(FILES)("%s has no circular list link or passcode wording", (file) => {
    const text = fs.readFileSync(path.join(ROOT, file), "utf8");
    expect(text).not.toMatch(/href="\/(student|startup)"/);
    expect(text).not.toMatch(/All students|All startups|passcode|ownerCheckOn\(\)\s*\?/);
  });
});
