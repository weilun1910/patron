/**
 * Per-artifact extraction (fast model): the pieces of work an artifact shows and checkable evidence items,
 * each with a verbatim quote, status (done / planned / unclear), actor (student / team / unclear),
 * skills, capability signals and subject areas. Grounding happens right after, in code.
 */
import { z } from "zod";
import type { Ai } from "../ai/gemini";
import { EvidenceKind, SignalKey, type Trust } from "../core/types";
import { groundQuote, isGenericClaim, normalizeWithMap } from "./ground";
import { canonicalSkill, isVagueSkill } from "./skills";
import { isBanned } from "../ingest/types";
import { studentHeader } from "./credits";
import { checkPrivateExtraction } from "./private-check";
import type { PrivateIdentity } from "../core/private-evidence";

export { creditLines, nameForms } from "./credits";

export const WorkType = z.enum(["project", "experience", "writing", "course"]);
export type WorkType = z.infer<typeof WorkType>;

export const ExtractedWork = z.object({
  key: z.string().describe("short slug for this piece of work, unique within this artifact"),
  label: z.string().describe("the name the text uses: project name, 'Role at Organization', essay or paper title"),
  type: WorkType,
  summary: z.string().describe("one or two plain sentences: what it is and what the student's part was"),
  org: z.string().nullable().describe("employer, client or organization for experience; null otherwise"),
  role: z.string().nullable(),
  timeframe: z.string().nullable(),
  teamSize: z.number().nullable(),
});

const evidenceShape = {
  workKey: z.string(),
  claim: z.string().describe("one plain sentence, past tense, saying what the student did"),
  anonClaim: z.string().describe("the same claim with every project, product, company, person, school and site name replaced by a generic description"),
  quote: z.string().describe("an exact copy of one contiguous span of the text that supports the claim"),
  locator: z.string().describe("section heading or file path where the quote lives"),
  kind: EvidenceKind,
  status: z.enum(["done", "planned", "unclear"]),
  actor: z.enum(["student", "team", "unclear"]),
  skills: z.array(z.string()),
  signals: z.array(SignalKey),
  domains: z.array(z.string()),
};
const CAPS = { works: 8, evidence: 24, skills: 4, signals: 3, domains: 2 };

export const ExtractedEvidence = z.object({
  ...evidenceShape,
  skills: z.array(z.string()).max(CAPS.skills),
  signals: z.array(SignalKey).max(CAPS.signals),
  domains: z.array(z.string()).max(CAPS.domains),
});

/** The extraction result with its length limits. Its JSON form names the cache entries, so it doesn't change. */
export const ExtractOutput = z.object({
  works: z.array(ExtractedWork).max(CAPS.works),
  evidence: z.array(ExtractedEvidence).max(CAPS.evidence),
});

/**
 * What the model is sent: the same shape with no array length limits. With maxItems on the evidence array and on
 * the arrays inside each item, Gemini rejected the schema ("too many states for serving") on the first call of
 * every process; the client then re-asked in JSON mode, wasting one call per chunk. The limits are applied in code
 * (capExtract) instead.
 */
export const ExtractOutputSent = z.object({
  works: z.array(ExtractedWork),
  evidence: z.array(z.object(evidenceShape)),
});

/** Works kept per chunk in code. The schema's 8 was a limit for the model; a one-page resume can list more. */
const WORKS_KEPT = 16;

/**
 * Applies the length limits the schema used to carry: extra items are cut, never sent back for repair. Works and
 * evidence are chosen together: every work a kept item cites stays (else grounding would file that quote under
 * another work), and works no kept item cites fill the remaining places up to WORKS_KEPT.
 */
