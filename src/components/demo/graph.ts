import { publicRecording } from "@/core/public-recording";
import { SignalKey, type GraphEdge, type GraphNode, type Source } from "@/core/types";
import { buildModel, type ArtifactLite, type EvidenceLite } from "../student/profile-model";
import { ARTIFACTS, EDGES, EVIDENCE, NODES, SOURCES, STUDENT } from "../home/sample";
import saved from "../home/replay/sample-build.json";

export type DemoPerson = "omar" | "maya";
export const DEMO_PEOPLE = [
  { id: "omar", name: "Omar Haddad", major: "Computer Science", year: 2028 },
  { id: "maya", name: STUDENT.name, major: STUDENT.major, year: STUDENT.classYear },
] as const;

interface DemoGraph {
  sources: Source[];
  nodes: GraphNode[];
  edges: GraphEdge[];
  evidence: EvidenceLite[];
  artifacts: ArtifactLite[];
}

/** Rebuild the public sample profile from the same recording used in the walkthrough. */
function recordedProfile(): DemoGraph {
  const recording = publicRecording(saved);
  const studentId = "demo-omar";
  const sources: Source[] = recording.sources.map((s) => ({
    id: s.id, studentId, kind: s.kind, label: s.title, locator: s.title,
    readAllowed: true, status: "read", error: null, contentHash: null, lastReadAt: null,
  }));
  const artifacts: ArtifactLite[] = [];
  const evidence: EvidenceLite[] = [];
  const nodes: GraphNode[] = [];
  const rawEdges: Array<{ from: string; to: string; strength: number; evidenceIds: string[] }> = [];
  for (const step of recording.steps) {
    if (step.kind === "artifact") artifacts.push(step.artifact);
    if (step.kind === "quote") evidence.push({
      id: step.quote.id, studentId, artifactId: step.quote.artifactId, claim: step.quote.claim,
      quote: step.quote.quote, locator: step.quote.where, kind: step.quote.kind, trust: step.quote.trust,
      status: "done", actor: "student", claimKey: null,
    });
    if (step.kind === "node") {
      const key = SignalKey.safeParse(step.node.signalKey);
      nodes.push({ ...step.node, studentId, signalKey: key.success ? key.data : null, meta: {} });
    }
    if (step.kind === "edge") rawEdges.push(step);
  }
  const types = new Map(nodes.map((n) => [n.id, n.type]));
  const edges: GraphEdge[] = rawEdges.map((e) => ({
    ...e, id: `${e.from}-${e.to}`, studentId,
    type: types.get(e.to) === "signal" ? "shows" : types.get(e.to) === "interest" ? "about" : "demonstrates",
  }));
  return { sources, artifacts, evidence, nodes, edges };
}

const graphs: Record<DemoPerson, DemoGraph> = {
  omar: recordedProfile(),
  maya: { sources: SOURCES, nodes: NODES, edges: EDGES, evidence: EVIDENCE, artifacts: ARTIFACTS },
};

/** Switches affect the demo copy only. All original sample data remains available for reset. */
export function demoGraph(person: DemoPerson, off: Set<string>, excluded: Set<string>) {
  const full = graphs[person];
  const complete = buildModel(full);
  const hidden = new Set(excluded);
  for (const [id, sources] of complete.workSources) {
    if ([...sources].every((source) => off.has(source))) hidden.add(id);
  }
  const artifacts = new Set(full.artifacts.filter((a) => off.has(a.sourceId)).map((a) => a.id));
  const evidence = full.evidence.filter((e) => !artifacts.has(e.artifactId));
  const kept = new Set(evidence.map((e) => e.id));
  const edges = full.edges.map((e) => ({ ...e, evidenceIds: e.evidenceIds.filter((id) => kept.has(id)) }))
    .filter((e) => e.evidenceIds.length > 0 || hidden.has(e.from));
  const model = buildModel({ ...full, sources: full.sources.map((s) => ({ ...s, readAllowed: !off.has(s.id) })), evidence, edges });
  return { model, hidden };
}
