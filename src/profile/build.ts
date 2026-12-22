/**
 * Profile build: sources -> fetch -> artifacts -> scrub -> extract (fast) -> ground -> consolidate (smart)
 * -> nodes + edges -> embed evidence -> anonymized summary -> lint. Emits the profile run events as work happens.
 */
import path from "node:path";
import crypto from "node:crypto";
import { and, asc, eq, inArray, isNotNull, notInArray, sql } from "drizzle-orm";
import { ai as realAi, trackCost, type Ai, type ScarceMode } from "../ai/gemini";
import { db, ready } from "../db/client";
import { artifacts, evidence, graphEdges, graphNodes, profileRuns, sources, students } from "../db/schema";
import { emit, flushEvents } from "../server/events";
import { leaseHeld } from "../server/run-lease";
import { scrubContacts, scrubPrivate, tidyText } from "../ingest/scrub";
import { NoAccessError, readGithubRepo } from "../ingest/github";
import { readUrl, normUrl } from "../ingest/url";
import { readPdf } from "../ingest/pdf";
import { readText } from "../ingest/text";
import { readSamplePack } from "../ingest/samplePack";
import { FixtureSourceError, SkipSourceError, isBanned, privateTerms, type FetchedArtifact, type ReadContext } from "../ingest/types";
import { allSourcesFailedMessage, plainError, PlainError } from "./errors";
import { extractArtifact, reaskNote, type ExtractResult } from "./extract";
import { buildGraph, directConsolidation, isSmallBuild, runConsolidation, type ArtifactIn, type EvidenceIn, type WorkHint } from "./consolidate";
import { lintTerms, majorTerms, plainDashes } from "./lint";
import { promptTerms, writeFounderText, type PreviewItem } from "./summary";
import { githubHandlesFromSources, sha, stableId, toEdge, toNode, WORK_TYPES } from "./store";
import type { EvidenceKind, SignalKey, Trust } from "../core/types";
import { PRIVATE_SOURCE_PHRASE, founderArtifact, privateIdentity, type PrivateIdentity } from "../core/private-evidence";
import { unpublishIfEmpty } from "./publication";
import { readPrivateSource } from "./private-repos";

const ROOT = process.cwd();
const SOURCE_CONCURRENCY = 4;
const ARTIFACT_CONCURRENCY = 3;

type SourceRow = typeof sources.$inferSelect;

export interface BuildOptions {
  ai?: Ai;
  /** ms between node/edge events so a live UI can animate them one by one. */
  pace?: number;
  log?: (s: string) => void;
  /** Seed scripts only: allow reading fixture files (sample packs, fixture PDFs). See src/ingest/paths.ts. */
  allowFixtures?: boolean;
  /**
   * Seed scripts only: sample private repos (source ids) whose items go in approved, as if the student had checked
   * them. Every other private item waits as pending for the student's check.
   */
  approvePrivate?: string[];
}

/**
 * Ends a run: the profile_runs row always moves to done or failed (GET /api/runs reads it), even if writing the
 * final event fails. Event messages are plain; raw errors only go to the log. A pass of a leased job writes its ending
 * only while it still holds the run, so a pass that woke up after a newer one took over can't overwrite that one's
 * ending (src/server/run-lease.ts).
 */
export async function finishRun(runId: string, ok: boolean, data: Record<string, unknown>, extra: { stats?: Record<string, unknown>; error?: string } = {}) {
  try {
    await emit(runId, ok ? "run.finished" : "run.failed", data);
    await flushEvents(runId);
  } catch (e) {
    console.warn(`[run ${runId}] could not write the final event: ${e instanceof Error ? e.message : e}`);
  }
  await db
    .update(profileRuns)
    .set(ok ? { status: "done", stats: extra.stats ?? data, finishedAt: new Date() } : { status: "failed", error: (extra.error ?? "").slice(0, 1000), finishedAt: new Date() })
    .where(and(eq(profileRuns.id, runId), leaseHeld(runId)));
}

async function pool<T>(items: T[], n: number, fn: (t: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: Math.min(n, queue.length) }, async () => {
      while (queue.length) await fn(queue.shift()!);
    }),
  );
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A private repo the student picked on GitHub. Sample packs marked private are read like any sample pack. */
export function isPrivateRepoSource(src: Partial<Pick<SourceRow, "kind" | "access">>): boolean {
  return src.access === "private" && src.kind === "github_repo";
}

/** What run events and the build log call a source: never a private repo's name. */
export function shownLabel(src: Pick<SourceRow, "label"> & Partial<Pick<SourceRow, "access">>): string {
  return src.access === "private" ? PRIVATE_SOURCE_PHRASE : src.label;
}

/** Text from a private repo gets the secret scan and the link redaction too. */
export function prepareText(f: Pick<FetchedArtifact, "text" | "meta">): string {
  return f.meta?.private === true ? scrubPrivate(f.text).text : scrubContacts(tidyText(f.text)).text;
}

