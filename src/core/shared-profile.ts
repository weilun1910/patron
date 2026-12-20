/**
 * What everyone on a shared copy of Patron may read of a real student's profile (access "shown", src/core/owner-keys.ts).
 *
 * The owner sees the whole graph. Anyone else gets this cut of it: the work the student left visible, with the quotes
 * behind it. Left out: the student's email and preferences, work they hid, findings they have not approved, everything
 * from a private repo, and the text or file behind a note or an upload.
 */
import type { ProfileGraph } from "./types";

const WORK = new Set(["project", "experience", "writing", "course"]);

export function sharedGraph(graph: ProfileGraph): ProfileGraph {
  const sources = graph.sources
    .filter((s) => s.access !== "private")
    // A note's locator is the note itself, and an upload's is where the file is kept.
    .map((s) => ({ ...s, locator: s.kind === "text" || s.kind === "pdf" ? "" : s.locator, error: null, repoId: null }));
  const sourceIds = new Set(sources.map((s) => s.id));
  const uploads = new Set(sources.filter((s) => s.kind === "pdf" || s.kind === "text").map((s) => s.id));
  const artifacts = graph.artifacts.filter((a) => sourceIds.has(a.sourceId)).map((a) => (uploads.has(a.sourceId) ? { ...a, url: null } : a));
  const artifactIds = new Set(artifacts.map((a) => a.id));

  const hidden = new Set(graph.nodes.filter((n) => WORK.has(n.type) && !n.visible).map((n) => n.id));
  const usable = new Set(
    graph.evidence.filter((e) => !e.private && (e.review ?? "approved") === "approved" && artifactIds.has(e.artifactId)).map((e) => e.id),
  );
  const edges = graph.edges
    .filter((e) => !hidden.has(e.from) && !hidden.has(e.to))
    .map((e) => ({ ...e, evidenceIds: e.evidenceIds.filter((id) => usable.has(id)) }))
    .filter((e) => e.evidenceIds.length > 0);
  const cited = new Set(edges.flatMap((e) => e.evidenceIds));
  const linked = new Set(edges.flatMap((e) => [e.from, e.to]));
  // Work stays when the student left it visible. A skill or signal stays only while some visible work still shows it.
  const nodes = graph.nodes.filter((n) => (WORK.has(n.type) ? !hidden.has(n.id) : linked.has(n.id)));

  return {
    student: {
      ...graph.student,
      email: "",
      autoApplyUpdates: false,
      preferences: { ...graph.student.preferences, blockedCompanies: [], note: "", priorities: undefined, dealbreakers: undefined, blockedDomains: undefined },
    },
    sources,
    nodes,
    edges,
    evidence: graph.evidence.filter((e) => cited.has(e.id)),
    artifacts,
  };
}
