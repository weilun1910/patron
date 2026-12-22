import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import DemoRolePage from "@/app/demo/[role]/page";
import type { DemoSearch } from "@/components/demo/parts";

// Exercise the router and workspace with the default browser snapshot, without running the forms.
vi.mock("@/components/demo/choices", () => ({ StudentSetup: () => "Student form" }));
vi.mock("@/components/demo/student", () => ({ StudentWork: ({ person }: { person: string }) => `Work for ${person}` }));
vi.mock("@/components/demo/startup-setup", () => ({
  StartupSetup: ({ person, search }: { person: string; search: DemoSearch }) => `Startup form for ${person} with ${search.shortlist.length} matches`,
}));
vi.mock("@/components/demo/founder", () => ({ PostRole: () => "Post form", RolePage: () => "Role details" }));
vi.mock("@/components/startup/startup-home", () => ({ StartupHome: () => "Roles list" }));

async function render(role: string, query: Record<string, string | string[]>) {
  return renderToStaticMarkup(await DemoRolePage({ params: Promise.resolve({ role }), searchParams: Promise.resolve(query) }));
}

describe("walkthrough routes", () => {
  it("offers setup for Maya and keeps both profile shortcuts", async () => {
    expect(await render("student", { tab: "setup" })).toContain("Student form");
    expect(await render("student", { tab: "work" })).toContain("Work for maya");
    expect(await render("student", { tab: "setup", person: "omar" })).toContain("Work for omar");
  });

  it("opens the startup form with the sample search and keeps the existing post and shortlist routes", async () => {
    const setup = await render("startup", { tab: "setup", person: "omar" });
    expect(setup).toMatch(/Startup form for omar with [1-3] matches/);
    expect(setup).toMatch(/<a [^>]*aria-current="page"[^>]*><span[^>]*>Setup<\/span>/);
    expect(setup).toContain("Sample setup");
    expect(setup).not.toContain("aria-expanded");
    expect(await render("startup", { tab: "post" })).toContain("Post form");
    expect(await render("startup", { tab: "role" })).toContain("Role details");
  });

  it("links from Roles to setup and falls back to Roles when a tab is repeated", async () => {
    const roles = await render("startup", { person: "omar" });
    expect(roles.split('href="/demo/startup?tab=setup&amp;person=omar"')).toHaveLength(2);
    expect(roles).not.toContain("Try startup setup");
    expect(await render("startup", { tab: ["setup", "role"] })).toContain("Roles list");
  });
});