export function capExtract(o: ExtractOutput): ExtractOutput {
  const evidence = o.evidence
    .slice(0, CAPS.evidence)
    .map((e) => ({ ...e, skills: e.skills.slice(0, CAPS.skills), signals: e.signals.slice(0, CAPS.signals), domains: e.domains.slice(0, CAPS.domains) }));
  const cited = new Set(evidence.map((e) => e.workKey));
  const keep = new Set(o.works.filter((w) => cited.has(w.key)).map((w) => w.key));
  for (const w of o.works) if (keep.size < WORKS_KEPT) keep.add(w.key);
  return { works: o.works.filter((w) => keep.has(w.key)), evidence };
}
export type ExtractOutput = z.infer<typeof ExtractOutput>;
export type ExtractedEvidence = z.infer<typeof ExtractedEvidence>;

/**
 * The extraction prompt before student names were sent. Its cached answers still stand for an artifact that never
 * names the student: that prompt is byte-for-byte the same, and the named-student rule has nothing to act on.
 */
export const EXTRACT_SYSTEM_V1 = `You read one piece of a university student's work (a code repository, a web page, a document, an essay or a short self-description) and record what the student did as checkable evidence for startup founders who are hiring.

Write for a founder skimming fast. Specific beats impressive. Never praise, never guess, never describe personality.

WORKS: list each distinct piece of work the artifact shows. type is one of: project (something they built or made), experience (a job, internship, research position or client engagement), writing (an essay, post, paper or report they wrote), course (coursework). Use the name the text uses as the label. For experience, put the organization in org.

EVIDENCE: each item is one specific thing the student did.
- claim: one plain sentence in the past tense that starts with a verb and names the concrete thing and, if shown, the tool, method or result. At most 25 words. Good: "Built the calendar-matching engine in Swift." "Interviewed 40 small-business owners about late invoices." Bad: "Experienced in software development." "Demonstrates strong leadership." Never use words like passionate, skilled, strong, proficient, talented.
- anonClaim: the same claim with names removed. Replace project, product, company, client, school, person and website names with a short generic description ("a scheduling app", "a 12-person fintech startup", "a large PC maker"). Keep tools and languages (Swift, PyTorch). Turn exact large numbers into broad ones ("hundreds of users", "200+ commits").
- quote: copy one contiguous span from the text exactly, character for character: 8 to 40 words, ideally one sentence or bullet. Do not paraphrase, shorten with "...", fix typos, change capitalization or join separate sentences. If you cannot find an exact supporting span, leave the item out.
- locator: the nearest section heading, or the file path heading (lines starting with "## ") in a repository, where the quote sits.
- kind: built (made software or hardware), shipped (released to real users), measured_result (a measured outcome with a number), designed (design work), wrote (published or formal writing), researched (research or analysis), led (led people or a project), customer_work (worked directly with customers, clients or users), coursework, other.
- status: done if it happened; planned if it is future or intent ("will", "plan to", "next step", "roadmap", "TODO", "coming soon"); unclear if you can't tell.
- actor: student if the author did it ("I", a resume bullet, code in a repo where the student wrote most commits, the student's own section); team if a group did it ("we", "our team", "the team") and the student's own part is not stated; unclear otherwise. In a repository, use the commit facts: if the student wrote most commits, code and README features count as student work.
- skills: 1 to 4 concrete skills the quote shows being used: languages, frameworks, tools, methods or practices (e.g. "TypeScript", "PyTorch", "User research", "Financial modeling", "Technical writing", "A/B testing"). Use the common canonical name. Never vague skills like "problem solving", "communication" or "software development".
- signals: only when the quote itself shows it. shipped_to_users: real people outside the team used it (users, customers, downloads, launched, deployed for others). measured_impact: a measured result with a number. customer_facing: worked directly with customers, clients or users (interviews, support, sales, onboarding). self_started: the student started it on their own (a personal project, a company they founded, an unprompted open-source contribution), not an assignment. led_others: led or managed people. ai_fluency: built with or on AI or ML models (LLMs, training, evals, agents). writes_publicly: the item itself is published writing for an outside audience. depth_in_domain: deep, specialized work in one area (kernel-level debugging, published research, a hard algorithm).
- domains: 0 to 2 broad subject areas the work is about (e.g. "fintech", "developer tools", "healthcare", "AI infrastructure", "education", "games", "consumer hardware", "climate").

Coverage: extract every distinct accomplishment. A resume, case study or rich README usually gives 8 to 16 items (one per resume bullet or accomplishment is normal); a thin page gives 0 to 3. Cover every job, project, award and leadership role the artifact shows, not just the first few. One item per accomplishment; do not restate the same thing twice. Skip boilerplate such as install steps, licenses and generic dependency lists. Prefer items that show what the student personally did and what came of it.
What came of the work gets its own item, separate from the item saying it was built: who uses it now ("two of the people in that room use it daily", "the team's dashboard runs it now"), a before and after, a benchmark against something known, a count of sessions, customers or contributions. These lines often sit at the end of a section or in a table, so read tables and closing lines as carefully as the opening. For a number that lives in a table, quote the table row exactly as it appears.
Quotes from prose beat quotes from code: in a repository, quote the README, docs or the student's commit messages. Quote a code line only when the line itself plainly shows the claim (a comment or a name that says what it does), never a bare signature, declaration or import.
Awards and placings (a hackathon prize, a competition ranking) are evidence too: kind "measured_result" if a placing or number is given, with the project as the work.
Contact details were removed before you saw the text.`;

