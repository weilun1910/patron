/** Row <-> contract mapping and small shared queries for the student side. */
import crypto from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { db } from "../db/client";
import { artifacts, evidence, graphEdges, graphNodes, sources, students, suggestions } from "../db/schema";
import { StudentPreferences, type Artifact, type Evidence, type GraphEdge, type GraphNode, type Source, type Student, type Suggestion } from "../core/types";
import { dropSubject } from "../core/anon";

export function sha(s: string, n = 14): string {
  return crypto.createHash("sha1").update(s).digest("hex").slice(0, n);
}

/** Stable ids so rebuilds keep the same evidence / node ids (matching results keep pointing at them). */
export const stableId = {
  artifact: (sourceId: string, url: string | null, title: string) => `art_${sha(`${sourceId}|${url ?? ""}|${title}`)}`,
  evidence: (studentId: string, artifactId: string, quote: string) => `ev_${sha(`${studentId}|${artifactId}|${quote}`)}`,
  node: (studentId: string, key: string) => `nod_${sha(`${studentId}|${key}`)}`,
  edge: (studentId: string, from: string, to: string) => `edg_${sha(`${studentId}|${from}|${to}`)}`,
};

type StudentRow = typeof students.$inferSelect;
type SourceRow = typeof sources.$inferSelect;
type ArtifactRow = typeof artifacts.$inferSelect;
type EvidenceRow = typeof evidence.$inferSelect;
type NodeRow = typeof graphNodes.$inferSelect;
type EdgeRow = typeof graphEdges.$inferSelect;
type SuggestionRow = typeof suggestions.$inferSelect;

export function toStudent(r: StudentRow): Student {
  return {
    id: r.id,
    name: r.name,
    email: r.email,
    classYear: r.classYear,
    major: r.major,
    isSample: r.isSample,
    published: r.published,
    autoApplyUpdates: r.autoApplyUpdates,
    preferences: StudentPreferences.parse(r.preferences ?? {}),
    anonymizedHeadline: r.anonymizedHeadline,
    anonymizedBullets: r.anonymizedBullets ?? [],
    createdAt: r.createdAt.toISOString(),
    photoKey: r.photoKey ?? null,
  };
}

export function toSource(r: SourceRow): Source {
  return {
    id: r.id,
    studentId: r.studentId,
    kind: r.kind as Source["kind"],
    label: r.label,
    locator: r.locator,
    readAllowed: r.readAllowed,
    status: r.status as Source["status"],
    error: r.error,
    contentHash: r.contentHash,
    lastReadAt: r.lastReadAt ? r.lastReadAt.toISOString() : null,
    // Only private repos carry these, so a public source's shape is the same as before.
    ...(r.access === "private" ? { access: "private" as const, repoId: r.repoId } : {}),
  };
}

export function toArtifact(r: ArtifactRow): Artifact {
  return { id: r.id, sourceId: r.sourceId, studentId: r.studentId, kind: r.kind as Artifact["kind"], title: r.title, url: r.url, text: r.text, trust: r.trust as Artifact["trust"], meta: r.meta ?? {} };
}

export function toArtifactNoText(r: ArtifactRow): Omit<Artifact, "text"> {
  const rest: Partial<Artifact> = toArtifact(r);
  delete rest.text;
  return rest as Omit<Artifact, "text">;
}

export function toEvidence(r: EvidenceRow): Evidence {
  return {
    id: r.id,
    studentId: r.studentId,
    artifactId: r.artifactId,
    claim: r.claim,
    quote: r.quote,
    locator: r.locator,
    kind: r.kind as Evidence["kind"],
    trust: r.trust as Evidence["trust"],
    status: r.status as Evidence["status"],
    actor: r.actor as Evidence["actor"],
    claimKey: r.claimKey,
    ...(r.isPrivate ? { private: true } : {}),
    ...(r.review && r.review !== "approved" ? { review: r.review as Evidence["review"] } : {}),
  };
}

export function toNode(r: NodeRow): GraphNode {
  // Work summaries have no subject (dropSubject); a summary the student wrote themselves is shown as written.
  const edited = Boolean(((r.meta ?? {}) as Record<string, unknown>).userEdited);
  const summary = WORK_TYPES.has(r.type) && !edited ? dropSubject(r.summary) : r.summary;
  return { id: r.id, studentId: r.studentId, type: r.type as GraphNode["type"], label: r.label, summary, visible: r.visible, signalKey: (r.signalKey as GraphNode["signalKey"]) ?? null, meta: r.meta ?? {} };
}

export function toEdge(r: EdgeRow): GraphEdge {
  return { id: r.id, studentId: r.studentId, from: r.fromId, to: r.toId, type: r.type as GraphEdge["type"], strength: r.strength, evidenceIds: r.evidenceIds ?? [] };
}

export function toSuggestion(r: SuggestionRow): Suggestion {
  return { id: r.id, studentId: r.studentId, kind: r.kind as Suggestion["kind"], title: r.title, detail: r.detail, payload: r.payload ?? {}, status: r.status as Suggestion["status"], createdAt: r.createdAt.toISOString() };
}

export const WORK_TYPES = new Set(["project", "experience", "writing", "course"]);

/** GitHub handles we can attribute commits to: owners of the student's github_repo sources that are personal accounts. */
export function githubHandlesFromSources(srcs: Array<{ kind: string; locator: string }>): string[] {
  const owners = new Map<string, number>();
  for (const s of srcs) {
    if (s.kind !== "github_repo") continue;
    const owner = s.locator.replace(/^https?:\/\/(www\.)?github\.com\//, "").split("/")[0];
    if (owner) owners.set(owner, (owners.get(owner) ?? 0) + 1);
  }
  return [...owners.keys()];
}

export async function loadStudentRow(studentId: string): Promise<StudentRow> {
  const r = await db.select().from(students).where(eq(students.id, studentId)).limit(1);
  if (!r[0]) throw new Error(`Student not found: ${studentId}`);
  return r[0];
}

export async function evidenceForNodes(nodeIds: string[]): Promise<EvidenceRow[]> {
  if (!nodeIds.length) return [];
  return db.select().from(evidence).where(inArray(evidence.workNodeId, nodeIds));
}
