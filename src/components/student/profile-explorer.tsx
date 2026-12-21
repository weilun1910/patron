"use client";

/** A compact profile view with the evidence map available on demand. */
import { useState } from "react";
import type { Source } from "@/core/types";
import { Toggle } from "../ui-client";
import { IconCheck } from "../icons";
import { Raised } from "../kit";
import { type FlowTarget, type LiveSource, ProfileFlow } from "./profile-flow";
import { type FlowModel, WORK_WORD } from "./profile-model";

/** The most works a student can lead their card with. The server says the same in src/profile/service.ts. */
const PIN_MAX = 3;

export function ProfileExplorer({
  model, hidden, unavailableWork, sourcePermissionNote, readOnly, live, building, showGraph = false, onOpen, onToggleWork, onToggleSource,
  sourcesFooter, sourceExtra, waitingCheck, emptyWork, pinned, onPinWork,
}: {
  model: FlowModel;
  hidden: Set<string>;
  unavailableWork?: Set<string>;
  sourcePermissionNote?: string;
  readOnly?: boolean;
  live?: Map<string, LiveSource> | null;
  building?: boolean;
  showGraph?: boolean;
  onOpen: (target: FlowTarget) => void;
  onToggleWork?: (id: string, visible: boolean) => void;
  onToggleSource?: (id: string, allowed: boolean) => void;
  sourcesFooter?: React.ReactNode;
  sourceExtra?: (source: Source) => React.ReactNode;
  waitingCheck?: (source: Source) => boolean;
  emptyWork?: React.ReactNode;
  /** Work the student chose to lead their anonymous card with. Pinning shows only when onPinWork is given. */
  pinned?: Set<string>;
  onPinWork?: (id: string, pinned: boolean) => void;
}) {
  const pinFull = (pinned?.size ?? 0) >= PIN_MAX;
  const [expanded, setExpanded] = useState(false);
  const graph = expanded || showGraph;
  return (
    <div className="mt-6">
      {!showGraph && <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-4">
        <p className="text-small text-ink-2">{graph ? "Follow the lines from sources to work and the skills they support." : "Open any item to see its evidence."}</p>
        <button type="button" aria-expanded={expanded} aria-controls="profile-detail-view" onClick={() => setExpanded(!expanded)}
          className="rounded-control border border-line bg-raised px-3 py-2 text-small font-medium text-ink hover:border-ink-3">
          {expanded ? "Show simple view" : "See how it works"}
        </button>
      </div>}
      {graph && sourcePermissionNote && <p className="mb-4 text-small text-ink-2">{sourcePermissionNote}</p>}
      <div id="profile-detail-view">
        {graph ? (
          <div className="no-scrollbar -mx-6 overflow-x-auto px-6 py-3 lg:mx-0 lg:overflow-visible lg:p-0">
            <ProfileFlow model={model} hidden={hidden} unavailableWork={unavailableWork} readOnly={readOnly} live={live} building={building}
              onOpen={onOpen} onToggleWork={onToggleWork} onToggleSource={onToggleSource}
              sourcesFooter={sourcesFooter} sourceExtra={sourceExtra} waitingCheck={waitingCheck} emptyWork={emptyWork} />
          </div>
        ) : (
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(220px,1fr)_minmax(0,2fr)]">
            <section aria-label="Sources">
              <h2 className="text-heading font-semibold text-ink">Sources</h2>
              <p className="mb-3 mt-1 text-small text-ink-3">{readOnly ? "Where the work comes from." : "Where your work comes from."}</p>
              {sourcePermissionNote && <p className="mb-3 text-small text-ink-2">{sourcePermissionNote}</p>}
              <div className="space-y-2">
                {model.sources.map((source) => <Raised key={source.id} className="p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <button type="button" className="min-w-0 text-left font-medium text-ink hover:text-ember hover:underline" onClick={() => onOpen({ kind: "source", id: source.id })}>{source.label}</button>
                    {!readOnly && <Toggle on={source.readAllowed} onChange={(v) => onToggleSource?.(source.id, v)} label={`Allow Patron to read ${source.label}`} />}
                  </div>
                  <p className="mt-1 text-label text-ink-3">{source.readAllowed ? "Reading allowed" : "Reading off"}</p>
                  {sourceExtra?.(source)}
                </Raised>)}
                {!model.sources.length && <p className="text-small text-ink-3">No sources linked yet.</p>}
                {sourcesFooter}
              </div>
            </section>
            <section aria-label="Work">
              <h2 className="text-heading font-semibold text-ink">{readOnly ? "Work" : "Your work"}</h2>
              <p className="mb-3 mt-1 text-small text-ink-3">{readOnly ? "Work Patron found in these sources." : "Choose what Patron includes in matching."}</p>
              <div className="space-y-3">
                {model.work.map((work) => <Raised key={work.id} className="p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-label text-ink-3">{WORK_WORD[work.type] ?? "Work"}</p>
                      <button type="button" className="mt-1 text-left font-semibold text-ink hover:text-ember hover:underline" onClick={() => onOpen({ kind: "work", id: work.id })}>{work.label}</button>
                    </div>
                    {!readOnly && <Toggle on={!hidden.has(work.id)} disabled={unavailableWork?.has(work.id)} onChange={(v) => onToggleWork?.(work.id, v)} label={`Include ${work.label} in matching`} />}
                  </div>
                  {work.summary && <p className="mt-2 text-small text-ink-2">{work.summary}</p>}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-label text-ink-3">{unavailableWork?.has(work.id) ? "Turn on a source to include this work" : hidden.has(work.id) ? "Excluded from matching" : "Included in matching"}</span>
                    <span className="flex items-center gap-4">
                      {onPinWork && !readOnly && !hidden.has(work.id) ? (
                        pinned?.has(work.id) ? (
                          <button type="button" aria-pressed className="inline-flex items-center gap-1 text-small font-medium text-ink" onClick={() => onPinWork(work.id, false)} title="Stop leading your card with this">
                            <IconCheck className="size-3.5" strokeWidth={2} />
                            Leads your card
                          </button>
                        ) : (
                          <button type="button" aria-pressed={false} disabled={pinFull} className="text-small font-medium text-ink-2 underline decoration-line underline-offset-2 hover:text-ink disabled:no-underline disabled:opacity-50" onClick={() => onPinWork(work.id, true)} title={pinFull ? "Three pieces of work already lead your card" : undefined}>
                            Lead your card with this
                          </button>
                        )
                      ) : null}
                      <button type="button" className="text-small font-medium text-ember underline hover:text-ember-ink underline-offset-2" onClick={() => onOpen({ kind: "work", id: work.id })}>View evidence</button>
                    </span>
                  </div>
                </Raised>)}
                {!model.work.length && emptyWork}
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
