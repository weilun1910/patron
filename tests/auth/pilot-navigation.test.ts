/**
 * Where a signed-in pilot user can go from the first-run setup pages and their own dashboard. In the pilot, /student
 * and /startup only send someone to their own dashboard, so an "All students" or "All startups" link from those pages
 * leads back to where they are. Fictional sessions and rows, no database and no email.
 */
import fs from "node:fs";
import path from "node:path";
import { isValidElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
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
  usePathname: () => "/",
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

import NewStudent from "../../src/app/student/new/page";
import NewStartup from "../../src/app/startup/new/page";
import StudentLayout from "../../src/app/student/[id]/layout";
import StartupLayout from "../../src/app/startup/[id]/layout";

const ROOT = path.resolve(__dirname, "../..");
const FILES = ["src/app/student/new/page.tsx", "src/app/startup/new/page.tsx", "src/app/student/[id]/layout.tsx", "src/app/startup/[id]/layout.tsx"];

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
  state.session = { email: "student@yale.edu", role: "students", subjectId: null };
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

  it("sends a founder whose domain already has a workspace to it", async () => {
    state.session = { email: "founder@acme.co", role: "startups", subjectId: "su_test" };
    await expect(NewStartup()).rejects.toThrow("REDIRECT /startup/su_test");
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
