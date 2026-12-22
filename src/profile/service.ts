/**
 * Student-side service functions. src/server/students.ts re-exports these for the UI (with "server-only");
 * scripts and the matching code may import this file directly.
 */
import { cleanActivities } from "../core/activities";
import { cleanPicks } from "../core/practices";
import { and, asc, desc, eq, inArray, isNotNull, isNull, ne } from "drizzle-orm";
import { db, ready } from "../db/client";
import { artifacts, evidence, graphEdges, graphNodes, llmCache, profilePublications, profileRuns, sources, students, suggestions } from "../db/schema";
import { id } from "../core/ids";
import { SourceKind, StudentPreferences, type Artifact, type Evidence, type EvidencePreview, type ProfileGraph, type Source, type Student, type Suggestion } from "../core/types";
import { hasVisibleWork, unpublishIfEmpty } from "./publication";
import { buildProfile, rebuildGraph, refreshSummary } from "./build";
import { applySuggestion, recheckSources } from "./recheck";
import { quoteContext } from "./ground";
import { headlinePrefix, plainDashes } from "./lint";
import { isPublicSourceKind, normalizeSourceInput } from "../core/source-input";
import { invalidateSource, type ProfileTx } from "./invalidate-source";
import { deleteUpload, uploadPathname } from "../ingest/upload-store";
import { isBlocked } from "../match/eligibility";
import { candidates, intros, startups } from "../db/schema/matching";
import { runIsStalled } from "../match/activity";
import { isBanned } from "../ingest/types";
import { toArtifactNoText, toEdge, toEvidence, toNode, toSource, toStudent, toSuggestion, WORK_TYPES } from "./store";
import { keepAlive } from "../core/keep-alive";
import { leased, openLease } from "../server/run-lease";

/** A summary refresh waiting out its debounce. `settle` lets go of the request that is keeping it alive. */
type PendingRefresh = { timer: NodeJS.Timeout; settle: () => void };
type G = { __patronJobs?: Map<string, Promise<unknown>>; __patronSummaryRefresh?: Map<string, PendingRefresh> };
const g = globalThis as unknown as G;
const jobs = (g.__patronJobs ??= new Map());
const summaryRefresh = (g.__patronSummaryRefresh ??= new Map());

/** Starts a job and remembers it under `key` until it ends. The promise never rejects: a failure is logged. */
function startJob(key: string, fn: () => Promise<unknown>): Promise<unknown> {
  const p = fn()
    .catch((e) => console.error(`[profile] background job ${key} failed:`, e instanceof Error ? e.message : e))
    .finally(() => {
      if (jobs.get(key) === p) jobs.delete(key);
    });
  jobs.set(key, p);
  return p;
}

/**
 * Starts a job that outlives the request, and registers it so a hosted function waits for it (src/core/keep-alive.ts).
 * Resolves once it is registered, not when the job ends.
 */
function background(key: string, fn: () => Promise<unknown>): Promise<void> {
  return keepAlive(startJob(key, fn));
}

/** Graph and summary go stale when evidence leaves; rebuild quietly in the background. */
async function scheduleGraphRebuild(studentId: string): Promise<void> {
  if (jobs.has(`graph:${studentId}`) || [...jobs.keys()].some((key) => key.startsWith(`build:${studentId}:`) || key.startsWith(`recheck:${studentId}:`))) return;
  await background(`graph:${studentId}`, () => rebuildGraph(studentId, null));
}

/**
 * Rewrites the summary a moment after the last edit, so a run of quick edits costs one model call. Each call
 * replaces the one waiting before it and lets go of the request that was keeping that one alive. The request that
 * made the last edit stays alive until the rewrite is done.
 */
async function scheduleSummaryRefresh(studentId: string, delayMs = 2500): Promise<void> {
  const before = summaryRefresh.get(studentId);
  if (before) {
    clearTimeout(before.timer);
    before.settle();
  }
  let settle!: () => void;
  const done = new Promise<void>((resolve) => (settle = resolve));
  const timer = setTimeout(() => {
    if (summaryRefresh.get(studentId)?.timer === timer) summaryRefresh.delete(studentId);
    void startJob(`summary:${studentId}`, () => refreshSummary(studentId)).finally(settle);
  }, delayMs);
  summaryRefresh.set(studentId, { timer, settle });
  await keepAlive(done);
}

function stripInternalMeta(meta: Record<string, unknown>): Record<string, unknown> {
  const rest = { ...(meta ?? {}) };
  delete rest._works;
  return rest;
}

/* ---------------- reads ---------------- */

export async function listStudents(): Promise<Student[]> {
  await ready();
  const rows = await db.select().from(students).where(isNull(students.removedAt)).orderBy(asc(students.isSample), asc(students.name));
  return rows.map(toStudent);
}

