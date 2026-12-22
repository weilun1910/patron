import type { Activity } from "@/core/types";
import { ARTIFACTS, SOURCES } from "../home/sample";
import type { LiveSource } from "../student/profile-flow";
import { buildModel, type FlowModel } from "../student/profile-model";
import { setOpenTo, toggleSource, toggleWork, updateFit, type DemoState, type OpenTo } from "./state";

// Five items in presentation order. The two pages belong to the same site in the
// sample graph, so they have distinct quotes but share a permission everywhere.
function item(id: string, label: string, kind: string, value?: string) {
  const artifact = ARTIFACTS.find((a) => a.id === id)!;
  const source = SOURCES.find((s) => s.id === artifact.sourceId)!;
  return { id, label, kind, source, value: value ?? source.locator };
}

export const MAYA_ITEMS = [
  item("a1", "Clinic scheduler", "GitHub repo", "maya-ferreira/clinic-scheduler"),
  item("a5", "Resume", "Attached PDF"),
  item("a2", "Clinic scheduler write-up", "Project page", "maya-ferreira.example/clinic-scheduler"),
  item("a3", "Triage notes study", "Study page", "maya-ferreira.example/triage-notes"),
  item("a4", "Note on a summer job", "In your own words"),
];

export interface MayaDraft {
  openTo?: OpenTo;
  activities?: Activity[];
  sources: Record<string, boolean>;
  work: Record<string, boolean>;
}

// Keep only the changes made in setup. Apply them to the latest browser state
// so another tab can still make a request or change a different permission.
export function applyMayaDraft(state: DemoState, draft: MayaDraft) {
  let next = state;
  if (draft.openTo) next = setOpenTo(next, "maya", draft.openTo);
  if (draft.activities) next = updateFit(next, { activities: draft.activities });
  for (const [id, on] of Object.entries(draft.sources)) next = toggleSource(next, "maya", id, on);
  for (const [id, on] of Object.entries(draft.work)) next = toggleWork(next, "maya", id, on);
  return next;
}

export function readableItems(model: FlowModel) {
  const allowed = new Set(model.sources.filter((s) => s.readAllowed).map((s) => s.id));
  return MAYA_ITEMS.filter((item) => allowed.has(item.source.id));
}

/** A frame contains only the quotes read so far and the connections they support. */
export function buildFrame(model: FlowModel, index: number) {
  const items = readableItems(model);
  const active = items[index];
  const seen = new Set(items.slice(0, index + 1).map((item) => item.id));
  const evidence = [...model.evidence.values()].filter((e) => seen.has(e.artifactId));
  const ids = new Set(evidence.map((e) => e.id));
  const edges = model.edges.map((edge) => ({ ...edge, evidenceIds: edge.evidenceIds.filter((id) => ids.has(id)) }))
    .filter((edge) => edge.evidenceIds.length > 0);
  const nodes = new Set(edges.flatMap((edge) => [edge.from, edge.to]));
  const frame = buildModel({
    sources: model.sources,
    artifacts: [...model.artifacts.values()].filter((a) => seen.has(a.id)),
    evidence, edges, nodes: [...model.nodes.values()].filter((node) => nodes.has(node.id)),
  });
  const live = new Map<string, LiveSource>();
  for (const source of frame.sources) {
    const artifacts = [...frame.artifacts.values()].filter((a) => a.sourceId === source.id);
    const count = evidence.filter((e) => frame.artifacts.get(e.artifactId)?.sourceId === source.id).length;
    live.set(source.id, {
      state: active?.source.id === source.id ? "reading" : count ? "done" : "waiting",
      artifacts: artifacts.length, evidence: count, lines: [],
    });
  }
  const example = evidence.find((e) => e.artifactId === active?.id && e.quote);
  const edge = example && edges.find((e) => e.evidenceIds.includes(example.id));
  return { frame, live, active, example, work: edge && frame.nodes.get(edge.from), shows: edge && frame.nodes.get(edge.to) };
}
