import { buildModel } from "../student/profile-model";
import { ARTIFACTS, EDGES, EVIDENCE, NODES, SOURCES } from "./sample";

export const FULL_SAMPLE_PROFILE = buildModel({ sources: SOURCES, nodes: NODES, edges: EDGES, evidence: EVIDENCE, artifacts: ARTIFACTS });

/** Keep a piece of work out when it is switched off or all its sources are off. */
export function sampleHidden(off: Set<string>, hiddenWork: Set<string>): Set<string> {
  const hidden = new Set(hiddenWork);
  for (const [workId, sources] of FULL_SAMPLE_PROFILE.workSources) {
    if ([...sources].every((source) => off.has(source))) hidden.add(workId);
  }
  return hidden;
}

/** Build the same graph with only the quotes from sources still switched on. */
export function sampleProfile(off: Set<string>, hidden: Set<string>) {
  const gone = new Set(ARTIFACTS.filter((artifact) => off.has(artifact.sourceId)).map((artifact) => artifact.id));
  const evidence = EVIDENCE.filter((item) => !gone.has(item.artifactId));
  const kept = new Set(evidence.map((item) => item.id));
  const edges = EDGES.map((edge) => ({ ...edge, evidenceIds: edge.evidenceIds.filter((id) => kept.has(id)) }))
    .filter((edge) => edge.evidenceIds.length > 0 || hidden.has(edge.from));
  return buildModel({ sources: SOURCES.map((source) => ({ ...source, readAllowed: !off.has(source.id) })), nodes: NODES, edges, evidence, artifacts: ARTIFACTS });
}