export async function getProfile(studentId: string): Promise<ProfileGraph> {
  await ready();
  const stu = (await db.select().from(students).where(eq(students.id, studentId)).limit(1))[0];
  if (!stu) throw new Error(`Student not found: ${studentId}`);
  const [srcRows, nodeRows, edgeRows, evRows, artRows] = await Promise.all([
    db.select().from(sources).where(eq(sources.studentId, studentId)).orderBy(asc(sources.createdAt)),
    db.select().from(graphNodes).where(eq(graphNodes.studentId, studentId)),
    db.select().from(graphEdges).where(eq(graphEdges.studentId, studentId)),
    db.select().from(evidence).where(and(eq(evidence.studentId, studentId), isNotNull(evidence.workNodeId))),
    db.select().from(artifacts).where(eq(artifacts.studentId, studentId)),
  ]);
  const nodes = nodeRows.filter((n) => !(n.meta as Record<string, unknown>)?.removed && !isBanned(n.label));
  const nodeIds = new Set(nodes.map((n) => n.id));
  const order = ["project", "experience", "writing", "course", "skill", "signal", "interest"];
  nodes.sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type) || Number((b.meta as Record<string, number>)?.strength ?? 0) - Number((a.meta as Record<string, number>)?.strength ?? 0));
  const ev = evRows.filter((e) => nodeIds.has(e.workNodeId!));
  // Private repos: counts by the student's check, so each one's row can say what waits for them.
  const privSources = srcRows.filter((s) => s.access === "private");
  let privateReview: ProfileGraph["privateReview"];
  if (privSources.length) {
    privateReview = Object.fromEntries(privSources.map((s) => [s.id, { pending: 0, approved: 0, hidden: 0 }]));
    const artSource = new Map(artRows.filter((a) => a.isPrivate).map((a) => [a.id, a.sourceId]));
    const rows = artSource.size ? await db.select({ artifactId: evidence.artifactId, review: evidence.review }).from(evidence).where(inArray(evidence.artifactId, [...artSource.keys()])) : [];
    for (const r of rows) {
      const c = privateReview[artSource.get(r.artifactId) ?? ""];
      if (c && (r.review === "pending" || r.review === "approved" || r.review === "hidden")) c[r.review] += 1;
    }
  }
  return {
    student: toStudent(stu),
    sources: srcRows.map(toSource),
    nodes: nodes.map(toNode),
    edges: edgeRows.filter((e) => nodeIds.has(e.fromId) && nodeIds.has(e.toId)).map(toEdge),
    evidence: ev.map(toEvidence),
    // Every artifact, including ones no evidence came from: the student sees everything Patron read.
    artifacts: artRows.map((a) => ({ ...toArtifactNoText(a), meta: stripInternalMeta(a.meta ?? {}) })),
    ...(privateReview ? { privateReview } : {}),
  };
}

export async function getLatestProfileRun(studentId: string): Promise<{ runId: string; kind: string; status: string; startedAt: string; finishedAt: string | null; stats: Record<string, unknown> } | null> {
  await ready();
  const r = (await db.select().from(profileRuns).where(eq(profileRuns.studentId, studentId)).orderBy(desc(profileRuns.startedAt)).limit(1))[0];
  if (!r) return null;
  return { runId: r.id, kind: r.kind, status: r.status, startedAt: r.startedAt.toISOString(), finishedAt: r.finishedAt?.toISOString() ?? null, stats: r.stats ?? {} };
}

/* ---------------- students and sources ---------------- */

export async function createStudent(input: { name: string; email: string; classYear: number; major: string; isSample?: boolean; id?: string; preferences?: Partial<StudentPreferences> }, writer: Pick<typeof db, "insert"> = db): Promise<Student> {
  await ready();
  const row = {
    id: input.id ?? id("stu"),
    name: input.name.trim(),
    email: input.email.trim(),
    classYear: Number(input.classYear),
    major: input.major.trim(),
    isSample: input.isSample ?? false,
    published: false,
    autoApplyUpdates: false,
    preferences: StudentPreferences.parse(input.preferences ?? {}),
    anonymizedHeadline: null,
    anonymizedBullets: [],
    anonymizedEvidence: [],
  };
  const [r] = await writer.insert(students).values(row).returning();
  return toStudent(r);
}

export async function addSource(studentId: string, input: { kind: Source["kind"]; label: string; locator: string }): Promise<Source> {
  await ready();
  const kind = SourceKind.parse(input.kind);
  if (kind === "sample_pack") throw new Error("Sample files can’t be added to a profile.");
  const { locator, label } = normalizeSourceInput(studentId, { ...input, kind });
  const blocked = isBanned(locator) || isBanned(label);
  const [r] = await db.transaction(async (tx) => {
    await lockForEdit(tx, studentId);
    return tx.insert(sources)
      .values({ id: id("src"), studentId, kind, label, locator, readAllowed: !blocked, status: blocked ? "error" : "pending", error: blocked ? "This source is excluded." : null })
      .returning();
  });
  return toSource(r);
}

/** Revoke read permission or remove a source, together with its evidence and any open suggestions. */
async function changeSource(sourceId: string, action: boolean | "remove") {
  await ready();
  const rebuild = await db.transaction(async (tx) => {
    const [source] = await tx.select().from(sources).where(eq(sources.id, sourceId)).for("update");
    if (!source) {
      if (action === "remove") return;
      throw new Error("Source not found");
    }
    await lockForEdit(tx, source.studentId);
    if (action === true) {
      if (isBanned(source.locator) || isBanned(source.label)) throw new Error("This source is excluded.");
      await tx.update(sources).set({ readAllowed: true }).where(eq(sources.id, sourceId));
      return;
    }
    const [prior] = await tx.select({ id: artifacts.id }).from(artifacts).where(eq(artifacts.sourceId, sourceId)).limit(1);
    await invalidateSource(tx, source);
    if (source.access === "private") await tx.delete(llmCache).where(eq(llmCache.sourceId, sourceId));
    if (action === "remove") {
      await deleteUnsharedPdf(source, tx);
      await tx.delete(sources).where(eq(sources.id, sourceId));
    } else {
      await tx.update(sources).set({ readAllowed: false, status: "pending", contentHash: null }).where(eq(sources.id, sourceId));
    }
    await unpublishIfEmpty(tx, source.studentId);
    return prior ? source.studentId : undefined;
  });
  if (rebuild) await scheduleGraphRebuild(rebuild);
}

