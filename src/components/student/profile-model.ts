/**
 * Turns a stored profile (or one that is still being built) into what the three-column view needs:
 * who links to whom, and which evidence sits behind each link.
 */
import type { Evidence, GraphEdge, GraphNode, Source, Trust } from "@/core/types";

export type EvidenceLite = Pick<Evidence, "id" | "artifactId" | "trust" | "claim" | "kind"> & Partial<Evidence>;
export interface ArtifactLite {
  id: string;
  sourceId: string;
  title?: string;
  url?: string | null;
  kind?: string;
  trust?: Trust;
}

export const WORK_TYPES = new Set(["project", "experience", "writing", "course"]);

export const WORK_WORD: Record<string, string> = { project: "Project", experience: "Experience", writing: "Writing", course: "Coursework" };

export const SIGNAL_WORD: Record<string, string> = {
  shipped_to_users: "Shipped to real users",
  measured_impact: "Measured the result",
  customer_facing: "Worked with customers",
  self_started: "Started it on their own",
  led_others: "Led other people",
  ai_fluency: "Builds with AI",
  writes_publicly: "Writes in public",
  depth_in_domain: "Deep in one field",
};

const TRUST_RANK: Record<Trust, number> = { verified: 3, document: 2, self_reported: 1 };

export interface FlowModel {
  sources: Source[];
  work: GraphNode[];
  skills: GraphNode[];
  signals: GraphNode[];
  interests: GraphNode[];
  nodes: Map<string, GraphNode>;
  edges: GraphEdge[];
  evidence: Map<string, EvidenceLite>;
  artifacts: Map<string, ArtifactLite>;
  /** work id -> the sources its evidence came from */
  workSources: Map<string, Set<string>>;
  sourceWork: Map<string, Set<string>>;
  /** skill / signal / interest id -> edges pointing at it */
  into: Map<string, GraphEdge[]>;
  /** work id -> edges leaving it */
  outOf: Map<string, GraphEdge[]>;
  bestTrust: Map<string, Trust>;
  strength: Map<string, number>;
  evidenceCount: number;
}

export function buildModel(input: { sources: Source[]; nodes: GraphNode[]; edges: GraphEdge[]; evidence: EvidenceLite[]; artifacts: ArtifactLite[] }): FlowModel {
  const nodes = new Map(input.nodes.map((n) => [n.id, n]));
  const evidence = new Map(input.evidence.map((e) => [e.id, e]));
  const artifacts = new Map(input.artifacts.map((a) => [a.id, a]));
  const edges = input.edges.filter((e) => nodes.has(e.from) && nodes.has(e.to));

  const workSources = new Map<string, Set<string>>();
  const sourceWork = new Map<string, Set<string>>();
  const into = new Map<string, GraphEdge[]>();
  const outOf = new Map<string, GraphEdge[]>();
  const bestTrust = new Map<string, Trust>();
  const miss = new Map<string, number>();

  for (const edge of edges) {
    (into.get(edge.to) ?? into.set(edge.to, []).get(edge.to)!).push(edge);
    (outOf.get(edge.from) ?? outOf.set(edge.from, []).get(edge.from)!).push(edge);
    miss.set(edge.to, (miss.get(edge.to) ?? 1) * (1 - Math.max(0, Math.min(1, edge.strength))));
    for (const id of edge.evidenceIds) {
      const ev = evidence.get(id);
      if (!ev) continue;
      for (const nodeId of [edge.to, edge.from]) {
        const prev = bestTrust.get(nodeId);
        if (!prev || TRUST_RANK[ev.trust] > TRUST_RANK[prev]) bestTrust.set(nodeId, ev.trust);
      }
      const sourceId = artifacts.get(ev.artifactId)?.sourceId;
      if (!sourceId) continue;
      (workSources.get(edge.from) ?? workSources.set(edge.from, new Set()).get(edge.from)!).add(sourceId);
      (sourceWork.get(sourceId) ?? sourceWork.set(sourceId, new Set()).get(sourceId)!).add(edge.from);
    }
  }

  const strength = new Map<string, number>();
  for (const [id, m] of miss) strength.set(id, 1 - m);
  const workWeight = (n: GraphNode) => (outOf.get(n.id) ?? []).reduce((sum, e) => sum + e.strength, 0);
  const typeOrder = ["project", "experience", "writing", "course"];
  const byStrength = (a: GraphNode, b: GraphNode) => (strength.get(b.id) ?? 0) - (strength.get(a.id) ?? 0) || a.label.localeCompare(b.label);

  const all = [...nodes.values()];
  return {
    sources: input.sources,
    // What startups can see comes first, strongest at the top. Hidden work sits below it.
    work: all.filter((n) => WORK_TYPES.has(n.type)).sort((a, b) => Number(b.visible) - Number(a.visible) || workWeight(b) - workWeight(a) || typeOrder.indexOf(a.type) - typeOrder.indexOf(b.type) || a.label.localeCompare(b.label)),
    skills: all.filter((n) => n.type === "skill").sort(byStrength),
    signals: all.filter((n) => n.type === "signal").sort(byStrength),
    interests: all.filter((n) => n.type === "interest").sort(byStrength),
    nodes,
    edges,
    evidence,
    artifacts,
    workSources,
    sourceWork,
    into,
    outOf,
    bestTrust,
    strength,
    evidenceCount: input.evidence.length,
  };
}

/** Everything connected to one item, for hover highlighting: node ids and link keys. */
export function connected(model: FlowModel, id: string, hidden: Set<string>): { nodes: Set<string>; links: Set<string> } {
  const nodes = new Set<string>([id]);
  const links = new Set<string>();
  const addWork = (workId: string, upstream: boolean, downstream: boolean) => {
    nodes.add(workId);
    if (upstream)
      for (const s of model.workSources.get(workId) ?? []) {
        nodes.add(s);
        links.add(linkKey(s, workId));
      }
    if (downstream && !hidden.has(workId))
      for (const e of model.outOf.get(workId) ?? []) {
        nodes.add(e.to);
        links.add(linkKey(workId, e.to));
      }
  };
  if (model.sourceWork.has(id) || model.sources.some((s) => s.id === id)) {
    for (const w of model.sourceWork.get(id) ?? []) {
      addWork(w, false, true);
      links.add(linkKey(id, w));
    }
  } else if (model.outOf.has(id) || model.work.some((w) => w.id === id)) {
    addWork(id, true, true);
  } else {
    for (const e of model.into.get(id) ?? []) {
      if (hidden.has(e.from)) continue;
      addWork(e.from, true, false);
      links.add(linkKey(e.from, id));
    }
  }
  return { nodes, links };
}

export const linkKey = (from: string, to: string) => `${from}>${to}`;

/** A skill or signal is only as visible as the work behind it. */
export function supported(model: FlowModel, id: string, hidden: Set<string>): boolean {
  return (model.into.get(id) ?? []).some((e) => !hidden.has(e.from));
}
