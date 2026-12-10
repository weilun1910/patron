"use client";

/**
 * One note Patron learned from a founder's reason. Inline, it sits under the reason that made it, with the few
 * buttons that matter right then: Edit and "Don't use this" for a note about how they read work, "Add it to the role"
 * and "Not now" for a suggestion. On the "What Patron learned" page it also shows where it came from and can be
 * switched off or deleted.
 */
import Link from "next/link";
import { useState } from "react";
import { IconLightbulb } from "../icons";
import { applySuggestionAction, deleteNoteAction, dismissSuggestionAction, editNoteAction, setNoteOnAction } from "@/app/actions";
import { noteMeta, type FounderNoteView } from "@/learning/lines";
import { Button, SampleTag, TextArea, cx } from "../ui";
import { ErrorNote, useAct } from "../ui-client";

const link = "rounded-sm text-label font-medium text-ink-2 underline decoration-line underline-offset-2 transition-colors hover:text-ink disabled:opacity-50";

/** What a suggestion asks for, in one line. */
function suggestionText(n: FounderNoteView): string {
  if (n.suggestion?.action === "add") return `Add "${n.suggestion.text ?? ""}" as a requirement.`;
  if (n.suggestion?.action === "must") return `Make "${n.requirementText ?? "it"}" a must have.`;
  return `Make "${n.requirementText ?? "it"}" matter a lot.`;
}

export function NoteCard({ note: n, page = false, wrote, roleHref }: { note: FounderNoteView; page?: boolean; wrote?: string[]; roleHref?: string }) {
  const [act, busy, error] = useAct();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(n.text);
  const [deleting, setDeleting] = useState(false);
  const [showWrote, setShowWrote] = useState(false);
  const reading = n.kind === "reading";
  const off = reading && n.status === "off";

  return (
    <div className={cx(page ? "px-5 py-3.5 wrap-anywhere sm:px-6" : "rounded-control border border-hairline bg-raised px-3.5 py-3", off && "opacity-70")}>
      <div className="flex items-start gap-2.5">
        <IconLightbulb className="mt-[3px] size-3.5 shrink-0 text-ink-3" />
        <div className="min-w-0 flex-1">
          {editing ? (
            <>
              <TextArea value={text} maxLength={240} onChange={(e) => setText(e.target.value)} aria-label="The note" className="min-h-14 text-small" />
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Button size="sm" variant="secondary" disabled={busy || !text.trim()} onClick={() => act(() => editNoteAction(n.id, text.trim()), () => setEditing(false))}>
                  {busy ? "Saving" : "Save note"}
                </Button>
                <Button
                  size="sm"
                  variant="quiet"
                  disabled={busy}
                  onClick={() => {
                    setText(n.text);
                    setEditing(false);
                  }}
                >
                  Cancel
                </Button>
              </div>
            </>
          ) : (
            <p className="text-small text-ink">
              {reading ? n.text : suggestionText(n)}
              {n.sample ? <SampleTag className="ml-1.5 align-[1px]" /> : null}
            </p>
          )}
          {!reading && !editing ? <p className="mt-1 text-label text-ink-3">{n.text}</p> : null}
          {page ? (
            <p className="mt-1.5 text-label text-ink-3">
              {reading ? <span className="mr-1.5 font-medium text-ink-2">{n.direction === "broader" ? "Broader" : "Stricter"}</span> : null}
              {noteMeta(n)}
              {n.timesSaid > 1 ? ` You've said this ${n.timesSaid} times.` : ""}
            </p>
          ) : null}
          {off && !page ? <p className="mt-1 text-label text-ink-3">Patron isn&apos;t using this note.</p> : null}
          {!reading && n.status === "applied" ? <p className="mt-1 text-label text-moss-ink">Added to the role.</p> : null}
          {!reading && n.status === "dismissed" ? <p className="mt-1 text-label text-ink-3">You said not now. The role stays as it is.</p> : null}

          {page && wrote?.length ? (
            <>
              <button type="button" onClick={() => setShowWrote(!showWrote)} aria-expanded={showWrote} className={cx(link, "mt-1.5 text-ink-3")}>
                What you wrote
              </button>
              {showWrote ? (
                <ul className="mt-1.5 space-y-1">
                  {wrote.map((w, i) => (
                    <li key={i} className="border-l-2 border-line pl-3 text-small text-ink-2">
                      {w}
                    </li>
                  ))}
                </ul>
              ) : null}
            </>
          ) : null}

          {deleting ? (
            <div className="mt-2.5 rounded-control border border-line bg-surface p-3">
              <p className="text-small text-ink">Delete this note? Patron stops using it right away. What you wrote stays with the intro or the shortlist card.</p>
              <div className="mt-2 flex gap-1.5">
                <Button size="sm" variant="danger" disabled={busy} onClick={() => act(() => deleteNoteAction(n.id))}>
                  Delete note
                </Button>
                <Button size="sm" variant="quiet" disabled={busy} onClick={() => setDeleting(false)}>
                  Keep it
                </Button>
              </div>
            </div>
          ) : !editing ? (
            <div className="mt-2 flex flex-wrap items-center gap-x-3.5 gap-y-1">
              {reading ? (
                <>
                  <button type="button" disabled={busy} onClick={() => setEditing(true)} className={link}>
                    Edit
                  </button>
                  <button type="button" disabled={busy} onClick={() => act(() => setNoteOnAction(n.id, off))} className={link}>
                    {off ? (page ? "Switch on" : "Use it again") : page ? "Switch off" : "Don't use this"}
                  </button>
                </>
              ) : n.status === "open" ? (
                <>
                  <button type="button" disabled={busy} onClick={() => act(() => applySuggestionAction(n.id))} className={link}>
                    {busy ? "Adding" : "Add it to the role"}
                  </button>
                  <button type="button" disabled={busy} onClick={() => act(() => dismissSuggestionAction(n.id))} className={link}>
                    Not now
                  </button>
                </>
              ) : null}
              {page ? (
                <button type="button" disabled={busy} onClick={() => setDeleting(true)} className={cx(link, "text-ink-3")}>
                  Delete
                </button>
              ) : null}
              {page && roleHref && n.roleTitle ? (
                <Link href={roleHref} className={cx(link, "text-ink-3")}>
                  Open {n.roleTitle}
                </Link>
              ) : null}
            </div>
          ) : null}
          <ErrorNote>{error}</ErrorNote>
        </div>
      </div>
    </div>
  );
}

/** The line under a saved reason, then its notes. */
export function ReasonResult({ line, notes }: { line?: string; notes?: FounderNoteView[] }) {
  if (!line && !notes?.length) return null;
  return (
    <div className="mt-2 space-y-2">
      {line ? <p className="text-label text-ink-3">{line}</p> : null}
      {notes?.map((n) => (
        <NoteCard key={n.id} note={n} />
      ))}
    </div>
  );
}