export async function setSourceReadAllowed(sourceId: string, allowed: boolean): Promise<void> {
  await changeSource(sourceId, allowed);
}

async function deleteUnsharedPdf(s: typeof sources.$inferSelect, q: Pick<typeof db, "select"> = db) {
  if (s.kind !== "pdf" || !uploadPathname(s.locator)) return;
  const sharing = await q.select({ id: sources.id }).from(sources).where(and(eq(sources.locator, s.locator), ne(sources.id, s.id))).limit(1);
  if (!sharing.length) await deleteUpload(s.locator);
}

export async function removeSource(sourceId: string): Promise<void> {
  await changeSource(sourceId, "remove");
}

async function editableSource(sourceId: string, tx: Pick<typeof db, "select">) {
  const [row] = await tx.select({ source: sources, sample: students.isSample, removed: students.removedAt, published: students.published })
    .from(sources).innerJoin(students, eq(students.id, sources.studentId)).where(eq(sources.id, sourceId)).for("update");
  if (!row) throw new Error("Source not found");
  if (row.removed) throw new Error("This profile was removed from Patron.");
  if (row.sample) throw new Error("Sample profiles can’t be changed here. Make your own profile to try this.");
  if (row.source.access === "private" || !isPublicSourceKind(row.source.kind)) throw new Error("This source can’t be changed here.");
  return { ...row.source, kind: row.source.kind, published: row.published };
}

export async function updateSource(sourceId: string, patch: { label?: string; locator?: string }): Promise<void> {
  await ready();
  await db.transaction(async (tx) => {
    const s = await editableSource(sourceId, tx);
    await requireIdle(tx, s.studentId);
    const label = String(patch.label ?? s.label).trim();
    // A saved locator can predate today's input rules, particularly the per-student upload folder.
    const next = patch.locator === undefined && label
      ? { locator: s.locator, label }
      : normalizeSourceInput(s.studentId, { kind: s.kind, label, locator: patch.locator ?? s.locator }, s.locator);
    if (patch.locator === undefined) next.locator = s.locator;
    const blocked = isBanned(next.locator) || isBanned(next.label);
    const excludedBefore = !s.readAllowed && s.error === "This source is excluded.";
    if (next.locator === s.locator && blocked === excludedBefore) {
      if (next.label !== s.label) await tx.update(sources).set({ label: next.label }).where(eq(sources.id, s.id));
      return;
    }
    await invalidateSource(tx, s);
    await unpublishIfEmpty(tx, s.studentId);
    await tx.update(sources).set({
      ...next, readAllowed: !blocked && s.readAllowed, status: blocked ? "error" : "changed",
      error: blocked ? "This source is excluded." : null, contentHash: null, lastReadAt: null,
    }).where(eq(sources.id, s.id));
    if (next.locator !== s.locator) await deleteUnsharedPdf(s, tx);
  });
}

export async function rereadSource(sourceId: string): Promise<{ runId: string }> {
  await ready();
  return startReading({ sourceId }, "profile");
}

/* ---------------- the student's check of a private repo ---------------- */

/** A private repo was lost or came back: rebuild, so its work leaves (or rejoins) what founders see. */
export async function privateAccessChanged(studentId: string): Promise<void> {
  await scheduleGraphRebuild(studentId);
}

/** What Patron found in one private repo, for the student's check: claims, quotes and paths, never shown to founders. */
export async function getPrivateFindings(sourceId: string): Promise<{ source: Source; items: Evidence[]; filesRead: string[] }> {
  await ready();
  const s = (await db.select().from(sources).where(eq(sources.id, sourceId)).limit(1))[0];
  if (!s || s.access !== "private") throw new Error("Source not found");
  const arts = await db.select({ id: artifacts.id, meta: artifacts.meta }).from(artifacts).where(eq(artifacts.sourceId, sourceId));
  const rows = arts.length ? await db.select().from(evidence).where(inArray(evidence.artifactId, arts.map((a) => a.id))).orderBy(asc(evidence.createdAt), asc(evidence.id)) : [];
  const filesRead = [...new Set(arts.flatMap((a) => ((a.meta as Record<string, unknown>)?.filesRead as string[] | undefined) ?? []))];
  return { source: toSource(s), items: rows.map(toEvidence), filesRead };
}

/**
 * "Use these in my profile": approves the source's pending items, except the ones the student left out, which are
 * hidden. Then the profile rebuilds in the background.
 */
