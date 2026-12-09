/**
 * Builds a recording (src/core/recording.ts) of a profile build, a re-check or a search from rows Patron already
 * keeps: sources, artifacts, evidence, graph_nodes, graph_edges, profile_runs, match_runs, candidates and run_events.
 * Nothing is stored. A recording is rebuilt on every request, so a run that is still going fills in as its rows land.
 *
 * Order and timing. A run's progress events give the real order and times. Profile builds made by the seed keep no
 * events (seed:startups clears them), so their steps follow Patron's reading order instead: sources in the order the
 * student added them, each source's artifacts in the order they were read, and quotes in the order they appear in the
 * text. Nodes follow the order a build writes them: work first, then strengths, skills and interests, each edge after
 * both its ends.
 *
 * What a run doesn't keep. A profile's rows are overwritten by the next build, so an older build replays the profile as
 * it is now. A search saves each person's levels and the evidence the judge cited as soon as that person is judged, so a
 * search still running shows them as they arrive. The ranking and the shortlist are written when it finishes.
 *
 * Admin only: a search recording holds evidence for people who never made the shortlist. Only the admin page and the
 * admin routes call this, plus `npm run record`. It has no "server-only" import so that script can use it.
 */
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db, ready } from "../db/client";
import { isCopy } from "../core/sample-copies";
import { artifacts, candidates, evidence, graphEdges, graphNodes, matchRuns, profileRuns, roles, runEvents, sources, startups, students, suggestions } from "../db/schema";
import type { RequirementResult } from "../core/types";
import { RECORDING_VERSION, REWRITTEN_NOTE, isWorkNode, nameTerms, studentAlias, type RecArtifact, type RecCited, type RecNode, type RecPerson, type RecQuote, type RecSource, type Recording, type Step } from "../core/recording";
import { assertNoPrivate, clearBlockedTerms, mergeIdentities, privateIdentity, storedPrivateIdentity, type PrivateIdentity } from "../core/private-evidence";
import { isBanned } from "../ingest/types";
import { FILTER_REASONS } from "../match/eligibility";
import { BAR, MUST_MIN_LEVEL } from "../match/score";
import { githubHandlesFromSources, toNode } from "../profile/store";

/** A run with no new event for this long has stopped (the same rule as the run route). */
const STALL_MS = 5 * 60 * 1000;

export type RunKind = "profile" | "recheck" | "search";

export interface RunListItem {
  runId: string;
  kind: RunKind;
  /** running, done or failed. A running run that has gone silent is reported as failed. */
  status: "running" | "done" | "failed";
  startedAt: string;
  finishedAt: string | null;
  /** The student (profile builds and re-checks) or the startup and role (searches). */
  student: { id: string; name: string; alias: string; isSample: boolean } | null;
  startup: { id: string; name: string; isSample: boolean; copy: boolean } | null;
  role: { id: string; title: string } | null;
}

type EventRow = { seq: number; at: Date; type: string; data: Record<string, unknown> };

/* ---------------- shared helpers ---------------- */

/** Every student's alias: their place among all students, oldest first. Stable, so one student keeps one alias. */
async function aliasMap(): Promise<Map<string, string>> {
  const rows = await db.select({ id: students.id }).from(students).orderBy(asc(students.createdAt), asc(students.id));
  return new Map(rows.map((r, i) => [r.id, studentAlias(i)]));
}

/** How a private repo shows in a recording: never its name, a file, a claim or a quote. The same words a founder sees. */
export const PRIVATE_LABEL = "Private repo";

/**
 * A student's private sources: one added as a private repo, or one anything was read from as private. Their handles,
 * names and paths stay on the server: they screen what goes out, and never go into a recording themselves.
 */
async function privateSourceIds(studentIds: string[]): Promise<Set<string>> {
  if (!studentIds.length) return new Set();
  const viaSource = await db.select({ id: sources.id }).from(sources).where(and(inArray(sources.studentId, studentIds), eq(sources.access, "private")));
  const viaArtifact = await db.select({ id: artifacts.sourceId }).from(artifacts).where(and(inArray(artifacts.studentId, studentIds), eq(artifacts.isPrivate, true)));
  return new Set([...viaSource, ...viaArtifact].map((r) => r.id));
}

