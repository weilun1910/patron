/**
 * Reads the student side (students, sources, artifacts, evidence and work nodes) into the shapes matching needs.
 * Visible evidence = evidence whose work node is visible and whose source the student still allows Patron to read.
 */
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "../db/client";
import { artifacts, evidence, graphEdges, graphNodes, sources, students } from "../db/schema/profile";
import { founderFeedback, intros, withdrawals } from "../db/schema/matching";
import { introsSeen, seerForRole } from "../intros/sandbox";
import { cancelledByRoleClose } from "../intros/lines";
import type { StudentPreferences } from "../core/types";
import { privateTerms } from "../ingest/types";
import { storedPrivateIdentity } from "../core/private-evidence";
import { buildIdentityTerms, type IdentityTerms } from "./lint";
import type { PoolEvidence, PoolStudent } from "./pipeline";
import type { PreviewArtifact } from "./preview";

export const WORK_NODE_TYPES = ["project", "experience", "writing", "course"];

export function contextAround(text: string, quote: string, radius = 150): string {
  const norm = (s: string) => s.replace(/\s+/g, " ").trim();
  const t = norm(text);
  const q = norm(quote);
  if (!q) return "";
  const i = t.indexOf(q);
  if (i < 0) return q;
  const start = Math.max(0, i - radius);
  const end = Math.min(t.length, i + q.length + radius);
  return `${start > 0 ? "..." : ""}${t.slice(start, end)}${end < t.length ? "..." : ""}`;
}

function wordCount(s: string): number {
  return (s.match(/\S+/g) ?? []).length;
}

function hostOf(u: string | null | undefined): string | null {
  if (!u) return null;
  try {
    return new URL(u).host.replace(/^www\./, "");
  } catch {
    return null;
  }
}

const META_IDENTITY_KEYS = ["employer", "company", "organization", "org", "client", "publication", "event", "repo", "url", "school", "team", "product"];
/** Meta keys whose values are organisation names: every distinctive word of them counts as identifying. */
const ORG_KEYS = new Set(["employer", "company", "organization", "org", "client", "publication", "event", "school"]);

export interface StudentBundle {
  student: typeof students.$inferSelect;
  sources: Array<typeof sources.$inferSelect>;
  artifacts: Array<typeof artifacts.$inferSelect>;
  nodes: Array<typeof graphNodes.$inferSelect>;
  edges: Array<typeof graphEdges.$inferSelect>;
  evidence: Array<typeof evidence.$inferSelect>;
}

export async function loadBundles(studentIds?: string[], q: Pick<typeof db, "select"> = db): Promise<StudentBundle[]> {
  // A profile the admin page removed is never matched, and every founder view treats it as gone (src/intros/access.ts).
  const st = studentIds && !studentIds.length ? [] : await q.select().from(students).where(and(studentIds ? inArray(students.id, studentIds) : undefined, isNull(students.removedAt)));
  if (!st.length) return [];
  const ids = st.map((s) => s.id);
  const [src, art, nodes, edges, ev] = await Promise.all([
    q.select().from(sources).where(inArray(sources.studentId, ids)),
    q.select().from(artifacts).where(inArray(artifacts.studentId, ids)),
    q.select().from(graphNodes).where(inArray(graphNodes.studentId, ids)),
    q.select().from(graphEdges).where(inArray(graphEdges.studentId, ids)),
    q.select().from(evidence).where(inArray(evidence.studentId, ids)),
  ]);
  return st.map((s) => ({
    student: s,
    sources: src.filter((x) => x.studentId === s.id),
    artifacts: art.filter((x) => x.studentId === s.id),
    nodes: nodes.filter((x) => x.studentId === s.id),
    edges: edges.filter((x) => x.studentId === s.id),
    evidence: ev.filter((x) => x.studentId === s.id),
  }));
}

/**
 * Evidence ids that may be used in matching and shown on a card right now. A private repo's items count only once
 * the student approved them, and not while Patron can't open the repo.
 */