export async function keepPrivateFindings(sourceId: string, leaveOut: string[] = []): Promise<{ approved: number; hidden: number }> {
  await ready();
  const s = (await db.select().from(sources).where(eq(sources.id, sourceId)).limit(1))[0];
  if (!s || s.access !== "private") throw new Error("Source not found");
  const result = await db.transaction(async (tx) => {
    await lockForEdit(tx, s.studentId);
    const arts = await tx.select({ id: artifacts.id }).from(artifacts).where(eq(artifacts.sourceId, sourceId));
    if (!arts.length) return { approved: 0, hidden: 0 };
    const rows = await tx.select({ id: evidence.id, review: evidence.review }).from(evidence).where(inArray(evidence.artifactId, arts.map((a) => a.id)));
    const out = new Set(leaveOut);
    const hide = rows.filter((r) => out.has(r.id)).map((r) => r.id);
    // Everything not left out is used, including an item put back after an earlier "Leave this out".
    const approve = rows.filter((r) => r.review !== "approved" && !out.has(r.id)).map((r) => r.id);
    if (hide.length) await tx.update(evidence).set({ review: "hidden" }).where(inArray(evidence.id, hide));
    if (approve.length) await tx.update(evidence).set({ review: "approved" }).where(inArray(evidence.id, approve));
    if (hide.length) await unpublishIfEmpty(tx, s.studentId);
    return { approved: approve.length, hidden: hide.length };
  });
  if (result.approved || result.hidden) await scheduleGraphRebuild(s.studentId);
  return result;
}

/** "Leave this out" and "Put it back" on one private item. A public item can't be hidden this way. */
export async function setEvidenceReview(evidenceId: string, review: "approved" | "hidden"): Promise<void> {
  await ready();
  const e = (await db.select({ id: evidence.id, studentId: evidence.studentId, isPrivate: evidence.isPrivate, review: evidence.review }).from(evidence).where(eq(evidence.id, evidenceId)).limit(1))[0];
  if (!e) throw new Error("Evidence not found");
  if (!e.isPrivate) throw new Error("Only items from a private repo can be left out this way.");
  if (e.review === review) return;
  await db.transaction(async (tx) => {
    await lockForEdit(tx, e.studentId);
    await tx.update(evidence).set({ review }).where(eq(evidence.id, evidenceId));
    if (review === "hidden") await unpublishIfEmpty(tx, e.studentId);
  });
  await scheduleGraphRebuild(e.studentId);
}

/* ---------------- builds ---------------- */

/** What a run that went silent is marked with (the process running it has gone). */
export const STALLED_RUN_ERROR = "Stopped before it finished: no progress for 5 minutes.";
const READ_IN_PROGRESS = "Wait for the current read to finish.";

/**
 * A run of this kind still alive for this student, if any. A "running" row that has been silent for 5 minutes (the
 * same rule as matching and the poll route, src/match/activity.ts) is marked failed instead, so a build whose process
 * died never stays "running" forever and never blocks a new one.
 */
async function liveRunFor(studentId: string, kind: "profile" | "recheck", tx: ProfileTx) {
  const rows = await tx
    .select()
    .from(profileRuns)
    .where(and(eq(profileRuns.studentId, studentId), eq(profileRuns.kind, kind), eq(profileRuns.status, "running")))
    .orderBy(desc(profileRuns.startedAt));
  let live: typeof rows[number] | null = null;
  for (const r of rows) {
    if (await runIsStalled(r, tx)) {
      await tx.update(profileRuns).set({ status: "failed", error: STALLED_RUN_ERROR, finishedAt: new Date() }).where(and(eq(profileRuns.id, r.id), eq(profileRuns.status, "running")));
    } else live ??= r;
  }
  return live;
}

async function requireIdle(tx: ProfileTx, studentId: string) {
  if ((await liveRunFor(studentId, "profile", tx)) || (await liveRunFor(studentId, "recheck", tx))) throw new Error(READ_IN_PROGRESS);
}

async function lockForEdit(tx: ProfileTx, studentId: string) {
  await tx.select({ id: students.id }).from(students).where(eq(students.id, studentId)).for("update");
  await requireIdle(tx, studentId);
}

export async function startProfileBuild(studentId: string, opts: { pace?: number } = {}): Promise<{ runId: string }> {
  await ready();
  return startReading({ studentId }, "profile", opts.pace);
}

export async function startRecheck(studentId: string): Promise<{ runId: string }> {
  await ready();
  return startReading({ studentId }, "recheck");
}

async function startReading(target: { studentId: string } | { sourceId: string }, kind: "profile" | "recheck", pace = 60) {
  const run = await db.transaction(async (tx) => {
    let owner: string;
    let published: boolean;
    const sourceId = "sourceId" in target ? target.sourceId : undefined;
    if ("sourceId" in target) {
      const source = await editableSource(target.sourceId, tx);
      if (!source.readAllowed || isBanned(source.locator) || isBanned(source.label)) throw new Error("Patron can’t read this source while reading is off.");
      owner = source.studentId;
      published = source.published;
    } else {
      owner = target.studentId;
      const [current] = await tx.select({ published: students.published }).from(students).where(eq(students.id, owner)).for("update");
      published = current?.published;
    }
    const live = await liveRunFor(owner, kind, tx);
    if (live && live.stats?.sourceId === sourceId) return { owner, id: live.id, existing: true };
    if (live) throw new Error(READ_IN_PROGRESS);
    const other = await liveRunFor(owner, kind === "profile" ? "recheck" : "profile", tx);
    if (other || jobs.has(`graph:${owner}`)) throw new Error(READ_IN_PROGRESS);
    // Older profiles can still have their published flag set with no visible work.
    if (published) await unpublishIfEmpty(tx, owner);
    const runId = id("run");
    await tx.insert(profileRuns).values({ id: runId, studentId: owner, kind, status: "running", stats: sourceId ? { sourceId } : {} });
    return { owner, id: runId, existing: false };
  });
  if (!run.existing) {
    const worker = await openLease(run.id);
    if (kind === "profile") await background(`build:${run.owner}:${run.id}`, () => leased(run.id, worker, () => buildProfile(run.owner, run.id, { pace })));
    else await background(`recheck:${run.owner}:${run.id}`, () => leased(run.id, worker, () => recheckSources(run.owner, run.id)));
  }
  return { runId: run.id };
}

