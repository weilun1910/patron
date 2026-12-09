/**
 * readPrivateRepo with a stubbed GitHub. Checks the repo is the one picked, private, not a fork, on the connected
 * account and not a private term; credits only the connected login's commits; never opens a key, data file or
 * notebook; caps the file list; returns no link; and, once scrubbed for storage, has no secret or host left.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { NoAccessError, readPrivateRepo } from "../../src/ingest/github";
import { prepareText } from "../../src/profile/build";
import { SkipSourceError, type ReadContext } from "../../src/ingest/types";

const awsKey = () => "AKIA" + "Z".repeat(16);
const HOST = "billing-api.acme-internal.io";

interface Repo {
  id: number; name: string; full_name: string; private: boolean; fork: boolean; description: string | null; default_branch: string;
  created_at: string; pushed_at: string; owner: { login: string; type: string };
}
const base: Repo = { id: 4242, name: "ledgerlite", full_name: "sam-dev/ledgerlite", private: true, fork: false, description: "Bookkeeping", default_branch: "main", created_at: "2026-02-01T00:00:00Z", pushed_at: "2026-11-01T00:00:00Z", owner: { login: "sam-dev", type: "User" } };

function stub(repo: Partial<Repo> | null = {}, extra: { files?: number; repoStatus?: number } = {}) {
  const opened: string[] = [];
  const tree = [
    { path: "README.md", type: "blob", size: 900 },
    { path: "package.json", type: "blob", size: 700 },
    { path: ".env", type: "blob", size: 120 },
    { path: ".env.example", type: "blob", size: 120 },
    { path: "config/master.key", type: "blob", size: 32 },
    { path: "data/customers.csv", type: "blob", size: 5000 },
    { path: "notebooks/explore.ipynb", type: "blob", size: 9000 },
    { path: "src/server/ledger-engine.ts", type: "blob", size: 9000 },
    ...Array.from({ length: extra.files ?? 0 }, (_, i) => ({ path: `src/lib/file${i}.ts`, type: "blob", size: 100 })),
  ];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const u = new URL(url);
    const p = u.pathname;
    const auth = (init.headers as Record<string, string>)?.authorization;
    if (auth !== "token ghs_one_repo") return new Response("{}", { status: 401 });
    const j = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status });
    if (p === "/repositories/4242") return extra.repoStatus ? j({}, extra.repoStatus) : repo === null ? j({}, 404) : j({ ...base, ...repo });
    if (p.endsWith("/languages")) return j({ TypeScript: 9000, Shell: 100 });
    if (p.endsWith("/contributors")) return j([{ login: "Sam-Dev", contributions: 120, type: "User" }, { login: "friend", contributions: 30, type: "User" }, { login: "dependabot[bot]", contributions: 9, type: "Bot" }]);
    if (p.endsWith("/commits")) {
      expect(u.searchParams.get("author")).toBe("sam-dev");
      return j([{ commit: { message: `Add retry to payouts (calls https://${HOST}/v2)\n\nbody` } }, { commit: { message: "Merge pull request #3" } }]);
    }
    if (p.includes("/git/trees/")) return j({ tree, truncated: false });
    if (p.includes("/contents/")) {
      const file = decodeURI(p.split("/contents/")[1]);
      opened.push(file);
      if (file === "README.md") return new Response(`# Ledgerlite\nTalks to ${HOST} and 10.2.3.4.\nAWS_ACCESS_KEY_ID=${awsKey()}\n`);
      if (file === "package.json") return new Response(`{"name":"ledgerlite","dependencies":{"pg":"^8"}}`);
      return new Response(`export function post(entry) {\n  const apiKey = "${"Kq" + "9".repeat(18)}";\n  return entry;\n}\n`);
    }
    return j({}, 404);
  });
  return { opened };
}

const ctx = (over: Partial<NonNullable<ReadContext["github"]>> = {}): ReadContext => ({ studentId: "stu_a", githubHandles: [], rootDir: process.cwd(), github: { token: "ghs_one_repo", login: "sam-dev", repoId: "4242", ...over } });

afterEach(() => vi.unstubAllGlobals());

describe("readPrivateRepo", () => {
  it("reads the picked repo with care", async () => {
    const { opened } = stub();
    const [a] = await readPrivateRepo(ctx());
    expect(a.url).toBeNull();
    expect(a.trust).toBe("verified");
    expect(a.meta.private).toBe(true);
    expect(a.meta.studentCommits).toBe(120); // the connected login only, matched case-insensitively
    expect(a.meta.totalCommits).toBe(150); // bots don't count
    expect(a.meta).not.toHaveProperty("owner");
    expect(a.meta).not.toHaveProperty("homepage");
    // Never opened, never named.
    for (const f of [".env", ".env.example", "config/master.key", "data/customers.csv", "notebooks/explore.ipynb"]) {
      expect(opened).not.toContain(f);
      expect(a.text).not.toContain(f);
    }
    expect(a.meta.filesRead).toEqual(["README.md", "package.json", "src/server/ledger-engine.ts"]);
    expect(a.text).not.toContain("Merge pull request");
  });

  it("leaves no secret, link, IP or host name once the text is prepared for storage and the model", async () => {
    stub();
    const [a] = await readPrivateRepo(ctx());
    const text = prepareText(a);
    expect(text).not.toContain(awsKey());
    expect(text).not.toContain("Kq" + "9".repeat(18));
    expect(text).not.toContain(HOST);
    expect(text).not.toContain("10.2.3.4");
    expect(text).toContain("[secret removed]");
    expect(text).toContain("[link removed]");
  });

  it("caps the file list at 120 names", async () => {
    stub({}, { files: 300 });
    const [a] = await readPrivateRepo(ctx());
    const tree = a.text.split("## File tree")[1].split("\n## ")[0];
    expect(tree.trim().split("\n").filter((l) => l.startsWith("src/lib/")).length).toBeLessThanOrEqual(120);
  });

  it("refuses a fork, a public repo and a repo on another account", async () => {
    stub({ fork: true });
    await expect(readPrivateRepo(ctx())).rejects.toThrow(/forks/);
    stub({ private: false });
    await expect(readPrivateRepo(ctx())).rejects.toThrow(/public now/);
    stub({ owner: { login: "acme", type: "Organization" } });
    await expect(readPrivateRepo(ctx())).rejects.toThrow(/your own GitHub account/);
  });

  it("treats a repo id that doesn't match, a 404 or a 403 as lost access", async () => {
    stub({ id: 999 });
    await expect(readPrivateRepo(ctx())).rejects.toBeInstanceOf(NoAccessError);
    stub(null);
    await expect(readPrivateRepo(ctx())).rejects.toBeInstanceOf(NoAccessError);
    stub({}, { repoStatus: 403 });
    await expect(readPrivateRepo(ctx())).rejects.toBeInstanceOf(NoAccessError);
  });

  it("refuses a repo whose name is a private term, before reading anything else", async () => {
    vi.stubEnv("PATRON_PRIVATE_TERMS", "ledgerlite");
    const { opened } = stub();
    await expect(readPrivateRepo(ctx())).rejects.toBeInstanceOf(SkipSourceError);
    expect(opened).toEqual([]);
    vi.unstubAllEnvs();
  });

  it("puts no path or repo name in the error when GitHub fails", async () => {
    stub({}, { repoStatus: 502 });
    await expect(readPrivateRepo(ctx())).rejects.toThrow("GitHub 502 while reading a private repo");
  });
});
