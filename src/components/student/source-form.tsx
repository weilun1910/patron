"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { addSourceAction, updateSourceAction } from "@/app/actions";
import { normalizeSourceInput, TEXT_CAP, type PublicSourceKind } from "@/core/source-input";
import type { Source } from "@/core/types";
import { IconUpload } from "../icons";
import { Button, TextArea, TextInput } from "../ui";
import { ErrorNote, useAct } from "../ui-client";

async function uploadPdf(studentId: string, file: File) {
  const form = new FormData();
  form.set("file", file);
  form.set("studentId", studentId);
  const response = await fetch("/api/upload", { method: "POST", body: form }).catch(() => {
    throw new Error("The upload didn't go through.");
  });
  if (response.status === 413) throw new Error("That PDF is too big to upload here. Try one under 4 MB.");
  const body = await response.json().catch(() => ({})) as { locator?: string; error?: string };
  if (!response.ok || !body.locator) throw new Error(body.error ?? "The upload didn't go through.");
  return body.locator;
}

export function SourceForm({ studentId, kind, source, repoOptions, onClose, disabled }: {
  studentId: string;
  kind: PublicSourceKind;
  source?: Source;
  repoOptions?: ReactNode;
  onClose?: () => void;
  disabled?: boolean;
}) {
  const [value, setValue] = useState(source?.locator ?? "");
  const [name, setName] = useState(source?.label ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [act, busy, error] = useAct();
  const fileInput = useRef<HTMLInputElement>(null);
  const uploaded = useRef<{ file: File; locator: string } | null>(null);
  const locked = busy || disabled;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (locked) return;
    act(async () => {
      let locator = value;
      if (kind === "pdf") {
        if (file && uploaded.current?.file === file) locator = uploaded.current.locator;
        else if (file) {
          setUploading(true);
          try {
            locator = await uploadPdf(studentId, file);
            uploaded.current = { file, locator };
          } finally {
            setUploading(false);
          }
        } else if (!source) throw new Error("Choose a PDF first.");
      }
      const label = name.trim() || (kind === "pdf" ? file?.name : "") || "";
      if (!source || locator !== source.locator) normalizeSourceInput(studentId, { kind, locator, label });
      if (source) {
        // An unchanged locator stays on the server, including a PDF saved by an older upload flow.
        const patch: { locator?: string; label?: string } = {};
        if (locator !== source.locator) patch.locator = locator;
        if (label !== source.label) patch.label = label;
        await updateSourceAction(source.id, patch);
      } else {
        await addSourceAction(studentId, { kind, locator, label });
      }
    }, () => {
      if (source) onClose?.();
      else {
        setValue("");
        setName("");
        setFile(null);
        uploaded.current = null;
        if (fileInput.current) fileInput.current.value = "";
      }
    });
  };

  return (
    <form onSubmit={submit} className="mt-2.5 min-w-0">
      <fieldset disabled={locked} className="min-w-0 space-y-2">
        {kind === "github_repo" ? (
          <>
            <TextInput autoFocus aria-label="GitHub repository" value={value} onChange={(e) => setValue(e.target.value)} placeholder="owner/repo" className="font-mono text-small" />
            {repoOptions}
          </>
        ) : null}
        {kind === "url" ? <TextInput autoFocus aria-label="Link" value={value} onChange={(e) => setValue(e.target.value)} placeholder="A portfolio, a live product, a post" /> : null}
        {kind === "pdf" ? (
          <>
            <input ref={fileInput} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            <button type="button" autoFocus={!!source} onClick={() => fileInput.current?.click()} className="flex h-10 w-full items-center gap-2 rounded-control border border-dashed border-line px-3 text-small text-ink-2 hover:border-ink-3 hover:text-ink">
              <IconUpload className="size-3.5" />
              <span className="truncate">{file?.name ?? (source ? "Choose a replacement PDF" : "Choose a paper, a deck or a resume")}</span>
            </button>
          </>
        ) : null}
        {(kind === "url" || kind === "text" || source) ? (
          <TextInput aria-label="Source name" value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === "text" ? "Name it, like Summer at a fintech startup" : "What is it? (optional)"} />
        ) : null}
        {kind === "text" ? (
          <>
            <TextArea autoFocus aria-label="In your words" value={value} maxLength={TEXT_CAP} onChange={(e) => setValue(e.target.value)} placeholder="For work you can't link. Say what you did, who it was for and what came of it." className="min-h-28 text-small" />
            <p className="text-label text-ink-3">Patron has nothing to open here, so this is marked self-described and counts for less. {value.length}/{TEXT_CAP}</p>
          </>
        ) : null}
        <ErrorNote>{error}</ErrorNote>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button type="submit" variant="secondary" size="sm">
            {uploading ? "Uploading" : source ? (busy ? "Saving" : "Save") : (busy ? "Adding" : "Add")}
          </Button>
          {onClose ? <Button variant="quiet" size="sm" onClick={onClose}>{source ? "Cancel" : "Close"}</Button> : null}
        </div>
      </fieldset>
    </form>
  );
}
