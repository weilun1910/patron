"use client";

/**
 * The "What Patron learned" page: the notes Patron is using, the ones the founder switched off, the role changes it
 * suggested, and any reasons it couldn't read when they were given.
 */
import { useState } from "react";
import { learnFromReasonAction } from "@/app/actions";
import type { Learned, UnreadReason } from "@/learning/learned";
import { Button } from "../ui";
import { ErrorNote, useAct } from "../ui-client";
import { NoteCard } from "./note-card";

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section>
      <div className="mb-3">
        <h2 className="text-heading font-semibold text-ink">{title}</h2>
        {hint ? <p className="mt-0.5 text-small text-ink-3">{hint}</p> : null}
      </div>
      <div className="space-y-2.5">{children}</div>
    </section>
  );
}

function Unread({ r }: { r: UnreadReason }) {
  const [act, busy, error] = useAct();
  const [line, setLine] = useState<string | null>(null);
  const where = r.kind === "hired" ? `someone you hired for ${r.roleTitle ?? "a role you've since deleted"}` : r.kind === "ended" ? `an intro for ${r.roleTitle ?? "a role you've since deleted"}` : `someone on the ${r.roleTitle ?? "deleted role's"} shortlist`;
  return (
    <div className="rounded-control border border-hairline bg-raised px-3.5 py-3">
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
  return (
    <div className="max-w-[760px] space-y-10">
      {learned.on.length ? (
        <Section title={learned.on.length === 1 ? "The note Patron is using" : "Notes Patron is using"}>
          {learned.on.map((x) => (
            <NoteCard key={x.note.id} note={x.note} wrote={x.wrote} page />
          ))}
        </Section>
      ) : null}
      {learned.suggestions.length ? (
        <Section title="Changes Patron suggested for your roles" hint="Nothing changes until you add one.">
          {learned.suggestions.map((x) => (
            <NoteCard key={x.note.id} note={x.note} wrote={x.wrote} roleHref={`/startup/${startupId}/roles/${x.note.roleId}?edit=1`} page />
          ))}
        </Section>
      ) : null}
      {learned.off.length ? (
        <Section title="Switched off" hint="Patron doesn't use these. Switch one on and your next search will.">
          {learned.off.map((x) => (
            <NoteCard key={x.note.id} note={x.note} wrote={x.wrote} page />
          ))}
        </Section>
      ) : null}
      {learned.unread.length ? (
        <Section title="Reasons Patron hasn't learned from yet" hint="Patron couldn't check these when you gave them, so it isn't using them.">
          {learned.unread.map((r) => (
            <Unread key={`${r.kind}:${r.id}`} r={r} />
          ))}
        </Section>
      ) : null}
    </div>
  );
}