export function visibleEvidenceIds(b: StudentBundle): Set<string> {
  const allowedSources = new Set(b.sources.filter((s) => s.readAllowed && !(s.access === "private" && s.status === "no_access")).map((s) => s.id));
  const allowedArtifacts = new Set(b.artifacts.filter((a) => allowedSources.has(a.sourceId)).map((a) => a.id));
  const visibleWork = new Set(b.nodes.filter((n) => WORK_NODE_TYPES.includes(n.type) && n.visible).map((n) => n.id));
  const out = new Set<string>();
  for (const e of b.evidence) {
    if (!allowedArtifacts.has(e.artifactId)) continue;
    if (e.review && e.review !== "approved") continue;
    if (!e.workNodeId || !visibleWork.has(e.workNodeId)) continue;
    out.add(e.id);
  }
  return out;
}

export function identityFor(b: StudentBundle): { terms: IdentityTerms; nameTerms: string[]; handles: string[]; urls: string[]; privateRepoTerms: string[] } {
  const handles = new Set<string>();
  const repoNames: string[] = [];
  const urls: string[] = [];
  // A private repo's names go in the lint like private terms (`banned`), and never into a prompt (avoidTerms).
  const privateRepoTerms = storedPrivateIdentity(b).terms;
  for (const s of b.sources) {
    if (s.kind === "github_repo" && s.access === "private") {
      const owner = s.locator.split("/")[0];
      if (owner) handles.add(owner); // the student's own login, already redacted like their name
      continue;
    }
    if (s.kind === "github_repo") {
      const [owner, repo] = s.locator.replace(/^https?:\/\/github\.com\//, "").split("/");
      if (owner) handles.add(owner);
      if (repo) repoNames.push(repo);
    }
    if (s.kind === "url" && /^https?:\/\//.test(s.locator)) urls.push(s.locator);
  }
  for (const a of b.artifacts) if (a.url && !a.isPrivate) urls.push(a.url);
  const hosts = [...new Set(urls.map(hostOf).filter((h): h is string => !!h))];
  const work = b.nodes.filter((n) => WORK_NODE_TYPES.includes(n.type));
  const extra: string[] = [...repoNames];
  const orgs: string[] = [];
  for (const n of work) {
    for (const k of META_IDENTITY_KEYS) {
      const v = (n.meta ?? {})[k];
      if (typeof v !== "string" || !v.trim() || /^https?:/.test(v)) continue;
      (ORG_KEYS.has(k) ? orgs : extra).push(v.trim());
    }
  }
  for (const e of b.evidence) if (e.workLabel) extra.push(e.workLabel);
  const terms = buildIdentityTerms({
    name: b.student.name,
    email: b.student.email,
    handles: [...handles],
    hosts,
    workLabels: work.map((n) => n.label),
    artifactTitles: b.artifacts.filter((a) => !a.isPrivate).map((a) => a.title),
    extra,
    orgs,
    banned: [...privateTerms(), ...privateRepoTerms],
    major: b.student.major,
  });
  const nameTerms = [b.student.name.trim(), ...b.student.name.split(/\s+/).filter((p) => p.length >= 2), b.student.email, b.student.email.split("@")[0], ...handles];
  return { terms, nameTerms, handles: [...handles], urls: [...new Set(urls)], privateRepoTerms };
}

export function toPreviewArtifact(a: typeof artifacts.$inferSelect, src?: typeof sources.$inferSelect): PreviewArtifact & { id: string } {
  return {
    id: a.id,
    kind: a.kind as PreviewArtifact["kind"],
    title: a.title,
    url: a.url,
    trust: a.trust as PreviewArtifact["trust"],
    meta: (a.meta ?? {}) as Record<string, unknown>,
    // A private repo's text isn't kept; its word count was saved when it was read.
    words: a.isPrivate && typeof (a.meta as Record<string, unknown> | null)?.words === "number" ? ((a.meta as Record<string, unknown>).words as number) : wordCount(a.text),
    sourceKind: src?.kind,
    sourceLabel: src?.label,
  };
}

export function bundleToPool(
  b: StudentBundle,
  state: { activeIntros: number; declinedStartupIds: string[]; withdrawnStartupIds: string[]; founderPassedOnRole: boolean; introducedForRole: boolean },
): PoolStudent {
  const vis = visibleEvidenceIds(b);
  const artById = new Map(b.artifacts.map((a) => [a.id, a]));
  const srcById = new Map(b.sources.map((s) => [s.id, s]));
  const nodeById = new Map(b.nodes.map((n) => [n.id, n]));
  const ev: PoolEvidence[] = b.evidence
    .filter((e) => vis.has(e.id))
    .sort((x, y) => (x.id < y.id ? -1 : 1))
    .map((e) => {
      const a = artById.get(e.artifactId);
      // A private row enters matching as its checked claim only: no quote, no text around it, no file.
      const priv = e.isPrivate;
      return {
        id: e.id,
        artifactId: e.artifactId,
        claim: e.claim,
        quote: priv ? "" : e.quote,
        context: priv ? "" : a ? contextAround(a.text, e.quote) : e.quote,
        locator: priv ? "" : e.locator,
        kind: e.kind as PoolEvidence["kind"],
        trust: e.trust as PoolEvidence["trust"],
        status: (e.status as PoolEvidence["status"]) ?? "done",
        actor: (e.actor as PoolEvidence["actor"]) ?? "student",
        claimKey: e.claimKey ?? null,
        embedding: e.embedding && e.embedding.length ? (e.embedding as number[]) : null,
        workLabel: (e.workNodeId && nodeById.get(e.workNodeId)?.label) || e.workLabel || null,
        ...(priv ? { private: true } : {}),
      };
    });
  const arts: PoolStudent["artifacts"] = {};
  for (const a of b.artifacts) arts[a.id] = toPreviewArtifact(a, srcById.get(a.sourceId));
  const id = identityFor(b);
  return {
    id: b.student.id,
    name: b.student.name,
    email: b.student.email,
    classYear: b.student.classYear,
    major: b.student.major,
    published: b.student.published,
    preferences: b.student.preferences as StudentPreferences,
    evidence: ev,
    artifacts: arts,
    identity: id.terms,
    nameTerms: id.nameTerms,
    ...(id.privateRepoTerms.length ? { privateRepoTerms: id.privateRepoTerms } : {}),
    profileHeadline: b.student.anonymizedHeadline ?? null,
    isSample: b.student.isSample,
    ...state,
  };
}

/** The matching pool for one role: every published student with their intro and feedback state. */
export async function loadPool(roleId: string): Promise<PoolStudent[]> {
  const published = await db.select({ id: students.id }).from(students).where(eq(students.published, true));
  const ids = published.map((p) => p.id).sort();
  if (!ids.length) return [];
  const [bundles, introRows, fb, wd] = await Promise.all([
    loadBundles(ids),
    // A sample student's intros from copies of sample startups count only inside the copy's sandbox: a search on
    // someone's copy sees that visitor's own requests and no one else's (src/intros/sandbox.ts).
    db
      .select()
      .from(intros)
      .where(inArray(intros.studentId, ids))
      .then(async (rows) => introsSeen(rows, await seerForRole(roleId))),
    db.select().from(founderFeedback).where(and(eq(founderFeedback.roleId, roleId), eq(founderFeedback.verdict, "not_a_fit"))),
    db.select().from(withdrawals).where(inArray(withdrawals.studentId, ids)),
  ]);
  return bundles
    .sort((a, b) => (a.student.id < b.student.id ? -1 : 1))
    .map((b) => {
      const mine = introRows.filter((i) => i.studentId === b.student.id);
      return bundleToPool(b, {
        activeIntros: mine.filter((i) => i.status === "approved").length,
        declinedStartupIds: [...new Set(mine.filter((i) => i.status === "declined").map((i) => i.startupId))],
        withdrawnStartupIds: wd.filter((w) => w.studentId === b.student.id).map((w) => w.startupId),
        founderPassedOnRole: fb.some((f) => f.studentId === b.student.id),
        introducedForRole: mine.some((i) => i.roleId === roleId && !cancelledByRoleClose(i)),
      });
    });
}
