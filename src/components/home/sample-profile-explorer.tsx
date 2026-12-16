"use client";

import { useMemo, useState } from "react";
import type { Source } from "@/core/types";
import { EvidenceDrawer } from "../student/evidence-drawer";
import { ProfileExplorer } from "../student/profile-explorer";
import type { FlowTarget } from "../student/profile-flow";
import { SOURCES } from "./sample";
import { sampleHidden, sampleProfile } from "./sample-profile-model";

/**
 * The sample profile with its switches. `sourceLabels` renames the four sample sources in order, for a sample that
 * isn't the walkthrough's student. `notLinked` holds sources that aren't on the list yet: they're left out of the
 * list and of everything read from them, and can't be switched. Only the four sample sources ever show, so nothing
 * typed by a visitor is listed as a source.
 */
export function SampleProfileExplorer({
  excludedSources, excludedWork, onExcludedSources, onExcludedWork, sourceLabels, notLinked, sourcesFooter,
}: {
  excludedSources: string[];
  excludedWork: string[];
  onExcludedSources: (ids: string[]) => void;
  onExcludedWork: (ids: string[]) => void;
  sourceLabels?: string[];
  notLinked?: string[];
  sourcesFooter?: React.ReactNode;
}) {
  const [target, setTarget] = useState<FlowTarget | null>(null);
  const unlinked = useMemo(() => new Set(notLinked ?? []), [notLinked]);
  const switchedOff = useMemo(() => new Set(excludedSources), [excludedSources]);
  const off = useMemo(() => new Set([...excludedSources, ...unlinked]), [excludedSources, unlinked]);
  const manualHidden = useMemo(() => new Set(excludedWork), [excludedWork]);
  const hidden = useMemo(() => sampleHidden(off, manualHidden), [off, manualHidden]);
  const unavailableWork = useMemo(() => sampleHidden(off, new Set()), [off]);
  const model = useMemo(() => {
    const base = sampleProfile(off, hidden);
    const rename = (source: Source): Source => {
      const label = sourceLabels?.[SOURCES.findIndex((s) => s.id === source.id)];
      if (!label) return source;
      // A source whose address is its name takes the new name for both, so no other student's address shows.
      return { ...source, label, locator: source.locator === source.label ? label : source.locator };
    };
    return { ...base, sources: base.sources.filter((source) => !unlinked.has(source.id)).map(rename) };
  }, [off, hidden, sourceLabels, unlinked]);

  const change = (values: Set<string>, id: string, on: boolean, save: (ids: string[]) => void) => {
    const next = new Set(values);
    if (on) next.delete(id);
    else next.add(id);
    save([...next]);
  };
  return <>
    <ProfileExplorer model={model} hidden={hidden} unavailableWork={unavailableWork} onOpen={setTarget} sourcesFooter={sourcesFooter}
      onToggleSource={(id, allowed) => { if (!unlinked.has(id)) change(switchedOff, id, allowed, onExcludedSources); }}
      onToggleWork={(id, visible) => change(manualHidden, id, visible, onExcludedWork)} />
    <EvidenceDrawer readOnly target={target} model={model} hidden={hidden} onClose={() => setTarget(null)} />
  </>;
}
