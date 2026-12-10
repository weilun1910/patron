/**
 * Re-check: refetch every readable source, compare content hashes, extract only what changed, and turn the
 * difference into Suggestions the student accepts or dismisses (or that apply themselves with auto-apply on).
 */
import crypto from "node:crypto";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { ai as realAi, trackCost, type Ai } from "../ai/gemini";
import { db, ready } from "../db/client";
import { artifacts, evidence, graphNodes, profileRuns, sources, students, suggestions } from "../db/schema";
import { emit } from "../server/events";
import { id as newId } from "../core/ids";
import { normUrl } from "../ingest/url";
import { FixtureSourceError, SkipSourceError, type FetchedArtifact, type ReadContext } from "../ingest/types";
import { NoAccessError } from "../ingest/github";
import { PRIVATE_SOURCE_PHRASE } from "../core/private-evidence";
import { allSourcesFailedMessage, plainError, PlainError } from "./errors";
import { extractArtifact, type GroundedItem } from "./extract";
import { normalizeForMatch } from "./ground";
import { finishRun, isPrivateRepoSource, lockReadableSource, prepareText, privateIdentityFor, readSource, rebuildGraph, shownLabel } from "./build";
import { githubHandlesFromSources, sha, stableId, WORK_TYPES } from "./store";
import { slug } from "./skills";

/* ---------------- pure diffing ---------------- */

function words(s: string): Set<string> {
  return new Set(
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2),
  );
}

