"use client";

/**
 * Adding a private repo: the opt-in screen, the repo picker and what went wrong while connecting.
 * Patron reads a private repo the careful way (src/profile/private-repos.ts), and the student checks what it found
 * before any of it is used (private-review.tsx).
 */
import Link from "next/link";
import { useEffect, useState } from "react";
import { IconArrowUpRight, IconCheck, IconLock, IconRepo } from "../icons";
import { checkPrivateSourceAction, disconnectGithubAction, listPrivateReposAction, removeSourceAction } from "@/app/actions";
import type { Source } from "@/core/types";
import { Button, cx, plural } from "../ui";
import { Drawer, ErrorNote, Working, useAct } from "../ui-client";
import { PrivateFileList } from "./private-file-list";

export interface PrivateRepoStatus {
  on: boolean;
  /** Only on a laptop: what to set to turn private repos on. */
  setupHint: string | null;
  connection: { login: string; status: "active" | "suspended" | "gone"; settingsUrl: string } | null;
}

/** What the GitHub callback sent back in the address (`?github=...`). */
export type GithubNotice = { code: string; installation: string | null } | null;

interface PickableRepo {
  repoId: string;
  fullName: string;
  state: "addable" | "added" | "fork" | "public" | "not_yours";
}

const PROBLEM: Record<string, string> = {
  cancelled: "You cancelled on GitHub, so nothing was connected.",
  org: "Patron only reads repos on your personal GitHub account for now, so it can't use an install on an organization. Install it on your own account instead.",
  all: "You gave Patron every repo on your account. On GitHub, switch it to Only select repositories and pick the ones you want, so Patron can only see those.",
  request: "That install is waiting for an organization owner to approve it. Patron only reads repos on your personal account for now.",
  mismatch: "Patron couldn't match that install to the GitHub account you signed in with. Press Connect GitHub to try again.",
  expired: "That took a little too long, so Patron couldn't finish connecting. Press Connect GitHub to try again.",
  github_down: "GitHub didn't answer. Try again in a minute.",
  other_account: "This profile is connected to a different GitHub account. Remove its private repos first if you want to switch.",
  not_owner: "Only the student whose profile this is can connect GitHub to it.",
  off: "Private repos aren't turned on for this copy of Patron yet.",
  consent: "Tick both boxes first, then press Connect GitHub.",
};

/**
 * The line under the owner/repo box on the Repo tab. Only shown when private repos are on, so a copy of Patron
 * without the GitHub App looks exactly as it did before they existed.
 */
export function PrivateRepoTabLine({ status, onOpen }: { status: PrivateRepoStatus | null; onOpen: () => void }) {
  if (!status?.on) return null;
  return (
    <div className="flex items-center gap-1.5 text-label text-ink-3">
      <span>Is it private?</span>
      <button type="button" onClick={onOpen} className="inline-flex items-center gap-1 font-medium text-ink-2 underline decoration-line underline-offset-2 hover:text-ink">
        <IconLock className="size-3" />
        Add a private repo
      </button>
    </div>
  );
}

export function PrivateRepoPanel({ studentId, status, notice, open, onClose }: { studentId: string; status: PrivateRepoStatus; notice: GithubNotice; open: boolean; onClose: () => void }) {
  const c = status.connection;
  const picking = !!c && c.status !== "gone";
  const [disconnected, setDisconnected] = useState(false);
  return (
    <Drawer open={open} onClose={onClose} eyebrow="Private repo" title={picking ? "Your private repos" : "Add a private repo"} width={520}>
      {picking ? (
        <Picker key={c!.login} studentId={studentId} connection={c!} onDisconnected={() => setDisconnected(true)} />
      ) : (
        <Consent studentId={studentId} notice={notice} gone={c?.status === "gone"} disconnected={disconnected} onClose={onClose} />
      )}
    </Drawer>
  );
}

/* ---------- the opt-in screen ---------- */