const repoPath = (locator: string) => locator.replace(/^https?:\/\/(www\.)?github\.com\//, "");

/**
 * What identifies these students' private repos, for the last guard on a recording. The same rules as a founder view
 * (src/core/private-evidence.ts): owner and repo names, file paths and the private quotes themselves. A handle that
 * only shows up on a private repo is screened too, so a recording never names the owner of a repo the student kept
 * private.
 */
async function privateIdentityOf(studentIds: string[]): Promise<PrivateIdentity> {
  if (!studentIds.length) return { terms: [], quotes: [] };
  const priv = await privateSourceIds(studentIds);
  const all = await db.select({ id: sources.id, studentId: sources.studentId, kind: sources.kind, locator: sources.locator, label: sources.label }).from(sources).where(inArray(sources.studentId, studentIds));
  const privSources = all.filter((s) => priv.has(s.id));
  // Everything read from a private source counts, even when only the source carries the flag.
  const arts = (await db.select({ id: artifacts.id, sourceId: artifacts.sourceId, title: artifacts.title, meta: artifacts.meta, isPrivate: artifacts.isPrivate }).from(artifacts).where(inArray(artifacts.studentId, studentIds))).filter((a) => a.isPrivate || priv.has(a.sourceId));
  const artIds = new Set(arts.map((a) => a.id));
  const ev = (await db.select({ artifactId: evidence.artifactId, quote: evidence.quote, locator: evidence.locator, isPrivate: evidence.isPrivate }).from(evidence).where(inArray(evidence.studentId, studentIds))).filter((e) => e.isPrivate || artIds.has(e.artifactId));
  const fromRows = storedPrivateIdentity({ artifacts: arts.map((a) => ({ ...a, meta: a.meta ?? {}, isPrivate: true })), sources: privSources.map((x) => ({ ...x, locator: repoPath(x.locator) })), evidence: ev.map((e) => ({ ...e, isPrivate: true })) });
  // A quote flagged private under an artifact that isn't: its words and its file, not the artifact's name.
  const loose = ev.filter((e) => !artIds.has(e.artifactId));
  const fromEvidence = privateIdentity({ paths: loose.map((e) => e.locator).filter(Boolean), quotes: loose.map((e) => e.quote) });
  // A private source whose artifact isn't stored yet still names its repo.
  const fromSources: PrivateIdentity = { terms: privSources.flatMap((x) => [x.label, repoPath(x.locator)]).filter((t) => t && t.length >= 4), quotes: [] };
  // Handles seen only on a student's private repos. A handle that is also on a public source is already public.
  const onlyPrivate: string[] = [];
  for (const id of studentIds) {
    const mine = all.filter((s) => s.studentId === id);
    const pub = new Set(handlesOf(mine.filter((s) => !priv.has(s.id))).map((h) => h.toLowerCase()));
    for (const h of handlesOf(mine.filter((s) => priv.has(s.id)))) if (!pub.has(h.toLowerCase()) && h.length >= 3) onlyPrivate.push(h);
  }
  return mergeIdentities([fromRows, fromSources, fromEvidence, { terms: onlyPrivate, quotes: [] }]);
}

/** Fields in a recording that hold ids or fixed words rather than text anyone wrote. The blocked-term check skips them. */
const NOT_TEXT = new Set(["version", "kind", "runId", "status", "startedAt", "finishedAt", "id", "sourceId", "artifactId", "workId", "studentId", "evidenceId", "evidenceIds", "requirementId", "shortOn", "trust", "actor", "type", "signalKey", "alias", "aliases"]);
const notText = (_path: string, key: string, parent: unknown) => NOT_TEXT.has(key) || ((key === "from" || key === "to") && (parent as { kind?: string } | null)?.kind === "edge");

/** "steps[3].node.label" as the keys and indexes to walk. */
function pathParts(path: string): Array<string | number> {
  return (path.match(/[^.[\]]+/g) ?? []).map((p) => (/^\d+$/.test(p) ? Number(p) : p));
}
/** The object a dotted path ends in, and the last key: what a fix-up writes to. */
function parentOf(root: unknown, path: string): { parent: Record<string | number, unknown> | null; key: string | number } {
  const parts = pathParts(path);
  let at: unknown = root;
  for (const p of parts.slice(0, -1)) at = at == null ? null : (at as Record<string | number, unknown>)[p];
  return { parent: at && typeof at === "object" ? (at as Record<string | number, unknown>) : null, key: parts[parts.length - 1] };
}

const NEUTRAL_NODE: Record<string, string> = { signal: "A strength", skill: "A skill", interest: "Something they keep coming back to" };

/**
 * The last guard on every recording, in two passes.
 *
 * 1. Private repos: anything that would still name one is cleared, the same way a founder view is. The people's names
 *    and the words that name them are left alone, because they come from public sources only (see person()).
 * 2. Blocked terms (PATRON_PRIVATE_TERMS): every text field of every recording, whoever it is for and whether or not
 *    they have a private repo, names and masking words included. Ids and fixed words are skipped.
 *
 * A cleared field that the picture needs gets plain words back: a work card a plain name, a source a plain title.
 */
function guardPrivate(rec: Recording, id: PrivateIdentity): Recording {
  const priv = assertNoPrivate(rec, id, [], ["student", "people", "runId", "startedAt", "finishedAt", "status", "kind", "version"]);
  let view = priv.view;
  for (const path of priv.fixed) {
    const { parent, key } = parentOf(view, path);
    if (!parent) continue;
    if (/^steps\[\d+\]\.node\.label$/.test(path)) parent[key] = "Work in a private repo";
    else if (/^sources\[\d+\]\.title$/.test(path)) parent[key] = PRIVATE_LABEL;
  }

  const blocked = clearBlockedTerms(view, notText);
  view = blocked.view;
  for (const path of blocked.fixed) {
    const { parent, key } = parentOf(view, path);
    if (!parent) continue;
    if (/^steps\[\d+\]\.node\.label$/.test(path)) {
      const type = String(parent.type ?? "");
      parent[key] = isWorkNode({ type }) ? "A piece of work" : (NEUTRAL_NODE[type] ?? "Something it shows");
    } else if (/^sources\[\d+\]\.title$/.test(path)) parent[key] = "A source";
    else if (/^(student|people\[\d+\])\.name$/.test(path)) parent[key] = String(parent.alias ?? "A student");
    else if (path === "role.title") parent[key] = "A role";
    else if (path === "startup.name") parent[key] = "A startup";
    else if (/\.requirements\[\d+\]\.text$/.test(path)) parent[key] = "A requirement";
  }
  if (blocked.fixed.length) {
    // A masking word or a note that was cleared is dropped rather than kept empty.
    for (const p of [view.student, ...view.people]) if (p) p.terms = p.terms.filter(Boolean);
    view.notes = view.notes.filter(Boolean);
  }
  return view;
}

/** Handles that name the student: GitHub owners in their sources, and "owner/repo (GitHub)" in sample labels. */
function handlesOf(srcs: Array<{ kind: string; locator: string; label: string }>): string[] {
  const out = new Set(githubHandlesFromSources(srcs));
  for (const s of srcs) {
    const m = /^([\w.-]+)\/[\w.-]+\s*\(GitHub\)$/i.exec(s.label.trim());
    if (m) out.add(m[1]);
  }
  return [...out];
}

/**
 * A student as a recording holds them. `publicSources` must leave out their private repos: `terms` is the masking
 * dictionary the player uses, so a handle that only owns a private repo would travel in it.
 */
function person(stu: { id: string; name: string; email: string; isSample: boolean }, alias: string, publicSources: Array<{ kind: string; locator: string; label: string }>): RecPerson {
  return { studentId: stu.id, name: stu.name, alias, isSample: stu.isSample, terms: nameTerms({ name: stu.name, email: stu.email, handles: handlesOf(publicSources) }) };
}

/** What to call a source on screen, the way the student's own page does: a repo by its name. */
export function sourceTitle(s: { kind: string; label: string; locator: string }): string {
  if (s.kind === "github_repo") {
    const repo = s.locator.replace(/^https?:\/\/(www\.)?github\.com\//, "").replace(/\/+$/, "");
    return repo.split("/").pop() || s.label;
  }
  const gh = /^[\w.-]+\/([\w.-]+)\s*\(GitHub\)$/i.exec(s.label.trim());
  if (gh) return gh[1];
  // "Workshop paper (PDF): Retrieved but Not Used" is the paper's title; "forearm-sled (GitHub)" is the repo.
  const pdf = /\(PDF\):\s*(.+)$/i.exec(s.label.trim());
  if (pdf) return pdf[1];
  return s.label.replace(/\s*\((GitHub|PDF)\)\s*$/i, "").trim() || s.label;
}

/** What a source looks like: a sample pack is drawn as the repo, paper or page it stands for. */
export function sourceLook(s: { kind: string; label: string }): RecSource["kind"] {
  if (s.kind !== "sample_pack") return s.kind as RecSource["kind"];
  if (/\(GitHub\)\s*$/i.test(s.label)) return "github_repo";
  if (/\(PDF\)/i.test(s.label)) return "pdf";
  return "url";
}

/** A locator cleaned for display: the readable half of "raw|heading", without Markdown marks. */
export function cleanWhere(locator: string): string {
  const part = locator.includes("|") ? locator.split("|").pop()! : locator;
  const t = part.replace(/\*\*/g, "").replace(/^#+\s*/, "").replace(/\s+/g, " ").trim();
  return t.length > 90 ? `${t.slice(0, 89).trimEnd()}...` : t;
}

const CODE_FILE = /\.(ts|tsx|js|jsx|mjs|py|rs|go|swift|java|kt|c|cc|cpp|cu|h|hpp|rb|sh|sql|ipynb|m|scala|php|cs|lua|r|jl|zig|toml|ya?ml|json)$/i;

/** True when a quote comes from code (a source file in a repo), so the player sets it in the mono face. */
export function fromCode(artifactKind: string, locator: string): boolean {
  if (artifactKind !== "repo") return false;
  const file = locator.split(/[|:#\s]/)[0];
  return CODE_FILE.test(file);
}

const offset = (at: Date | null | undefined, start: Date) => (at ? Math.max(0, at.getTime() - start.getTime()) : null);

/** The quote's place in the artifact text, for reading order. Quotes that can't be found go last, by id. */
function positionIn(text: string, quote: string): number {
  if (!quote) return Number.MAX_SAFE_INTEGER;
  const i = text.indexOf(quote);
  if (i >= 0) return i;
  const j = text.toLowerCase().indexOf(quote.slice(0, 40).toLowerCase());
  return j >= 0 ? j : Number.MAX_SAFE_INTEGER;
}

async function eventsOf(runId: string): Promise<EventRow[]> {
  const rows = await db.select().from(runEvents).where(eq(runEvents.runId, runId)).orderBy(asc(runEvents.seq));
  return rows.map((r) => ({ seq: r.seq, at: r.at, type: r.type, data: (r.data ?? {}) as Record<string, unknown> }));
}

/** running unless it has gone silent for STALL_MS, which the rest of Patron treats as stopped. */
function liveStatus(status: string, lastAt: Date | null, startedAt: Date, now = Date.now()): "running" | "done" | "failed" {
  if (status === "done" || status === "failed") return status;
  return now - (lastAt ?? startedAt).getTime() > STALL_MS ? "failed" : "running";
}

/* ---------------- the run list ---------------- */

/**
 * Recent profile builds, re-checks and searches, running ones first and then newest first. Removed students and
 * startups are left out, the same as every other list.
 */
export async function recentRuns(limit = 24): Promise<RunListItem[]> {
  await ready();
  const aliases = await aliasMap();
  const prs = await db
    .select({ id: profileRuns.id, kind: profileRuns.kind, status: profileRuns.status, startedAt: profileRuns.startedAt, finishedAt: profileRuns.finishedAt, studentId: students.id, name: students.name, isSample: students.isSample })
    .from(profileRuns)
    .innerJoin(students, eq(students.id, profileRuns.studentId))
    .where(isNull(students.removedAt))
    .orderBy(desc(profileRuns.startedAt))
    .limit(limit);
  const mrs = await db
    .select({ id: matchRuns.id, status: matchRuns.status, startedAt: matchRuns.startedAt, finishedAt: matchRuns.finishedAt, roleId: roles.id, title: roles.title, startupId: startups.id, startupName: startups.name, isSample: startups.isSample, sampleOf: startups.sampleOf })
    .from(matchRuns)
    .innerJoin(roles, eq(roles.id, matchRuns.roleId))
    .innerJoin(startups, eq(startups.id, roles.startupId))
    .where(isNull(startups.removedAt))
    .orderBy(desc(matchRuns.startedAt))
    .limit(limit);
  const running = [...prs, ...mrs].filter((r) => r.status === "running").map((r) => r.id);
  const lastAt = new Map<string, Date>();
  if (running.length) {
    const rows = await db.select({ runId: runEvents.runId, at: sql<Date>`max(${runEvents.at})` }).from(runEvents).where(inArray(runEvents.runId, running)).groupBy(runEvents.runId);
    for (const r of rows) lastAt.set(r.runId, new Date(r.at));
  }
  const items: RunListItem[] = [
    ...prs.map((r) => ({
      runId: r.id,
      kind: (r.kind === "recheck" ? "recheck" : "profile") as RunKind,
      status: liveStatus(r.status, lastAt.get(r.id) ?? null, r.startedAt),
      startedAt: r.startedAt.toISOString(),
      finishedAt: r.finishedAt?.toISOString() ?? null,
      student: { id: r.studentId, name: r.name, alias: aliases.get(r.studentId) ?? studentAlias(0), isSample: r.isSample },
      startup: null,
      role: null,
    })),
    ...mrs.map((r) => ({
      runId: r.id,
      kind: "search" as RunKind,
      status: liveStatus(r.status, lastAt.get(r.id) ?? null, r.startedAt),
      startedAt: r.startedAt.toISOString(),
      finishedAt: r.finishedAt?.toISOString() ?? null,
      student: null,
      startup: { id: r.startupId, name: r.startupName, isSample: r.isSample, copy: isCopy(r) },
      role: { id: r.roleId, title: r.title },
    })),
  ];
  items.sort((a, b) => (a.status === "running" ? 0 : 1) - (b.status === "running" ? 0 : 1) || b.startedAt.localeCompare(a.startedAt));
  return items.slice(0, limit);
}

/**
 * Which run a script or a link means: a run id as it is, a student's latest finished profile build, or a role's
 * latest finished search. Null when there is none.
 */
export async function resolveRun(idOrRun: string): Promise<string | null> {
  await ready();
  const [stu] = await db.select({ id: students.id }).from(students).where(eq(students.id, idOrRun)).limit(1);
  if (stu) {
    // The latest finished build, or the latest of any when none has finished.
    const [r] = await db.select({ id: profileRuns.id }).from(profileRuns).where(and(eq(profileRuns.studentId, idOrRun), eq(profileRuns.kind, "profile"))).orderBy(sql`${profileRuns.status} = 'done' desc`, desc(profileRuns.startedAt)).limit(1);
    return r?.id ?? null;
  }
  const [role] = await db.select({ id: roles.id }).from(roles).where(eq(roles.id, idOrRun)).limit(1);
  if (role) {
    const [r] = await db.select({ id: matchRuns.id }).from(matchRuns).where(eq(matchRuns.roleId, idOrRun)).orderBy(sql`${matchRuns.status} = 'done' desc`, desc(matchRuns.startedAt)).limit(1);
    return r?.id ?? null;
  }
  return idOrRun;
}

/* ---------------- recordings ---------------- */

/** The recording of one run, or null when there is no such run. */
export async function recordRun(runId: string): Promise<Recording | null> {
  await ready();
  const [pr] = await db.select().from(profileRuns).where(eq(profileRuns.id, runId)).limit(1);
  if (pr) return recordProfile(pr);
  const [mr] = await db.select().from(matchRuns).where(eq(matchRuns.id, runId)).limit(1);
  if (mr) return recordSearch(mr);
  return null;
}

type ProfileRunRow = typeof profileRuns.$inferSelect;
type MatchRunRow = typeof matchRuns.$inferSelect;

async function recordProfile(run: ProfileRunRow): Promise<Recording | null> {
  const [stu] = await db.select().from(students).where(eq(students.id, run.studentId)).limit(1);
  if (!stu) return null;
  const events = await eventsOf(run.id);
  const status = liveStatus(run.status, events.at(-1)?.at ?? null, run.startedAt);
  const kind = run.kind === "recheck" ? "recheck" : "profile";
  const aliases = await aliasMap();

  const srcRows = (await db.select().from(sources).where(eq(sources.studentId, stu.id)).orderBy(asc(sources.createdAt), asc(sources.id))).filter((s) => !isBanned(s.label) && !isBanned(s.locator));
  const artRows = await db.select({ id: artifacts.id, sourceId: artifacts.sourceId, kind: artifacts.kind, title: artifacts.title, trust: artifacts.trust, text: artifacts.text, createdAt: artifacts.createdAt, isPrivate: artifacts.isPrivate }).from(artifacts).where(eq(artifacts.studentId, stu.id)).orderBy(asc(artifacts.createdAt), asc(artifacts.id));
  const evRows = await db.select().from(evidence).where(eq(evidence.studentId, stu.id)).orderBy(asc(evidence.createdAt), asc(evidence.id));
  const nodeRows = await db.select().from(graphNodes).where(eq(graphNodes.studentId, stu.id));
  const edgeRows = await db.select().from(graphEdges).where(eq(graphEdges.studentId, stu.id));

  // Private: a source added as a private repo, or anything read from one.
  const priv = new Set([...srcRows.filter((s) => s.access === "private").map((s) => s.id), ...artRows.filter((a) => a.isPrivate).map((a) => a.sourceId)]);
  const srcById = new Map(srcRows.map((s) => [s.id, s]));
  const artById = new Map(artRows.map((a) => [a.id, a]));
  const recSources: RecSource[] = srcRows.filter((s) => s.readAllowed || events.some((e) => e.data.sourceId === s.id)).map((s) => ({ id: s.id, kind: sourceLook(s), title: priv.has(s.id) ? PRIVATE_LABEL : sourceTitle(s), private: priv.has(s.id) }));
  const known = new Set(recSources.map((s) => s.id));

  const recArtifact = (a: (typeof artRows)[number]): RecArtifact => ({ id: a.id, sourceId: a.sourceId, kind: a.kind, title: priv.has(a.sourceId) || a.isPrivate ? PRIVATE_LABEL : a.title, trust: a.trust as RecArtifact["trust"] });
  const recQuote = (e: (typeof evRows)[number]): RecQuote | null => {
    const a = artById.get(e.artifactId);
    if (!a || !known.has(a.sourceId) || isBanned(e.quote) || isBanned(e.claim)) return null;
    const hidden = priv.has(a.sourceId) || a.isPrivate || e.isPrivate;
    return {
      id: e.id,
      artifactId: e.artifactId,
      sourceId: a.sourceId,
      claim: hidden ? "" : e.claim,
      quote: hidden ? "" : e.quote,
      where: hidden ? "" : cleanWhere(e.locator),
      kind: e.kind as RecQuote["kind"],
      trust: e.trust as RecQuote["trust"],
      status: e.status,
      actor: e.actor,
      workId: e.workNodeId,
      code: !hidden && fromCode(a.kind, e.locator),
    };
  };

  // A node as the player needs it, and which quotes stand behind it: filed under it (work), or cited by its edges.
  const removedIds = new Set(nodeRows.filter((n) => (n.meta as Record<string, unknown>)?.removed).map((n) => n.id));
  const nodeEvidence = new Map<string, Set<string>>();
  for (const e of evRows) if (e.workNodeId) (nodeEvidence.get(e.workNodeId) ?? nodeEvidence.set(e.workNodeId, new Set()).get(e.workNodeId)!).add(e.id);
  for (const ed of edgeRows) {
    const set = nodeEvidence.get(ed.toId) ?? nodeEvidence.set(ed.toId, new Set()).get(ed.toId)!;
    for (const id of ed.evidenceIds ?? []) set.add(id);
  }
  const recNode = (n: (typeof nodeRows)[number]): RecNode => {
    const g = toNode(n);
    return { id: g.id, type: g.type, label: g.label, summary: g.summary, visible: g.visible, signalKey: g.signalKey ?? null };
  };

  const steps: Step[] = [];
  const notes: string[] = [];
  const at = (d: Date | null | undefined) => offset(d, run.startedAt);
  const hasReadEvents = events.some((e) => e.type === "source.reading" || e.type === "evidence.found");

  if (hasReadEvents || (status === "running" && events.length)) {
    // Real order and times, from the run's own events.
    const nodeById = new Map(nodeRows.map((n) => [n.id, n]));
    const seenQuote = new Set<string>();
    for (const e of events) {
      const d = e.data;
      switch (e.type) {
        case "run.started":
          steps.push({ kind: "start", at: at(e.at) });
          break;
        case "source.reading":
          if (known.has(String(d.sourceId))) steps.push({ kind: "source", at: at(e.at), sourceId: String(d.sourceId) });
          break;
        case "artifact.read": {
          const a = artById.get(String(d.artifactId));
          if (a && known.has(a.sourceId)) steps.push({ kind: "artifact", at: at(e.at), artifact: recArtifact(a) });
          break;
        }
        case "evidence.found": {
          const row = evRows.find((x) => x.id === d.evidenceId);
          const q = row ? recQuote(row) : null;
          if (q && !seenQuote.has(q.id)) {
            seenQuote.add(q.id);
            steps.push({ kind: "quote", at: at(e.at), quote: q });
          }
          break;
        }
        case "source.done":
        case "source.failed":
          if (known.has(String(d.sourceId)))
            steps.push({ kind: "source.done", at: at(e.at), sourceId: String(d.sourceId), quotes: Number(d.evidence ?? 0) || 0, unchanged: d.unchanged === true, failed: e.type === "source.failed" ? String(d.message ?? "Patron couldn't read this.") : null });
          break;
        case "graph.consolidating":
          steps.push({ kind: "grouping", at: at(e.at), quotes: seenQuote.size || evRows.length });
          break;
        case "node.added": {
          const id = String((d.node as { id?: string } | undefined)?.id ?? "");
          const row = nodeById.get(id);
          if (row && !removedIds.has(id)) steps.push({ kind: "node", at: at(e.at), node: recNode(row), evidenceIds: [...(nodeEvidence.get(id) ?? [])] });
          break;
        }
        case "edge.added": {
          const ed = d.edge as { from?: string; to?: string; strength?: number; evidenceIds?: string[] } | undefined;
          if (ed?.from && ed.to) steps.push({ kind: "edge", at: at(e.at), from: ed.from, to: ed.to, strength: Number(ed.strength ?? 0.5), evidenceIds: ed.evidenceIds ?? [] });
          break;
        }
        case "summary.ready":
          steps.push({ kind: "summary", at: at(e.at) });
          break;
        case "run.finished":
          steps.push({ kind: "end", at: at(e.at), ok: true, message: null });
          break;
        case "run.failed":
          steps.push({ kind: "end", at: at(e.at), ok: false, message: String(d.message ?? "This stopped before it finished.") });
          break;
      }
    }
    if (kind === "recheck") {
      const sugg = await db.select({ kind: suggestions.kind, title: suggestions.title, payload: suggestions.payload, createdAt: suggestions.createdAt }).from(suggestions).where(eq(suggestions.studentId, stu.id)).orderBy(asc(suggestions.createdAt));
      const end = run.finishedAt ?? new Date();
      const mine = sugg.filter((s) => s.createdAt >= run.startedAt && s.createdAt <= end && !isBanned(s.title));
      const endAt = steps.findIndex((s) => s.kind === "end");
      const items: Step[] = mine.map((s) => {
        const change = SUGGESTION_KINDS.includes(s.kind as SuggestionKind) ? (s.kind as SuggestionKind) : undefined;
        // A suggestion from a private repo (or one whose source isn't known) keeps only its kind: its title can name
        // new files and work the repo's stored identity doesn't know yet.
        const sourceId = (s.payload as { sourceId?: unknown } | null)?.sourceId;
        const hidden = typeof sourceId !== "string" || priv.has(sourceId) || !srcById.has(sourceId);
        return hidden ? { kind: "suggestion", at: at(s.createdAt), title: privateSuggestionTitle(change), change, private: true } : { kind: "suggestion", at: at(s.createdAt), title: s.title, change, private: false };
      });
      steps.splice(endAt < 0 ? steps.length : endAt, 0, ...items);
    }
  } else {
    // No events kept: Patron's reading order.
    notes.push("This run kept no step-by-step timings, so the steps follow the order Patron reads in.");
    steps.push({ kind: "start", at: 0 });
    const quotesBySource = new Map<string, number>();
    for (const s of recSources) {
      const src = srcById.get(s.id)!;
      if (!src.readAllowed) continue;
      steps.push({ kind: "source", at: null, sourceId: s.id });
      let found = 0;
      for (const a of artRows.filter((x) => x.sourceId === s.id)) {
        steps.push({ kind: "artifact", at: null, artifact: recArtifact(a) });
        const qs = evRows
          .filter((e) => e.artifactId === a.id)
          .map((e) => ({ e, pos: positionIn(a.text, e.quote) }))
          .sort((x, y) => x.pos - y.pos || x.e.id.localeCompare(y.e.id));
        for (const { e } of qs) {
          const q = recQuote(e);
          if (!q) continue;
          steps.push({ kind: "quote", at: null, quote: q });
          found++;
        }
      }
      quotesBySource.set(s.id, found);
      steps.push({ kind: "source.done", at: null, sourceId: s.id, quotes: found, unchanged: false, failed: src.status === "error" ? src.error ?? "Patron couldn't read this." : null });
    }
    const total = [...quotesBySource.values()].reduce((a, b) => a + b, 0);
    if (kind === "profile") {
      steps.push({ kind: "grouping", at: null, quotes: total });
      const live = nodeRows.filter((n) => !removedIds.has(n.id));
      const weight = (id: string) => nodeEvidence.get(id)?.size ?? 0;
      const strength = (id: string) => edgeRows.filter((e) => e.toId === id).reduce((n, e) => n + e.strength, 0);
      const works = live.filter(isWorkNode).sort((a, b) => Number(b.visible) - Number(a.visible) || weight(b.id) - weight(a.id) || a.label.localeCompare(b.label));
      const typeOrder = ["signal", "skill", "interest"];
      const shows = live.filter((n) => !isWorkNode(n)).sort((a, b) => typeOrder.indexOf(a.type) - typeOrder.indexOf(b.type) || strength(b.id) - strength(a.id) || a.label.localeCompare(b.label));
      const emitted = new Set<string>();
      for (const n of [...works, ...shows]) {
        steps.push({ kind: "node", at: null, node: recNode(n), evidenceIds: [...(nodeEvidence.get(n.id) ?? [])] });
        emitted.add(n.id);
        for (const e of edgeRows) if (e.toId === n.id && emitted.has(e.fromId)) steps.push({ kind: "edge", at: null, from: e.fromId, to: e.toId, strength: e.strength, evidenceIds: e.evidenceIds ?? [] });
      }
      if (status !== "running") steps.push({ kind: "summary", at: null });
    }
    if (status !== "running") steps.push({ kind: "end", at: at(run.finishedAt), ok: status === "done", message: status === "failed" ? run.error || "This stopped before it finished." : null });
  }

  // An older build replays the profile as it is now, because the next build rewrote its rows.
  const [latest] = await db.select({ id: profileRuns.id }).from(profileRuns).where(and(eq(profileRuns.studentId, stu.id), eq(profileRuns.kind, "profile"))).orderBy(desc(profileRuns.startedAt)).limit(1);
  if (kind === "profile" && latest && latest.id !== run.id) notes.push(REWRITTEN_NOTE);

  const rec: Recording = {
    version: RECORDING_VERSION,
    kind,
    runId: run.id,
    status,
    startedAt: run.startedAt.toISOString(),
    finishedAt: run.finishedAt?.toISOString() ?? null,
    ms: run.finishedAt ? run.finishedAt.getTime() - run.startedAt.getTime() : null,
    student: person(stu, aliases.get(stu.id) ?? studentAlias(0), srcRows.filter((s) => !priv.has(s.id))),
    startup: null,
    role: null,
    people: [],
    sources: recSources,
    pool: 0,
    steps,
    notes,
  };
  return guardPrivate(rec, await privateIdentityOf([stu.id]));
}

/**
 * What a search recording can't show about itself, checked against the database before it may be written as a public
 * file (src/core/public-recording.ts checks the rest): who else was in the pool, whether the startup is a sample and
 * not a visitor's copy, whether anyone judged has a private repo, and who owns each quote the judge cited. Every
 * person in the pool must be a sample student. Returns plain reasons; empty means it may go public.
 */
export async function publicSearchProblems(runId: string): Promise<string[]> {
  await ready();
  const out: string[] = [];
  const [run] = await db.select().from(matchRuns).where(eq(matchRuns.id, runId)).limit(1);
  if (!run) return ["There's no search with that id."];
  if (run.status !== "done") out.push("The search didn't finish.");
  const [role] = await db.select().from(roles).where(eq(roles.id, run.roleId)).limit(1);
  const [su] = role ? await db.select().from(startups).where(eq(startups.id, role.startupId)).limit(1) : [];
  if (!su) out.push("The startup behind this search is gone.");
  else if (isCopy(su)) out.push("The search ran in a visitor's copy of a sample startup.");
  else if (!su.isSample) out.push("The startup is a real startup, not a sample.");

  // The pool: a search writes a row for everyone it started from, filtered or not.
  const cands = await db.select({ id: candidates.id, studentId: candidates.studentId, alias: candidates.alias, requirementResults: candidates.requirementResults, debug: candidates.debug }).from(candidates).where(eq(candidates.matchRunId, runId));
  if (cands.length < run.pool) out.push(`The search started from ${run.pool} people but only ${cands.length} are on record, so the rest can't be checked.`);
  const ids = [...new Set(cands.map((c) => c.studentId))];
  const stus = ids.length ? await db.select({ id: students.id, isSample: students.isSample }).from(students).where(inArray(students.id, ids)) : [];
  const real = ids.filter((id) => !stus.find((x) => x.id === id)?.isSample);
  if (real.length) out.push(`${real.length === 1 ? "One person" : `${real.length} people`} in the pool ${real.length === 1 ? "is" : "are"} not a sample student${real.length === 1 ? "" : "s"}, or no longer on record.`);

  // Anyone judged with a private repo, or private evidence.
  const judgedIds = [...new Set(cands.filter((c) => c.alias).map((c) => c.studentId))];
  if ((await privateSourceIds(judgedIds)).size) out.push("Someone the search judged has a private repo.");
  else if (judgedIds.length) {
    const [pe] = await db.select({ id: evidence.id }).from(evidence).where(and(inArray(evidence.studentId, judgedIds), eq(evidence.isPrivate, true))).limit(1);
    if (pe) out.push("Someone the search judged has evidence from a private repo.");
  }

  // Each quote the judge cited belongs to the person it was cited for, and is public.
  const cited = cands.flatMap((c) => [
    ...((c.requirementResults ?? []) as RequirementResult[]).flatMap((r) => r.evidenceIds.map((e) => ({ e, owner: c.studentId }))),
    ...((c.debug as { secondLook?: SecondLook } | null)?.secondLook?.looks ?? []).flatMap((l) => (l.evidenceIds ?? []).map((e) => ({ e, owner: c.studentId }))),
  ]);
  if (cited.length) {
    const rows = await db.select({ id: evidence.id, studentId: evidence.studentId, isPrivate: evidence.isPrivate, artifactId: evidence.artifactId }).from(evidence).where(inArray(evidence.id, [...new Set(cited.map((c) => c.e))]));
    if (cited.some((c) => rows.find((r) => r.id === c.e)?.studentId !== c.owner)) out.push("A quote the judge cited belongs to someone else, or is gone.");
    const arts = rows.length ? await db.select({ id: artifacts.id, isPrivate: artifacts.isPrivate }).from(artifacts).where(inArray(artifacts.id, [...new Set(rows.map((r) => r.artifactId))])) : [];
    if (rows.some((r) => r.isPrivate) || arts.some((a) => a.isPrivate)) out.push("The judge cited evidence from a private repo.");
  }
  return out;
}

const SUGGESTION_KINDS = ["new_work", "new_evidence", "new_skill", "changed_work", "stale_work"] as const;
type SuggestionKind = (typeof SUGGESTION_KINDS)[number];

/** The only title a re-check suggestion from a private repo gets: what kind of change, in plain words. */
export function privateSuggestionTitle(change: SuggestionKind | undefined): string {
  switch (change) {
    case "new_work":
      return "New work found in a private repo";
    case "new_evidence":
      return "New evidence found in a private repo";
    case "changed_work":
      return "Work updated in a private repo";
    case "new_skill":
      return "A new skill seen in a private repo";
    case "stale_work":
      return "Something no longer found in a private repo";
    default:
      return "A change found in a private repo";
  }
}

/** Would these levels clear the bar? The same rule as src/match/score.ts. */
function clearsBar(levels: Map<string, number>, reqs: Array<{ id: string; kind: string; weight: number }>): { clears: boolean; shortOn: string[] } {
  const total = reqs.reduce((n, r) => n + r.weight, 0) || 1;
  const fit = (100 * reqs.reduce((n, r) => n + r.weight * ((levels.get(r.id) ?? 0) / 3), 0)) / total;
  const shortOn = reqs.filter((r) => r.kind === "must" && (levels.get(r.id) ?? 0) < MUST_MIN_LEVEL).map((r) => r.id);
  return { clears: fit >= BAR && shortOn.length === 0, shortOn };
}

/** What a first-pass level says when a second look later raised it and replaced the judge's note and citations. */
export const FIRST_READING_NOTE = "Patron didn't keep the judge's first reading here. A second look raised it later.";

type SecondLook = { lift?: string[]; looks?: Array<{ requirementId: string; lifted: boolean; passage?: string; evidenceIds?: string[] }> };

async function recordSearch(run: MatchRunRow): Promise<Recording | null> {
  const [role] = await db.select().from(roles).where(eq(roles.id, run.roleId)).limit(1);
  if (!role) return null;
  const [su] = await db.select().from(startups).where(eq(startups.id, role.startupId)).limit(1);
  const events = await eventsOf(run.id);
  const status = liveStatus(run.status, events.at(-1)?.at ?? null, run.startedAt);
  const at = (d: Date | null | undefined) => offset(d, run.startedAt);

  const reqs = ((run.stats as { requirements?: Array<{ id: string; text: string; kind: "must" | "nice"; weight: number }> })?.requirements ?? role.spec.requirements ?? []).map((r) => ({ id: r.id, text: r.text, kind: r.kind, weight: r.weight }));
  const cands = await db.select().from(candidates).where(eq(candidates.matchRunId, run.id)).orderBy(asc(candidates.rank), asc(candidates.id));
  const judged = cands.filter((c) => c.alias);
  const byAlias = new Map(judged.map((c) => [c.alias, c]));

  // The people behind the aliases, and the words that would name them.
  const ids = [...new Set(judged.map((c) => c.studentId))];
  const stuRows = ids.length ? await db.select().from(students).where(inArray(students.id, ids)) : [];
  const srcRows = ids.length ? await db.select({ id: sources.id, studentId: sources.studentId, kind: sources.kind, locator: sources.locator, label: sources.label }).from(sources).where(inArray(sources.studentId, ids)) : [];
  const privSrc = await privateSourceIds(ids);
  const people: RecPerson[] = [];
  for (const c of judged) {
    const s = stuRows.find((x) => x.id === c.studentId);
    if (s) people.push(person(s, c.alias, srcRows.filter((x) => x.studentId === s.id && !privSrc.has(x.id))));
  }

  // The evidence the judge cited, and the words a second look found.
  const citedIds = new Set<string>();
  for (const c of judged) {
    for (const r of (c.requirementResults ?? []) as RequirementResult[]) for (const id of r.evidenceIds) citedIds.add(id);
    for (const l of ((c.debug as { secondLook?: SecondLook } | null)?.secondLook?.looks ?? [])) for (const id of l.evidenceIds ?? []) citedIds.add(id);
  }
  const evRows = citedIds.size ? await db.select({ id: evidence.id, artifactId: evidence.artifactId, quote: evidence.quote, claim: evidence.claim, locator: evidence.locator, trust: evidence.trust, isPrivate: evidence.isPrivate }).from(evidence).where(inArray(evidence.id, [...citedIds])) : [];
  const artIds = [...new Set(evRows.map((e) => e.artifactId))];
  const artRows = artIds.length ? await db.select({ id: artifacts.id, sourceId: artifacts.sourceId, kind: artifacts.kind, title: artifacts.title, isPrivate: artifacts.isPrivate }).from(artifacts).where(inArray(artifacts.id, artIds)) : [];
  const srcIds = [...new Set(artRows.map((a) => a.sourceId))];
  const priv = new Set(srcIds.length ? (await db.select({ id: sources.id }).from(sources).where(and(inArray(sources.id, srcIds), eq(sources.access, "private")))).map((r) => r.id) : []);
  const cite = (id: string): RecCited | null => {
    const e = evRows.find((x) => x.id === id);
    const a = e ? artRows.find((x) => x.id === e.artifactId) : undefined;
    if (!e || !a || isBanned(e.quote) || isBanned(e.claim) || isBanned(a.title)) return null;
    const hidden = priv.has(a.sourceId) || a.isPrivate || e.isPrivate;
    return { evidenceId: e.id, quote: hidden ? "" : e.quote, claim: hidden ? "" : e.claim, where: hidden ? "" : cleanWhere(e.locator), from: hidden ? PRIVATE_LABEL : a.title, trust: e.trust as RecCited["trust"], code: !hidden && fromCode(a.kind, e.locator), private: hidden };
  };
  const cites = (list: string[]) => list.map(cite).filter((x): x is RecCited => !!x).slice(0, 3);
  // The words a second look found are a quote too. They show only when the look cites at least one public row
  // Patron still has and every row it cites is one: never from a private repo, never with nothing behind them.
  const passageShown = (l: { evidenceIds?: string[] }) => {
    const ids = l.evidenceIds ?? [];
    return ids.length > 0 && ids.every((id) => {
      const c = cite(id);
      return !!c && !c.private;
    });
  };

  // A candidate's levels as the judge gave them, before any second look raised one.
  const firstLevels = (c: (typeof judged)[number]) => {
    const look = (c.debug as { secondLook?: SecondLook } | null)?.secondLook;
    const raised = new Set((look?.looks ?? []).filter((l) => l.lifted).map((l) => l.requirementId));
    const results = (c.requirementResults ?? []) as RequirementResult[];
    return { results, raised, levels: new Map(results.map((r) => [r.requirementId, raised.has(r.requirementId) ? Math.min(r.level, 1) : r.level])) };
  };

  const steps: Step[] = [];
  const notes: string[] = [];
  const judgedSeen = new Set<string>();
  const judgingSaid = new Set<string>();
  const willBeJudged = new Set(events.filter((e) => e.type === "candidate.judged").map((e) => String(e.data.alias)));

  const judgeSteps = (alias: string, when: number | null) => {
    if (!judgingSaid.has(alias)) {
      steps.push({ kind: "judging", at: when, alias });
      judgingSaid.add(alias);
    }
    const c = byAlias.get(alias);
    if (!c) {
      steps.push({ kind: "judged", at: when, alias, clears: null, shortOn: [] });
      return;
    }
    const { results, levels, raised } = firstLevels(c);
    for (const r of reqs) {
      const res = results.find((x) => x.requirementId === r.id);
      if (!res) continue;
      // A second look that raised a level replaced the judge's note and citations, so the first reading isn't kept.
      // Its first pass shows the level alone, and what the second look found shows at the second look.
      const first = raised.has(r.id);
      steps.push({ kind: "level", at: when, alias, requirementId: r.id, level: (levels.get(r.id) ?? 0) as 0 | 1 | 2 | 3, note: first ? FIRST_READING_NOTE : res.note, cited: first ? [] : cites(res.evidenceIds) });
    }
    const bar = clearsBar(levels, reqs);
    steps.push({ kind: "judged", at: when, alias, clears: bar.clears, shortOn: bar.shortOn });
  };

  // A second look as one step: the requirements it raised, with the words it found and what they cite.
  const secondLookStep = (alias: string, when: number | null): Step => {
    const c = byAlias.get(alias);
    const look = (c?.debug as { secondLook?: SecondLook } | null)?.secondLook;
    const finalLevel = (rid: string) => ((c?.requirementResults ?? []) as RequirementResult[]).find((x) => x.requirementId === rid)?.level ?? 2;
    const lifted = (look?.looks ?? []).filter((l) => l.lifted).map((l) => {
      const cited = cites(l.evidenceIds ?? []);
      return { requirementId: l.requirementId, level: finalLevel(l.requirementId) as 0 | 1 | 2 | 3, passage: passageShown(l) ? (l.passage ?? "") : "", cited };
    });
    const clears = c ? c.verdict === "shortlisted" || c.verdict === "qualified_not_selected" : null;
    return { kind: "second_look", at: when, alias, lifted, clears };
  };

  const shortlistAliases = (candidateIds: string[]) =>
    candidateIds
      .map((id) => cands.find((c) => c.id === id))
      .filter((c): c is (typeof cands)[number] => !!c && !!c.alias)
      .sort((a, b) => a.rank - b.rank)
      .map((c) => c.alias);

  if (events.length) {
    for (const e of events) {
      const d = e.data;
      switch (e.type) {
        case "run.started":
          steps.push({ kind: "role", at: at(e.at), requirements: reqs, pool: Number(d.pool ?? run.pool) || 0 });
          break;
        case "filter.applied": {
          const by = (d.filteredBy ?? {}) as Record<string, number>;
          const left = Object.entries(by).map(([k, n]) => ({ reason: (FILTER_REASONS as Record<string, string>)[k] ?? "Left out by a rule", count: Number(n) || 0 }));
          steps.push({ kind: "filter", at: at(e.at), eligible: Number(d.eligible ?? run.eligible) || 0, left });
          break;
        }
        case "retrieval.done":
          steps.push({ kind: "retrieval", at: at(e.at), considered: Number(d.considered ?? 0) || 0, kept: Number(d.kept ?? 0) || 0 });
          break;
        case "candidate.judging": {
          // Judging runs several at once. Each person is told as one sequence, at the moment their judge finished.
          const alias = String(d.alias);
          if (!willBeJudged.has(alias) && !judgingSaid.has(alias)) {
            steps.push({ kind: "judging", at: at(e.at), alias });
            judgingSaid.add(alias);
          }
          break;
        }
        case "candidate.judged": {
          const alias = String(d.alias);
          if (judgedSeen.has(alias)) break; // the numbers after a second look; the second_look step carries them
          judgedSeen.add(alias);
          judgeSteps(alias, at(e.at));
          break;
        }
        case "candidate.second_look":
          steps.push(secondLookStep(String(d.alias), at(e.at)));
          break;
        case "explain.writing":
          steps.push({ kind: "explain", at: at(e.at), alias: String(d.alias) });
          break;
        case "shortlist.ready":
          steps.push({ kind: "shortlist", at: at(e.at), aliases: shortlistAliases((d.candidateIds as string[] | undefined) ?? []) });
          break;
        case "run.finished":
          steps.push({ kind: "end", at: at(e.at), ok: true, message: run.note ?? null });
          break;
        case "run.failed":
          steps.push({ kind: "end", at: at(e.at), ok: false, message: String(d.message ?? "This search stopped before it finished.") });
          break;
      }
    }
  } else {
    notes.push("This search kept no step-by-step timings, so the steps follow its results in rank order.");
    steps.push({ kind: "role", at: 0, requirements: reqs, pool: run.pool });
    const left = Object.entries(run.filteredBy ?? {}).map(([k, n]) => ({ reason: (FILTER_REASONS as Record<string, string>)[k] ?? "Left out by a rule", count: Number(n) || 0 }));
    steps.push({ kind: "filter", at: null, eligible: run.eligible, left });
    steps.push({ kind: "retrieval", at: null, considered: run.eligible, kept: run.judged });
    for (const c of judged) {
      judgeSteps(c.alias, null);
      // With no events, a second look is told right after its judging, so a raised level still goes up.
      if ((c.debug as { secondLook?: SecondLook } | null)?.secondLook?.looks?.length) steps.push(secondLookStep(c.alias, null));
    }
    if (status !== "running") {
      steps.push({ kind: "shortlist", at: null, aliases: judged.filter((c) => c.verdict === "shortlisted").map((c) => c.alias) });
      // A failed search keeps its raw error in `error` for the log and a plain reason in `note`. Only the note is shown.
      steps.push({ kind: "end", at: at(run.finishedAt), ok: status === "done", message: status === "failed" ? run.note || "This search stopped before it finished." : (run.note ?? null) });
    }
  }
  if (status === "running") notes.push("This search is still going. Each person's levels and evidence show as soon as they are judged, and the shortlist comes at the end.");

  const rec: Recording = {
    version: RECORDING_VERSION,
    kind: "search",
    runId: run.id,
    status,
    startedAt: run.startedAt.toISOString(),
    finishedAt: run.finishedAt?.toISOString() ?? null,
    ms: run.finishedAt ? run.finishedAt.getTime() - run.startedAt.getTime() : null,
    student: null,
    startup: su ? { id: su.id, name: su.name, isSample: su.isSample, copy: isCopy(su) } : null,
    role: { id: role.id, title: role.title },
    people,
    sources: [],
    // A search saves its pool size when it finishes; until then its start event has it.
    pool: run.pool || Number(events.find((e) => e.type === "run.started")?.data.pool ?? 0) || 0,
    steps,
    notes,
  };
  return guardPrivate(rec, await privateIdentityOf(ids));
}
