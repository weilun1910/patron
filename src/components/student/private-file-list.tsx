"use client";

/**
 * Before Patron reads a private repo, the student sees the names of the files it would open and can untick any.
 * Only names are fetched (src/profile/private-repos.ts, previewPrivateRepoFiles): no file content, nothing to a model.
 * Unticked paths are stored with the source, so later reads skip them too.
 */
import { useEffect, useState } from "react";
import { addPrivateRepoAction, previewPrivateRepoFilesAction } from "@/app/actions";
import { Button, cx } from "../ui";
import { ErrorNote, Working, useAct } from "../ui-client";

type FileList = { fullName: string; wouldRead: string[]; skipped: Array<{ path: string; reason: string }>; unticked: string[] };

export function PrivateFileList({ studentId, repoId, fullName, onDone, onBack }: { studentId: string; repoId: string; fullName: string; onDone: () => void; onBack: () => void }) {
  const [list, setList] = useState<FileList | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [act, busy, error] = useAct();

  useEffect(() => {
    let live = true;
    previewPrivateRepoFilesAction(studentId, repoId)
      .then((r) => {
        if (!live) return;
        setList(r);
        setOff(new Set(r.unticked));
      })
      .catch((e) => live && setLoadError(e instanceof Error ? e.message : "GitHub didn't answer. Try again in a minute."));
    return () => {
      live = false;
    };
  }, [studentId, repoId]);

  const flip = (path: string) =>
    setOff((s) => {
      const next = new Set(s);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });

  return (
    <div className="text-small text-ink-2">
      <p className="font-medium text-ink">
        Files Patron would read in <span className="font-mono text-[13px]">{fullName}</span>
      </p>
      <p className="mt-1">Untick anything you&apos;d rather Patron didn&apos;t open. It won&apos;t read or mention a file you untick. It also reads your commit messages and the names of the other files, so it can tell how the project is laid out.</p>

      {loadError ? (
        <div className="mt-3">
          <ErrorNote>{loadError}</ErrorNote>
        </div>
      ) : !list ? (
        <div className="mt-4">
          <Working>Asking GitHub for the file names</Working>
        </div>
      ) : (
        <>
          {list.wouldRead.length ? (
            <ul className="mt-3 divide-y divide-hairline rounded-card border border-hairline bg-surface">
              {list.wouldRead.map((path) => (
                <li key={path}>
                  <label className="flex cursor-pointer items-center gap-2.5 px-3.5 py-2">
                    <input type="checkbox" checked={!off.has(path)} onChange={() => flip(path)} className="size-4 shrink-0 accent-[#1c1b19]" />
                    <span className={cx("min-w-0 flex-1 truncate font-mono text-[12px]", off.has(path) ? "text-ink-4 line-through" : "text-ink")}>{path}</span>
                  </label>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 rounded-card border border-dashed border-line px-3.5 py-3">Patron didn&apos;t find a README or code files it would open here, so it would only read your commit messages and the file names.</p>
          )}

          {list.skipped.length ? (
            <div className="mt-4">
              <p className="text-label font-medium text-ink-3">Files Patron skips</p>
              <ul className="mt-1.5 space-y-1.5">
                {list.skipped.map((f) => (
                  <li key={f.path} className="flex items-start gap-2.5 opacity-60">
                    <input type="checkbox" checked={false} disabled aria-label={`${f.path} is skipped`} className="mt-[2px] size-4 shrink-0" />
                    <span className="min-w-0">
                      <span className="block truncate font-mono text-[12px] text-ink-3">{f.path}</span>
                      <span className="block text-label text-ink-3">{f.reason}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="mt-5 flex items-center gap-1.5">
            <Button variant="primary" disabled={busy} onClick={() => act(() => addPrivateRepoAction(studentId, repoId, [...off].filter((p) => list.wouldRead.includes(p))), onDone)}>
              Read these files
            </Button>
            <Button variant="quiet" onClick={onBack}>
              Back
            </Button>
          </div>
          <ErrorNote>{error}</ErrorNote>
        </>
      )}
    </div>
  );
}
