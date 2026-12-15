"use client";

import { useMemo, useState } from "react";
import { EvidenceDrawer } from "../student/evidence-drawer";
import { ProfileExplorer } from "../student/profile-explorer";
import type { FlowTarget } from "../student/profile-flow";
import { SOURCES } from "./sample";
import { sampleHidden, sampleProfile } from "./sample-profile-model";

export function SampleProfileExplorer({
  excludedSources, excludedWork, onExcludedSources, onExcludedWork, sourceLabels, sourcesFooter,
}: {
  excludedSources: string[];
  excludedWork: string[];
  onExcludedSources: (ids: string[]) => void;
  onExcludedWork: (ids: string[]) => void;
  sourceLabels?: string[];
  sourcesFooter?: React.ReactNode;
}) {
  const [target, setTarget] = useState<FlowTarget | null>(null);
  const off = useMemo(() => new Set(excludedSources), [excludedSources]);
  const manualHidden = useMemo(() => new Set(excludedWork), [excludedWork]);
  const hidden = useMemo(() => sampleHidden(off, manualHidden), [off, manualHidden]);
  const unavailableWork = useMemo(() => sampleHidden(off, new Set()), [off]);
  const model = useMemo(() => {
    const base = sampleProfile(off, hidden);
    if (!sourceLabels) return base;
    const sources = sourceLabels.map((label, index) => {
      const original = SOURCES[index];
      const id = original?.id ?? `extra-${index}`;
      return original
        ? { ...original, label, readAllowed: !off.has(id) }
        : { ...SOURCES[3], id, label, locator: label, readAllowed: !off.has(id), status: "pending" as const };
    });
    return { ...base, sources };
  }, [off, hidden, sourceLabels]);

  const change = (values: Set<string>, id: string, on: boolean, save: (ids: string[]) => void) => {
    const next = new Set(values);
    if (on) next.delete(id);
    else next.add(id);
    save([...next]);
  };
  return <>
    <ProfileExplorer model={model} hidden={hidden} unavailableWork={unavailableWork} onOpen={setTarget} sourcesFooter={sourcesFooter}
      onToggleSource={(id, allowed) => change(off, id, allowed, onExcludedSources)}
      onToggleWork={(id, visible) => change(manualHidden, id, visible, onExcludedWork)} />
    <EvidenceDrawer readOnly target={target} model={model} hidden={hidden} onClose={() => setTarget(null)} />
  </>;
}
