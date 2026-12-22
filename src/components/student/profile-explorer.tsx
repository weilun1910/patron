"use client";

/** A compact profile view with the evidence map available on demand. */
import { useState } from "react";
import type { Source } from "@/core/types";
import { Toggle } from "../ui-client";
import { IconCheck } from "../icons";
import { raisedClass } from "../kit";
import { type FlowTarget, type LiveSource, ProfileFlow } from "./profile-flow";
import { type FlowModel, WORK_WORD } from "./profile-model";

/** The most works a student can lead their card with. The server says the same in src/profile/service.ts. */
const PIN_MAX = 3;

export function ProfileExplorer({
  model, hidden, unavailableWork, sourcePermissionNote, readOnly, live, building, showGraph = false, defaultExpanded = false,
  onOpen, onToggleWork, onToggleSource,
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
  /** Follow this default until the visitor chooses a view. */
  defaultExpanded?: boolean;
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
  const [expanded = defaultExpanded, setExpanded] = useState<boolean>();
  const graph = expanded || showGraph;
  const listClass = readOnly
    ? "mt-2 divide-y divide-hairline border-t border-hairline"
    : raisedClass({ extra: "mt-2 divide-y divide-hairline px-4 sm:px-5" });
  return (
    <div className="mt-4">
      {!showGraph && <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="text-small text-ink-2">{graph ? "Follow the lines from sources to work and the skills they support." : "Open any item to see its evidence."}</p>
        <button type="button" aria-expanded={expanded} aria-controls="profile-detail-view" onClick={() => setExpanded(!expanded)}
          className="min-h-11 rounded-control border border-line bg-raised px-3 py-2 text-small font-medium text-ink hover:border-ink-3">
          {expanded ? "Show simple view" : "See how it works"}
        </button>
      </div>}
      {graph && sourcePermissionNote && <p className="mb-4 text-small text-ink-2">{sourcePermissionNote}</p>}
      <div id="profile-detail-view">
        {graph ? (
          <div className="no-scrollbar -mx-4 overflow-x-auto px-4 py-3 sm:-mx-6 sm:px-6 lg:mx-0 lg:overflow-visible lg:p-0">
            <ProfileFlow model={model} hidden={hidden} unavailableWork={unavailableWork} readOnly={readOnly} live={live} building={building}
              onOpen={onOpen} onToggleWork={onToggleWork} onToggleSource={onToggleSource}
              sourcesFooter={sourcesFooter} sourceExtra={sourceExtra} waitingCheck={waitingCheck} emptyWork={emptyWork} />
          </div>
        ) : (
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(220px,1fr)_minmax(0,2fr)]">
            <section aria-label="Sources">
              <h2 className="text-heading font-semibold text-ink">Sources</h2>
              {sourcePermissionNote && <p className="mb-3 text-small text-ink-2">{sourcePermissionNote}</p>}
              {model.sources.length > 0 && <ul className={listClass}>
                {model.sources.map((source) => <li key={source.id} className="py-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <button type="button" className="min-h-11 min-w-0 text-left font-medium text-ink [overflow-wrap:anywhere] hover:text-ember hover:underline" onClick={() => onOpen({ kind: "source", id: source.id })}>
                      {source.label}
                      <span aria-hidden className="block text-label font-normal text-ink-3">{source.readAllowed ? "Reading allowed" : "Reading off"}</span>
                    </button>
                    {!readOnly && <Toggle on={source.readAllowed} onChange={(v) => onToggleSource?.(source.id, v)} label={`Allow Patron to read ${source.label}`} />}
                  </div>
                  {sourceExtra?.(source)}
                </li>)}
              </ul>}
              {!model.sources.length && <p className="mt-2 text-small text-ink-3">No sources linked yet.</p>}
              {sourcesFooter && <div className="mt-3">{sourcesFooter}</div>}
            </section>
            <section aria-label="Work">
              <h2 className="text-heading font-semibold text-ink">{readOnly ? "Work" : "Your work"}</h2>
              {model.work.length > 0 && <ul className={listClass}>
                {model.work.map((work) => <li key={work.id} className="pt-4 pb-2">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-label text-ink-3">{WORK_WORD[work.type] ?? "Work"}</p>
                      <button type="button" className="mt-1 text-left font-semibold text-ink [overflow-wrap:anywhere] hover:text-ember hover:underline" onClick={() => onOpen({ kind: "work", id: work.id })}>{work.label}</button>
                    </div>
                    {!readOnly && <Toggle on={!hidden.has(work.id)} disabled={unavailableWork?.has(work.id)} onChange={(v) => onToggleWork?.(work.id, v)} label={`Include ${work.label} in matching`} />}
                  </div>
                  {work.summary && <p className="mt-2 text-small text-ink-2">{work.summary}</p>}
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                    <span className="text-label text-ink-3">{unavailableWork?.has(work.id) ? "Turn on a source to include this work" : hidden.has(work.id) ? "Excluded from matching" : "Included in matching"}</span>
                    <span className="flex flex-wrap items-center gap-x-4">
                      {onPinWork && !readOnly && !hidden.has(work.id) ? (
                        pinned?.has(work.id) ? (
                          <button type="button" aria-pressed className="inline-flex min-h-11 items-center gap-1 text-small font-medium text-ink" onClick={() => onPinWork(work.id, false)} title="Stop leading your card with this">
                            <IconCheck className="size-3.5" strokeWidth={2} />
                            Leads your card
                          </button>
                        ) : (
                          <button type="button" aria-pressed={false} disabled={pinFull} className="min-h-11 text-small font-medium text-ink-2 underline decoration-line underline-offset-2 hover:text-ink disabled:no-underline disabled:opacity-50" onClick={() => onPinWork(work.id, true)} title={pinFull ? "Three pieces of work already lead your card" : undefined}>
                            Lead your card with this
                          </button>
                        )
                      ) : null}
                      <button type="button" className="min-h-11 text-small font-medium text-ember underline hover:text-ember-ink underline-offset-2" onClick={() => onOpen({ kind: "work", id: work.id })}>View evidence</button>
                    </span>
                  </div>
                </li>)}
              </ul>}
              {!model.work.length && emptyWork}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
