/**
 * Fetches a job posting from a link. Common applicant-tracking systems are read through their public JSON
 * APIs (the HTML pages are often rendered in the browser); anything else is fetched and reduced to readable text.
 */
import { parseHTML } from "linkedom";
import { Readability } from "@mozilla/readability";

export interface FetchedPosting {
  url: string;
  title: string | null;
  location: string | null;
  text: string;
}

const UA = "Mozilla/5.0 (compatible; PatronBot/0.1; job posting reader)";

async function get(url: string, accept = "text/html,application/json"): Promise<Response> {
  const res = await fetch(url, { headers: { "user-agent": UA, accept }, redirect: "follow", signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Could not open the posting (HTTP ${res.status}).`);
  return res;
}

export function htmlToText(html: string): string {
  const { document } = parseHTML(`<!doctype html><html><body>${html}</body></html>`);
  document.querySelectorAll("script,style,noscript").forEach((n: Element) => n.remove());
  document.querySelectorAll("li").forEach((li: Element) => li.prepend(document.createTextNode("- ")));
  document.querySelectorAll("br").forEach((br: Element) => br.replaceWith(document.createTextNode("\n")));
  document.querySelectorAll("p,div,li,h1,h2,h3,h4,h5,h6,section,ul,ol,tr").forEach((el: Element) => el.append(document.createTextNode("\n")));
  return (document.body?.textContent ?? "")
    .replace(/ /g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n\s*\n+/g, "\n\n")
    .split("\n")
    .map((l: string) => l.trim())
    .join("\n")
    .trim();
}

function decodeEntities(s: string): string {
  return s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
}

async function greenhouse(u: URL): Promise<FetchedPosting | null> {
  // boards.greenhouse.io/<org>/jobs/<id> or job-boards.greenhouse.io/<org>/jobs/<id>
  const m = u.pathname.match(/^\/([^/]+)\/jobs\/(\d+)/);
  const org = m?.[1] ?? u.searchParams.get("for");
  const jobId = m?.[2] ?? u.searchParams.get("token") ?? u.searchParams.get("gh_jid");
  if (!org || !jobId) return null;
  const res = await get(`https://boards-api.greenhouse.io/v1/boards/${org}/jobs/${jobId}`, "application/json");
  const j = (await res.json()) as { title?: string; location?: { name?: string }; content?: string };
  return { url: u.toString(), title: j.title ?? null, location: j.location?.name ?? null, text: htmlToText(decodeEntities(j.content ?? "")) };
}

async function lever(u: URL): Promise<FetchedPosting | null> {
  const m = u.pathname.match(/^\/([^/]+)\/([0-9a-f-]{36})/);
  if (!m) return null;
  const res = await get(`https://api.lever.co/v0/postings/${m[1]}/${m[2]}`, "application/json");
  const j = (await res.json()) as {
    text?: string;
    categories?: { location?: string; commitment?: string };
    descriptionPlain?: string;
    lists?: Array<{ text: string; content: string }>;
    additionalPlain?: string;
  };
  const lists = (j.lists ?? []).map((l) => `${l.text}\n${htmlToText(l.content)}`).join("\n\n");
  const text = [j.categories?.commitment ? `Commitment: ${j.categories.commitment}` : "", j.descriptionPlain ?? "", lists, j.additionalPlain ?? ""].filter(Boolean).join("\n\n");
  return { url: u.toString(), title: j.text ?? null, location: j.categories?.location ?? null, text };
}

async function ashby(u: URL): Promise<FetchedPosting | null> {
  const m = u.pathname.match(/^\/([^/]+)\/([0-9a-f-]{36})/);
  if (!m) return null;
  const res = await get(`https://api.ashbyhq.com/posting-api/job-board/${m[1]}?includeCompensation=false`, "application/json");
  const j = (await res.json()) as { jobs?: Array<{ id: string; title: string; location?: string; employmentType?: string; descriptionPlain?: string; descriptionHtml?: string }> };
  const job = (j.jobs ?? []).find((x) => x.id === m[2]);
  if (!job) return null;
  const text = [job.employmentType ? `Employment type: ${job.employmentType}` : "", job.descriptionPlain ?? htmlToText(job.descriptionHtml ?? "")].filter(Boolean).join("\n\n");
  return { url: u.toString(), title: job.title, location: job.location ?? null, text };
}

async function generic(u: URL): Promise<FetchedPosting> {
  const res = await get(u.toString());
  const html = await res.text();
  // JSON-LD JobPosting is the most reliable source when a page has it.
  const ld = [...html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)];
  for (const m of ld) {
    try {
      const data = JSON.parse(m[1]);
      const items = Array.isArray(data) ? data : data["@graph"] ?? [data];
      const job = items.find((x: { "@type"?: string }) => x && x["@type"] === "JobPosting");
      if (job?.description) {
        const loc = job.jobLocation?.address?.addressLocality ?? (Array.isArray(job.jobLocation) ? job.jobLocation[0]?.address?.addressLocality : null);
        return { url: u.toString(), title: job.title ?? null, location: loc ?? (job.jobLocationType === "TELECOMMUTE" ? "Remote" : null), text: htmlToText(decodeEntities(job.description)) };
      }
    } catch {
      /* ignore malformed JSON-LD */
    }
  }
  const { document } = parseHTML(html);
  const article = new Readability(document as unknown as Document).parse();
  const text = article?.content ? htmlToText(article.content) : htmlToText(html);
  if (text.length < 200) throw new Error("The page did not contain readable posting text. Paste the posting text instead.");
  return { url: u.toString(), title: article?.title ?? null, location: null, text };
}

export async function fetchPosting(url: string): Promise<FetchedPosting> {
  const u = new URL(url);
  const host = u.hostname.replace(/^www\./, "");
  let out: FetchedPosting | null = null;
  try {
    if (host.endsWith("greenhouse.io")) out = await greenhouse(u);
    else if (host === "jobs.lever.co") out = await lever(u);
    else if (host === "jobs.ashbyhq.com") out = await ashby(u);
  } catch (e) {
    console.warn("[roles] ATS API read failed, falling back to the page:", e instanceof Error ? e.message : e);
  }
  if (!out || out.text.length < 200) out = await generic(u);
  return { ...out, text: out.text.slice(0, 30_000) };
}