const ACTOR_END = "if the student wrote most commits, code and README features count as student work.";
const NAMED_STUDENT_RULE = `When the header has a student line, a note that says what that person did (an author-contributions note, a credits list, a README line like "A.K. built the evaluation harness" or "Sam: backend and deployment") makes that part the student's own: actor student, and results that came from that part are student work too. What the same note gives to anyone else is not the student's: actor team at most, never claimed as theirs. The student's name and initials never appear in claim or anonClaim.`;
export const EXTRACT_SYSTEM = EXTRACT_SYSTEM_V1.replace(ACTOR_END, `${ACTOR_END} ${NAMED_STUDENT_RULE}`);

/**
 * Added to the system prompt for a private repo only, so every public prompt (and its cached answer) stays as it was.
 * The claims say what the student can do and how they work, in general terms; the quote stays exact, because the
 * student's own check and the private check (src/profile/private-check.ts) depend on it.
 */
export const PRIVATE_EXTRACT_RULES = `

PRIVATE REPOSITORY: the student shared this repository on the condition that nothing gives the project away. A founder reads only the claim, never the quote, the code or the repository's name.
- claim: say what the student can do or how they work, in general terms ("Wrote integration tests for a payments backend", "Designed a Postgres schema with row-level permissions"). Never name the product, project, company, client, person, internal tool, codename, server or a feature that hasn't shipped, and give no business numbers like revenue, prices or user counts. Technical facts are fine: languages, frameworks, libraries, how many tests, which data structures or algorithms.
- anonClaim: the same as claim.
- works: label each with a general description ("A payments backend", "A course project in C"), never the repository's name or a product name. org is null. summary is general too.
- quote: still an exact copy of one span of the text. Prefer the README, docs and the student's commit messages.`;

export interface ArtifactForExtract {
  title: string;
  kind: string;
  trust: Trust;
  url: string | null;
  text: string;
  meta: Record<string, unknown>;
  /** The student's name, so a credit line that names them ("L.F. built the harness") can be read as theirs. */
  studentName?: string;
  /** GitHub handles the student linked; a credits list often names people by handle. */
  studentHandles?: string[];
  /** A private repo's source id: its cached answers carry it, so removing the source deletes them too. */
  cacheOwner?: string;
  /** Set for a private repo: general claims only, then the private check against what identifies the repo. */
  privateRepo?: { identity: PrivateIdentity };
}