/**
 * Starts a build or re-check again under the same run id, after the pass before it was cut off. The caller has taken
 * over the run's lease as `worker` and checked that the run is still running (src/server/resume.ts). Returns once the
 * job is registered. The new pass starts from the beginning and replays cached model answers.
 */
export async function resumeProfileRun(studentId: string, runId: string, kind: "profile" | "recheck", worker: string): Promise<void> {
  if (kind === "profile") await background(`build:${studentId}:${runId}`, () => leased(runId, worker, () => buildProfile(studentId, runId, { pace: 60 })));
  else await background(`recheck:${studentId}:${runId}`, () => leased(runId, worker, () => recheckSources(studentId, runId)));
}

/* ---------------- graph edits ---------------- */

async function nodeRow(nodeId: string) {
  const n = (await db.select().from(graphNodes).where(eq(graphNodes.id, nodeId)).limit(1))[0];
  if (!n) throw new Error("Node not found");
  return n;
}

/** A student can pin up to this many works. Pinned work comes first when Patron writes their anonymous card. */
export const PIN_MAX = 3;

type GraphTx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const isPinned = (n: { meta: unknown }) => (n.meta as Record<string, unknown> | null)?.userPinned === true;

/** One student's show and pin changes go one at a time, so two quick presses can't both take the last pin. */
async function changeNode(nodeId: string, change: (tx: GraphTx, n: typeof graphNodes.$inferSelect) => Promise<boolean>): Promise<void> {
  await ready();
  const { studentId } = await nodeRow(nodeId);
  const refresh = await db.transaction(async (tx) => {
    await lockForEdit(tx, studentId);
    const [n] = await tx.select().from(graphNodes).where(eq(graphNodes.id, nodeId)).limit(1);
    if (!n) throw new Error("Node not found");
    return change(tx, n);
  });
  if (refresh) await scheduleSummaryRefresh(studentId);
}

/** True when the student's other shown works already take every pin. Hidden work keeps its pin but doesn't count. */
async function pinsFull(tx: GraphTx, n: { id: string; studentId: string }): Promise<boolean> {
  const others = await tx.select({ meta: graphNodes.meta }).from(graphNodes).where(and(eq(graphNodes.studentId, n.studentId), ne(graphNodes.id, n.id), eq(graphNodes.visible, true)));
  return others.filter(isPinned).length >= PIN_MAX;
}

export async function setNodeVisible(nodeId: string, visible: boolean): Promise<void> {
  await changeNode(nodeId, async (tx, n) => {
    // meta.userVisible records the student's choice so a rebuild keeps it.
    const meta: Record<string, unknown> = { ...((n.meta ?? {}) as Record<string, unknown>), userVisible: visible };
    // Work that was pinned, hidden and shown again gets its pin back only if one is still free.
    if (visible && isPinned(n) && (await pinsFull(tx, n))) delete meta.userPinned;
    await tx.update(graphNodes).set({ visible, meta }).where(eq(graphNodes.id, nodeId));
    if (!visible && WORK_TYPES.has(n.type)) await unpublishIfEmpty(tx, n.studentId);
    return WORK_TYPES.has(n.type);
  });
}

/**
 * Pin a work to the front of the anonymous card, or unpin it. Only a work shown in matching can be pinned, and only
 * three at a time. meta.userPinned keeps the choice through rebuilds, like meta.userVisible.
 */
export async function setNodePinned(nodeId: string, pinned: boolean): Promise<void> {
  await changeNode(nodeId, async (tx, n) => {
    if (!WORK_TYPES.has(n.type)) throw new Error("Only a piece of work can be pinned.");
    if (pinned && !n.visible) throw new Error("Include this work in matching before pinning it.");
    if (pinned && (await pinsFull(tx, n))) throw new Error("You can pin three pieces of work. Unpin one first.");
    if (isPinned(n) === pinned) return false;
    const next = { ...((n.meta ?? {}) as Record<string, unknown>) };
    if (pinned) next.userPinned = true;
    else delete next.userPinned;
    await tx.update(graphNodes).set({ meta: next }).where(eq(graphNodes.id, nodeId));
    return true;
  });
}

export async function updateNode(nodeId: string, patch: { label?: string; summary?: string }): Promise<void> {
  await changeNode(nodeId, async (tx, n) => {
    const meta = (n.meta ?? {}) as Record<string, unknown>;
    const edited = { ...((meta.userEdited as Record<string, string>) ?? {}) };
    const set: { label?: string; summary?: string; meta?: Record<string, unknown> } = {};
    if (typeof patch.label === "string" && patch.label.trim()) {
      set.label = plainDashes(patch.label.trim()).slice(0, 120);
      edited.label = set.label;
    }
    if (typeof patch.summary === "string") {
      set.summary = plainDashes(patch.summary.trim()).slice(0, 600);
      edited.summary = set.summary;
    }
    set.meta = { ...meta, userEdited: edited };
    await tx.update(graphNodes).set(set).where(eq(graphNodes.id, nodeId));
    return WORK_TYPES.has(n.type) && !!set.label;
  });
}

