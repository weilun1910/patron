"use client";

/**
 * The receipts. Opens from anything in the profile view and shows the exact quotes behind it:
 * what was claimed, the words Patron found, and where they are.
 *
 * The drawer is the one raised surface here, so nothing in it is a card of its own. Each claim is a few lines with a
 * hairline above it, and the words Patron kept are a well cut into the drawer.
 */
import { useState } from "react";
import { CHANGED_SOURCE, isPublicSourceKind } from "@/core/source-input";
import { SourceForm } from "./source-form";
import { stripMarkup, tidyQuote } from "@/lib/quote";
import { IconArrowUpRight, IconLock } from "../icons";
import { getEvidenceDetailAction, setEvidenceReviewAction } from "@/app/actions";
import { Button, Pill, TrustChip, cx, plural } from "../ui";
import { PRIVATE_TRUST_LINE } from "@/core/private-copy";
import { Drawer, ErrorNote, Toggle, useAct } from "../ui-client";
import { Well } from "../kit";
import { StatusLine } from "../kit/student";
import type { FlowTarget } from "./profile-flow";
import { type EvidenceLite, type FlowModel, SIGNAL_WORD, WORK_WORD } from "./profile-model";

const SOURCE_KIND_WORD: Record<string, string> = { github_repo: "GitHub repo", url: "Link", pdf: "PDF", text: "In your words", sample_pack: "Sample documents" };

export function EvidenceDrawer({
  target,
  model,
  hidden,
  readOnly,
  busy,
  error,
  onClose,
  onToggleWork,
  onUpdateNode,
  onToggleSource,
  onRemoveSource,
  onRereadSource,
}: {
  target: FlowTarget | null;
  model: FlowModel;
  hidden: Set<string>;
  readOnly?: boolean;
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onToggleWork?: (id: string, visible: boolean) => void;
  onUpdateNode?: (id: string, patch: { label?: string; summary?: string }) => void;
  onToggleSource?: (id: string, allowed: boolean) => void;
  onRemoveSource?: (id: string) => void;
  onRereadSource?: (id: string) => void;
}) {
  const node = target && target.kind !== "source" ? model.nodes.get(target.id) : undefined;
  const source = target?.kind === "source" ? model.sources.find((s) => s.id === target.id) : undefined;
  const open = !!(node || source);

  let eyebrow = "";
  let title = "";
  if (node) {
    eyebrow = target!.kind === "work" ? WORK_WORD[node.type] ?? "Work" : node.type === "signal" ? "Strength" : node.type === "interest" ? "Keeps coming back to" : "Skill";
    title = (node.signalKey && SIGNAL_WORD[node.signalKey]) || node.label;
  } else if (source) {
    eyebrow = source.access === "private" ? "Private repo" : SOURCE_KIND_WORD[source.kind] ?? "Source";
    title = source.label;
  }

  return (
    <Drawer open={open} onClose={onClose} eyebrow={eyebrow} title={title}>
      {node && target!.kind === "work" ? <WorkBody key={node.id} model={model} id={node.id} hidden={hidden.has(node.id)} readOnly={readOnly} busy={busy} onToggle={onToggleWork} onUpdate={onUpdateNode} /> : null}
      {node && target!.kind === "shows" ? <ShowsBody model={model} id={node.id} hidden={hidden} readOnly={readOnly} /> : null}
      {source ? <SourceBody key={source.id} onReread={onRereadSource} model={model} id={source.id} readOnly={readOnly} busy={busy} onToggle={onToggleSource} onRemove={onRemoveSource} /> : null}
      <ErrorNote>{error}</ErrorNote>
    </Drawer>
  );
}

