"use client";

/**
 * A student's full profile, read-only, for a founder they said yes to.
 * Same three-column view the student sees, without any controls.
 */
import { useMemo, useState } from "react";
import type { ProfileGraph } from "@/core/types";
import { EvidenceDrawer } from "../student/evidence-drawer";
import { type FlowTarget, ProfileFlow } from "../student/profile-flow";
import { buildModel } from "../student/profile-model";

export function RevealedProfile({ graph }: { graph: Pick<ProfileGraph, "sources" | "nodes" | "edges" | "evidence" | "artifacts"> }) {
  const [target, setTarget] = useState<FlowTarget | null>(null);
  const hidden = useMemo(() => new Set<string>(), []);
  const model = useMemo(
    () => buildModel({ sources: graph.sources, nodes: graph.nodes, edges: graph.edges, evidence: graph.evidence, artifacts: graph.artifacts }),
    [graph],
  );

  return (
    <>
      <div className="overflow-x-auto pb-2">
        <div className="min-w-[900px]">
          <ProfileFlow
            readOnly
            model={model}
            hidden={hidden}
            onOpen={setTarget}
            emptyWork={
              <div className="rounded-card border border-dashed border-line px-5 py-8">
                <p className="font-medium text-ink">No work to show</p>
                <p className="mt-1 text-small text-ink-2">They haven&apos;t shared any work with startups yet.</p>
              </div>
            }
          />
        </div>
      </div>
      <EvidenceDrawer readOnly target={target} model={model} hidden={hidden} onClose={() => setTarget(null)} />
    </>
  );
}
