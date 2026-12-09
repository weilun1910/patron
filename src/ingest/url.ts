/**
 * URL reader: fetch, extract readable text (Readability over linkedom, no native code) and the title.
 * For a hub page (portfolio, blog index) it follows up to 8 same-site links one level deep.
 */
import { parseHTML } from "linkedom";
import { Readability } from "@mozilla/readability";
import type { FetchedArtifact } from "./types";
import { isBanned } from "./types";
import { tidyText } from "./scrub";

const UA = "Mozilla/5.0 (compatible; PatronReader/0.1; reads pages a student linked)";
const MAX_FOLLOW = 8;
const MIN_TEXT = 200;

const BLOCK = new Set([
  "P", "DIV", "SECTION", "ARTICLE", "HEADER", "FOOTER", "MAIN", "ASIDE", "LI", "UL", "OL", "TABLE", "TR", "BLOCKQUOTE", "PRE",
  "FIGURE", "FIGCAPTION", "H1", "H2", "H3", "H4", "H5", "H6", "BR", "HR", "DL", "DT", "DD", "NAV",
]);
const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "SVG", "TEMPLATE", "IFRAME", "CANVAS", "VIDEO", "AUDIO", "BUTTON", "FORM", "SELECT", "INPUT"]);

type DomNode = { nodeType: number; nodeName: string; textContent: string | null; childNodes: ArrayLike<DomNode> };

/** DOM -> text with line breaks at block boundaries and "## " before headings. */
export function nodeToText(root: DomNode): string {
  const out: string[] = [];
  const walk = (n: DomNode) => {
    if (n.nodeType === 3) {
      out.push((n.textContent ?? "").replace(/\s+/g, " "));
      return;
    }
    if (n.nodeType !== 1 && n.nodeType !== 9 && n.nodeType !== 11) return;
    const tag = n.nodeName.toUpperCase();
    if (SKIP.has(tag)) return;
    const block = BLOCK.has(tag);
    if (block) out.push("\n");
    if (/^H[1-6]$/.test(tag)) out.push("## ");
    if (tag === "LI") out.push("- ");
    for (let i = 0; i < n.childNodes.length; i++) walk(n.childNodes[i]);
    if (block) out.push("\n");
  };
  walk(root);
  return tidyText(
    out
      .join("")
      .split("\n")
      .map((l) => l.trim())
      .join("\n"),
  );
}

export interface ParsedPage {
  title: string;
  text: string;
  links: string[];
}

export function parsePage(html: string, url: string): ParsedPage {
  const { document } = parseHTML(html);
  const links: string[] = [];
  for (const a of Array.from(document.querySelectorAll("a[href]")) as Array<{ getAttribute(n: string): string | null }>) {
    const href = a.getAttribute("href");
    if (!href) continue;
    try {
      links.push(new URL(href, url).toString());
    } catch {}
  }
  const rawTitle =
    (document.querySelector('meta[property="og:title"]') as { getAttribute(n: string): string | null } | null)?.getAttribute("content") ||
    document.querySelector("title")?.textContent ||
    "";

  // Full-body text without chrome.
  const bodyClone = document.body ? (document.body.cloneNode(true) as unknown as { querySelectorAll(s: string): ArrayLike<{ remove(): void }> }) : null;
  let bodyText = "";
  if (bodyClone) {
    for (const el of Array.from(bodyClone.querySelectorAll("nav, footer, script, style, noscript, svg, [aria-hidden=true]"))) el.remove();
    bodyText = nodeToText(bodyClone as unknown as DomNode);
  }

  let readable = "";
  try {
    const { document: d2 } = parseHTML(html);
    const art = new Readability(d2 as unknown as Document, { charThreshold: 200 }).parse();
    if (art?.content) {
      const { document: d3 } = parseHTML(`<!doctype html><html><body>${art.content}</body></html>`);
      readable = nodeToText(d3.body as unknown as DomNode);
    }
  } catch {}

  // Readability can drop sections of multi-part case studies; keep the body text when it is much richer.
  const text = readable.length >= bodyText.length * 0.6 ? readable : bodyText;
  return { title: tidyText(rawTitle).slice(0, 200), text, links };
}

async function fetchHtml(url: string): Promise<{ html: string; finalUrl: string; status: number; contentType: string }> {
  const res = await fetch(url, {
    headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml" },
    redirect: "follow",
    signal: AbortSignal.timeout(20_000),
  });
  const contentType = res.headers.get("content-type") ?? "";
  const html = contentType.includes("html") || contentType === "" ? await res.text() : "";
  return { html, finalUrl: res.url || url, status: res.status, contentType };
}