export function jaccard(a: string, b: string): number {
  const A = words(a);
  const B = words(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / (A.size + B.size - inter);
}

export interface ClaimLike {
  claim: string;
  quote: string;
}

/** Same evidence if the normalized quotes match or the claims say nearly the same thing. */
export function sameEvidence(a: ClaimLike, b: ClaimLike): boolean {
  const qa = normalizeForMatch(a.quote).toLowerCase();
  const qb = normalizeForMatch(b.quote).toLowerCase();
  if (qa === qb || (qa.length > 30 && (qa.includes(qb) || qb.includes(qa)))) return true;
  return jaccard(a.claim, b.claim) >= 0.6;
}

export function diffEvidence<O extends ClaimLike, N extends ClaimLike>(existing: O[], incoming: N[]): { added: N[]; kept: N[]; removed: O[] } {
  const added: N[] = [];
  const kept: N[] = [];
  const matched = new Set<number>();
  for (const n of incoming) {
    const idx = existing.findIndex((o, i) => !matched.has(i) && sameEvidence(o, n));
    if (idx >= 0) {
      matched.add(idx);
      kept.push(n);
    } else added.push(n);
  }
  const removed = existing.filter((_, i) => !matched.has(i));
  return { added, kept, removed };
}

/* ---------------- suggestion payloads ---------------- */

export interface SuggestionPayload {
  sourceId: string;
  /** New artifact content to store when accepted. */
  artifact?: { id: string; kind: FetchedArtifact["kind"]; title: string; url: string | null; text: string; trust: FetchedArtifact["trust"]; meta: Record<string, unknown>; contentHash: string };
  items?: GroundedItem[];
  workNodeId?: string | null;
  workLabel?: string;
  skills?: string[];
  removeArtifactId?: string;
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Read existing suggestions and insert new ones under the same lock, even when a re-check is resumed. */
function withSuggestionLock<T>(studentId: string, write: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"suggestions:" + studentId}))`);
    return write(tx);
  });
}

/* ---------------- the re-check run ---------------- */

export async function recheckSources(studentId: string, runId: string, opts: { ai?: Ai; log?: (s: string) => void; allowFixtures?: boolean } = {}) {
  await ready();
  const ai = opts.ai ?? realAi;
  const log = opts.log ?? (() => {});
  const t0 = Date.now();
  await db.insert(profileRuns).values({ id: runId, studentId, kind: "recheck", status: "running" }).onConflictDoNothing();
  try {
    const { result, costUsd } = await trackCost(async () => {
      const stu = (await db.select().from(students).where(eq(students.id, studentId)).limit(1))[0];
      if (!stu) throw new Error(`Student not found: ${studentId}`);
      const allSources = await db.select().from(sources).where(eq(sources.studentId, studentId)).orderBy(asc(sources.createdAt), asc(sources.id));
      const allowed = allSources.filter((s) => s.readAllowed);
      const ctx: ReadContext = { studentId, githubHandles: githubHandlesFromSources(allSources), rootDir: process.cwd(), allowFixtures: opts.allowFixtures === true };
      await emit(runId, "run.started", { kind: "recheck", studentId, sources: allowed.map((s) => ({ id: s.id, label: shownLabel(s), kind: s.kind })) });

      const nodes = await db.select().from(graphNodes).where(eq(graphNodes.studentId, studentId)).orderBy(asc(graphNodes.id));
      const workNodes = nodes.filter((n) => WORK_TYPES.has(n.type));
      const existingEv = await db.select().from(evidence).where(eq(evidence.studentId, studentId)).orderBy(asc(evidence.createdAt), asc(evidence.id));
      const labelToNode = new Map<string, string>();
      for (const n of workNodes) labelToNode.set(slug(n.label), n.id);
      for (const e of existingEv) if (e.workLabel && e.workNodeId) labelToNode.set(slug(e.workLabel), e.workNodeId);

      const created: string[] = [];
      // Suggestions from a private repo never apply on their own: accepting one is the student's check.
      const createdPrivate = new Set<string>();
      const failures: unknown[] = [];
      const alreadyRead = new Set<string>(allowed.filter((s) => s.kind === "url").map((s) => normUrl(s.locator)));

      for (const src of allowed) {
        await emit(runId, "source.reading", { sourceId: src.id, label: shownLabel(src) });
        const priv = isPrivateRepoSource(src);
        try {
          const own = new Set(alreadyRead);
          own.delete(normUrl(src.locator));
          const fetched = await readSource(src, ctx, own);
          const prepared = fetched.map((f) => {
            const text = prepareText(f);
            return { f, text, id: stableId.artifact(src.id, f.url, f.title), contentHash: sha(text, 20), isPrivate: f.meta?.private === true };
          });
          const newHash = crypto.createHash("sha1").update(prepared.map((p) => p.contentHash).sort().join("|")).digest("hex").slice(0, 20);
          if (src.contentHash && newHash === src.contentHash) {
            await emit(runId, "source.done", { sourceId: src.id, artifacts: fetched.length, evidence: 0, unchanged: true });
            continue;
          }
          const oldArts = await db.select().from(artifacts).where(eq(artifacts.sourceId, src.id)).orderBy(asc(artifacts.createdAt), asc(artifacts.id));
          const oldById = new Map(oldArts.map((a) => [a.id, a]));
          let found = 0;
          for (const p of prepared) {
            const old = oldById.get(p.id);
            if (old && old.contentHash === p.contentHash) continue;
            const res = await extractArtifact(ai, {
              title: p.f.title, kind: p.f.kind, trust: p.f.trust, url: p.f.url, text: p.text, meta: p.f.meta, studentName: stu.name, studentHandles: ctx.githubHandles,
              ...(p.isPrivate ? { cacheOwner: src.id, privateRepo: { identity: privateIdentityFor(src, p.f, p.text) } } : {}),
            });
            if (!res.items.length) continue;
            const saved = await withSuggestionLock(studentId, async (tx) => {
              await lockReadableSource(tx, src);
              const history = await tx.select({ kind: suggestions.kind, status: suggestions.status, payload: suggestions.payload })
                .from(suggestions).where(and(eq(suggestions.studentId, studentId), inArray(suggestions.status, ["open", "dismissed"])));
              const known: ClaimLike[] = await tx.select({ claim: evidence.claim, quote: evidence.quote }).from(evidence).where(eq(evidence.studentId, studentId));
              const skillLabels = new Set(nodes.filter((n) => n.type === "skill").map((n) => slug(n.label)));
              for (const row of history) {
                const payload = row.payload as unknown as SuggestionPayload;
                known.push(...(payload.items ?? []));
                if (row.status === "open" && row.kind === "new_skill") for (const sk of payload.skills ?? []) skillLabels.add(slug(sk));
              }
              const ids: string[] = [];
              const { added } = diffEvidence(known, res.items);
              // A private repo's suggestion keeps no copy of the code either: text is "" and only counts go in meta.
              const meta = p.isPrivate ? { ...p.f.meta, words: (p.text.match(/\S+/g) ?? []).length, _works: res.works } : { ...p.f.meta, _works: res.works };
              const artifactPayload = { id: p.id, kind: p.f.kind, title: p.f.title, url: p.f.url, text: p.isPrivate ? "" : p.text, trust: p.f.trust, meta, contentHash: p.contentHash };
              // Group by work: known work -> new_evidence / changed_work; unknown -> new_work.
              const byWork = new Map<string, GroundedItem[]>();
              for (const it of added) byWork.set(it.workLabel, [...(byWork.get(it.workLabel) ?? []), it]);
              for (const [workLabel, items] of byWork) {
                const nodeId = labelToNode.get(slug(workLabel)) ?? null;
                const kind = nodeId ? (old ? "changed_work" : "new_evidence") : "new_work";
                const title = nodeId
                  ? `${old ? "Updated" : "New evidence for"} ${workNodes.find((n) => n.id === nodeId)?.label ?? workLabel}: ${items[0].claim}`
                  : `New ${items[0].workType === "writing" ? "writing" : items[0].workType === "experience" ? "experience" : "project"} found: ${workLabel}`;
                const detail = `Patron re-read ${src.label} and found ${items.length} new piece${items.length === 1 ? "" : "s"} of evidence. ${items
                  .slice(0, 3)
                  .map((i) => `"${i.claim}"`)
                  .join(" ")}`;
                const payload: SuggestionPayload = { sourceId: src.id, artifact: artifactPayload, items, workNodeId: nodeId, workLabel, skills: [...new Set(items.flatMap((i) => i.skills))] };
                const sid = newId("sug");
                await tx.insert(suggestions).values({ id: sid, studentId, kind, title: title.slice(0, 200), detail: detail.slice(0, 1000), payload: payload as unknown as Record<string, unknown>, status: "open" });
                ids.push(sid);
                const newSkills = [...new Map((payload.skills ?? []).map((s) => [slug(s), s])).values()].filter((s) => !skillLabels.has(slug(s)));
                for (const sk of newSkills.slice(0, 2)) {
                  skillLabels.add(slug(sk));
                  const skId = newId("sug");
                  await tx.insert(suggestions).values({ id: skId, studentId, kind: "new_skill", title: `New skill seen: ${sk}`, detail: `Shown by: "${items.find((i) => i.skills.includes(sk))?.claim ?? items[0].claim}"`, payload: { ...payload, skills: [sk] } as unknown as Record<string, unknown>, status: "open" });
                  ids.push(skId);
                }
              }
              return { ids, count: added.length };
            });
            found += saved.count;
            created.push(...saved.ids);
            if (p.isPrivate) for (const id of saved.ids) createdPrivate.add(id);
          }
          // Compare by artifact id: different pages can have the same title.
          const present = new Set(prepared.map((p) => p.id));
          const missing = oldArts.filter((old) => !present.has(old.id));
          if (missing.length) {
            const saved = await withSuggestionLock(studentId, async (tx) => {
              await lockReadableSource(tx, src);
              const open = await tx.select({ payload: suggestions.payload }).from(suggestions)
                .where(and(eq(suggestions.studentId, studentId), eq(suggestions.kind, "stale_work"), eq(suggestions.status, "open")));
              const stale = new Set(open.map((s) => s.payload.removeArtifactId));
              const ids: string[] = [];
              for (const old of missing) {
                if (stale.has(old.id)) continue;
                const sid = newId("sug");
                await tx.insert(suggestions).values({ id: sid, studentId, kind: "stale_work", title: `No longer found: ${old.title}`, detail: `Patron could not find "${old.title}" when it re-read ${src.label}. Remove it to take its evidence out of your profile.`, payload: { sourceId: src.id, removeArtifactId: old.id }, status: "open" });
                ids.push(sid);
              }
              return ids;
            });
            created.push(...saved);
            if (priv) for (const id of saved) createdPrivate.add(id);
          }
          if (src.status === "changed") {
            await db.update(sources).set({ status: "read", lastReadAt: new Date(), contentHash: newHash })
              .where(and(eq(sources.id, src.id), eq(sources.locator, src.locator), eq(sources.status, "changed"), eq(sources.readAllowed, true)));
          }
          await emit(runId, "source.done", { sourceId: src.id, artifacts: fetched.length, evidence: found });
        } catch (e) {
          if (e instanceof NoAccessError) {
            await db.update(sources).set({ status: "no_access", error: null }).where(eq(sources.id, src.id));
            await emit(runId, "source.failed", { sourceId: src.id, message: e.message });
            continue;
          }
          if (priv) {
            log(`  ! ${PRIVATE_SOURCE_PHRASE}: ${e instanceof Error ? e.name : "error"}`);
            if ((e as Error)?.name === "BudgetExceededError") throw e;
            failures.push(e);
            const message = e instanceof SkipSourceError || e instanceof PlainError ? plainError(e) : "Patron couldn't re-read this private repo. Try again in a minute.";
            await emit(runId, "source.failed", { sourceId: src.id, message });
            continue;
          }
          if (e instanceof FixtureSourceError) {
            await emit(runId, "source.done", { sourceId: src.id, artifacts: 0, evidence: 0, unchanged: true });
            continue;
          }
          log(`  ! ${src.label}: ${e instanceof Error ? e.message : e}`);
          if ((e as Error)?.name === "BudgetExceededError") throw e;
          failures.push(e);
          await emit(runId, "source.failed", { sourceId: src.id, message: plainError(e, "Patron couldn't re-read this source. Try again in a minute.") });
        }
      }
      if (allowed.length > 0 && failures.length === allowed.length) throw new PlainError(allSourcesFailedMessage(failures));

      const autoApply = created.filter((sid) => !createdPrivate.has(sid));
      if (stu.autoApplyUpdates && autoApply.length) {
        for (const sid of autoApply) await applySuggestion(sid, { rebuild: false });
        await rebuildGraph(studentId, runId, { ai, log });
      }
      return { suggestions: created.length, autoApplied: stu.autoApplyUpdates, failedSources: failures.length };
    });
    const stats = { ...result, costUsd: Math.round(costUsd * 10000) / 10000, ms: Date.now() - t0 };
    await finishRun(runId, true, stats);
    return stats;
  } catch (e) {
    const message = plainError(e);
    log(`  ! recheck failed: ${e instanceof Error ? e.message : e}`);
    await finishRun(runId, false, { message }, { error: message });
    throw e;
  }
}

/** Writes an accepted suggestion's rows. The caller rebuilds the graph (one consolidation for many accepts). */
export async function applySuggestion(suggestionId: string, opts: { rebuild?: boolean; ai?: Ai } = {}) {
  const studentId = await db.transaction(async (tx) => {
    const s = (await tx.select().from(suggestions).where(eq(suggestions.id, suggestionId)).limit(1).for("update"))[0];
    if (!s) throw new Error("Suggestion not found");
    if (s.status !== "open") return null;
    const p = s.payload as unknown as SuggestionPayload;
    if (p.removeArtifactId) {
      await tx.delete(evidence).where(eq(evidence.artifactId, p.removeArtifactId));
      await tx.delete(artifacts).where(eq(artifacts.id, p.removeArtifactId));
    }
    if (p.artifact) {
      const a = p.artifact;
      const isPrivate = (a.meta as Record<string, unknown> | undefined)?.private === true;
      await tx
        .insert(artifacts)
        .values({ id: a.id, sourceId: p.sourceId, studentId: s.studentId, kind: a.kind, title: a.title, url: a.url, text: a.text, trust: a.trust, meta: a.meta, contentHash: a.contentHash, isPrivate })
        .onConflictDoUpdate({ target: artifacts.id, set: { kind: a.kind, title: a.title, url: a.url, text: a.text, trust: a.trust, meta: a.meta, contentHash: a.contentHash, isPrivate } });
      for (const it of p.items ?? []) {
        const evId = stableId.evidence(s.studentId, a.id, it.quote);
        const row = { id: evId, studentId: s.studentId, artifactId: a.id, claim: it.claim, quote: it.quote, locator: it.locator || "", kind: it.kind, trust: a.trust, status: it.status, actor: it.actor, skills: it.skills, signals: it.signals, domains: it.domains, workLabel: it.workLabel, workType: it.workType, anonClaim: it.anonClaim, workNodeId: p.workNodeId ?? null, isPrivate };
        await tx.insert(evidence).values(row).onConflictDoUpdate({ target: evidence.id, set: row });
      }
    }
    await tx.update(suggestions).set({ status: "accepted" }).where(eq(suggestions.id, suggestionId));
    // Mark sibling suggestions that carry the same artifact as accepted too (new_skill + new_evidence pairs).
    if (p.artifact) {
      const open = await tx.select().from(suggestions).where(and(eq(suggestions.studentId, s.studentId), eq(suggestions.status, "open")));
      const siblings = open.filter((o) => (o.payload as unknown as SuggestionPayload).artifact?.id === p.artifact!.id && (o.payload as unknown as SuggestionPayload).workLabel === p.workLabel);
      if (siblings.length) await tx.update(suggestions).set({ status: "accepted" }).where(inArray(suggestions.id, siblings.map((x) => x.id)));
    }
    return s.studentId;
  });
  if (studentId && opts.rebuild) await rebuildGraph(studentId, null, { ai: opts.ai });
}