export function artifactFacts(a: ArtifactForExtract): string {
  const f: string[] = [];
  const m = a.meta ?? {};
  if (a.kind === "repo") {
    if (typeof m.totalCommits === "number" && m.totalCommits > 0) {
      const share = typeof m.commitShare === "number" ? Math.round(m.commitShare * 100) : null;
      f.push(`GitHub repository. The student wrote ${m.studentCommits ?? 0} of ${m.totalCommits} commits${share !== null ? ` (${share}%)` : ""}; contributors: ${m.contributors ?? "?"}.`);
    } else f.push("GitHub repository.");
  }
  if (m.resume) f.push("This is the student's resume: their own claims about their work.");
  if (m.selfDescribed) f.push("This is the student's own short description of work that has no link.");
  if (a.trust === "verified" && a.kind !== "repo") f.push("A live page Patron read.");
  if (typeof m.liveUsers === "number") f.push(`Live users reported: ${m.liveUsers}.`);
  if (typeof m.commitShare === "number" && a.kind !== "repo") f.push(`Student's share of commits: ${Math.round(m.commitShare * 100)}%.`);
  return f.join(" ");
}

const CHUNK = 45_000;

export function chunkText(text: string, size = CHUNK): string[] {
  if (text.length <= size) return [text];
  const out: string[] = [];
  let i = 0;
  while (i < text.length) {
    let end = Math.min(text.length, i + size);
    if (end < text.length) {
      const para = text.lastIndexOf("\n\n", end);
      if (para > i + size * 0.5) end = para;
    }
    out.push(text.slice(i, end));
    i = end;
  }
  return out.slice(0, 4); // at most ~180K chars per artifact
}

/** Tells the extractor how much this artifact can support, so long pages are not summarized into a few items. */
export function coverageHint(a: ArtifactForExtract, chunk: string): string {
  const bullets = chunk.split("\n").filter((l) => /^\s*([•\-*]|\d+[.)])\s+\S/.test(l) && l.trim().length > 40).length;
  if (a.meta?.resume)
    return `This is a resume with about ${bullets} bullet lines. Make one evidence item for each bullet that states something the student did (split a bullet with two separate accomplishments into two), plus one for each award or placing. Every job, project and leadership role should have items.`;
  if (chunk.length > 3000)
    return `This text is about ${Math.round(chunk.length / 1000)}K characters. Go section by section and record every distinct accomplishment with its own exact quote; a page this long usually supports 8 or more items when it describes real work. Do not invent or repeat items to reach a number.`;
  return "";
}

export function extractPrompt(a: ArtifactForExtract, chunk: string, part?: { i: number; n: number }): string {
  return [
    `ARTIFACT`,
    `title: ${a.title}`,
    `kind: ${a.kind}`,
    `trust: ${a.trust}`,
    a.url ? `url: ${a.url}` : null,
    `facts: ${artifactFacts(a) || "none"}`,
    // Who the student is, on every chunk: the credit note is often in a different chunk from the results it covers.
    // No line naming the student, no header: the prompt stays what it was, and so does its cached answer.
    ...studentHeader(a.text, a.studentName, a.studentHandles),
    part && part.n > 1 ? `part ${part.i + 1} of ${part.n}` : null,
    `---- TEXT START ----`,
    chunk,
    `---- TEXT END ----`,
    ``,
    coverageHint(a, chunk),
    `Return the works and evidence items for this artifact.`,
  ]
    .filter((l) => l !== null)
    .join("\n");
}

export interface GroundedItem extends ExtractedEvidence {
  quote: string; // exact span from artifact text
  workLabel: string;
  workType: WorkType;
}

export interface ExtractResult {
  works: z.infer<typeof ExtractedWork>[];
  items: GroundedItem[];
  proposed: number;
  grounded: number;
  dropped: { reason: string; claim: string }[];
  /** Chunks that came back under-read and were asked once more (set by extractArtifact; empty when none were). */
  reasks?: Reask[];
}

/** One chunk asked a second time: which chunk, how many items its first read kept, and the error if the re-ask failed. */
export interface Reask {
  chunk: number;
  kept: number;
  error?: string;
}

export function extractTier(a: ArtifactForExtract): "fast" | "smart" {
  const forced = process.env.PATRON_EXTRACT_TIER;
  if (forced === "fast" || forced === "smart") return forced;
  return a.text.length > 3000 ? "smart" : "fast";
}

/**
 * The under-read guard. A chunk at least this long whose first answer keeps this many items or fewer after
 * grounding is asked once more: a 4K README read down to one line hides real results, and nothing else shows it.
 */