function kindFor(url: string): FetchedArtifact["kind"] {
  const u = new URL(url);
  if (/substack\.com$|medium\.com$|mirror\.xyz$|ghost\.io$/.test(u.hostname) || /\/(p|posts?|blog|essays?|writing)\//.test(u.pathname)) return "writing";
  return "page";
}

function normUrl(u: string): string {
  try {
    const x = new URL(u);
    x.hash = "";
    x.search = "";
    let s = x.toString();
    if (s.endsWith("/")) s = s.slice(0, -1);
    return s.replace(/^http:/, "https:").replace("://www.", "://");
  } catch {
    return u;
  }
}

const SKIP_PATH = /\.(pdf|png|jpe?g|gif|svg|webp|mp4|mov|zip|css|js|ico|xml|json)$|\/(tag|tags|category|categories|login|signin|signup|subscribe|rss|feed|search|cart|privacy|terms|cdn-cgi)(\/|$)/i;

/** Same-site, one-level-deep candidates worth reading (case studies, posts), best first. */
export function followCandidates(pageUrl: string, links: string[], exclude: Set<string>): string[] {
  const base = new URL(pageUrl);
  const host = base.hostname.replace(/^www\./, "");
  const self = normUrl(pageUrl);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const l of links) {
    let u: URL;
    try {
      u = new URL(l);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(u.protocol)) continue;
    if (u.hostname.replace(/^www\./, "") !== host) continue;
    if (SKIP_PATH.test(u.pathname) || u.pathname === "/" || isBanned(l)) continue;
    const n = normUrl(u.toString());
    if (n === self || seen.has(n) || exclude.has(n)) continue;
    seen.add(n);
    out.push(u.toString().split("#")[0]);
  }
  // Prefer children of the current path (e.g. /work/x under /work/), then everything else.
  const prefix = base.pathname.replace(/\/$/, "");
  out.sort((a, b) => Number(new URL(b).pathname.startsWith(prefix + "/")) - Number(new URL(a).pathname.startsWith(prefix + "/")));
  return out.slice(0, MAX_FOLLOW);
}

/**
 * Reads a URL. `alreadyRead` holds normalized URLs read elsewhere in this build (other sources),
 * so a portfolio hub does not re-read case studies listed as their own sources.
 */
export async function readUrl(url: string, alreadyRead: Set<string> = new Set()): Promise<FetchedArtifact[]> {
  if (isBanned(url)) return [];
  const first = await fetchHtml(url);
  if (first.status >= 400) throw new Error(`HTTP ${first.status} for ${url}`);
  if (!first.html) throw new Error(`Not an HTML page (${first.contentType || "unknown type"})`);
  const page = parsePage(first.html, first.finalUrl);
  const artifacts: FetchedArtifact[] = [];
  const host = new URL(first.finalUrl).hostname.replace(/^www\./, "");
  alreadyRead.add(normUrl(first.finalUrl));
  alreadyRead.add(normUrl(url));

  const thin = page.text.length < MIN_TEXT;
  artifacts.push({
    kind: kindFor(first.finalUrl),
    title: page.title || host,
    url: first.finalUrl,
    text: thin ? `${page.title || host}\n${page.text}`.trim() : page.text,
    trust: "verified",
    meta: { host, live: true, httpStatus: first.status, thin, chars: page.text.length },
  });

  // Hub detection: several same-site links and not much text of its own.
  const candidates = followCandidates(first.finalUrl, page.links, alreadyRead);
  const isHub = candidates.length >= 2 && page.text.length < 6000;
  if (isHub) {
    const results = await Promise.allSettled(
      candidates.map(async (c) => {
        const r = await fetchHtml(c);
        if (r.status >= 400 || !r.html) return null;
        const n = normUrl(r.finalUrl);
        if (alreadyRead.has(n)) return null;
        alreadyRead.add(n);
        const p = parsePage(r.html, r.finalUrl);
        if (p.text.length < MIN_TEXT) return null;
        return {
          kind: kindFor(r.finalUrl),
          title: p.title || new URL(r.finalUrl).pathname,
          url: r.finalUrl,
          text: p.text,
          trust: "verified",
          meta: { host, live: true, httpStatus: r.status, followedFrom: first.finalUrl, chars: p.text.length },
        } satisfies FetchedArtifact;
      }),
    );
    for (const r of results) if (r.status === "fulfilled" && r.value) artifacts.push(r.value);
  }
  return artifacts;
}

export { normUrl };
