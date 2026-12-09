/**
 * GitHub repo reader. Public repos named in the student's source list, and private repos the student picked through
 * Patron's GitHub App (readPrivateRepo, read with more care). Never a repo matching a private term.
 * One artifact per repo: metadata, languages, contributors and commit share, README, file tree, manifests,
 * the student's own recent commit messages, and a handful of the most telling source files.
 */
import type { FetchedArtifact, ReadContext } from "./types";
import { SkipSourceError, isBanned } from "./types";
import { PRIVATE_TREE_MAX, privateSkip, privateSkipReason } from "./private-files";
import { privateReposState } from "./github-app";

const API = "https://api.github.com";

function headers(accept = "application/vnd.github+json"): Record<string, string> {
  const h: Record<string, string> = { accept, "user-agent": "patron-reader", "x-github-api-version": "2022-11-28" };
  if (process.env.GITHUB_TOKEN) h.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  return h;
}

async function gh<T>(path: string): Promise<T | null> {
  const res = await fetch(`${API}${path}`, { headers: headers(), signal: AbortSignal.timeout(20_000) });
  if (res.status === 404 || res.status === 409 || res.status === 451) return null;
  if (!res.ok) throw new Error(`GitHub ${res.status} on ${path}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as T;
}

async function ghRaw(owner: string, repo: string, path: string, ref: string): Promise<string | null> {
  const res = await fetch(`${API}/repos/${owner}/${repo}/contents/${encodeURI(path)}?ref=${encodeURIComponent(ref)}`, {
    headers: headers("application/vnd.github.raw"),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) return null;
  return await res.text();
}

export function parseRepoLocator(locator: string): { owner: string; repo: string } {
  const s = locator
    .trim()
    .replace(/^https?:\/\/(www\.)?github\.com\//, "")
    .replace(/^github\.com\//, "")
    .replace(/\.git$/, "")
    .replace(/\/+$/, "");
  const [owner, repo] = s.split("/");
  if (!owner || !repo) throw new SkipSourceError(`Not an owner/repo locator: ${locator}`);
  return { owner, repo };
}

const CODE_EXT = /\.(ts|tsx|js|jsx|mjs|py|swift|go|rs|java|kt|c|cc|cpp|h|hpp|rb|cs|scala|ex|exs|php|m|mm|sql|ipynb|vue|svelte|dart|lua|zig|jl|r)$/i;
const MANIFESTS = /(^|\/)(package\.json|Package\.swift|requirements\.txt|pyproject\.toml|Cargo\.toml|go\.mod|Gemfile|build\.gradle(\.kts)?|pom\.xml|Podfile|composer\.json|environment\.yml|setup\.py|Dockerfile|vercel\.json|wrangler\.toml|project\.yml)$/;
const JUNK_DIR = /(^|\/)(node_modules|dist|build|out|vendor|\.next|\.git|Pods|DerivedData|__pycache__|\.venv|venv|coverage|public|assets|static|fixtures|third_party|generated|\.github|\.vscode|\.idea)(\/|$)/i;
const TEST_FILE = /(^|\/)(tests?|__tests__|spec|e2e)(\/|$)|\.(test|spec)\.\w+$|_test\.\w+$/i;
const CONFIG_FILE = /(^|\/)(\.?eslint|\.?prettier|jest|vitest|vite|webpack|babel|tsconfig|next\.config|tailwind|postcss|rollup|metro)[\w.-]*$/i;

interface TreeItem {
  path: string;
  type: "blob" | "tree";
  size?: number;
}

/** Picks the source files most likely to show what the code actually does. */
export function pickTellingFiles(tree: TreeItem[], max = 6): string[] {
  const scored = tree
    .filter((t) => t.type === "blob" && CODE_EXT.test(t.path) && !JUNK_DIR.test(t.path) && !TEST_FILE.test(t.path) && !CONFIG_FILE.test(t.path))
    .filter((t) => (t.size ?? 0) >= 600 && (t.size ?? 0) <= 60_000 && !/\.min\./.test(t.path) && !isBanned(t.path))
    .map((t) => {
      const p = t.path.toLowerCase();
      let s = 0;
      if (/(^|\/)(src|app|lib|sources|core|server|api|engine|pkg|internal|backend|agents?)\//.test(p)) s += 3;
      if (/(engine|core|service|agent|model|match|pipeline|scheduler|planner|api|server|router|store|sync|parser|solver|kernel|detector|billing|index|main|app)\.\w+$/.test(p)) s += 3;
      if (/(component|view|screen|page|style|theme|icon|constants?|types?|util|helper|mock)s?\b/.test(p)) s -= 2;
      const depth = p.split("/").length;
      s -= Math.max(0, depth - 4) * 0.5;
      s += Math.min(3, (t.size ?? 0) / 8000); // bigger files tend to hold the real logic
      return { path: t.path, s };
    })
    .sort((a, b) => b.s - a.s);
  // Spread across directories so one folder doesn't take every slot.
  const out: string[] = [];
  const perDir = new Map<string, number>();
  for (const f of scored) {
    const dir = f.path.split("/").slice(0, -1).join("/");
    if ((perDir.get(dir) ?? 0) >= 2) continue;
    perDir.set(dir, (perDir.get(dir) ?? 0) + 1);
    out.push(f.path);
    if (out.length >= max) break;
  }
  return out;
}

function clip(s: string, n: number): string {
  return s.length > n ? s.slice(0, n) + "\n[... truncated]" : s;
}

export async function readGithubRepo(locator: string, ctx: ReadContext): Promise<FetchedArtifact[]> {
  const { owner, repo } = parseRepoLocator(locator);
  if (isBanned(owner) || isBanned(repo)) throw new SkipSourceError("This repository is excluded.");

  type RepoInfo = {
    name: string; full_name: string; private: boolean; description: string | null; html_url: string; homepage: string | null;
    default_branch: string; stargazers_count: number; forks_count: number; topics?: string[]; created_at: string; pushed_at: string;
    fork: boolean; owner: { login: string; type: string }; archived: boolean;
  };
  const info = await gh<RepoInfo>(`/repos/${owner}/${repo}`);
  if (!info) throw new SkipSourceError(`Repository ${owner}/${repo} not found or not public.`);
  if (info.private) {
    // With private repos turned on, point the student at the careful door. Off, the message is the one it always was.
    throw new SkipSourceError(privateReposState().on ? "This repo is private. Use Add a private repo instead, so Patron reads it the careful way." : "Private repositories are never read.");
  }
  if (isBanned(info.name) || isBanned(info.description)) throw new SkipSourceError("This repository is excluded.");
  const ref = info.default_branch;

  const [languages, contributors, readme, treeRes] = await Promise.all([
    gh<Record<string, number>>(`/repos/${owner}/${repo}/languages`).then((x) => x ?? {}),
    gh<Array<{ login: string; contributions: number; type: string }>>(`/repos/${owner}/${repo}/contributors?per_page=100`).then((x) => x ?? []),
    ghRaw(owner, repo, "README.md", ref).then(async (r) => r ?? (await ghRaw(owner, repo, "readme.md", ref)) ?? (await ghRaw(owner, repo, "README", ref))),
    gh<{ tree: TreeItem[]; truncated: boolean }>(`/repos/${owner}/${repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`),
  ]);
  const tree = (treeRes?.tree ?? []).filter((t) => !isBanned(t.path));

  // Commit share: only the student's part counts on a team repo.
  const handles = new Set(ctx.githubHandles.map((h) => h.toLowerCase()));
  if (handles.size === 0 && info.owner.type === "User") handles.add(info.owner.login.toLowerCase());
  const humans = contributors.filter((c) => c.type !== "Bot" && !/\[bot\]$/.test(c.login));
  const totalCommits = humans.reduce((n, c) => n + c.contributions, 0);
  const studentCommits = humans.filter((c) => handles.has(c.login.toLowerCase())).reduce((n, c) => n + c.contributions, 0);
  const commitShare = totalCommits > 0 ? Math.round((studentCommits / totalCommits) * 100) / 100 : null;
  const studentLogin = humans.find((c) => handles.has(c.login.toLowerCase()))?.login ?? [...handles][0] ?? null;

  let studentCommitMessages: string[] = [];
  if (studentLogin) {
    const commits = await gh<Array<{ commit: { message: string } }>>(`/repos/${owner}/${repo}/commits?author=${encodeURIComponent(studentLogin)}&per_page=40`).catch(() => null);
    studentCommitMessages = (commits ?? [])
      .map((c) => c.commit.message.split("\n")[0].trim())
      .filter((m) => m && !/^merge (pull request|branch)/i.test(m) && !isBanned(m));
  }

  const langTotal = Object.values(languages).reduce((a, b) => a + b, 0) || 1;
  const langPct = Object.fromEntries(Object.entries(languages).map(([k, v]) => [k, Math.round((v / langTotal) * 100)]).filter(([, v]) => (v as number) > 0));

  const manifests = tree.filter((t) => t.type === "blob" && MANIFESTS.test(t.path) && !JUNK_DIR.test(t.path)).slice(0, 4);
  const telling = pickTellingFiles(tree);
  const [manifestTexts, sourceTexts] = await Promise.all([
    Promise.all(manifests.map(async (m) => ({ path: m.path, text: await ghRaw(owner, repo, m.path, ref) }))),
    Promise.all(telling.map(async (p) => ({ path: p, text: await ghRaw(owner, repo, p, ref) }))),
  ]);

  const filePaths = tree.filter((t) => t.type === "blob" && !JUNK_DIR.test(t.path)).map((t) => t.path);
  const parts: string[] = [];
  parts.push(`# Repository ${info.full_name}`);
  if (info.description) parts.push(`Description: ${info.description}`);
  if (info.homepage) parts.push(`Homepage: ${info.homepage}`);
  if (info.topics?.length) parts.push(`Topics: ${info.topics.join(", ")}`);
  parts.push(`Languages: ${Object.entries(langPct).map(([k, v]) => `${k} ${v}%`).join(", ") || "unknown"}`);
  parts.push(`Created ${info.created_at.slice(0, 10)}, last pushed ${info.pushed_at.slice(0, 10)}. Stars: ${info.stargazers_count}.`);
  if (totalCommits > 0) {
    parts.push(
      humans.length <= 1 && studentCommits === totalCommits
        ? `Contributors: 1. The student wrote all ${totalCommits} commits.`
        : `Contributors: ${humans.length}. The student wrote ${studentCommits} of ${totalCommits} commits (${Math.round((commitShare ?? 0) * 100)}%).`,
    );
  }
  if (readme) parts.push(`\n## README.md\n${clip(readme.replace(/<img[^>]*>/gi, "").replace(/!\[[^\]]*\]\([^)]*\)/g, ""), 14_000)}`);
  if (studentCommitMessages.length) parts.push(`\n## Commits by the student (most recent first)\n${studentCommitMessages.slice(0, 40).map((m) => `- ${m}`).join("\n")}`);
  if (filePaths.length) parts.push(`\n## File tree (${filePaths.length} files)\n${filePaths.slice(0, 250).join("\n")}${filePaths.length > 250 ? "\n[...]" : ""}`);
  for (const m of manifestTexts) if (m.text) parts.push(`\n## ${m.path}\n${clip(m.text, 3000)}`);
  for (const s of sourceTexts) if (s.text) parts.push(`\n## ${s.path}\n${clip(s.text, 7000)}`);

  return [
    {
      kind: "repo",
      title: info.name,
      url: info.html_url,
      text: parts.join("\n"),
      trust: "verified",
      meta: {
        owner: info.owner.login,
        repo: info.name,
        languages: langPct,
        stars: info.stargazers_count,
        forks: info.forks_count,
        contributors: humans.length,
        studentCommits,
        totalCommits,
        commitShare,
        createdAt: info.created_at,
        pushedAt: info.pushed_at,
        homepage: info.homepage,
        fork: info.fork,
        filesRead: telling,
      },
    },
  ];
}

/* ---------------- private repos ---------------- */

/** Patron can't open a private repo it could open before (taken out of the install, uninstalled, paused, deleted). */
export class NoAccessError extends SkipSourceError {
  constructor() {
    super("Patron can't open this repo anymore. Founders won't see anything from it until it's back, or you can remove it.");
    this.name = "NoAccessError";
  }
}

/** A private read that went wrong, with only the status: never a path, a repo name or a response body. */
export class PrivateReadError extends Error {
  constructor(readonly status: number) {
    super(`GitHub ${status} while reading a private repo`);
    this.name = "PrivateReadError";
  }
}

async function ghPrivate<T>(token: string, path: string): Promise<T | null> {
  const res = await fetch(`${API}${path}`, { headers: { ...headers(), authorization: `token ${token}` }, signal: AbortSignal.timeout(20_000) });
  if (res.status === 404 || res.status === 409) return null;
  if (!res.ok) throw new PrivateReadError(res.status);
  return (await res.json()) as T;
}

async function ghPrivateRaw(token: string, fullName: string, path: string, ref: string): Promise<string | null> {
  const res = await fetch(`${API}/repos/${fullName}/contents/${encodeURI(path)}?ref=${encodeURIComponent(ref)}`, {
    headers: { ...headers("application/vnd.github.raw"), authorization: `token ${token}` },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) return null;
  return await res.text();
}

/**
 * Reads a private repo the student picked, with an installation token that can open only this repo. It checks the
 * repo is the one picked, private, not a fork and on the connected account; skips files that hold keys, passwords or
 * data (src/ingest/private-files.ts); credits only commits by the connected login; caps the file list at 120 names;
 * and returns no link. The secret scan and the link redaction run when the text is stored (scrubPrivate).
 */
type PrivateRepoInfo = {
  id: number; name: string; full_name: string; private: boolean; description: string | null; default_branch: string; topics?: string[];
  created_at: string; pushed_at: string; fork: boolean; owner: { login: string; type: string };
};

/** Opens a picked private repo and checks it's the one picked, private, not a fork and on the connected account. */
async function openPrivateRepo(g: NonNullable<ReadContext["github"]>): Promise<PrivateRepoInfo> {
  const info = await ghPrivate<PrivateRepoInfo>(g.token, `/repositories/${encodeURIComponent(g.repoId)}`).catch((e) => {
    if (e instanceof PrivateReadError && (e.status === 401 || e.status === 403)) return null;
    throw e;
  });
  if (!info || String(info.id) !== g.repoId) throw new NoAccessError();
  if (isBanned(info.owner.login) || isBanned(info.name) || isBanned(info.full_name) || isBanned(info.description)) throw new SkipSourceError("This repository is excluded.");
  if (!info.private) throw new SkipSourceError("This one's public now, so add it in the box for public repos instead.");
  if (info.fork) throw new SkipSourceError("Patron doesn't read forks, because most of the code in them is someone else's.");
  if (info.owner.type !== "User" || info.owner.login.toLowerCase() !== g.login.toLowerCase()) throw new SkipSourceError("Patron only reads private repos on your own GitHub account.");
  return info;
}

const README = /^readme(\.(md|markdown|txt|rst))?$/i;

/**
 * Which files Patron would open in a private repo, from the file names alone: the README, up to four manifests and a
 * few telling source files. Files that can hold keys, data or notebooks are never opened or named (`skipped`, with
 * the reason), and paths the student unticked (`skipPaths`) are left out of everything, the file tree included,
 * without picking another file in their place.
 */
export function planPrivateFiles(all: TreeItem[], skipPaths: string[] = []) {
  const unticked = new Set(skipPaths);
  const skipped: Array<{ path: string; reason: string }> = [];
  const usable: TreeItem[] = [];
  for (const t of all) {
    if (isBanned(t.path)) continue; // a private term: never shown, not even greyed
    const why = t.type === "blob" ? privateSkip(t.path, t.size) : null;
    if (why) {
      if (!JUNK_DIR.test(t.path)) skipped.push({ path: t.path, reason: privateSkipReason(why) });
      continue;
    }
    usable.push(t);
  }
  const readme = usable.find((t) => t.type === "blob" && README.test(t.path))?.path ?? null;
  const manifests = usable.filter((t) => t.type === "blob" && MANIFESTS.test(t.path) && !JUNK_DIR.test(t.path)).slice(0, 4).map((t) => t.path);
  const telling = pickTellingFiles(usable);
  const wouldRead = [...(readme ? [readme] : []), ...manifests, ...telling];
  return {
    /** Every file Patron would open before anything is unticked, in reading order. */
    wouldRead,
    readme: readme && !unticked.has(readme) ? readme : null,
    manifests: manifests.filter((p) => !unticked.has(p)),
    telling: telling.filter((p) => !unticked.has(p)),
    tree: usable.filter((t) => !unticked.has(t.path)),
    skipped: skipped.slice(0, 60),
  };
}

/**
 * The names of the files Patron would read in a private repo the student picked, for them to untick any before
 * anything is read. Only the repo's details and its file tree are fetched: no file content, and nothing goes to a
 * model.
 */
export async function listPrivateRepoFiles(g: NonNullable<ReadContext["github"]>): Promise<{ wouldRead: string[]; skipped: Array<{ path: string; reason: string }> }> {
  const info = await openPrivateRepo(g);
  const treeRes = await ghPrivate<{ tree: TreeItem[]; truncated: boolean }>(g.token, `/repos/${info.full_name}/git/trees/${encodeURIComponent(info.default_branch)}?recursive=1`);
  const plan = planPrivateFiles(treeRes?.tree ?? []);
  return { wouldRead: plan.wouldRead, skipped: plan.skipped };
}

export async function readPrivateRepo(ctx: ReadContext): Promise<FetchedArtifact[]> {
  const g = ctx.github;
  if (!g) throw new SkipSourceError("Patron can't read this private repo yet.");
  const info = await openPrivateRepo(g);
  const full = info.full_name;
  const ref = info.default_branch;

  const [languages, contributors, treeRes] = await Promise.all([
    ghPrivate<Record<string, number>>(g.token, `/repos/${full}/languages`).then((x) => x ?? {}),
    ghPrivate<Array<{ login: string; contributions: number; type: string }>>(g.token, `/repos/${full}/contributors?per_page=100`).then((x) => x ?? []),
    ghPrivate<{ tree: TreeItem[]; truncated: boolean }>(g.token, `/repos/${full}/git/trees/${encodeURIComponent(ref)}?recursive=1`),
  ]);
  // Files Patron never opens or names (private terms, keys and secrets, data, notebooks) and any the student unticked.
  const plan = planPrivateFiles(treeRes?.tree ?? [], g.skipPaths);
  const tree = plan.tree;
  const readme = plan.readme ? await ghPrivateRaw(g.token, full, plan.readme, ref) : null;

  // Only the connected login's commits are the student's: GitHub itself confirmed that login.
  const login = g.login.toLowerCase();
  const humans = contributors.filter((c) => c.type !== "Bot" && !/\[bot\]$/.test(c.login));
  const totalCommits = humans.reduce((n, c) => n + c.contributions, 0);
  const studentCommits = humans.filter((c) => c.login.toLowerCase() === login).reduce((n, c) => n + c.contributions, 0);
  const commitShare = totalCommits > 0 ? Math.round((studentCommits / totalCommits) * 100) / 100 : null;
  const commits = await ghPrivate<Array<{ commit: { message: string } }>>(g.token, `/repos/${full}/commits?author=${encodeURIComponent(g.login)}&per_page=40`).catch(() => null);
  const studentCommitMessages = (commits ?? [])
    .map((c) => c.commit.message.split("\n")[0].trim())
    .filter((m) => m && !/^merge (pull request|branch)/i.test(m) && !isBanned(m));

  const langTotal = Object.values(languages).reduce((a, b) => a + b, 0) || 1;
  const langPct = Object.fromEntries(Object.entries(languages).map(([k, v]) => [k, Math.round((v / langTotal) * 100)]).filter(([, v]) => (v as number) > 0));

  const [manifestTexts, sourceTexts] = await Promise.all([
    Promise.all(plan.manifests.map(async (p) => ({ path: p, text: await ghPrivateRaw(g.token, full, p, ref) }))),
    Promise.all(plan.telling.map(async (p) => ({ path: p, text: await ghPrivateRaw(g.token, full, p, ref) }))),
  ]);

  const filePaths = tree.filter((t) => t.type === "blob" && !JUNK_DIR.test(t.path)).map((t) => t.path);
  const parts: string[] = [];
  parts.push(`# Private repository ${info.name}`);
  if (info.description) parts.push(`Description: ${info.description}`);
  if (info.topics?.length) parts.push(`Topics: ${info.topics.join(", ")}`);
  parts.push(`Languages: ${Object.entries(langPct).map(([k, v]) => `${k} ${v}%`).join(", ") || "unknown"}`);
  parts.push(`Created ${info.created_at.slice(0, 10)}, last pushed ${info.pushed_at.slice(0, 10)}.`);
  if (totalCommits > 0) {
    parts.push(
      humans.length <= 1 && studentCommits === totalCommits
        ? `Contributors: 1. The student wrote all ${totalCommits} commits.`
        : `Contributors: ${humans.length}. The student wrote ${studentCommits} of ${totalCommits} commits (${Math.round((commitShare ?? 0) * 100)}%).`,
    );
  }
  if (readme) parts.push(`\n## ${plan.readme}\n${clip(readme.replace(/<img[^>]*>/gi, "").replace(/!\[[^\]]*\]\([^)]*\)/g, ""), 14_000)}`);
  if (studentCommitMessages.length) parts.push(`\n## Commits by the student (most recent first)\n${studentCommitMessages.slice(0, 40).map((m) => `- ${m}`).join("\n")}`);
  if (filePaths.length) parts.push(`\n## File tree (${filePaths.length} files)\n${filePaths.slice(0, PRIVATE_TREE_MAX).join("\n")}${filePaths.length > PRIVATE_TREE_MAX ? "\n[...]" : ""}`);
  const read: string[] = readme && plan.readme ? [plan.readme] : [];
  for (const m of manifestTexts) if (m.text) {
    parts.push(`\n## ${m.path}\n${clip(m.text, 3000)}`);
    read.push(m.path);
  }
  for (const f of sourceTexts) if (f.text) {
    parts.push(`\n## ${f.path}\n${clip(f.text, 7000)}`);
    read.push(f.path);
  }

  return [
    {
      kind: "repo",
      title: info.name,
      url: null, // never a link, even for the student's own view; the source row names the repo
      text: parts.join("\n"),
      trust: "verified",
      meta: {
        private: true,
        repoId: g.repoId,
        languages: langPct,
        contributors: humans.length,
        studentCommits,
        totalCommits,
        commitShare,
        createdAt: info.created_at,
        pushedAt: info.pushed_at,
        filesRead: read,
      },
    },
  ];
}
