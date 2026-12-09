/**
 * What a founder's side may see of work read in a private repo, in one place so the profile side and matching use the
 * same rules. A private row reaches every model that writes founder text, and every founder view, as its general
 * claim only: no quote, no lines around it, no file, no repo name, no link (founderFace). Plain code then checks the
 * finished text for words from the quote, the repo's name, its owner, its paths and private terms (privateLeaks), and
 * the last guard on every founder view clears any field that still leaks (assertNoPrivate). Nothing here logs text.
 */
import { bannedPatterns } from "../ingest/types";

/** How a founder sees the source type of private work. */
export const PRIVATE_SOURCE_TYPE = "Private repo";
/** How a model sees the source of private work, in place of a title or label. */
export const PRIVATE_SOURCE_PHRASE = "a private repo";

/** Repo and path words that identify nobody, so a repo called `backend` doesn't flag every card. Lowercase. */
const GENERIC = new Set(
  (
    "src source sources lib libs test tests spec specs index main utils util helpers helper readme license changelog contributing " +
    "app apps core server servers client clients api apis config configs configuration scripts script docs doc build dist public assets static " +
    "components component pages page models model views view controllers controller services service routes route router handlers handler " +
    "types type common shared internal pkg cmd bin web mobile ios android backend frontend fullstack package packages module modules " +
    "migrations migration schema schemas store stores hooks hook styles style theme themes layout layouts middleware middlewares " +
    "database data db engine project projects tool tools system systems platform service site website portfolio homework assignment " +
    "assignments problem problems pset psets lab labs final midterm course class notes note demo example examples sample samples starter " +
    "template templates prototype hackathon workshop tutorial practice playground sandbox experiment experiments research analysis " +
    "frontend backend infra infrastructure deploy deployment docker kubernetes terraform github workflows actions tests unit integration e2e " +
    "auth login user users account accounts admin dashboard settings profile home landing search payments payment billing api-server " +
    "python swift javascript typescript react next node golang rust java kotlin ruby rails django flask fastapi express vue svelte " +
    "main.py index.ts index.js app.py setup.py package.json readme.md"
  ).split(/\s+/),
);

export interface PrivateIdentity {
  /** Distinctive strings: owner/repo, the repo name and owner when they identify anyone, path segments, file names, private terms. */
  terms: string[];
  /** Exact quotes from private evidence, for the six-word check. */
  quotes: string[];
}

function words(s: string): string[] {
  return (s.toLowerCase().match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)?/gu) ?? []).filter(Boolean);
}

function isGenericName(name: string): boolean {
  const low = name.toLowerCase().replace(/\.[a-z0-9]{1,5}$/, "");
  if (low.length < 4 || GENERIC.has(low) || /^\d+$/.test(low)) return true;
  const parts = low.split(/[-_.\s]+/).filter(Boolean);
  return parts.length > 0 && parts.every((p) => p.length < 3 || GENERIC.has(p) || /^\d+$/.test(p));
}

/**
 * What identifies one private repo. `paths` are the files Patron read plus the evidence locators. `owner` and `repo`
 * may be null for a sample pack.
 */
export function privateIdentity(p: { owner?: string | null; repo?: string | null; paths?: string[]; quotes?: string[]; extraTerms?: string[] }): PrivateIdentity {
  const terms = new Set<string>();
  const owner = p.owner?.trim() || null;
  const repo = p.repo?.trim() || null;
  if (owner && repo) terms.add(`${owner}/${repo}`);
  if (owner && owner.length >= 3) terms.add(owner);
  if (repo && !isGenericName(repo)) terms.add(repo);
  if (repo) for (const part of repo.split(/[-_.]+/)) if (part.length >= 4 && !isGenericName(part)) terms.add(part);
  for (const path of p.paths ?? []) {
    for (const seg of path.split(/[/\\]+/)) {
      const s = seg.trim();
      if (!s || s.length < 4) continue;
      const base = s.replace(/\.[A-Za-z0-9]{1,6}$/, "");
      if (!isGenericName(s)) terms.add(s);
      if (base !== s && base.length >= 4 && !isGenericName(base)) terms.add(base);
    }
  }
  for (const t of p.extraTerms ?? []) if (t.trim().length >= 3 && !isGenericName(t)) terms.add(t.trim());
  return { terms: [...terms], quotes: (p.quotes ?? []).filter((q) => q.trim()) };
}

/**
 * What identifies a student's private repos, from what Patron stored: each private artifact's source (owner and repo
 * for a real repo), its title, the files it read and any names a sample marks, plus the quotes and locators of its
 * evidence. Used where the artifact text is gone (it's never stored for a private repo): matching and founder views.
 */