export async function removeNode(nodeId: string): Promise<void> {
  await changeNode(nodeId, async (tx, n) => {
    await tx.update(graphNodes).set({ visible: false, meta: { ...((n.meta ?? {}) as Record<string, unknown>), removed: true } }).where(eq(graphNodes.id, nodeId));
    const edges = await tx.select().from(graphEdges).where(eq(graphEdges.studentId, n.studentId));
    const gone = edges.filter((e) => e.fromId === nodeId || e.toId === nodeId).map((e) => e.id);
    if (gone.length) await tx.delete(graphEdges).where(inArray(graphEdges.id, gone));
    if (WORK_TYPES.has(n.type)) {
      await tx.update(evidence).set({ workNodeId: null }).where(eq(evidence.workNodeId, nodeId));
      // Skills / signals left without any edge disappear too.
      const remaining = await tx.select().from(graphEdges).where(eq(graphEdges.studentId, n.studentId));
      const connected = new Set(remaining.flatMap((e) => [e.fromId, e.toId]));
      const nodes = await tx.select().from(graphNodes).where(eq(graphNodes.studentId, n.studentId));
      const orphans = nodes.filter((x) => !WORK_TYPES.has(x.type) && !connected.has(x.id) && !(x.meta as Record<string, unknown>)?.unbacked).map((x) => x.id);
      if (orphans.length) await tx.delete(graphNodes).where(inArray(graphNodes.id, orphans));
      await unpublishIfEmpty(tx, n.studentId);
    }
    return WORK_TYPES.has(n.type);
  });
}

/* ---------------- settings ---------------- */

export async function updatePreferences(studentId: string, prefs: StudentPreferences): Promise<void> {
  await ready();
  const clean = {
    ...prefs,
    ...(prefs.activities !== undefined ? { activities: cleanActivities(prefs.activities) } : {}),
    ...(prefs.priorities !== undefined || prefs.dealbreakers !== undefined ? cleanPicks(prefs.priorities, prefs.dealbreakers) : {}),
  };
  const preferences = StudentPreferences.parse(clean);
  await db.transaction(async (tx) => {
    // Share the lock used by requestIntro and respondToIntro. Old blocks may still have open intros.
    const [before] = await tx.select({ prefs: students.preferences }).from(students).where(eq(students.id, studentId)).for("update");
    await tx.update(students).set({ preferences }).where(eq(students.id, studentId));
    const blocked = [...(before?.prefs.blockedCompanies ?? []), ...preferences.blockedCompanies];
    if (!blocked.length) return;
    const contacts = await tx.select({
      id: intros.id, candidateId: intros.candidateId, status: intros.status, name: startups.name,
      previousNames: startups.previousNames, domain: startups.domain, website: startups.website,
    }).from(intros).innerJoin(startups, eq(startups.id, intros.startupId))
      .where(and(eq(intros.studentId, studentId), inArray(intros.status, ["requested", "approved", "closed"])));
    const revoked = contacts.filter((contact) => isBlocked(blocked, contact));
    if (!revoked.length) return;
    // Preserve earlier closure history. Only these cards lose consent permanently, so a new role can match after unblock.
    const now = new Date();
    const affected = inArray(intros.id, revoked.map((i) => i.id));
    await tx.update(intros).set({ status: "withdrawn", closedReason: "student withdrew", closedAt: now })
      .where(and(affected, eq(intros.status, "requested")));
    await tx.update(intros).set({ status: "closed", closedReason: "student withdrew", closedAt: now })
      .where(and(affected, eq(intros.status, "approved")));
    await tx.update(candidates).set({ verdict: "withdrawn", withdrawnAt: now, filterReason: "Student withdrew from this startup" })
      .where(and(inArray(candidates.id, revoked.map((i) => i.candidateId)), ne(candidates.verdict, "withdrawn")));
  });
}

export async function setPublished(studentId: string, published: boolean): Promise<void> {
  await ready();
  await db.transaction(async (tx) => {
    if (published) {
      await lockForEdit(tx, studentId);
      if (!await hasVisibleWork(tx, studentId)) throw new Error("Include at least one piece of work in matching before you publish.");
    }
    const changed = await tx.update(students).set({ published })
      .where(and(eq(students.id, studentId), ne(students.published, published)))
      .returning({ id: students.id });
    if (published && changed.length) await tx.insert(profilePublications).values({ id: id("pub"), studentId });
  });
}

export async function setAutoApply(studentId: string, on: boolean): Promise<void> {
  await ready();
  await db.update(students).set({ autoApplyUpdates: on }).where(eq(students.id, studentId));
}

/* ---------------- anonymized preview ---------------- */

