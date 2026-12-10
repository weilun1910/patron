/** The admin page's lists of students and startups. Server-safe; the buttons are client components. */
import Link from "next/link";
import { IconChevronRight } from "@/components/icons";
import { Arrive, Raised } from "@/components/kit";
import { Pill, SampleTag, cx } from "@/components/ui";
import type { AdminStartupRow, AdminStudentRow } from "@/server/admin";
import { PutBackButton, RemoveButton } from "./subject-buttons";
import { Avatar, StartupLogo } from "@/components/faces";

export function day(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function when(iso: string): string {
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

/** A real person or company, as opposed to sample data made for the demo. */
export function RealTag({ className }: { className?: string }) {
  return (
    <span className={cx("inline-flex h-5 items-center rounded-full border border-moss/30 px-1.5 text-[11px] font-medium text-moss-ink", className)} title="A real person or company, not sample data">
      Real
    </span>
  );
}

export function KindTag({ isSample }: { isSample: boolean }) {
  return isSample ? <SampleTag /> : <RealTag />;
}

/** How the admin pages show a name you can open: in ink, underlined under the pointer. */
export const nameLink = "font-medium text-ink underline-offset-4 hover:underline hover:decoration-ink-4";

/* ---------- the table ---------- */

/** A count in a row: "3 sources" in a stacked row, and just the figure under its column's heading in the table. */
interface Figure {
  value: number;
  /** "source" */
  one: string;
  /** "sources" */
  many: string;
  /** A stacked row leaves this one out when it is zero. The table still shows the 0 under its heading. */
  quiet?: boolean;
}

interface Entry {
  key: string;
  href: string;
  name: string;
  mark: React.ReactNode;
  tags: React.ReactNode;
  /** The email or the domain. */
  line: string;
  figures: Figure[];
  /** "Joined", "Added", "Made" or "Removed", and the day. */
  date: { word: string; day: string };
  action: React.ReactNode;
}

interface Layout {
  /** The column headings, in order: the name, the line, one for each figure, then the date. */
  heads: string[];
  /** The grid that lines the columns up from a wide laptop up. */
  cols: string;
}

/**
 * Students or startups as a table. From a wide laptop up each one is a single line under the column headings. Below
 * that there is no room for the columns, so each one stacks: the name and its tags, then the email and the counts
 * with their own words, with the button beside the name.
 */
function Table({ label, layout, rows }: { label: string; layout: Layout; rows: Entry[] }) {
  const dateHead = layout.heads[layout.heads.length - 1];
  return (
    <Arrive i={1}>
      <Raised as="section" className="overflow-hidden">
        <div role="table" aria-label={label}>
          <div role="row" className={cx("hidden items-center gap-x-4 border-b border-hairline px-6 py-2 text-label font-medium text-ink-3 xl:grid", layout.cols)}>
            {layout.heads.map((h, i) => (
              <span key={h} role="columnheader" className={i === layout.heads.length - 1 ? "pl-4" : i >= 2 ? "text-right" : undefined}>
                {h}
              </span>
            ))}
            <span role="columnheader">
              <span className="sr-only">Remove or put back</span>
            </span>
          </div>
          <div role="rowgroup" className="divide-y divide-hairline">
            {rows.map((r) => (
              <div key={r.key} role="row" className={cx("grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1.5 px-4 py-3.5 transition-colors duration-150 hover:bg-sunken/40 sm:gap-y-1 sm:px-5 sm:py-3 xl:items-center xl:gap-x-4 xl:gap-y-0 xl:px-6 xl:py-2", layout.cols)}>
                <div role="cell" className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 xl:items-center">
                  <span className="mt-px flex shrink-0 xl:mt-0">{r.mark}</span>
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5 self-center xl:flex-nowrap">
                    {/* On a phone the name has the line to itself, so the tags under it always start at the same place. */}
                    <Link href={r.href} className={cx("group inline-flex w-full min-w-0 items-center gap-1 sm:w-auto", nameLink)}>
                      <span className="min-w-0 break-words sm:truncate">{r.name}</span>
                      <IconChevronRight className="size-3.5 shrink-0 text-ink-4 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transform-none" />
                    </Link>
                    <span className="flex shrink-0 items-center gap-x-2">{r.tags}</span>
                  </div>
                </div>
                <div role="cell" className="self-start sm:row-span-2 xl:order-last xl:row-span-1 xl:self-center xl:justify-self-end">
                  {r.action}
                </div>
                {/* Stacked, the email and the counts share a line that wraps. In the table each one is its own cell. */}
                <div role="presentation" className="col-span-2 min-w-0 pl-10 sm:col-span-1 sm:flex sm:flex-wrap sm:items-baseline sm:gap-x-4 sm:gap-y-0.5 xl:contents">
                  <span role="cell" className="block min-w-0 break-all text-small text-ink-2 sm:break-normal xl:truncate">
                    {r.line}
                  </span>
                  <span role="presentation" className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-label tabular-nums text-ink-3 sm:mt-0 sm:contents">
                    {r.figures.map((f) => (
                      <span key={f.many} role="cell" className={cx("sm:text-label xl:text-right xl:text-small", f.value === 0 ? "xl:text-ink-4" : "xl:text-ink", f.quiet && f.value === 0 && "hidden xl:inline")}>
                        {f.value.toLocaleString("en-US")}
                        <span className="xl:hidden"> {f.value === 1 ? f.one : f.many}</span>
                      </span>
                    ))}
                    <span role="cell" className="w-full sm:w-auto sm:text-label xl:pl-4 xl:text-small">
                      {/* The column says "Joined", so the row only says it where it stands alone or says something else. */}
                      <span className={r.date.word === dateHead ? "xl:hidden" : undefined}>{r.date.word} </span>
                      {r.date.day}
                    </span>
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </Raised>
    </Arrive>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <Arrive i={1} as="p" className="rounded-card border border-dashed border-line px-5 py-6 text-center text-small text-ink-2">
      {children}
    </Arrive>
  );
}

/* ---------- students ---------- */

const STUDENT_COLS = "xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_4rem_4.5rem_8rem_6.75rem]";

export function StudentList({ rows, empty }: { rows: AdminStudentRow[]; empty: string }) {
  if (!rows.length) return <Empty>{empty}</Empty>;
  // A list is all live or all removed, so one heading covers every row's date.
  const removed = rows.every((s) => s.removedAt);
  return (
    <Table
      label="Students"
      layout={{ heads: ["Student", "Email", "Sources", "Evidence", removed ? "Removed" : "Joined"], cols: STUDENT_COLS }}
      rows={rows.map((s) => ({
        key: s.id,
        href: `/admin/students/${s.id}`,
        name: s.name,
        mark: <Avatar name={s.name} photo={s.photo} size={28} />,
        tags: (
          <>
            <KindTag isSample={s.isSample} />
            {s.removedAt ? null : s.published ? <Pill tone="moss" dot>Published</Pill> : <Pill>Not published</Pill>}
          </>
        ),
        line: s.email,
        figures: [
          { value: s.sources, one: "source", many: "sources" },
          { value: s.evidence, one: "piece of evidence", many: "pieces of evidence" },
        ],
        date: s.removedAt ? { word: "Removed", day: day(s.removedAt) } : { word: "Joined", day: day(s.createdAt) },
        action: s.removedAt ? <PutBackButton id={s.id} name={s.name} /> : <RemoveButton id={s.id} name={s.name} />,
      }))}
    />
  );
}

/* ---------- startups ---------- */

/** A startup's name on the admin page. A visitor's copy of a sample (src/core/sample-copies.ts) says so. */
export function startupName(s: Pick<AdminStartupRow, "name" | "sampleOf">, start = true): string {
  return s.sampleOf ? `${start ? "A" : "a"} visitor's copy of ${s.name}` : s.name;
}

const STARTUP_COLS = "xl:grid-cols-[minmax(0,1.5fr)_minmax(0,0.8fr)_3.25rem_4.25rem_3.25rem_8rem_6.75rem]";
const STARTUP_COLS_COPIES = "xl:grid-cols-[minmax(0,1.5fr)_minmax(0,0.8fr)_3.25rem_4.25rem_3.25rem_6.5rem_8rem_6.75rem]";

export function StartupList({ rows, empty }: { rows: AdminStartupRow[]; empty: string }) {
  if (!rows.length) return <Empty>{empty}</Empty>;
  const removed = rows.every((s) => s.removedAt);
  // The copies column is only there when some sample in the list has been opened.
  const copies = rows.some((s) => s.copies);
  return (
    <Table
      label="Startups"
      layout={{ heads: ["Startup", "Domain", "Roles", "Searches", "Intros", ...(copies ? ["Visitors' copies"] : []), removed ? "Removed" : "Added"], cols: copies ? STARTUP_COLS_COPIES : STARTUP_COLS }}
      rows={rows.map((s) => ({
        key: s.id,
        href: `/admin/startups/${s.id}`,
        name: startupName(s),
        mark: <StartupLogo name={s.name} logo={s.logo} size={28} />,
        tags: (
          <>
            {/* A visitor's copy is sample data too. */}
            <KindTag isSample={s.isSample || !!s.sampleOf} />
            {s.removedAt || s.sampleOf ? null : s.verified ? <Pill tone="moss" dot>Verified</Pill> : <Pill>Not verified</Pill>}
          </>
        ),
        line: s.domain,
        figures: [
          { value: s.roles, one: "role", many: "roles" },
          { value: s.searches, one: "search", many: "searches" },
          { value: s.intros, one: "intro", many: "intros" },
          ...(copies ? [{ value: s.copies, one: "visitor's copy", many: "visitors' copies", quiet: true }] : []),
        ],
        date: s.removedAt ? { word: "Removed", day: day(s.removedAt) } : { word: s.sampleOf ? "Made" : "Added", day: day(s.createdAt) },
        action: s.removedAt ? <PutBackButton id={s.id} name={startupName(s, false)} /> : <RemoveButton id={s.id} name={startupName(s, false)} />,
      }))}
    />
  );
}