export const REASK_MIN_CHARS = 3000;
export const REASK_MAX_ITEMS = 2;
/** Longest kept quote repeated in the re-ask line; a longer one is cut, which is still enough to recognize it. */
const REASK_QUOTE_CHARS = 200;

export function isUnderRead(chunk: string, kept: number): boolean {
  return chunk.length >= REASK_MIN_CHARS && kept <= REASK_MAX_ITEMS;
}

/**
 * The one line added to the end of a chunk's prompt when it is asked again. It names what the first read kept so
 * it isn't repeated, and says an empty answer is fine so the model doesn't invent items to have something to say.
 */
export function reaskLine(kept: GroundedItem[], workKeys: string[]): string {
  const quote = (q: string) => {
    const one = q.replace(/\s+/g, " ").trim();
    return `"${one.length > REASK_QUOTE_CHARS ? `${one.slice(0, REASK_QUOTE_CHARS - 3).trimEnd()}...` : one}"`;
  };
  const first = kept.length
    ? `A first read of this text kept only ${kept.length} item${kept.length === 1 ? "" : "s"}: ${kept.map((k) => quote(k.quote)).join("; ")}. Do not repeat ${kept.length === 1 ? "it" : "them"}.`
    : `A first read of this text kept no items.`;
  const keys = workKeys.length ? ` Keep the work keys it used (${workKeys.join(", ")}) for the same work.` : "";
  return `${first} Go section by section, including results, tables and closing lines, and record what ${kept.length ? "else " : ""}the text shows the student doing, each with its own exact quote.${keys} If there is nothing more, an empty list is fine; do not invent items.`;
}

/** For the build log: says when a source was asked twice, and whether the second ask failed. */
export function reaskNote(reasks: Reask[] | undefined): string {
  if (!reasks?.length) return "";
  const kept = reasks.map((r) => r.kept).join(", ");
  const asked = reasks.length === 1 ? `re-asked: first read kept ${kept}` : `re-asked ${reasks.length} parts: first reads kept ${kept}`;
  const failed = reasks.filter((r) => r.error);
  const who = reasks.length === 1 ? "the re-ask failed, the first read stands" : `${failed.length} of ${reasks.length} re-asks failed, ${failed.length === 1 ? "its first read stands" : "their first reads stand"}`;
  return `, ${asked}${failed.length ? `; ${who} (${failed[0].error})` : ""}`;
}

/**
 * Runs extraction on an artifact (chunked if long), then grounds and cleans every item. A chunk that comes back
 * under-read (isUnderRead) is asked once more, never twice; both answers go through the same grounding and dedupe.
 * Every other chunk sends exactly the request it always has, so cached answers still apply.
 */
export async function extractArtifact(ai: Ai, a: ArtifactForExtract): Promise<ExtractResult> {
  const chunks = chunkText(a.text);
  const named = studentHeader(a.text, a.studentName, a.studentHandles).length > 0;
  const ask = (prompt: string, legacy: boolean) =>
    ai.json({
      purpose: "extract",
      // Long prose pages get the high-thinking tier: the fast tier summarizes them into one item per section.
      tier: extractTier(a),
      system: a.privateRepo ? EXTRACT_SYSTEM + PRIVATE_EXTRACT_RULES : EXTRACT_SYSTEM,
      ...(legacy && !a.privateRepo ? { acceptCachedFrom: [EXTRACT_SYSTEM_V1] } : {}),
      prompt,
      schema: ExtractOutputSent,
      cacheSchema: ExtractOutput,
      temperature: 0.2,
      ...(a.cacheOwner ? { cacheOwner: a.cacheOwner } : {}),
    });
  const reasks: Reask[] = [];
  const answers = await Promise.all(
    chunks.map(async (c, i) => {
      const prompt = extractPrompt(a, c, { i, n: chunks.length });
      const first = await ask(prompt, !named);
      const read = groundExtraction(a, [first]);
      if (!isUnderRead(c, read.items.length)) return { first, more: null };
      const reask: Reask = { chunk: i, kept: read.items.length };
      reasks.push(reask);
      try {
        // A new prompt, so nothing was cached for it under the old system prompt either.
        const more = await ask(`${prompt}\n${reaskLine(read.items, read.works.map((w) => w.key))}`, false);
        return { first, more };
      } catch (e) {
        reask.error = (e instanceof Error ? e.message : String(e)).slice(0, 160);
        return { first, more: null };
      }
    }),
  );
  // First reads go first, so their works and their items lead; the student reading of a repeated quote still wins.
  const outs = [...answers.map((x) => x.first), ...answers.flatMap((x) => (x.more ? [x.more] : []))];
  reasks.sort((x, y) => x.chunk - y.chunk);
  const grounded = { ...groundExtraction(a, outs), reasks };
  if (!a.privateRepo) return grounded;
  return checkPrivateExtraction(ai, grounded, { identity: a.privateRepo.identity, cacheOwner: a.cacheOwner });
}