export function storedPrivateIdentity(rows: {
  artifacts: Array<{ id: string; sourceId: string; title: string; meta: unknown; isPrivate: boolean }>;
  sources: Array<{ id: string; kind: string; locator: string }>;
  evidence: Array<{ artifactId: string; quote: string; locator: string; isPrivate: boolean }>;
}): PrivateIdentity {
  const ids: PrivateIdentity[] = [];
  for (const a of rows.artifacts) {
    if (!a.isPrivate) continue;
    const src = rows.sources.find((s) => s.id === a.sourceId);
    const [owner, repo] = src?.kind === "github_repo" ? src.locator.split("/") : [null, null];
    const meta = (a.meta ?? {}) as Record<string, unknown>;
    const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
    const ev = rows.evidence.filter((e) => e.artifactId === a.id && e.isPrivate);
    ids.push(
      privateIdentity({
        owner: owner ?? null,
        repo: repo ?? (typeof meta.repo === "string" ? meta.repo : a.title),
        paths: [...strs(meta.filesRead), ...ev.map((e) => e.locator).filter(Boolean)],
        quotes: ev.map((e) => e.quote),
        extraTerms: [a.title, ...strs(meta.identifying)],
      }),
    );
  }
  return mergeIdentities(ids);
}

/** Joins several repos' identities, for a student with more than one private repo. */
export function mergeIdentities(ids: PrivateIdentity[]): PrivateIdentity {
  return { terms: [...new Set(ids.flatMap((i) => i.terms))], quotes: [...new Set(ids.flatMap((i) => i.quotes))] };
}

const RUN = 6;
function runs(ws: string[]): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i + RUN <= ws.length; i++) out.add(ws.slice(i, i + RUN).join(" "));
  return out;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export type PrivateLeak = { kind: "quote" | "name" | "term" };

/**
 * What in `text` would give a private repo away. Returns kinds only, never the matched words, so a caller can log
 * the result. Six-word runs that also appear in an approved claim from the repo are fine: the founder sees that claim.
 */