function WorkBody({ model, id, hidden, readOnly, busy, onToggle, onUpdate }: { model: FlowModel; id: string; hidden: boolean; readOnly?: boolean; busy?: boolean; onToggle?: (id: string, visible: boolean) => void; onUpdate?: (id: string, patch: { label?: string; summary?: string }) => void }) {
  const node = model.nodes.get(id)!;
  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState(node.label);
  const [summary, setSummary] = useState(node.summary);
  const meta = node.meta as { timeframe?: string; role?: string; url?: string; teamSize?: number };

  // One card per quote, with everything that quote supports listed on it.
  const byEvidence = new Map<string, string[]>();
  for (const edge of model.outOf.get(id) ?? []) {
    const to = model.nodes.get(edge.to);
    if (!to) continue;
    const name = (to.signalKey && SIGNAL_WORD[to.signalKey]) || to.label;
    for (const ev of edge.evidenceIds) byEvidence.set(ev, [...(byEvidence.get(ev) ?? []), name]);
  }

  return (
    <div>
      {editing ? (
        <div className="space-y-2">
          <input value={label} onChange={(e) => setLabel(e.target.value)} className="h-10 w-full rounded-control border border-ink-4/80 bg-raised px-3 font-medium focus:border-ember focus:outline-none" />
          <textarea value={summary} onChange={(e) => setSummary(e.target.value)} className="min-h-24 w-full rounded-control border border-ink-4/80 bg-raised px-3 py-2 text-small leading-relaxed focus:border-ember focus:outline-none" />
          <div className="flex gap-2">
            <Button
              variant="primary"
              size="sm"
              disabled={busy || !label.trim()}
              onClick={() => {
                onUpdate?.(id, { label: label.trim(), summary: summary.trim() });
                setEditing(false);
              }}
            >
              Save
            </Button>
            <Button variant="quiet" size="sm" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <>
          {node.summary ? <p className="text-ink-2">{node.summary}</p> : null}
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {hidden ? <Pill>Hidden from matching</Pill> : null}
            {meta.role ? <Pill>{meta.role}</Pill> : null}
            {meta.timeframe ? <Pill>{meta.timeframe}</Pill> : null}
            {meta.teamSize && meta.teamSize > 1 ? <Pill>Team of {meta.teamSize}</Pill> : null}
          </div>
          {!readOnly ? (
            <div className="mt-3 flex items-center gap-1">
              <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
                Edit the wording
              </Button>
              <label className="ml-2 flex items-center gap-2 text-small text-ink-2">
                <Toggle on={!hidden} disabled={busy} onChange={(v) => onToggle?.(id, v)} label="Include in matching" />
                Include in matching
              </label>
            </div>
          ) : null}
        </>
      )}

      <SectionLabel>
        {/* A founder gets no quote from a private repo, only the line Patron checked. */}
        {[...byEvidence.keys()].every((k) => !model.evidence.get(k)?.quote) && byEvidence.size ? `${plural(byEvidence.size, "line")} Patron checked` : `${plural(byEvidence.size, "quote")} behind this work`}
      </SectionLabel>
      <div className={LIST}>
        {[...byEvidence.entries()].map(([evId, shows]) => {
          const ev = model.evidence.get(evId);
          return ev ? <EvidenceCard key={evId} ev={ev} model={model} shows={shows} readOnly={readOnly} /> : null;
        })}
        {byEvidence.size === 0 ? <p className="py-4 text-small text-ink-3">The quotes load once Patron has finished reading.</p> : null}
      </div>
    </div>
  );
}