function Consent({ studentId, notice, gone, disconnected, onClose }: { studentId: string; notice: GithubNotice; gone: boolean; disconnected: boolean; onClose: () => void }) {
  const [own, setOwn] = useState(false);
  const [adult, setAdult] = useState(false);
  const problem = notice && notice.code !== "connected" ? PROBLEM[notice.code] ?? PROBLEM.github_down : null;
  const ready = own && adult;
  const connect = `/api/github/connect?student=${encodeURIComponent(studentId)}&consent=1`;
  return (
    <div className="text-small leading-relaxed text-ink-2">
      {disconnected ? <p className="mb-4 rounded-control bg-moss-soft px-3 py-2 text-moss-ink">Disconnected. Patron deleted everything it found in your private repos.</p> : null}
      {problem ? (
        <div className="mb-4">
          <ErrorNote>{problem}</ErrorNote>
          {notice?.code === "all" && notice.installation && /^\d+$/.test(notice.installation) ? (
            <a href={`https://github.com/settings/installations/${notice.installation}`} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 font-medium text-ink underline decoration-line underline-offset-2">
              Fix it on GitHub
              <IconArrowUpRight className="size-3" />
            </a>
          ) : null}
        </div>
      ) : null}
      {gone ? <p className="mb-4 rounded-control bg-sunken px-3 py-2">Patron isn&apos;t on your GitHub account anymore, so connect it again to keep using your private repos.</p> : null}

      <p className="text-ink">
        Patron can read a private repo you pick on GitHub. It reads it more carefully than a public one, and it only pulls out your skills and how you work, like how you test your code or set up a backend. Founders never find out what the project is.
      </p>
      <p className="mt-4 font-medium text-ink">Here&apos;s what happens.</p>
      <ul className="mt-2 space-y-2">
        {[
          "You choose the repos on GitHub. Patron can only open the ones you pick, and it can't change anything in them.",
          "Patron reads the README, your own commits and a few key files. It skips files that hold keys, passwords or data, and it takes out anything that still looks like a key or a password before a model sees the text.",
          "To read it, Patron sends that text to Google's Gemini API on Patron's paid account. Google doesn't train its models on it. Google keeps it for up to 55 days to check for misuse, and authorized Google staff can read anything their systems flag.",
          "You'll see everything Patron found before any of it goes into your profile, and you can leave out whatever you want.",
          "A founder only sees a general line, like \"Writes integration tests for a payments backend\", with a label saying Patron read it in a private repo. They never see your code, a quote, a file name, the repo's name or a link, even after you say yes to an intro.",
          "Patron keeps the short quote behind each line so you can check it, but it doesn't keep a copy of your code.",
          "You can remove a repo here at any time, and Patron deletes everything it found in it. You can also take away Patron's access on GitHub.",
        ].map((line) => (
          <li key={line} className="flex gap-2.5">
            <span className="mt-[9px] size-1 shrink-0 rounded-full bg-ink-4" />
            <span className="min-w-0">{line}</span>
          </li>
        ))}
      </ul>

      <div className="mt-5 space-y-2.5 rounded-card border border-hairline bg-surface p-3.5">
        <Check checked={own} onChange={setOwn}>
          The repos I add are my own work, and I&apos;m allowed to share them. They don&apos;t belong to an employer or a client, and if one is from a class, the course lets me share it.
        </Check>
        <Check checked={adult} onChange={setAdult}>
          I&apos;m 18 or older.
        </Check>
      </div>
      <p className="mt-3 text-label text-ink-3">
        For now Patron only reads repos on your personal GitHub account. There&apos;s more on the{" "}
        <Link href="/privacy" className="underline decoration-line underline-offset-2 hover:text-ink">
          privacy page
        </Link>
        .
      </p>

      <div className="mt-5 flex items-center gap-1.5">
        {/* A plain link: GitHub's install page has to open in this tab, with the signed cookie set on the way. */}
        <a href={ready ? connect : undefined} aria-disabled={!ready} onClick={(e) => !ready && e.preventDefault()} className={cx("inline-flex h-9 items-center gap-1.5 rounded-full bg-ink px-4 text-small font-medium text-on-ink transition-colors duration-150 hover:bg-ink/88", !ready && "pointer-events-none opacity-40")}>
          Connect GitHub
        </a>
        <Button variant="quiet" onClick={onClose}>
          Not now
        </Button>
      </div>
    </div>
  );
}

function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 text-small text-ink">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-[3px] size-4 shrink-0 accent-[#1c1b19]" />
      <span className="min-w-0">{children}</span>
    </label>
  );
}

/* ---------- the repo picker ---------- */

