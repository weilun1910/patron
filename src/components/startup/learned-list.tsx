"use client";

/**
 * The "What Patron learned" page: the notes Patron is using, the ones the founder switched off, the role changes it
 * suggested, and any reasons it couldn't read when they were given.
 */
import { useState } from "react";
import { learnFromReasonAction } from "@/app/actions";
import type { Learned, UnreadReason } from "@/learning/learned";
import { Panel } from "../kit/tool";
import { Button, cx } from "../ui";
import { ErrorNote, useAct } from "../ui-client";
import { NoteCard } from "./note-card";

function NotePanel({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <Panel title={title} hint={hint} flush i={1}>
      <div className="divide-y divide-hairline border-t border-hairline">{children}</div>
    </Panel>
  );
}

function Unread({ r }: { r: UnreadReason }) {
  const [act, busy, error] = useAct();
  const [line, setLine] = useState<string | null>(null);
  const where = r.kind === "hired" ? `someone you hired for ${r.roleTitle ?? "a role you've since deleted"}` : r.kind === "ended" ? `an intro for ${r.roleTitle ?? "a role you've since deleted"}` : `someone on the ${r.roleTitle ?? "deleted role's"} shortlist`;
  return (
    <div className="px-5 py-3.5 wrap-anywhere sm:px-6">
      <p className="border-l-2 border-line pl-3 text-small text-ink-2">{r.reason}</p>
      <p className="mt-1.5 text-label text-ink-3">What you said about {where}.</p>
      <div className="mt-2.5">
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => act(() => learnFromReasonAction(r.kind, r.id), setLine)}>
          {busy ? "Reading it" : "Learn from this now"}
        </Button>
      </div>
      {line && !busy ? <p className="mt-2 text-label text-ink-3">{line}</p> : null}
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}

export function LearnedList({ learned, startupId }: { learned: Learned; startupId: string }) {
  const hasNotes = learned.on.length > 0 || learned.off.length > 0;
  const hasSuggestionsOrReasons = learned.suggestions.length > 0 || learned.unread.length > 0;
  return (
    <div className={cx("grid grid-cols-1 items-start gap-4", hasNotes && hasSuggestionsOrReasons && "lg:grid-cols-2")}>
      {hasNotes ? (
        <div className="min-w-0 space-y-4">
          {learned.on.length ? (
            <NotePanel title={learned.on.length === 1 ? "The note Patron is using" : "Notes Patron is using"}>
              {learned.on.map((x) => (
                <NoteCard key={x.note.id} note={x.note} wrote={x.wrote} page />
              ))}
            </NotePanel>
          ) : null}
          {learned.off.length ? (
            <NotePanel title="Switched off" hint="Patron doesn't use these. Switch one on and your next search will.">
              {learned.off.map((x) => (
                <NoteCard key={x.note.id} note={x.note} wrote={x.wrote} page />
              ))}
            </NotePanel>
          ) : null}
        </div>
      ) : null}
      {hasSuggestionsOrReasons ? (
        <div className="min-w-0 space-y-4">
          {learned.suggestions.length ? (
            <NotePanel title="Changes Patron suggested for your roles" hint="Nothing changes until you add one.">
              {learned.suggestions.map((x) => (
                <NoteCard key={x.note.id} note={x.note} wrote={x.wrote} roleHref={`/startup/${startupId}/roles/${x.note.roleId}?edit=1`} page />
              ))}
            </NotePanel>
          ) : null}
          {learned.unread.length ? (
            <NotePanel title="Reasons Patron hasn't learned from yet" hint="Patron couldn't check these when you gave them, so it isn't using them.">
              {learned.unread.map((r) => (
                <Unread key={`${r.kind}:${r.id}`} r={r} />
              ))}
            </NotePanel>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
