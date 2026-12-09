/** The admin page's lists of students and startups. Server-safe; the buttons are client components. */
import Link from "next/link";
import { IconChevronRight } from "@/components/icons";
import { Card, Pill, SampleTag, cx, plural } from "@/components/ui";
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

function Row({ href, name, mark, tags, line, meta, action }: { href: string; name: string; mark: React.ReactNode; tags: React.ReactNode; line: React.ReactNode; meta: React.ReactNode[]; action: React.ReactNode }) {
  return (
    <li className="flex items-start gap-4 px-5 py-4">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        {mark ? <span className="mt-0.5 shrink-0">{mark}</span> : null}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Link href={href} className="group inline-flex min-w-0 items-center gap-1 font-medium text-ink hover:underline hover:decoration-ink-4 hover:underline-offset-4">
              <span className="truncate">{name}</span>
              <IconChevronRight className="size-3.5 shrink-0 text-ink-4 transition-transform duration-150 group-hover:translate-x-0.5" />
            </Link>
            {tags}
          </div>
          <p className="mt-0.5 truncate text-small text-ink-2">{line}</p>
          <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-label tabular-nums text-ink-3">
            {meta.map((m, i) => (
              <span key={i}>{m}</span>
            ))}
          </p>
        </div>
      </div>
      {action}
    </li>
  );
}

export function StudentList({ rows, empty }: { rows: AdminStudentRow[]; empty: string }) {
  if (!rows.length) return <p className="rounded-card border border-dashed border-line px-5 py-6 text-center text-small text-ink-2">{empty}</p>;
  return (
    <Card as="section" className="overflow-hidden">
      <ul className="divide-y divide-hairline">
        {rows.map((s) => (
          <Row
            key={s.id}
            href={`/admin/students/${s.id}`}
            name={s.name}
            mark={<Avatar name={s.name} photo={s.photo} size={28} />}
            tags={
              <>
                <KindTag isSample={s.isSample} />
                {s.removedAt ? null : s.published ? <Pill tone="moss" dot>Published</Pill> : <Pill>Not published</Pill>}
              </>
            }
            line={s.email}
            meta={[plural(s.sources, "source"), plural(s.evidence, "piece of evidence", "pieces of evidence"), s.removedAt ? `Removed ${day(s.removedAt)}` : `Joined ${day(s.createdAt)}`]}
            action={s.removedAt ? <PutBackButton id={s.id} name={s.name} /> : <RemoveButton id={s.id} name={s.name} />}
          />
        ))}
      </ul>
    </Card>
  );
}

/** A startup's name on the admin page. A visitor's copy of a sample (src/core/sample-copies.ts) says so. */
export function startupName(s: Pick<AdminStartupRow, "name" | "sampleOf">, start = true): string {
  return s.sampleOf ? `${start ? "A" : "a"} visitor's copy of ${s.name}` : s.name;
}

export function StartupList({ rows, empty }: { rows: AdminStartupRow[]; empty: string }) {
  if (!rows.length) return <p className="rounded-card border border-dashed border-line px-5 py-6 text-center text-small text-ink-2">{empty}</p>;
  return (
    <Card as="section" className="overflow-hidden">
      <ul className="divide-y divide-hairline">
        {rows.map((s) => (
          <Row
            key={s.id}
            href={`/admin/startups/${s.id}`}
            name={startupName(s)}
            mark={<StartupLogo name={s.name} logo={s.logo} size={28} />}
            tags={
              <>
                {/* A visitor's copy is sample data too. */}
                <KindTag isSample={s.isSample || !!s.sampleOf} />
                {s.removedAt || s.sampleOf ? null : s.verified ? <Pill tone="moss" dot>Verified</Pill> : <Pill>Not verified</Pill>}
              </>
            }
            line={s.domain}
            meta={[
              plural(s.roles, "role"),
              plural(s.searches, "search", "searches"),
              plural(s.intros, "intro"),
              ...(s.copies ? [plural(s.copies, "visitor's copy", "visitors' copies")] : []),
              s.removedAt ? `Removed ${day(s.removedAt)}` : s.sampleOf ? `Made ${day(s.createdAt)}` : `Added ${day(s.createdAt)}`,
            ]}
            action={s.removedAt ? <PutBackButton id={s.id} name={startupName(s, false)} /> : <RemoveButton id={s.id} name={startupName(s, false)} />}
          />
        ))}
      </ul>
    </Card>
  );
}