function Picker({ studentId, connection, onDisconnected }: { studentId: string; connection: NonNullable<PrivateRepoStatus["connection"]>; onDisconnected: () => void }) {
  const [repos, setRepos] = useState<PickableRepo[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [added, setAdded] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState(false);
  const [act, busy, error] = useAct();
  const paused = connection.status === "suspended";
  // The file list for a repo the student is adding (private-file-list.tsx): nothing is read until they say so.
  const [choosing, setChoosing] = useState<PickableRepo | null>(null);

  useEffect(() => {
    if (paused) return;
    let live = true;
    listPrivateReposAction(studentId)
      .then((r) => live && setRepos(r as PickableRepo[]))
      .catch((e) => live && setLoadError(e instanceof Error ? e.message : "GitHub didn't answer. Try again in a minute."));
    return () => {
      live = false;
    };
  }, [studentId, paused]);

  if (choosing && !paused) {
    return (
      <PrivateFileList
        studentId={studentId}
        repoId={choosing.repoId}
        fullName={choosing.fullName}
        onBack={() => setChoosing(null)}
        onDone={() => {
          setAdded((s) => new Set(s).add(choosing.repoId));
          setChoosing(null);
        }}
      />
    );
  }

  return (
    <div className="text-small text-ink-2">
      {paused ? (
        <p className="rounded-control bg-sunken px-3 py-2">
          Patron is paused on your GitHub account, so it can&apos;t read your private repos. Founders won&apos;t see anything from them until you turn Patron back on.{" "}
          <a href={connection.settingsUrl} target="_blank" rel="noreferrer" className="font-medium text-ink underline decoration-line underline-offset-2">
            Open GitHub settings
          </a>
        </p>
      ) : (
        <p>These are the repos you let Patron see on GitHub. Patron only reads one after you add it here.</p>
      )}

      {!paused ? (
        repos === null && !loadError ? (
          <div className="mt-4">
            <Working>Asking GitHub for your repos</Working>
          </div>
        ) : loadError ? (
          <ErrorNote>{loadError}</ErrorNote>
        ) : repos && repos.length === 0 ? (
          <div className="mt-4 rounded-card border border-dashed border-line px-4 py-5">
            <p>You haven&apos;t given Patron any repos yet. Pick some on GitHub, then come back here.</p>
            <a href={connection.settingsUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex h-8 items-center gap-1 rounded-full border border-line bg-raised px-3 font-medium text-ink hover:border-ink-3">
              Pick repos on GitHub
              <IconArrowUpRight className="size-3.5" />
            </a>
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-hairline rounded-card border border-hairline bg-surface">
            {repos!.map((r) => {
              const isAdded = r.state === "added" || added.has(r.repoId);
              return (
                <li key={r.repoId} className="px-3.5 py-2.5">
                  <div className="flex items-center gap-2.5">
                    {r.state === "public" ? <IconRepo className="size-3.5 shrink-0 text-ink-3" /> : <IconLock className="size-3.5 shrink-0 text-ink-3" />}
                    <span className="min-w-0 flex-1 truncate font-mono text-[13px] text-ink">{r.fullName}</span>
                    {r.state === "addable" || r.state === "added" ? (
                      isAdded ? (
                        <span className="inline-flex h-8 items-center gap-1 px-2 font-medium text-moss-ink">
                          <IconCheck className="size-3.5" />
                          Added
                        </span>
                      ) : (
                        <Button size="sm" variant="secondary" disabled={busy} onClick={() => setChoosing(r)}>
                          Add
                        </Button>
                      )
                    ) : null}
                  </div>
                  {r.state === "fork" ? <p className="mt-1 pl-6 text-label text-ink-3">Patron doesn&apos;t read forks, because most of the code in them is someone else&apos;s.</p> : null}
                  {r.state === "public" ? <p className="mt-1 pl-6 text-label text-ink-3">This one&apos;s public, so add it in the box above.</p> : null}
                  {r.state === "not_yours" ? <p className="mt-1 pl-6 text-label text-ink-3">This one isn&apos;t on your personal account, so Patron can&apos;t read it for now.</p> : null}
                </li>
              );
            })}
          </ul>
        )
      ) : null}
      {added.size ? <p className="mt-2 text-label text-ink-3">Added {plural(added.size, "repo")}. Patron reads {added.size === 1 ? "it" : "them"} the next time you press Read my work or Check for updates, and you check what it found before anything is used.</p> : null}
      <ErrorNote>{error}</ErrorNote>

      <div className="mt-5 border-t border-hairline pt-3">
        <p className="text-label text-ink-3">Connected as @{connection.login}.</p>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-label font-medium">
          <a href={connection.settingsUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-ink-2 underline decoration-line underline-offset-2 hover:text-ink">
            Choose other repos on GitHub
            <IconArrowUpRight className="size-3" />
          </a>
          {!confirm ? (
            <button type="button" onClick={() => setConfirm(true)} className="text-rust underline decoration-rust/30 underline-offset-2">
              Disconnect GitHub
            </button>
          ) : null}
        </div>
        {confirm ? (
          <div className="mt-3 rounded-control bg-rust-soft px-3 py-2.5">
            <p className="text-rust">Disconnect GitHub? Patron takes your private repos out of your profile, deletes everything it found in them and uninstalls itself from your GitHub account.</p>
            <div className="mt-2 flex gap-1.5">
              <Button size="sm" variant="danger" disabled={busy} onClick={() => act(() => disconnectGithubAction(studentId), onDisconnected)}>
                Disconnect
              </Button>
              <Button size="sm" variant="quiet" onClick={() => setConfirm(false)}>
                Keep it
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/* ---------- a private repo in the source list ---------- */

/** What waits under a private repo's row: findings to check, nothing usable, lost access or a paused install. */
export function PrivateSourceNote({
  source,
  counts,
  connection,
  onCheck,
}: {
  source: Source;
  counts: { pending: number; approved: number; hidden: number } | undefined;
  connection: PrivateRepoStatus["connection"];
  onCheck: () => void;
}) {
  const [act, busy, error] = useAct();
  const [confirm, setConfirm] = useState(false);
  if (!source.readAllowed) return null;
  const pending = counts?.pending ?? 0;
  const found = pending + (counts?.approved ?? 0) + (counts?.hidden ?? 0);
  const quiet = "font-medium text-ink-2 underline decoration-line underline-offset-2 hover:text-ink";

  let body: React.ReactNode = null;
  if (connection?.status === "suspended") {
    body = (
      <>
        <p>Patron is paused on your GitHub account, so it can&apos;t read this repo. Founders won&apos;t see anything from it until you turn Patron back on.</p>
        <a href={connection.settingsUrl} target="_blank" rel="noreferrer" className={cx("mt-1 inline-flex items-center gap-0.5", quiet)}>
          Open GitHub settings
          <IconArrowUpRight className="size-3" />
        </a>
      </>
    );
  } else if (source.status === "no_access") {
    body = (
      <>
        <p>Patron can&apos;t open this repo anymore. Founders won&apos;t see anything from it until it&apos;s back, or you can remove it.</p>
        <div className="mt-1 flex gap-3">
          <button type="button" disabled={busy} onClick={() => act(() => checkPrivateSourceAction(source.id))} className={quiet}>
            {busy ? "Checking" : "Check again"}
          </button>
          <button type="button" onClick={() => setConfirm(true)} className={quiet}>
            Remove
          </button>
        </div>
      </>
    );
  } else if (pending > 0) {
    body = (
      <>
        <p>{pending === 1 ? "Patron found one thing in this repo. Check it before it goes into your profile." : `Patron found ${pending} things in this repo. Check them before they go into your profile.`}</p>
        <Button size="sm" variant="secondary" className="mt-1.5" onClick={onCheck}>
          {pending === 1 ? "Check it" : "Check them"}
        </Button>
      </>
    );
  } else if (source.status === "read" && found === 0) {
    body = <p>Patron couldn&apos;t find anything here it could use without giving away what the project is. You can remove it, or describe the work yourself instead.</p>;
  } else if (found > 0) {
    body = (
      <button type="button" onClick={onCheck} className={quiet}>
        Check what Patron found
      </button>
    );
  }
  if (!body && !confirm) return null;
  return (
    <div className="text-label leading-snug text-ink-2">
      {confirm ? (
        <div>
          <p>Remove this repo? Patron deletes everything it found in it, and founders stop seeing it.</p>
          <div className="mt-1.5 flex gap-1.5">
            <Button size="sm" variant="danger" disabled={busy} onClick={() => act(() => removeSourceAction(source.id))}>
              Remove
            </Button>
            <Button size="sm" variant="quiet" onClick={() => setConfirm(false)}>
              Keep it
            </Button>
          </div>
        </div>
      ) : (
        body
      )}
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