/** File paths a private repo's text names: the file tree and the "## path" headings of the files Patron read. */
export function pathsInRepoText(text: string): string[] {
  const out = new Set<string>();
  const tree = text.split(/\n## File tree[^\n]*\n/)[1]?.split(/\n\n## /)[0] ?? "";
  for (const l of tree.split("\n")) if (l.trim() && !l.startsWith("[")) out.add(l.trim());
  for (const m of text.matchAll(/^## ([^\s][^\n]*\/[^\n]*|[^\s]+\.[A-Za-z0-9]{1,6})$/gm)) out.add(m[1].trim());
  return [...out];
}

/** What identifies one private repo: its owner and name, the paths it holds, and any names the sample marks. */
export function privateIdentityFor(src: Pick<SourceRow, "kind" | "locator">, f: Pick<FetchedArtifact, "title" | "meta">, text: string): PrivateIdentity {
  const [owner, repo] = src.kind === "github_repo" ? src.locator.split("/") : [null, null];
  const filesRead = Array.isArray(f.meta?.filesRead) ? (f.meta.filesRead as unknown[]).filter((x): x is string => typeof x === "string") : [];
  const marked = Array.isArray(f.meta?.identifying) ? (f.meta.identifying as unknown[]).filter((x): x is string => typeof x === "string") : [];
  return privateIdentity({ owner: owner ?? null, repo: repo ?? (typeof f.meta?.repo === "string" ? f.meta.repo : f.title), paths: [...filesRead, ...pathsInRepoText(text)], extraTerms: [f.title, ...marked] });
}

/** Reads one source into fetched artifacts (no model calls). */
export async function readSource(
  src: Pick<SourceRow, "kind" | "locator" | "label"> & Partial<Pick<SourceRow, "id" | "studentId" | "access" | "repoId" | "skipPaths">>,
  ctx: ReadContext,
  alreadyRead: Set<string>,
): Promise<FetchedArtifact[]> {
  if (isBanned(src.locator) || isBanned(src.label)) throw new SkipSourceError("This source is excluded.");
  if (isPrivateRepoSource(src)) return readPrivateSource({ studentId: src.studentId ?? ctx.studentId, repoId: src.repoId ?? null, skipPaths: src.skipPaths ?? [] }, ctx);
  switch (src.kind) {
    case "github_repo":
      return readGithubRepo(src.locator, ctx);
    case "url":
      return readUrl(src.locator, alreadyRead);
    case "pdf":
      return readPdf(src.locator, src.label, ctx);
    case "text":
      return readText(src.locator, src.label);
    case "sample_pack":
      return readSamplePack(src.locator, ctx);
    default:
      throw new SkipSourceError(`Unknown source kind ${src.kind}`);
  }
}

/** Recheck after slow I/O, under the same row lock an edit takes. A late worker cannot restore old receipts. */
export async function lockReadableSource(tx: Tx, src: SourceRow) {
  const [current] = await tx.select({ locator: sources.locator, label: sources.label, allowed: sources.readAllowed })
    .from(sources).where(eq(sources.id, src.id)).for("share");
  if (!current?.allowed || current.locator !== src.locator || isBanned(current.label)) throw new PlainError("Patron can no longer read this source.");
}

/** Scrub + store one artifact; returns its id and the stored (scrubbed) text. */
export async function storeArtifact(studentId: string, sourceId: string, f: FetchedArtifact, writer: Pick<typeof db, "insert"> = db) {
  const text = prepareText(f);
  const title = isBanned(f.title) ? "Untitled" : f.title;
  const id = stableId.artifact(sourceId, f.url, title);
  const contentHash = sha(text, 20);
  // A private repo's text is used for this read only: Patron keeps the hash (so a recheck can tell what changed) and
  // counts, never a copy of the code.
  const isPrivate = f.meta?.private === true;
  const stored = isPrivate ? "" : text;
  const meta = isPrivate ? { ...f.meta, words: (text.match(/\S+/g) ?? []).length } : f.meta;
  await writer
    .insert(artifacts)
    .values({ id, sourceId, studentId, kind: f.kind, title, url: f.url, text: stored, trust: f.trust, meta, contentHash, isPrivate })
    .onConflictDoUpdate({ target: artifacts.id, set: { kind: f.kind, title, url: f.url, text: stored, trust: f.trust, meta, contentHash, isPrivate } });
  return { id, text, title, contentHash, isPrivate };
}

export async function storeEvidence(studentId: string, artifactId: string, trust: Trust, res: ExtractResult, opts: { isPrivate?: boolean; approved?: boolean } = {}, writer: Pick<typeof db, "insert"> = db): Promise<string[]> {
  const ids: string[] = [];
  for (const it of res.items) {
    const id = stableId.evidence(studentId, artifactId, it.quote);
    ids.push(id);
    const row = {
      id,
      studentId,
      artifactId,
      claim: it.claim,
      quote: it.quote,
      locator: it.locator || "",
      kind: it.kind,
      trust,
      status: it.status,
      actor: it.actor,
      skills: it.skills,
      signals: it.signals,
      domains: it.domains,
      workLabel: it.workLabel,
      workType: it.workType,
      anonClaim: it.anonClaim,
      isPrivate: opts.isPrivate === true,
    };
    // A private repo's findings wait for the student's check. review is never in the update, so a rebuild keeps
    // what the student chose (evidence ids are stable).
    await writer
      .insert(evidence)
      .values({ ...row, claimKey: null, workNodeId: null, ...(opts.isPrivate && !opts.approved ? { review: "pending" } : {}) })
      .onConflictDoUpdate({ target: evidence.id, set: { ...row } });
  }
  return ids;
}

function contentHashOf(parts: string[]): string {
  return crypto.createHash("sha1").update(parts.sort().join("|")).digest("hex").slice(0, 20);
}

/**
 * The full build. Safe to re-run: artifacts, evidence and nodes keep stable ids, extraction is cached,
 * and the student's visibility toggles and label edits survive.
 */
/** Shown on a source whose page renders only in a browser, so the reader got almost no text. Status stays "read". */
export const THIN_PAGE_NOTE = "This page needs a browser to render, so there was nothing to read.";

export async function buildProfile(studentId: string, runId: string, opts: BuildOptions = {}) {
  await ready();
  const ai = opts.ai ?? realAi;
  const pace = opts.pace ?? 0;
  const log = opts.log ?? (() => {});
  const t0 = Date.now();

  await db.insert(profileRuns).values({ id: runId, studentId, kind: "profile", status: "running" }).onConflictDoNothing();

  try {
    const { result, costUsd } = await trackCost(async () => {
      const stu = (await db.select().from(students).where(eq(students.id, studentId)).limit(1))[0];
      if (!stu) throw new Error(`Student not found: ${studentId}`);
      const allSources = await db.select().from(sources).where(eq(sources.studentId, studentId)).orderBy(asc(sources.createdAt), asc(sources.id));
      // The run row holds the scope, so a resumed single-source read cannot become a full build.
      const [run] = await db.select({ stats: profileRuns.stats }).from(profileRuns).where(eq(profileRuns.id, runId));
      const sourceId = typeof run.stats.sourceId === "string" ? run.stats.sourceId : null;
      const readable = allSources.filter((s) => s.readAllowed);
      const allowed = sourceId ? readable.filter((s) => s.id === sourceId && s.access !== "private") : readable;
      if (sourceId && !allowed.length) throw new PlainError("Patron can no longer read this source.");
      const ctx: ReadContext = { studentId, githubHandles: githubHandlesFromSources(allSources), rootDir: ROOT, allowFixtures: opts.allowFixtures === true };

      await emit(runId, "run.started", { kind: "profile", studentId, ...(sourceId ? { sourceId } : {}), sources: allowed.map((s) => ({ id: s.id, label: shownLabel(s), kind: s.kind })) });

      // Sources the student turned off: their artifacts and evidence leave the profile.
      const blockedIds = sourceId ? [] : allSources.filter((s) => !s.readAllowed).map((s) => s.id);
      if (blockedIds.length) {
        await db.delete(evidence).where(inArray(evidence.artifactId, db.select({ id: artifacts.id }).from(artifacts).where(inArray(artifacts.sourceId, blockedIds))));
        await db.delete(artifacts).where(inArray(artifacts.sourceId, blockedIds));
      }

      // URLs listed as their own sources are not re-read by a hub page's link following.
      const alreadyRead = new Set<string>(readable.filter((s) => s.kind === "url").map((s) => normUrl(s.locator)));
      const touchedArtifacts: string[] = [];
      const touchedEvidence: string[] = [];
      let proposed = 0;
      let grounded = 0;
      const failures: unknown[] = [];

      await pool(allowed, SOURCE_CONCURRENCY, async (src) => {
        const sameSource = and(eq(sources.id, src.id), eq(sources.locator, src.locator), eq(sources.readAllowed, true));
        await db.update(sources).set({ status: "reading", error: null }).where(sameSource);
        await emit(runId, "source.reading", { sourceId: src.id, label: shownLabel(src) });
        const priv = isPrivateRepoSource(src);
        try {
          const own = new Set(alreadyRead);
          own.delete(normUrl(src.locator));
          const fetched = await readSource(src, ctx, own);
          for (const u of own) alreadyRead.add(u);
          let evCount = 0;
          const hashes: string[] = [];
          await pool(fetched, ARTIFACT_CONCURRENCY, async (f) => {
            const stored = await db.transaction(async (tx) => {
              await lockReadableSource(tx, src);
              return storeArtifact(studentId, src.id, f, tx);
            });
            touchedArtifacts.push(stored.id);
            hashes.push(stored.contentHash);
            await emit(runId, "artifact.read", { sourceId: src.id, artifactId: stored.id, title: priv ? PRIVATE_SOURCE_PHRASE : stored.title, kind: f.kind, chars: stored.text.length });
            if (stored.text.length < 60) return;
            const res = await extractArtifact(ai, {
              title: stored.title, kind: f.kind, trust: f.trust, url: f.url, text: stored.text, meta: f.meta, studentName: stu.name, studentHandles: ctx.githubHandles,
              ...(stored.isPrivate ? { cacheOwner: src.id, privateRepo: { identity: privateIdentityFor(src, f, stored.text) } } : {}),
            });
            proposed += res.proposed;
            grounded += res.grounded;
            // A private repo's log line gives counts only: no name, no error text (it can quote the model's answer).
            log(priv ? `  ${PRIVATE_SOURCE_PHRASE}: ${res.items.length} items (${res.grounded}/${res.proposed} grounded)` : `  ${src.label} / ${stored.title}: ${res.items.length} items (${res.grounded}/${res.proposed} grounded)${reaskNote(res.reasks)}`);
            const ids = await db.transaction(async (tx) => {
              await lockReadableSource(tx, src);
              await tx.update(artifacts).set({ meta: { ...(stored.isPrivate ? { ...f.meta, words: (stored.text.match(/\S+/g) ?? []).length } : f.meta), _works: res.works } }).where(eq(artifacts.id, stored.id));
              return storeEvidence(studentId, stored.id, f.trust, res, { isPrivate: stored.isPrivate, approved: opts.approvePrivate?.includes(src.id) === true }, tx);
            });
            touchedEvidence.push(...ids);
            evCount += ids.length;
            for (let i = 0; i < res.items.length; i++) {
              const it = res.items[i];
              await emit(runId, "evidence.found", { evidenceId: ids[i], artifactId: stored.id, claim: it.claim, kind: it.kind, trust: f.trust });
            }
          });
          // A page that renders only in a browser (a JS app) reads as a few characters. Say so instead of failing.
          const thin = fetched.length > 0 && evCount === 0 && fetched.every((f) => f.meta?.thin === true || f.text.trim().length < 200);
          const note = thin ? (src.kind === "url" ? THIN_PAGE_NOTE : "There was almost no text to read here.") : null;
          await db.update(sources).set({ status: "read", error: note, contentHash: contentHashOf(hashes), lastReadAt: new Date() }).where(sameSource);
          await emit(runId, "source.done", { sourceId: src.id, artifacts: fetched.length, evidence: evCount });
        } catch (e) {
          if (e instanceof NoAccessError) {
            // A private repo Patron can't open anymore. Nothing is deleted; founders stop seeing it until it's back.
            await db.update(sources).set({ status: "no_access", error: null }).where(sameSource);
            await emit(runId, "source.failed", { sourceId: src.id, message: e.message });
            return;
          }
          if (priv) {
            log(`  ! ${PRIVATE_SOURCE_PHRASE}: ${e instanceof Error ? e.name : "error"}`);
            if ((e as Error)?.name === "BudgetExceededError") throw e;
            failures.push(e);
            const message = e instanceof SkipSourceError || e instanceof PlainError ? plainError(e) : plainError(e, "Patron couldn’t read this private repo. Try again in a minute.").replace(/^Patron couldn't find this repository, or it isn't public\.$/, "Patron couldn’t read this private repo. Try again in a minute.");
            await db.update(sources).set({ status: "error", error: message }).where(sameSource);
            await emit(runId, "source.failed", { sourceId: src.id, message });
            return;
          }
          if (e instanceof FixtureSourceError) {
            // A fixture file outside a seed run: keep what the seed stored for this source.
            const keptArts = (await db.select({ id: artifacts.id }).from(artifacts).where(eq(artifacts.sourceId, src.id))).map((a) => a.id);
            const keptEv = keptArts.length ? (await db.select({ id: evidence.id }).from(evidence).where(inArray(evidence.artifactId, keptArts))).map((x) => x.id) : [];
            touchedArtifacts.push(...keptArts);
            touchedEvidence.push(...keptEv);
            await db.update(sources).set({ status: keptArts.length ? "read" : "error", error: keptArts.length ? null : e.message }).where(sameSource);
            await emit(runId, "source.done", { sourceId: src.id, artifacts: keptArts.length, evidence: keptEv.length, unchanged: true });
            return;
          }
          const raw = e instanceof Error ? e.message : String(e);
          log(`  ! ${src.label}: ${raw}`);
          if ((e as Error)?.name === "BudgetExceededError") throw e;
          failures.push(e);
          const message = plainError(e, "Patron couldn’t read this source. Try again in a minute.");
          await db.update(sources).set({ status: "error", error: message }).where(sameSource);
          await emit(runId, "source.failed", { sourceId: src.id, message });
        }
      });

      // Every source failed: say so instead of rebuilding from old evidence and reporting "Done".
      if (allowed.length > 0 && failures.length === allowed.length) throw new PlainError(allSourcesFailedMessage(failures));

      // Drop artifacts / evidence from earlier builds that this build no longer produced (only for sources read OK).
      await db.transaction(async (tx) => {
        await checkSourceSnapshot(tx, studentId, allowed);
        const okSources = allowed.length ? (await tx.select({ id: sources.id }).from(sources)
          .where(and(inArray(sources.id, allowed.map((s) => s.id)), eq(sources.status, "read")))).map((r) => r.id) : [];
        if (okSources.length) {
          const staleArts = await tx
            .select({ id: artifacts.id })
            .from(artifacts)
            .where(and(inArray(artifacts.sourceId, okSources), touchedArtifacts.length ? notInArray(artifacts.id, touchedArtifacts) : sql`true`));
          if (staleArts.length) {
            await tx.delete(evidence).where(inArray(evidence.artifactId, staleArts.map((a) => a.id)));
            await tx.delete(artifacts).where(inArray(artifacts.id, staleArts.map((a) => a.id)));
          }
          const okArts = (await tx.select({ id: artifacts.id }).from(artifacts).where(inArray(artifacts.sourceId, okSources))).map((a) => a.id);
          if (okArts.length)
            await tx.delete(evidence).where(and(inArray(evidence.artifactId, okArts), touchedEvidence.length ? notInArray(evidence.id, touchedEvidence) : sql`true`));
        }
      });

      const graph = await rebuildGraph(studentId, runId, { ai, pace, log });
      return { ...graph, sourceId, proposed, grounded, failedSources: failures.length };
    });

    const groundingRate = result.proposed ? Math.round((result.grounded / result.proposed) * 1000) / 1000 : 1;
    const stats = {
      ...(result.sourceId ? { sourceId: result.sourceId } : {}),
      nodes: result.nodes,
      edges: result.edges,
      evidence: result.evidence,
      evidenceTotal: result.evidenceTotal,
      orphans: result.orphans,
      hiddenWorks: result.hiddenWorks,
      groundingRate,
      costUsd: Math.round(costUsd * 10000) / 10000,
      ms: Date.now() - t0,
      proposed: result.proposed,
      grounded: result.grounded,
      failedSources: result.failedSources,
    };
    await finishRun(runId, true, stats);
    return stats;
  } catch (e) {
    const message = plainError(e);
    log(`  ! run failed: ${e instanceof Error ? e.message : e}`);
    await finishRun(runId, false, { message }, { error: message });
    throw e;
  }
}

type SourceSnapshot = Pick<SourceRow, "id" | "locator" | "readAllowed">;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

// A graph or summary refresh may be running in another request when the student edits a source.
// Lock only while publishing the result, and discard it if it used a locator that has since changed.
async function checkSourceSnapshot(tx: Tx, studentId: string, before: SourceSnapshot[]) {
  await tx.select({ id: students.id }).from(students).where(eq(students.id, studentId)).for("update");
  const now = await tx.select({ id: sources.id, locator: sources.locator, readAllowed: sources.readAllowed }).from(sources).where(eq(sources.studentId, studentId));
  const byId = new Map(now.map((s) => [s.id, s]));
  if (before.some((s) => s.locator !== byId.get(s.id)?.locator || s.readAllowed !== byId.get(s.id)?.readAllowed)) {
    throw new PlainError("Your sources changed during the read. Read them again.");
  }
}

/**
 * Consolidate all current evidence into nodes and edges, embed it, and write the anonymized summary.
 * Used by the full build and after accepting re-check suggestions.
 */
export async function rebuildGraph(studentId: string, runId: string | null, opts: { ai?: Ai; pace?: number; log?: (s: string) => void } = {}) {
  const ai = opts.ai ?? realAi;
  const pace = opts.pace ?? 0;
  const log = opts.log ?? (() => {});
  const ev = (type: string, data: Record<string, unknown>) => (runId ? emit(runId, type, data) : Promise.resolve());

  const stu = (await db.select().from(students).where(eq(students.id, studentId)).limit(1))[0];
  const allSources = await db.select().from(sources).where(eq(sources.studentId, studentId)).orderBy(asc(sources.createdAt), asc(sources.id));
  // A private repo Patron can't open anymore is left out like a source the student turned off (its rows stay).
  const allowedIds = new Set(allSources.filter((s) => s.readAllowed && s.status !== "no_access").map((s) => s.id));
  const artRows = (await db.select().from(artifacts).where(eq(artifacts.studentId, studentId)).orderBy(asc(artifacts.createdAt), asc(artifacts.id))).filter((a) => allowedIds.has(a.sourceId));
  const artIds = new Set(artRows.map((a) => a.id));
  const allEvRows = await db.select().from(evidence).where(eq(evidence.studentId, studentId)).orderBy(asc(evidence.createdAt), asc(evidence.id));
  // Only what the student approved is used: a private repo's findings wait for their check, and hidden ones never come.
  const evRows = allEvRows.filter((e) => artIds.has(e.artifactId) && e.review === "approved");
  // Rows left out that way (or from a private repo Patron can't open now) lose their work, so nothing downstream
  // picks them up from an earlier build. Public rows are never touched here.
  const parked = allEvRows.filter((e) => e.workNodeId && (e.review !== "approved" || (e.isPrivate && !artIds.has(e.artifactId)))).map((e) => e.id);
  if (parked.length) await db.update(evidence).set({ workNodeId: null }).where(inArray(evidence.id, parked));

  await ev("graph.consolidating", {});

  const srcLabel = new Map(allSources.map((x) => [x.id, x.label]));
  // A private repo reaches consolidation as "a private repo": no title, link or label, and its quotes stay out.
  const artMap = new Map<string, ArtifactIn>(
    artRows.map((a) => {
      const art: ArtifactIn = { id: a.id, title: a.title, kind: a.kind, trust: a.trust as Trust, url: a.url, meta: a.meta ?? {}, sourceLabel: srcLabel.get(a.sourceId) ?? null };
      if (!a.isPrivate) return [a.id, art];
      const meta = founderArtifact({ title: "", url: null, meta: art.meta, isPrivate: true }).meta;
      return [a.id, { ...art, title: PRIVATE_SOURCE_PHRASE, url: null, sourceLabel: PRIVATE_SOURCE_PHRASE, meta }];
    }),
  );
  const evIn: EvidenceIn[] = evRows.map((e) => ({
    id: e.id,
    artifactId: e.artifactId,
    claim: e.claim,
    quote: e.isPrivate ? "" : e.quote,
    kind: e.kind as EvidenceKind,
    trust: e.trust as Trust,
    status: e.status as EvidenceIn["status"],
    actor: e.actor as EvidenceIn["actor"],
    skills: e.skills ?? [],
    signals: (e.signals ?? []) as SignalKey[],
    domains: e.domains ?? [],
    workLabel: e.workLabel ?? "Work",
    workType: (WORK_TYPES.has(e.workType ?? "") ? e.workType : "project") as EvidenceIn["workType"],
  }));
  // Work hints: what the extractor said about each piece of work (kept in artifact meta._works), then bare labels.
  const hints: WorkHint[] = [];
  const seenHint = new Set<string>();
  for (const a of artRows) {
    const ws = ((a.meta ?? {}) as Record<string, unknown>)._works;
    if (!Array.isArray(ws)) continue;
    for (const w of ws as WorkHint[]) {
      const k = `${w.label}|${w.type}`;
      if (seenHint.has(k) || isBanned(w.label)) continue;
      seenHint.add(k);
      hints.push({ label: w.label, type: w.type, summary: w.summary ?? "", org: w.org ?? null, role: w.role ?? null, timeframe: w.timeframe ?? null, teamSize: w.teamSize ?? null });
    }
  }
  for (const e of evIn) {
    const k = `${e.workLabel}|${e.workType}`;
    if (seenHint.has(k)) continue;
    seenHint.add(k);
    hints.push({ label: e.workLabel, type: e.workType, summary: "", org: null, role: null, timeframe: null, teamSize: null });
  }

  const small = isSmallBuild(evIn);
  if (small && evIn.length) log(`  consolidation skipped: ${evIn.length} item(s) from one artifact, works taken from the extractor's hints`);
  const consolidation = !evIn.length
    ? { works: [], claimGroups: [], skills: [], interests: [], drop: [] }
    : small
      ? directConsolidation(evIn, hints)
      : await runConsolidation(ai, evIn, artMap, hints, { scarce: scarceFor(studentId) });
  const plan = buildGraph({ evidence: evIn, artifacts: artMap, consolidation, hints });
  const hiddenWorks = plan.nodes.filter((n) => n.visible === false).length;
  log(`  graph: ${plan.nodes.length} nodes (${hiddenWorks} works past the cap start hidden), ${plan.edges.length} edges, ${plan.setAside.size} evidence set aside, ${plan.dropped.size} excluded`);

  const { nodeRowsOut, edgeRows, removedByStudent, keyToId } = await db.transaction(async (tx) => {
    await checkSourceSnapshot(tx, studentId, allSources);
    // Preserve the student's choices: visibility and edited labels/summaries, keyed by stable node id.
    const oldNodes = await tx.select().from(graphNodes).where(eq(graphNodes.studentId, studentId));
    const oldById = new Map(oldNodes.map((n) => [n.id, n]));
    const keyToId = new Map(plan.nodes.map((n) => [n.key, stableId.node(studentId, n.key)]));
    const removedByStudent = new Set(oldNodes.filter((n) => (n.meta as Record<string, unknown>)?.removed).map((n) => n.id));

    // Evidence -> work node + claimKey.
    for (const e of evIn) {
      const wk = plan.evidenceWork.get(e.id);
      const workNodeId = wk ? keyToId.get(wk) ?? null : null;
      await tx.update(evidence).set({ workNodeId: workNodeId && !removedByStudent.has(workNodeId) ? workNodeId : null, claimKey: plan.claimKeys.get(e.id) ?? null }).where(eq(evidence.id, e.id));
    }

    // Nodes: upsert, then remove nodes the plan no longer has.
    const keepIds: string[] = [];
    const nodeRowsOut: Array<typeof graphNodes.$inferSelect> = [];
    for (const n of plan.nodes) {
      const nid = keyToId.get(n.key)!;
      keepIds.push(nid);
      const old = oldById.get(nid);
      const oldMeta = (old?.meta ?? {}) as Record<string, unknown>;
      const edited = oldMeta.userEdited as { label?: string; summary?: string } | undefined;
      const row = {
        id: nid,
        studentId,
        type: n.type,
        // Plain hyphens only, in what the system wrote and in the student's own edits.
        label: plainDashes(edited?.label ?? n.label),
        summary: plainDashes(edited?.summary ?? n.summary),
        // A student's own show/hide choice survives rebuilds; what the system chose last time does not. A work with
        // no edges stays hidden either way (nothing to show for it).
        visible: typeof oldMeta.userVisible === "boolean" && !n.meta.noEdges ? oldMeta.userVisible : n.visible ?? true,
        signalKey: n.signalKey,
        meta: { ...n.meta, ...(edited ? { userEdited: edited } : {}), ...(oldMeta.removed ? { removed: true } : {}), ...(typeof oldMeta.userVisible === "boolean" ? { userVisible: oldMeta.userVisible } : {}), ...(oldMeta.userPinned === true ? { userPinned: true } : {}) },
        key: n.key,
      };
      if (oldMeta.removed) row.visible = false;
      await tx.insert(graphNodes).values(row).onConflictDoUpdate({ target: graphNodes.id, set: { type: row.type, label: row.label, summary: row.summary, visible: row.visible, signalKey: row.signalKey, meta: row.meta, key: row.key } });
      nodeRowsOut.push({ ...row, createdAt: old?.createdAt ?? new Date() });
    }
    if (keepIds.length) await tx.delete(graphNodes).where(and(eq(graphNodes.studentId, studentId), notInArray(graphNodes.id, keepIds)));
    else await tx.delete(graphNodes).where(eq(graphNodes.studentId, studentId));

    // Edges: replace.
    await tx.delete(graphEdges).where(eq(graphEdges.studentId, studentId));
    const edgeRows = plan.edges
      .map((e) => {
        const from = keyToId.get(e.fromKey)!;
        const to = keyToId.get(e.toKey)!;
        return { id: stableId.edge(studentId, from, to), studentId, fromId: from, toId: to, type: e.type, strength: e.strength, evidenceIds: e.evidenceIds };
      })
      .filter((e) => e.evidenceIds.length > 0 && !removedByStudent.has(e.fromId) && !removedByStudent.has(e.toId));
    if (edgeRows.length) await tx.insert(graphEdges).values(edgeRows).onConflictDoNothing();
    // A reread can replace every quote. Check only once the replacement graph is complete.
    await unpublishIfEmpty(tx, studentId);
    return { nodeRowsOut, edgeRows, removedByStudent, keyToId };
  });

  // Events: work nodes first, then skills, signals, interests; each edge after both ends exist.
  const order = ["project", "experience", "writing", "course", "skill", "signal", "interest"];
  const visibleNodes = nodeRowsOut.filter((n) => !removedByStudent.has(n.id)).sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
  const emitted = new Set<string>();
  for (const n of visibleNodes) {
    await ev("node.added", { node: toNode(n) });
    emitted.add(n.id);
    for (const e of edgeRows) {
      if (e.toId === n.id && emitted.has(e.fromId)) await ev("edge.added", { edge: toEdge(e) });
    }
    if (pace) await sleep(pace);
  }

  // Embeddings for graph evidence.
  const graphEv = (await db.select().from(evidence).where(and(eq(evidence.studentId, studentId), isNotNull(evidence.workNodeId))).orderBy(asc(evidence.createdAt), asc(evidence.id))).filter((e) => artIds.has(e.artifactId));
  if (graphEv.length) {
    try {
      // A private row is embedded from its claim alone: after the private check, a private quote never goes to a model.
      const vecs = await ai.embed(graphEv.map((e) => (e.isPrivate ? e.claim : `${e.claim}\n${e.quote}`).slice(0, 2000)));
      for (let i = 0; i < graphEv.length; i++) await db.update(evidence).set({ embedding: vecs[i] }).where(eq(evidence.id, graphEv[i].id));
    } catch (e) {
      // Embeddings only feed retrieval in matching; a quota miss must not lose the graph.
      log(`  ! embeddings skipped: ${e instanceof Error ? e.message.slice(0, 200) : e}`);
    }
  }

  // Orphan check: every stored, grounded evidence item must be cited by a work node. The only allowed exceptions
  // are items the student removed with their work node, and excluded private terms.
  const allEv = (await db.select({ id: evidence.id, workNodeId: evidence.workNodeId, claim: evidence.claim, artifactId: evidence.artifactId, review: evidence.review }).from(evidence).where(eq(evidence.studentId, studentId))).filter((e) => artIds.has(e.artifactId) && e.review === "approved");
  const liveNodeIds = new Set(nodeRowsOut.filter((n) => !removedByStudent.has(n.id)).map((n) => n.id));
  const privateArtIds = new Set(artRows.filter((a) => a.isPrivate).map((a) => a.id));
  const orphanRows = allEv.filter((e) => !e.workNodeId || !liveNodeIds.has(e.workNodeId));
  const unexplained = orphanRows.filter((e) => !plan.dropped.has(e.id) && !removedByStudent.has(keyToId.get(plan.evidenceWork.get(e.id) ?? "") ?? ""));
  if (unexplained.length) {
    log(`  WARNING: ${unexplained.length} grounded evidence item(s) not cited by any work node: ${unexplained.map((e) => (privateArtIds.has(e.artifactId) ? "(a private repo item)" : e.claim.slice(0, 60))).join(" | ")}`);
    console.warn(`[profile] ${studentId}: ${unexplained.length} orphaned evidence item(s)`);
  }

  // Anonymized summary.
  const summary = await refreshSummary(studentId, { ai, log });
  await ev("summary.ready", { headline: summary.headline, bullets: summary.bullets });

  return { nodes: visibleNodes.length, edges: edgeRows.length, evidence: graphEv.length, studentName: stu?.name, orphans: unexplained.length, evidenceTotal: allEv.length, hiddenWorks };
}

/** Lint terms for a student: name, email, handles, personal hosts, work labels, orgs, repo names. */
export async function studentLintTerms(studentId: string): Promise<string[]> {
  return (await studentTerms(studentId)).terms;
}

/**
 * Lint terms, plus the ones that only name a private repo (its name and parts, paths, file names). Those are linted
 * like every other term but never put in a prompt: a model writing for founders sees private work only as claims, so
 * the identifying list is the one place it could learn the repo's name.
 */
export async function studentTerms(studentId: string): Promise<{ terms: string[]; privateOnly: Set<string> }> {
  const stu = (await db.select().from(students).where(eq(students.id, studentId)).limit(1))[0];
  const srcs = await db.select().from(sources).where(eq(sources.studentId, studentId)).orderBy(asc(sources.createdAt), asc(sources.id));
  const arts = await db.select({ url: artifacts.url, meta: artifacts.meta, title: artifacts.title, kind: artifacts.kind }).from(artifacts).where(eq(artifacts.studentId, studentId)).orderBy(asc(artifacts.createdAt), asc(artifacts.id));
  const nodes = await db.select().from(graphNodes).where(eq(graphNodes.studentId, studentId)).orderBy(asc(graphNodes.id));
  const hosts = new Set<string>();
  for (const s of srcs) if (s.kind === "url") try { hosts.add(new URL(s.locator).hostname); } catch {}
  for (const a of arts) if (a.url) try { hosts.add(new URL(a.url).hostname); } catch {}
  const workLabels = nodes.filter((n) => WORK_TYPES.has(n.type)).map((n) => n.label);
  const orgs = nodes.map((n) => (n.meta as Record<string, unknown>)?.org).filter((x): x is string => typeof x === "string" && x.length > 1);
  const isPriv = (a: (typeof arts)[number]) => ((a.meta ?? {}) as Record<string, unknown>).private === true;
  const extra = arts.filter((a) => a.kind === "repo" && !isPriv(a)).flatMap((a) => [a.title, String((a.meta as Record<string, unknown>)?.repo ?? "")]);
  // A private repo's name, distinctive path segments and file names are identifying too.
  const privExtra: string[] = [];
  for (const a of arts) {
    if (!isPriv(a)) continue;
    const m = (a.meta ?? {}) as Record<string, unknown>;
    const marked = Array.isArray(m.identifying) ? (m.identifying as unknown[]).filter((x): x is string => typeof x === "string") : [];
    privExtra.push(a.title, ...privateIdentity({ repo: a.title, paths: Array.isArray(m.filesRead) ? (m.filesRead as string[]) : [], extraTerms: marked }).terms);
  }
  const allow = nodes.filter((n) => n.type === "skill").map((n) => n.label);
  // A double major ("Physics and Philosophy") is a term; a single major is not (see majorTerms).
  const base = { name: stu?.name ?? "", email: stu?.email ?? "", githubHandles: githubHandlesFromSources(srcs), sourceHosts: [...hosts], workLabels, orgs, allow };
  const publicExtra = [...extra, ...privateTerms(), ...majorTerms(stu?.major ?? "")];
  const terms = lintTerms({ ...base, extra: [...publicExtra, ...privExtra] });
  if (!privExtra.length) return { terms, privateOnly: new Set() };
  const without = new Set(lintTerms({ ...base, extra: publicExtra }).map((t) => t.toLowerCase()));
  return { terms, privateOnly: new Set(terms.filter((t) => !without.has(t.toLowerCase())).map((t) => t.toLowerCase())) };
}

/** Students whose consolidation and summary may use scarce models (daily cap under 100). PATRON_SCARCE_STUDENTS, default stu_felix. */
export function scarceFor(studentId: string): ScarceMode {
  const list = (process.env.PATRON_SCARCE_STUDENTS ?? "stu_felix").split(",").map((s) => s.trim()).filter(Boolean);
  return list.includes(studentId) ? "allow" : "avoid";
}

/** Re-writes the anonymized headline, bullets and evidence previews from the visible graph. */
export async function refreshSummary(studentId: string, opts: { ai?: Ai; log?: (s: string) => void; dryRun?: boolean } = {}) {
  const ai = opts.ai ?? realAi;
  const snapshot = await db.select({ id: sources.id, locator: sources.locator, readAllowed: sources.readAllowed }).from(sources).where(eq(sources.studentId, studentId));
  const save = async (summary: Pick<typeof students.$inferSelect, "anonymizedHeadline" | "anonymizedBullets" | "anonymizedEvidence">) => {
    if (opts.dryRun) return;
    await db.transaction(async (tx) => {
      await checkSourceSnapshot(tx, studentId, snapshot);
      await tx.update(students).set(summary).where(eq(students.id, studentId));
    });
  };
  const stu = (await db.select().from(students).where(eq(students.id, studentId)).limit(1))[0];
  const nodes = await db.select().from(graphNodes).where(eq(graphNodes.studentId, studentId)).orderBy(asc(graphNodes.id));
  const visibleWork = nodes.filter((n) => WORK_TYPES.has(n.type) && n.visible);
  const visibleIds = new Set(visibleWork.map((n) => n.id));
  const evRows = (await db.select().from(evidence).where(eq(evidence.studentId, studentId)).orderBy(asc(evidence.createdAt), asc(evidence.id))).filter((e) => e.workNodeId && visibleIds.has(e.workNodeId) && e.review === "approved");
  const arts = new Map((await db.select().from(artifacts).where(eq(artifacts.studentId, studentId))).map((a) => [a.id, a]));
  const { terms, privateOnly } = await studentTerms(studentId);

  const trustRank: Record<string, number> = { verified: 3, document: 2, self_reported: 1 };
  const kindRank: Record<string, number> = { measured_result: 5, shipped: 4, built: 3, customer_work: 3, led: 3, researched: 2, designed: 2, wrote: 2, coursework: 1, other: 0 };
  const score = (e: (typeof evRows)[number]) => (e.status === "done" ? 10 : 0) + (e.actor === "student" ? 3 : 0) + trustRank[e.trust] * 2 + (kindRank[e.kind] ?? 0);

  if (!visibleWork.length || !evRows.length) {
    const headline = `${(await import("./lint")).headlinePrefix(stu.classYear, stu.major)} Profile still being built.`;
    await save({ anonymizedHeadline: headline, anonymizedBullets: [], anonymizedEvidence: [] });
    return { headline, bullets: [] as string[] };
  }

  // Work the student pinned goes first, in the card's text and in the evidence it previews. With nothing pinned the
  // order, and so the prompt and its cached answer, is exactly what it was before pins existed.
  const pinned = new Set(visibleWork.filter((w) => ((w.meta ?? {}) as Record<string, unknown>).userPinned === true).map((w) => w.id));
  const pinOf = (workId: string | null | undefined) => (workId && pinned.has(workId) ? 1 : 0);
  const works = visibleWork
    .map((w) => [pinOf(w.id), w] as const)
    .map(([pin, w]) => {
      const evs = evRows.filter((e) => e.workNodeId === w.id).sort((a, b) => score(b) - score(a));
      const meta = (w.meta ?? {}) as Record<string, unknown>;
      const wSkills = [...new Set(evs.flatMap((e) => e.skills ?? []))].slice(0, 6);
      return [pin, { label: w.label, type: w.type, summary: w.summary, org: (meta.org as string) ?? null, trust: String(meta.trust ?? "document"), skills: wSkills, evidence: evs.map((e) => ({ claim: e.claim, trust: e.trust as Trust, kind: e.kind as EvidenceKind })), weight: evs.slice(0, 4).reduce((a, e) => a + score(e), 0) }] as const;
    })
    .sort(([pa, a], [pb, b]) => pb - pa || b.weight - a.weight)
    .map(([, w]) => w);
  const skills = nodes.filter((n) => n.type === "skill" && !(n.meta as Record<string, unknown>)?.unbacked).map((n) => n.label);
  const signals = nodes.filter((n) => n.type === "signal").map((n) => n.label);

  // Evidence previews: best item per claimKey, verified first, at most 8, spread across works.
  const picked: typeof evRows = [];
  const seenCk = new Set<string>();
  const perWork = new Map<string, number>();
  for (const e of [...evRows].sort((a, b) => pinOf(b.workNodeId) - pinOf(a.workNodeId) || score(b) - score(a))) {
    const ck = e.claimKey ?? e.id;
    if (seenCk.has(ck) || (perWork.get(e.workNodeId!) ?? 0) >= 2) continue;
    seenCk.add(ck);
    perWork.set(e.workNodeId!, (perWork.get(e.workNodeId!) ?? 0) + 1);
    picked.push(e);
    if (picked.length >= 8) break;
  }
  const items: PreviewItem[] = picked.map((e, i) => {
    const a = arts.get(e.artifactId);
    // A private repo's meta keeps only languages and commit counts (founderArtifact).
    const meta = a?.isPrivate ? founderArtifact({ title: "", url: null, meta: a.meta ?? {}, isPrivate: true }).meta : (a?.meta ?? {});
    return { ref: `e${i + 1}`, evidenceId: e.id, claim: e.claim, kind: e.kind as EvidenceKind, trust: e.trust as Trust, skills: e.skills ?? [], artifact: { kind: a?.kind ?? "note", trust: (a?.trust ?? e.trust) as Trust, meta } };
  });

  const out = await writeFounderText(ai, { classYear: stu.classYear, major: stu.major, works, skills, signals }, items, terms, {
    identifying: promptTerms(terms, stu.name, stu.email).filter((t) => !privateOnly.has(t.toLowerCase())),
    scarce: scarceFor(studentId),
  });
  if (out.report.fixRounds || out.report.fallbacks.length)
    opts.log?.(`  founder text: ${out.report.fixRounds} fix round(s), fixed ${out.report.fixed.length}, structured fallbacks: ${out.report.fallbacks.join(", ") || "none"}`);

  // dryRun returns the new text without saving it (for checking a prompt or lint change).
  await save({ anonymizedHeadline: out.headline, anonymizedBullets: out.bullets, anonymizedEvidence: out.evidence });
  return { headline: out.headline, bullets: out.bullets };
}

export const _internal = { path };
