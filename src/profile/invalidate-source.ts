import { and, eq, inArray, sql } from "drizzle-orm";
import type { EvidencePreview, Trust } from "../core/types";
import { edgeStrength } from "./consolidate";
import type { db } from "../db/client";
import { artifacts, evidence, graphEdges, graphNodes, sources, students, suggestions } from "../db/schema";
import { PRIVATE_SOURCE_PHRASE } from "../core/private-evidence";
import { WORK_TYPES } from "./store";

export type ProfileTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Remove the old receipts and their derived wording in the same commit as the new locator. */
export async function invalidateSource(tx: ProfileTx, source: typeof sources.$inferSelect) {
  const { studentId, id } = source;
  // Accepting an old suggestion must never be able to put a quote back.
  await tx.delete(suggestions).where(and(eq(suggestions.studentId, studentId), sql`${suggestions.payload}->>'sourceId' = ${id}`));
  const old = await tx.delete(artifacts).where(eq(artifacts.sourceId, id)).returning({ id: artifacts.id });
  if (!old.length) return;
  const removed = await tx.delete(evidence).where(inArray(evidence.artifactId, old.map((a) => a.id))).returning({ id: evidence.id, work: evidence.workNodeId });
  if (!removed.length) return;

  const removedIds = new Set(removed.map((e) => e.id));
  const affected = new Set(removed.flatMap((e) => e.work ? [e.work] : []));
  const remaining = await tx.select({
    id: evidence.id, work: evidence.workNodeId, label: evidence.workLabel, artifactId: evidence.artifactId,
    trust: evidence.trust, private: evidence.isPrivate, claimKey: evidence.claimKey, actor: evidence.actor,
  }).from(evidence).where(eq(evidence.studentId, studentId));
  const weights = new Map(remaining.map((e) => [e.id, { trust: e.trust as Trust }]));
  const claimKeys = new Map(remaining.map((e) => [e.id, e.claimKey ?? e.id]));
  const team = new Set(remaining.filter((e) => e.actor === "team").map((e) => e.id));
  const edges = await tx.select().from(graphEdges).where(eq(graphEdges.studentId, studentId));
  const backed = new Set<string>();
  for (const edge of edges) {
    const ids = edge.evidenceIds.filter((e) => !removedIds.has(e));
    if (ids.length) backed.add(edge.toId);
    if (ids.length === edge.evidenceIds.length) continue;
    affected.add(edge.fromId);
    affected.add(edge.toId);
    if (!ids.length) await tx.delete(graphEdges).where(eq(graphEdges.id, edge.id));
    else await tx.update(graphEdges).set({ evidenceIds: ids, strength: edgeStrength(ids, weights, claimKeys, team) }).where(eq(graphEdges.id, edge.id));
  }

  const nodes = await tx.select().from(graphNodes).where(eq(graphNodes.studentId, studentId));
  for (const node of nodes) {
    const priorIds = Array.isArray(node.meta.evidenceIds) ? node.meta.evidenceIds as string[] : [];
    if (!affected.has(node.id) && !priorIds.some((i) => removedIds.has(i))) continue;
    const kept = remaining.filter((e) => e.work === node.id || priorIds.includes(e.id));
    if (!kept.length && !backed.has(node.id)) {
      await tx.delete(graphNodes).where(eq(graphNodes.id, node.id));
      continue;
    }
    // A shared work can keep its other quotes, but its old generated description, URL and org
    // may all have come from the replaced source. The next graph build fills those in again.
    const { userEdited, userVisible, userPinned, removed: hidden, unbacked } = node.meta;
    const edits = userEdited as { label?: string; summary?: string } | undefined;
    const work = WORK_TYPES.has(node.type);
    const publicLabel = kept.find((e) => !e.private && e.label)?.label;
    const onlyPrivate = kept.length > 0 && kept.every((e) => e.private);
    await tx.update(graphNodes).set({
      label: edits?.label ?? (work ? publicLabel || (onlyPrivate ? PRIVATE_SOURCE_PHRASE : "Work") : node.label),
      summary: edits?.summary ?? "",
      meta: {
        userEdited, userVisible, userPinned, removed: hidden, unbacked,
        ...(work || unbacked ? { evidenceIds: kept.map((e) => e.id), artifactIds: [...new Set(kept.map((e) => e.artifactId))] } : {}),
        ...(work ? { trust: kept.some((e) => e.trust === "verified") ? "verified" : kept.some((e) => e.trust === "document") ? "document" : "self_reported" } : {}),
        ...(onlyPrivate ? { private: true } : {}),
      },
    }).where(eq(graphNodes.id, node.id));
  }
  // The stored headline and bullets have no per-sentence provenance. They will be rewritten on the next read.
  const [student] = await tx.select({ previews: students.anonymizedEvidence }).from(students).where(eq(students.id, studentId));
  const previews = (student.previews as EvidencePreview[]).filter((p) => !removedIds.has(p.evidenceId));
  await tx.update(students).set({ anonymizedHeadline: null, anonymizedBullets: [], anonymizedEvidence: previews }).where(eq(students.id, studentId));
}