export async function getAnonymizedPreview(studentId: string): Promise<{ headline: string; bullets: string[]; evidence: EvidencePreview[] }> {
  await ready();
  const stu = (await db.select().from(students).where(eq(students.id, studentId)).limit(1))[0];
  if (!stu) throw new Error(`Student not found: ${studentId}`);
  const previews = (stu.anonymizedEvidence ?? []) as EvidencePreview[];
  // Drop previews whose work the student has since hidden.
  const ids = previews.map((p) => p.evidenceId);
  let visibleIds = new Set<string>();
  if (ids.length) {
    const all = await db.select({ id: evidence.id, workNodeId: evidence.workNodeId, review: evidence.review, artifactId: evidence.artifactId, isPrivate: evidence.isPrivate }).from(evidence).where(inArray(evidence.id, ids));
    // A private repo Patron can't open anymore drops out at once, before the rebuild catches up.
    const privArts = [...new Set(all.filter((r) => r.isPrivate).map((r) => r.artifactId))];
    const lost = new Set<string>();
    if (privArts.length) {
      const arts = await db.select({ id: artifacts.id, sourceId: artifacts.sourceId }).from(artifacts).where(inArray(artifacts.id, privArts));
      const srcs = await db.select({ id: sources.id, status: sources.status, readAllowed: sources.readAllowed }).from(sources).where(inArray(sources.id, [...new Set(arts.map((a) => a.sourceId))]));
      const gone = new Set(srcs.filter((x) => x.status === "no_access" || !x.readAllowed).map((x) => x.id));
      for (const a of arts) if (gone.has(a.sourceId)) lost.add(a.id);
    }
    const rows = all.filter((r) => r.review === "approved" && !lost.has(r.artifactId));
    const nodeIds = [...new Set(rows.map((r) => r.workNodeId).filter(Boolean) as string[])];
    const nodes = nodeIds.length ? await db.select({ id: graphNodes.id, visible: graphNodes.visible }).from(graphNodes).where(inArray(graphNodes.id, nodeIds)) : [];
    const vis = new Set(nodes.filter((n) => n.visible).map((n) => n.id));
    visibleIds = new Set(rows.filter((r) => r.workNodeId && vis.has(r.workNodeId)).map((r) => r.id));
  }
  return {
    headline: stu.anonymizedHeadline ?? `${headlinePrefix(stu.classYear, stu.major)} Profile not built yet.`,
    bullets: stu.anonymizedBullets ?? [],
    evidence: previews.filter((p) => visibleIds.has(p.evidenceId)).map((p) => ({ ...p, revealed: null })),
  };
}

/* ---------------- suggestions ---------------- */

export async function listSuggestions(studentId: string): Promise<Suggestion[]> {
  await ready();
  const rows = await db.select().from(suggestions).where(eq(suggestions.studentId, studentId)).orderBy(desc(suggestions.createdAt));
  const rank = { open: 0, accepted: 1, dismissed: 2 } as Record<string, number>;
  return rows
    .map(toSuggestion)
    .sort((a, b) => (rank[a.status] ?? 3) - (rank[b.status] ?? 3))
    .map((s) => ({ ...s, payload: summarizePayload(s.payload) }));
}

/** The UI does not need the stored artifact text in a suggestion. */
function summarizePayload(p: Record<string, unknown>): Record<string, unknown> {
  const { artifact, items, ...rest } = p as { artifact?: { title?: string; url?: string | null; kind?: string }; items?: Array<{ claim: string; kind: string; skills: string[] }> } & Record<string, unknown>;
  return {
    ...rest,
    ...(artifact ? { artifact: { title: artifact.title, url: artifact.url, kind: artifact.kind } } : {}),
    ...(items ? { items: items.map((i) => ({ claim: i.claim, kind: i.kind, skills: i.skills })) } : {}),
  };
}

export async function resolveSuggestion(suggestionId: string, accept: boolean): Promise<void> {
  await ready();
  const s = (await db.select().from(suggestions).where(eq(suggestions.id, suggestionId)).limit(1))[0];
  if (!s) throw new Error("Suggestion not found");
  if (!accept) {
    await db.update(suggestions).set({ status: "dismissed" }).where(eq(suggestions.id, suggestionId));
    return;
  }
  await applySuggestion(suggestionId, { rebuild: false });
  await scheduleGraphRebuild(s.studentId);
}

/* ---------------- evidence ---------------- */

export async function getEvidenceDetail(evidenceId: string): Promise<{ evidence: Evidence; artifact: Omit<Artifact, "text">; context: string }> {
  await ready();
  const e = (await db.select().from(evidence).where(eq(evidence.id, evidenceId)).limit(1))[0];
  if (!e) throw new Error("Evidence not found");
  const a = (await db.select().from(artifacts).where(eq(artifacts.id, e.artifactId)).limit(1))[0];
  if (!a) throw new Error("Artifact not found");
  // Patron keeps no copy of a private repo's code, so there is nothing around the quote to show.
  return { evidence: toEvidence(e), artifact: { ...toArtifactNoText(a), meta: stripInternalMeta(a.meta ?? {}) }, context: e.isPrivate ? "" : quoteContext(a.text, e.quote) };
}

/* ---------------- strengthening tips ---------------- */

const SIGNAL_ASK: Record<string, string> = {
  shipped_to_users: "Link the live product, or add a screenshot of usage numbers (a redacted one counts).",
  measured_impact: "Add the number behind the result: a dashboard, report or before-and-after (redacted is fine).",
  customer_facing: "Add notes or a write-up from the customer or user conversations (names redacted).",
  self_started: "Link the repo or page for the project so Patron can read it.",
  led_others: "Add something that shows the team you led: a plan, a retro or a write-up of who did what.",
  ai_fluency: "Link the code or a write-up of the AI part: prompts, evals or the model pipeline.",
  writes_publicly: "Link the published piece itself.",
  depth_in_domain: "Link a deeper piece of the work: a paper, a design doc or the hardest part of the code.",
};

/**
 * Deterministic: skills or signals backed only by self-described or planned evidence, each with one concrete
 * thing to add. Nodes with at least one verified or document-backed, done piece of evidence are fine.
 */