function ShowsBody({ model, id, hidden, readOnly }: { model: FlowModel; id: string; hidden: Set<string>; readOnly?: boolean }) {
  const node = model.nodes.get(id)!;
  const edges = model.into.get(id) ?? [];
  const visibleEdges = edges.filter((e) => !hidden.has(e.from));
  return (
    <div>
      {node.summary ? <p className="text-ink-2">{node.summary}</p> : null}
      {edges.length > 0 && visibleEdges.length === 0 ? (
        <StatusLine as="p" className="mt-3 px-3.5 py-2.5 text-small">
          Only hidden work shows this, so startups won&apos;t see it and Patron won&apos;t match you on it.
        </StatusLine>
      ) : null}
      {edges.map((edge) => {
        const work = model.nodes.get(edge.from);
        if (!work) return null;
        const off = hidden.has(edge.from);
        return (
          <div key={edge.id} className={cx(off && "opacity-55")}>
            <SectionLabel>
              Shown by {work.label}
              {off ? " (hidden)" : ""}
            </SectionLabel>
            <div className={LIST}>
              {edge.evidenceIds.map((evId) => {
                const ev = model.evidence.get(evId);
                return ev ? <EvidenceCard key={evId} ev={ev} model={model} readOnly={readOnly} /> : null;
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function SourceBody({ model, id, readOnly, busy, onToggle, onRemove, onReread }: { model: FlowModel; id: string; readOnly?: boolean; busy?: boolean; onToggle?: (id: string, allowed: boolean) => void; onRemove?: (id: string) => void; onReread?: (id: string) => void }) {
  const source = model.sources.find((s) => s.id === id)!;
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editing, setEditing] = useState(false);
  const editable = !readOnly && !!onReread && source.access !== "private" && isPublicSourceKind(source.kind);
  const artifacts = [...model.artifacts.values()].filter((a) => a.sourceId === id);
  const work = [...(model.sourceWork.get(id) ?? [])].map((w) => model.nodes.get(w)).filter(Boolean);
  const isLink = /^https?:\/\//.test(source.locator);
  return (
    <div>
      {source.kind === "text" ? (
        <Well as="blockquote" className="px-3.5 py-3 text-small leading-relaxed text-ink-2">
          {source.locator}
        </Well>
      ) : (
        <p className="break-all font-mono text-label text-ink-3">{source.kind === "github_repo" ? `github.com/${source.locator.replace(/^https?:\/\/github\.com\//, "")}` : source.locator}</p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <Pill tone={source.readAllowed ? "moss" : "neutral"}>{source.readAllowed ? "Patron may read this" : "Patron won't read this"}</Pill>
        {source.status === "error" ? <Pill tone="rust">Couldn&apos;t read it</Pill> : null}
      </div>
      {source.status === "error" && source.error ? <p className="mt-2 text-small text-rust">{source.error}</p> : null}
      {editable && editing && isPublicSourceKind(source.kind) ? (
        <SourceForm kind={source.kind} source={source} studentId={source.studentId} disabled={busy} onClose={() => setEditing(false)} />
      ) : null}
      <div className="mt-3 flex flex-wrap items-center gap-1">
        {isLink || source.kind === "github_repo" ? (
          <a href={isLink ? source.locator : `https://github.com/${source.locator}`} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1 rounded-full border border-line bg-raised px-3 text-small font-medium hover:border-ink-3">
            Open it
            <IconArrowUpRight className="size-3.5" />
          </a>
        ) : null}
        {editable && !editing ? (
          <>
            <Button variant="secondary" size="sm" disabled={busy || !source.readAllowed} onClick={() => onReread?.(id)}>Read it again</Button>
            <Button variant="quiet" size="sm" disabled={busy} onClick={() => setEditing(true)}>Edit</Button>
          </>
        ) : null}
        {!readOnly && !editing && onToggle ? (
          <label className="ml-2 flex items-center gap-2 text-small text-ink-2">
            <Toggle on={source.readAllowed} disabled={busy} onChange={(v) => onToggle(id, v)} label="Allow Patron to read this source" />
            Allow reading
          </label>
        ) : null}
      </div>
      {!readOnly && !source.readAllowed ? <p className="mt-2 text-small text-ink-3">Turn reading on and check for updates to read this source again.</p> : null}

      {!readOnly && onRemove && !editing ? (
        <div className="mt-3">
          {confirmDelete ? <>
            <p className="mb-2 text-small text-ink-2">Delete this source and its evidence permanently?</p>
            <div className="flex gap-2">
              <Button variant="danger" size="sm" disabled={busy} onClick={() => onRemove(id)}>Delete source</Button>
              <Button variant="quiet" size="sm" onClick={() => setConfirmDelete(false)}>Cancel</Button>
            </div>
          </> : <Button variant="quiet" size="sm" onClick={() => setConfirmDelete(true)}>Delete source permanently</Button>}
        </div>
      ) : null}

      <SectionLabel>What Patron read here</SectionLabel>
      {artifacts.length ? (
        // A record of what was read, so it is cut in.
        <Well>
          <ul className="divide-y divide-hairline">
            {artifacts.map((a) => (
              <li key={a.id} className="flex min-h-10 items-center gap-2 px-3.5 py-2">
                <span className="min-w-0 flex-1 truncate text-small text-ink">{a.title ?? "Untitled"}</span>
                {a.trust ? <TrustChip trust={a.trust} short /> : null}
              </li>
            ))}
          </ul>
        </Well>
      ) : (
        <p className="text-small text-ink-3">{source.status === "read" ? "Nothing readable was found here." : source.status === "changed" ? CHANGED_SOURCE : "Not read yet."}</p>
      )}

      {work.length ? (
        <>
          <SectionLabel>Work it led to</SectionLabel>
          <div className="flex flex-wrap gap-1.5">
            {work.map((w) => (
              <Pill key={w!.id}>{w!.label}</Pill>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}

/** A part of the drawer: a small heading that is still stronger than the hints under it. */
function SectionLabel({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-1 mt-8 text-small font-semibold text-ink">{children}</h3>;
}

/** A run of claims, each under a hairline. */
const LIST = "divide-y divide-hairline border-t border-hairline";
const ITEM = "py-4";
/** The words Patron kept, cut into the drawer. */
const QUOTE = "mt-2.5 px-3.5 py-3 text-small leading-relaxed";

/** What one quote shows, each named once: a skill and an interest can share a name. */
const named = (shows: string[] | undefined) => [...new Set(shows ?? [])].slice(0, 4);

function EvidenceCard({ ev, model, shows, readOnly }: { ev: EvidenceLite; model: FlowModel; shows?: string[]; readOnly?: boolean }) {
  return ev.private ? <PrivateEvidenceCard ev={ev} shows={shows} readOnly={readOnly} /> : <PublicEvidenceCard ev={ev} model={model} shows={shows} readOnly={readOnly} />;
}

function PublicEvidenceCard({ ev, model, shows, readOnly }: { ev: EvidenceLite; model: FlowModel; shows?: string[]; readOnly?: boolean }) {
  const artifact = model.artifacts.get(ev.artifactId);
  const [context, setContext] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const quote = ev.quote ?? "";
  const loadContext = async () => {
    setLoading(true);
    try {
      const detail = await getEvidenceDetailAction(ev.id);
      setContext(detail.context);
    } catch {
      setContext("");
    } finally {
      setLoading(false);
    }
  };
  const at = context && quote ? context.indexOf(quote) : -1;

  return (
    <article className={ITEM}>
      <p className="font-medium text-ink">{ev.claim}</p>
      {context ? (
        // The lines around the quote, with the quote itself marked in copper.
        <Well className={cx(QUOTE, "text-ink-3")}>
          {at >= 0 ? (
            <>
              {stripMarkup(context.slice(0, at))}
              <mark className="rounded-[3px] bg-copper-soft px-0.5 text-copper-ink">{stripMarkup(quote)}</mark>
              {stripMarkup(context.slice(at + quote.length))}
            </>
          ) : (
            stripMarkup(context)
          )}
        </Well>
      ) : quote ? (
        <Well as="blockquote" className={cx(QUOTE, "text-ink-2")}>
          {tidyQuote(quote)}
        </Well>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <TrustChip trust={ev.trust} />
        {ev.status && ev.status !== "done" ? <Pill>{ev.status === "planned" ? "Planned, not done yet" : "Unclear if it happened"}</Pill> : null}
        {ev.actor === "team" ? <Pill>Team work</Pill> : null}
        {named(shows).map((s) => (
          <Pill key={s} tone="neutral">
            {s}
          </Pill>
        ))}
      </div>
      <div className="mt-2.5 flex items-center gap-3 text-label text-ink-3">
        <span className="min-w-0 truncate font-mono text-[11px]">
          {artifact?.title ?? "Source"}
          {ev.locator ? `, ${ev.locator}` : ""}
        </span>
        <span className="flex-1" />
        {!readOnly && quote && context === null ? (
          <button type="button" onClick={loadContext} disabled={loading} className="shrink-0 font-medium text-ink-2 underline decoration-line underline-offset-2 hover:text-ink">
            {loading ? "Loading" : "Show the lines around it"}
          </button>
        ) : null}
        {artifact?.url ? (
          <a href={artifact.url} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-0.5 font-medium text-ink-2 underline decoration-line underline-offset-2 hover:text-ink">
            Open
            <IconArrowUpRight className="size-3" />
          </a>
        ) : null}
      </div>
    </article>
  );
}

/** An item from a private repo: the quote is only for the student, and Patron keeps nothing around it. */
function PrivateEvidenceCard({ ev, shows, readOnly }: { ev: EvidenceLite; shows?: string[]; readOnly?: boolean }) {
  const [act, busy, error] = useAct();
  return (
    <article className={ITEM}>
      <p className="font-medium text-ink">{ev.claim}</p>
      {ev.quote ? (
        <Well as="blockquote" className={cx(QUOTE, "text-ink-3")}>
          {tidyQuote(ev.quote)}
        </Well>
      ) : null}
      {/* A founder after an intro gets the claim with no quote: they read what the label means instead. */}
      <p className="mt-2.5 text-label leading-snug text-ink-3">
        {ev.quote ? "Founders see the line above with a private repo label. They never see this quote, the file or the repo, even after an intro." : PRIVATE_TRUST_LINE}
      </p>
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <Pill>
          <IconLock className="-ml-0.5 size-3" />
          Private repo
        </Pill>
        <TrustChip trust={ev.trust} />
        {ev.actor === "team" ? <Pill>Team work</Pill> : null}
        {named(shows).map((s) => (
          <Pill key={s} tone="neutral">
            {s}
          </Pill>
        ))}
      </div>
      <div className={cx("mt-2.5 flex items-center gap-3 text-label text-ink-3", !ev.quote && readOnly && "hidden")}>
        <span className="min-w-0 flex-1">
          {ev.locator ? <span className="font-mono text-[11px]">In {ev.locator}. </span> : null}
          Patron doesn&apos;t keep a copy of your code, so there&apos;s nothing around this quote to show.
        </span>
        {!readOnly ? (
          <button type="button" disabled={busy} onClick={() => act(() => setEvidenceReviewAction(ev.id, "hidden"))} className="shrink-0 font-medium text-ink-2 underline decoration-line underline-offset-2 hover:text-ink">
            {busy ? "Leaving it out" : "Leave this out"}
          </button>
        ) : null}
      </div>
      <ErrorNote>{error}</ErrorNote>
    </article>
  );
}