export function privateLeaks(text: string, id: PrivateIdentity, allowedClaims: string[] = []): PrivateLeak[] {
  if (!text) return [];
  const out: PrivateLeak[] = [];
  for (const t of id.terms) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(t)}(?![\\p{L}\\p{N}])`, "iu");
    if (re.test(text)) {
      out.push({ kind: "name" });
      break;
    }
  }
  if (bannedPatterns().some((re) => re.test(text))) out.push({ kind: "term" });
  if (id.quotes.length) {
    const have = runs(words(text));
    if (have.size) {
      const allowed = new Set<string>();
      for (const c of allowedClaims) for (const r of runs(words(c))) allowed.add(r);
      outer: for (const q of id.quotes) {
        for (const r of runs(words(q))) {
          if (have.has(r) && !allowed.has(r)) {
            out.push({ kind: "quote" });
            break outer;
          }
        }
      }
    }
  }
  return out;
}

export function leaksPrivate(text: string, id: PrivateIdentity, allowedClaims: string[] = []): boolean {
  return privateLeaks(text, id, allowedClaims).length > 0;
}

/**
 * The face of one evidence row that a model writing founder text, or a founder, may see. A private row keeps its
 * claim, kind, status and actor; its quote, the lines around it and its locator are emptied. Public rows are returned
 * as they are (the same object), so nothing changes for them.
 */
export function founderFace<T extends { quote: string; locator: string; context?: string; private?: boolean; isPrivate?: boolean }>(row: T): T {
  if (!row.private && !row.isPrivate) return row;
  return { ...row, quote: "", locator: "", ...("context" in row ? { context: "" } : {}) };
}

/** Repo facts a founder may see for private work: languages and commit counts. Everything else in meta is dropped. */
const PRIVATE_META_KEYS = ["languages", "studentCommits", "totalCommits", "commitShare", "contributors", "private"];

/** The face of one artifact for a model or a founder: a private one has no title, link, owner, repo or files. */
export function founderArtifact<T extends { title: string; url: string | null; meta: Record<string, unknown>; sourceLabel?: string | null; private?: boolean; isPrivate?: boolean }>(a: T): T {
  if (!a.private && !a.isPrivate && a.meta?.private !== true) return a;
  const meta: Record<string, unknown> = {};
  for (const k of PRIVATE_META_KEYS) if (k in (a.meta ?? {})) meta[k] = a.meta[k];
  meta.private = true;
  return { ...a, title: PRIVATE_SOURCE_PHRASE, url: null, meta, ...("sourceLabel" in a ? { sourceLabel: PRIVATE_SOURCE_PHRASE } : {}) };
}

/** Keys whose strings are evidence details: cleared when they leak. Other strings get a plain fallback line. */
const DETAIL_KEYS = new Set(["quote", "context", "locator", "url", "title", "artifactTitle", "sourceLabel", "label", "link", "href", "path"]);
const FALLBACK_LINE = "Patron read this work in a private repo.";

/**
 * Walks a plain object and replaces every string `bad` flags: a url, href or link becomes null, a key in `detail`
 * becomes "", and anything else becomes `fallback`. Returns the cleaned copy (the same object when nothing changed)
 * and the dotted paths it fixed, which are safe to log.
 */
function clearStrings<V>(
  view: V,
  bad: (s: string) => boolean,
  opts: { skipped: (path: string, key: string, parent: unknown) => boolean; detail: (key: string) => boolean; fallback: string },
): { view: V; fixed: string[] } {
  const fixed: string[] = [];
  const walk = (v: unknown, key: string, path: string, parent: unknown): unknown => {
    if (path && opts.skipped(path, key, parent)) return v;
    if (typeof v === "string") {
      if (!bad(v)) return v;
      fixed.push(path);
      if (key === "url" || key === "href" || key === "link") return null;
      return opts.detail(key) ? "" : opts.fallback;
    }
    if (Array.isArray(v)) return v.map((x, i) => walk(x, key, `${path}[${i}]`, parent));
    if (v && typeof v === "object" && !(v instanceof Date)) {
      const out: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) out[k] = walk(x, k, path ? `${path}.${k}` : k, v);
      return out;
    }
    return v;
  };
  const cleaned = walk(view, "", "", null) as V;
  return { view: fixed.length ? cleaned : view, fixed };
}

/**
 * The last guard on a founder view, approved or not. Walks the view and clears any string that would give a private
 * repo away: evidence details become empty (a url becomes null) and any other text becomes a plain line. It never
 * throws at the founder. It returns the cleaned copy and the dotted paths it fixed, which are safe to log.
 *
 * With no private identity it returns at once, blocked terms included: founder views get blocked terms kept out
 * upstream (src/ingest/scrub.ts drops their lines, extract and consolidate drop items that name one), and its plain
 * line would wrongly call public work private. A view that must screen blocked terms on its own whatever the
 * student's sources, like a recording, calls clearBlockedTerms as well.
 */
export function assertNoPrivate<V>(view: V, id: PrivateIdentity, allowedClaims: string[] = [], skip: string[] = []): { view: V; fixed: string[] } {
  if (!id.terms.length && !id.quotes.length) return { view, fixed: [] };
  // `skip` holds dotted paths the guard leaves alone: details the student consented to share after an intro (their
  // name and email, which may share a word with their GitHub login) and the founder's own words.
  const skipped = (path: string) => skip.some((p) => path === p || path.startsWith(`${p}.`) || path.startsWith(`${p}[`));
  const res = clearStrings(view, (v) => leaksPrivate(v, id, allowedClaims), { skipped, detail: (k) => DETAIL_KEYS.has(k), fallback: FALLBACK_LINE });
  if (res.fixed.length) console.warn(`[private] founder view guard cleared ${res.fixed.length} field(s): ${res.fixed.slice(0, 8).join(", ")}`);
  return res;
}

/** True when `text` names a blocked term (PATRON_PRIVATE_TERMS). Substring and any case, the same as isBanned. */
export function hasBlockedTerm(text: string): boolean {
  if (!text) return false;
  return bannedPatterns().some((re) => re.test(text));
}

/**
 * Clears every string in `view` that names a blocked term, whoever it belongs to and whether or not the student has a
 * private repo: it becomes "" (a url, href or link becomes null). `skip(path, key, parent)` leaves fields alone that
 * aren't text anyone wrote, like ids. With no blocked terms configured it returns at once. Returns the cleaned copy
 * and the dotted paths it fixed, which are safe to log; the words themselves are never logged.
 */
export function clearBlockedTerms<V>(view: V, skip: (path: string, key: string, parent: unknown) => boolean = () => false): { view: V; fixed: string[] } {
  if (!bannedPatterns().length) return { view, fixed: [] };
  const res = clearStrings(view, hasBlockedTerm, { skipped: skip, detail: () => true, fallback: "" });
  if (res.fixed.length) console.warn(`[private] blocked-term guard cleared ${res.fixed.length} field(s): ${res.fixed.slice(0, 8).join(", ")}`);
  return res;
}