export async function getStrengtheningTips(studentId: string): Promise<Array<{ nodeId: string; label: string; reason: string; ask: string }>> {
  await ready();
  const [nodes, edges, evRows, artRows] = await Promise.all([
    db.select().from(graphNodes).where(eq(graphNodes.studentId, studentId)),
    db.select().from(graphEdges).where(eq(graphEdges.studentId, studentId)),
    db.select().from(evidence).where(eq(evidence.studentId, studentId)),
    db.select({ id: artifacts.id, meta: artifacts.meta }).from(artifacts).where(eq(artifacts.studentId, studentId)),
  ]);
  const evById = new Map(evRows.map((e) => [e.id, e]));
  const resumeArts = new Set(artRows.filter((a) => (a.meta as Record<string, unknown>)?.resume).map((a) => a.id));
  const tips: Array<{ nodeId: string; label: string; reason: string; ask: string; weight: number }> = [];
  for (const n of nodes) {
    if (n.type !== "skill" && n.type !== "signal") continue;
    const meta = (n.meta ?? {}) as Record<string, unknown>;
    if (meta.removed) continue;
    const ids = meta.unbacked ? ((meta.evidenceIds as string[]) ?? []) : edges.filter((e) => e.toId === n.id).flatMap((e) => e.evidenceIds);
    const evs = ids.map((i) => evById.get(i)).filter(Boolean) as typeof evRows;
    if (!evs.length) continue;
    const strong = evs.some((e) => e.status === "done" && e.trust !== "self_reported");
    if (strong) {
      // Checkable but thin: one accomplishment, so the edge stays weak.
      const claims = new Set(evs.filter((e) => e.status === "done").map((e) => e.claimKey ?? e.id));
      const best = Math.max(0, ...edges.filter((e) => e.toId === n.id).map((e) => e.strength));
      if (!meta.unbacked && claims.size === 1 && best < 0.65) {
        tips.push({
          nodeId: n.id,
          label: n.label,
          reason: `Only one piece of your work shows ${n.label} so far.`,
          ask:
            n.type === "signal" && n.signalKey
              ? SIGNAL_ASK[n.signalKey] ?? "Link another piece of work that shows it."
              : `Link a second project, file or write-up where you used ${n.label}. A redacted sample counts.`,
          weight: 0.5,
        });
      }
      continue;
    }
    const allPlanned = evs.every((e) => e.status !== "done");
    const fromResume = evs.every((e) => resumeArts.has(e.artifactId));
    const reason = allPlanned
      ? `Only planned or unconfirmed work mentions ${n.label} so far.`
      : fromResume
        ? `${n.label} comes only from your resume, which Patron can’t check.`
        : `${n.label} rests only on your own description, so it counts for less.`;
    const ask =
      n.type === "signal" && n.signalKey
        ? SIGNAL_ASK[n.signalKey] ?? "Link something Patron can read that shows it."
        : allPlanned
          ? `Once it ships, link the work that uses ${n.label}. A repo, a page or a redacted sample all count.`
          : `Link a repo, file or write-up where you used ${n.label}. A redacted sample counts.`;
    tips.push({ nodeId: n.id, label: n.label, reason, ask, weight: (n.type === "signal" ? 2 : 1) + evs.length * 0.1 });
  }
  return tips.sort((a, b) => b.weight - a.weight).slice(0, 8).map((t) => ({ nodeId: t.nodeId, label: t.label, reason: t.reason, ask: t.ask }));
}

/* ---------------- read by matching ---------------- */

export interface MatchableEvidence {
  evidence: Evidence;
  anonClaim: string | null;
  embedding: number[] | null;
  workNodeId: string;
  workLabel: string;
  workType: string;
  artifact: { id: string; kind: string; title: string; url: string | null; trust: string; meta: Record<string, unknown> };
}

/**
 * Evidence that may be used for matching: under a visible, non-removed work node, from a readable source.
 * Includes embeddings (768-d) and artifact facts (commit share etc.).
 */
export async function getMatchableEvidence(studentIds: string[]): Promise<Map<string, MatchableEvidence[]>> {
  await ready();
  const out = new Map<string, MatchableEvidence[]>();
  if (!studentIds.length) return out;
  const [nodes, evRows, artRows, srcRows] = await Promise.all([
    db.select().from(graphNodes).where(inArray(graphNodes.studentId, studentIds)),
    db.select().from(evidence).where(and(inArray(evidence.studentId, studentIds), isNotNull(evidence.workNodeId))),
    db.select().from(artifacts).where(inArray(artifacts.studentId, studentIds)),
    db.select({ id: sources.id, readAllowed: sources.readAllowed }).from(sources).where(inArray(sources.studentId, studentIds)),
  ]);
  const allowedSrc = new Set(srcRows.filter((s) => s.readAllowed).map((s) => s.id));
  const vis = new Map(nodes.filter((n) => WORK_TYPES.has(n.type) && n.visible && !(n.meta as Record<string, unknown>)?.removed).map((n) => [n.id, n]));
  const arts = new Map(artRows.filter((a) => allowedSrc.has(a.sourceId)).map((a) => [a.id, a]));
  for (const e of evRows) {
    const n = vis.get(e.workNodeId!);
    const a = arts.get(e.artifactId);
    if (!n || !a) continue;
    const list = out.get(e.studentId) ?? [];
    list.push({
      evidence: toEvidence(e),
      anonClaim: e.anonClaim,
      embedding: e.embedding ?? null,
      workNodeId: n.id,
      workLabel: n.label,
      workType: n.type,
      artifact: { id: a.id, kind: a.kind, title: a.title, url: a.url, trust: a.trust, meta: stripInternalMeta(a.meta ?? {}) },
    });
    out.set(e.studentId, list);
  }
  return out;
}