const ACTOR_RANK: Record<ExtractedEvidence["actor"], number> = { unclear: 0, team: 1, student: 2 };

/** Pure: grounding, dedupe, banned-term and generic-claim filtering. Exported for tests. */
export function groundExtraction(a: ArtifactForExtract, rawOuts: ExtractOutput[]): ExtractResult {
  const outs = rawOuts.map(capExtract);
  const norm = normalizeWithMap(a.text);
  const works = new Map<string, z.infer<typeof ExtractedWork>>();
  for (const o of outs) for (const w of o.works) if (!isBanned(w.label) && !works.has(w.key)) works.set(w.key, w);
  const items: GroundedItem[] = [];
  const dropped: ExtractResult["dropped"] = [];
  const seenQuotes = new Map<string, number>();
  let proposed = 0;
  for (const o of outs) {
    for (const e of o.evidence) {
      proposed++;
      if (isBanned(e.claim) || isBanned(e.quote) || isBanned(e.locator) || isBanned(e.anonClaim)) {
        dropped.push({ reason: "banned", claim: e.claim });
        continue;
      }
      const g = groundQuote(a.text, e.quote, norm);
      if (!g.ok || !g.quote) {
        dropped.push({ reason: "ungrounded", claim: e.claim });
        continue;
      }
      if (isGenericClaim(e.claim)) {
        dropped.push({ reason: "generic", claim: e.claim });
        continue;
      }
      const qkey = g.quote.toLowerCase();
      const w = works.get(e.workKey) ?? [...works.values()][0];
      const skills = [...new Set(e.skills.map(canonicalSkill).filter((s) => s && !isVagueSkill(s)))];
      const item: GroundedItem = {
        ...e,
        quote: g.quote,
        claim: e.claim.trim().replace(/\s+/g, " "),
        anonClaim: e.anonClaim.trim().replace(/\s+/g, " "),
        skills,
        signals: [...new Set(e.signals)],
        domains: [...new Set(e.domains.map((d) => d.trim().toLowerCase()).filter(Boolean))],
        workLabel: w?.label ?? a.title,
        workType: w?.type ?? (a.kind === "writing" ? "writing" : "project"),
      };
      // The same quote twice (two chunks both saw a credit line): keep one, and never let "team" or "unclear"
      // shadow a reading that it is the student's own.
      const seen = seenQuotes.get(qkey);
      if (seen !== undefined) {
        if (ACTOR_RANK[item.actor] > ACTOR_RANK[items[seen].actor]) {
          dropped.push({ reason: "duplicate", claim: items[seen].claim });
          items[seen] = item;
        } else dropped.push({ reason: "duplicate", claim: e.claim });
        continue;
      }
      seenQuotes.set(qkey, items.length);
      items.push(item);
    }
  }
  // Grounded = passed the verbatim check (generic/duplicate drops are a separate quality filter).
  const grounded = proposed - dropped.filter((d) => d.reason === "ungrounded" || d.reason === "banned").length;
  return { works: [...works.values()], items, proposed, grounded, dropped };
}
