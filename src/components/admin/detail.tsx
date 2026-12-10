/** Pieces of the admin page's detail views. Server-safe. */
import { Arrive, BackLink as KitBackLink } from "@/components/kit";
import { Panel } from "@/components/kit/tool";
import { Pill } from "@/components/ui";
import type { AdminActionRow } from "@/server/admin";
import { day, when } from "./rows";

/** The way back to the list, on the sheet above the name. The same link the student and startup pages use. */
export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Arrive className="mb-1.5">
      <KitBackLink href={href}>{children}</KitBackLink>
    </Arrive>
  );
}

/** One panel of records about a student or a startup. `i` is its place in the order the panels come in. */
export function Record({ title, hint, children, i = 0 }: { title: string; hint?: string; children: React.ReactNode; i?: number }) {
  return (
    <Panel flush title={title} hint={hint} i={i}>
      {children}
    </Panel>
  );
}

/** A plain list inside a Record. Each item is one line that wraps on a phone. */
export function Lines({ items, empty }: { items: Array<{ key: string; main: React.ReactNode; side?: React.ReactNode; sub?: React.ReactNode }>; empty: string }) {
  if (!items.length) return <p className="px-5 pb-5 text-small text-ink-2 sm:px-6">{empty}</p>;
  return (
    <ul className="divide-y divide-hairline border-t border-hairline">
      {items.map((it) => (
        <li key={it.key} className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 px-5 py-2.5 text-small sm:px-6">
          <span className="min-w-0 flex-1 text-ink">{it.main}</span>
          {it.side ? <span className="shrink-0 text-label tabular-nums text-ink-3">{it.side}</span> : null}
          {it.sub ? <span className="w-full text-label text-ink-3">{it.sub}</span> : null}
        </li>
      ))}
    </ul>
  );
}

/** The facts under a name: email, class, major. They wrap as whole facts. */
export function Facts({ items }: { items: Array<string | null | undefined | false> }) {
  return (
    <>
      {items.filter(Boolean).map((t, i) => (
        <span key={i} className="min-w-0 break-words">
          {t}
        </span>
      ))}
    </>
  );
}

export function RemovedNote({ at, what }: { at: string; what: "profile" | "startup" }) {
  return (
    <Arrive as="p" className="mb-4 rounded-control bg-rust-soft px-4 py-3 text-small text-rust">
      {what === "profile"
        ? `You removed this profile on ${day(at)}. Nobody can see, pick or search it until you put it back.`
        : `You removed this startup on ${day(at)}. Nobody can see or pick it, and its roles can't be searched until you put it back.`}
    </Arrive>
  );
}

const ACTION_WORD: Record<string, string> = { remove: "Removed", put_back: "Put back", delete: "Deleted for good", open_workspace: "Opened the workspace" };

export function AdminHistory({ actions, i }: { actions: AdminActionRow[]; i?: number }) {
  return (
    <Record title="What you did here" i={i}>
      <Lines
        empty="You haven't changed anything here yet."
        items={actions.map((a) => ({
          key: a.id,
          main: (
            <>
              {ACTION_WORD[a.action] ?? a.action}
              {a.action === "put_back" && typeof a.detail.cardsBack === "number" && a.detail.cardsBack > 0 ? (
                <span className="text-ink-3">, with {a.detail.cardsBack === 1 ? "1 shortlist card" : `${a.detail.cardsBack} shortlist cards`} back in place</span>
              ) : null}
            </>
          ),
          side: when(a.at),
        }))}
      />
    </Record>
  );
}

const STATUS_TONE: Record<string, "neutral" | "moss" | "rust" | "ember" | "slate"> = {
  read: "moss",
  done: "moss",
  shortlisted: "moss",
  approved: "moss",
  open: "moss",
  matched: "moss",
  error: "rust",
  failed: "rust",
  declined: "rust",
  withdrawn: "neutral",
  closed: "neutral",
  requested: "ember",
  running: "slate",
  reading: "slate",
  pending: "neutral",
  draft: "neutral",
};

const STATUS_WORD: Record<string, string> = {
  read: "Read",
  reading: "Reading",
  pending: "Waiting",
  error: "Couldn't read",
  done: "Done",
  failed: "Failed",
  running: "Running",
  shortlisted: "On the shortlist",
  withdrawn: "Off the shortlist",
  requested: "Requested",
  approved: "Approved",
  declined: "Declined",
  closed: "Closed",
  open: "Open",
  matched: "Searched",
  draft: "Draft",
};

/** A status as a pill. An intro's "withdrawn" means the student pulled out, so intros pass their own word for it. */
export function Status({ value, word }: { value: string; word?: string }) {
  return <Pill tone={STATUS_TONE[value] ?? "neutral"}>{word ?? STATUS_WORD[value] ?? value}</Pill>;
}
