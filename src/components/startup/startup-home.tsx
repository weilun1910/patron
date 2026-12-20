/**
 * A startup's home, the Roles tab. The layout's night header already says whose pages these are, so this is a board:
 * the roles as one panel of rows, each a thing to open with where its search stands on the right, and beside it a
 * short panel of what the startup is. A startup that hasn't verified a work email does that first, so the check is
 * the panel above the roles.
 */
import Link from "next/link";
import { IconArrowRight, IconArrowUpRight, IconPlus, IconVerified } from "../icons";
import type { Role, Startup } from "@/core/types";
import type { MatchRunView } from "@/server/startups";
import { Board, Panel } from "../kit/tool";
import { Button, LinkButton, Pill, plural, roleTypeWord, stageWord, timeAgo } from "../ui";
import { Working } from "../ui-client";
import { VerifyCard } from "./home-verify";
import { CopyNote } from "./copy-note";
import { EditStartup } from "./edit-startup";
import { WorkStylePanel } from "./work-style";

export interface RoleRow {
  role: Role;
  shortlisted: number;
  run: MatchRunView | null;
}

export function StartupHome({ startup, rows, mine, roleHref, postHref }: {
  startup: Startup & { roles: Role[] }; rows: RoleRow[]; mine: boolean;
  roleHref?: (id: string) => string; postHref?: string;
}) {
  const website = startup.website ? startup.website.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "") : null;
  const facts: Array<{ label: string; value: React.ReactNode }> = [
    { label: "Stage", value: stageWord(startup.stage) },
    ...(startup.headcount ? [{ label: "Team", value: `${startup.headcount.toLocaleString("en-US")} ${startup.headcount === 1 ? "person" : "people"}` }] : []),
    ...(startup.industry ? [{ label: "Industry", value: startup.industry }] : []),
    ...(website
      ? [
          {
            label: "Website",
            value: (
              <a href={startup.website!} target="_blank" rel="noreferrer" className="flex items-center gap-0.5 rounded-sm underline decoration-line underline-offset-2 transition-colors hover:decoration-ink-3">
                {website}
                <IconArrowUpRight className="size-3 text-ink-3" />
              </a>
            ),
          },
        ]
      : []),
    {
      label: "Work email",
      value: startup.verified ? (
        <span className="flex items-center gap-1.5">
          <IconVerified className="size-3.5 text-moss" />
          Verified
        </span>
      ) : (
        "Not verified yet"
      ),
    },
  ];

  return (
    <main>
      <Board>
        {startup.sampleOf ? (
          <div className="mb-4">
            <CopyNote startupId={startup.id} name={startup.name} mine={mine} />
          </div>
        ) : null}
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
            {startup.verified ? null : <VerifyCard startupId={startup.id} name={startup.name} domain={startup.domain} />}
            <Panel
              as="h1"
              i={startup.verified ? 0 : 1}
              flush={rows.length > 0}
              title="Roles"
              hint="Each role gets a short list of up to three people, with reasons tied to their real work."
              aside={
                startup.verified ? (
                  <LinkButton href={postHref ?? `/startup/${startup.id}/roles/new`} variant="primary">
                    <IconPlus className="size-4" />
                    Post a role
                  </LinkButton>
                ) : (
                  <Button variant="secondary" disabled>
                    <IconPlus className="size-4" />
                    Post a role
                  </Button>
                )
              }
            >
              {/* Why the button is off, right under it. */}
              {startup.verified ? null : <p className={rows.length ? "border-t border-hairline px-5 py-2.5 text-small text-ink-3 sm:px-6" : "mb-4 text-small text-ink-3"}>Verify first. Students only see requests from verified startups.</p>}
              {rows.length ? (
                <ul className="divide-y divide-hairline border-t border-hairline">
                  {rows.map((r) => (
                    <li key={r.role.id}>
                      <RoleLine startupId={startup.id} row={r} href={roleHref?.(r.role.id)} />
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="rounded-control border border-dashed border-line px-5 py-6">
                  <p className="font-medium text-ink">No roles yet</p>
                  <p className="mt-1 max-w-[68ch] text-ink-2">Paste a job link or the text of a posting. Patron turns it into a list of things the person should have done, then sends back a few people with reasons you can check against their work.</p>
                </div>
              )}
            </Panel>
            <p className="px-1 text-small text-ink-3">Posting roles is free. Patron charges $1,000 only when you hire someone you met here.</p>
          </div>

          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
            <Panel
              i={2}
              title="Your startup"
              aside={startup.isSample ? undefined : <EditStartup startupId={startup.id} name={startup.name} oneLiner={startup.oneLiner} stage={startup.stage} />}
            >
              <p className="text-ink-2">{startup.oneLiner}</p>
              <dl className="mt-4 divide-y divide-hairline border-t border-hairline">
                {facts.map((f) => (
                  <div key={f.label} className="flex min-h-10 items-center justify-between gap-4 py-2 text-small">
                    <dt className="shrink-0 text-ink-3">{f.label}</dt>
                    <dd className="min-w-0 text-right font-medium text-ink">{f.value}</dd>
                  </div>
                ))}
              </dl>
            </Panel>
            {/* A sample can't be edited, so it shows this only when there is something to read. */}
            {startup.isSample && !startup.workStyle ? null : <WorkStylePanel startupId={startup.id} saved={startup.workStyle ?? null} canEdit={!startup.isSample} />}
          </div>
        </div>
      </Board>
    </main>
  );
}

/** One role, a row of the panel: what it is on the left, where its search stands on the right. The whole row opens it. */
function RoleLine({ startupId, row, href }: { startupId: string; row: RoleRow; href?: string }) {
  const { role, shortlisted, run } = row;
  const running = run?.status === "running";
  let status: React.ReactNode;
  let detail: string | null = null;
  if (running) {
    status = <Working>Finding people</Working>;
  } else if (role.status === "draft") {
    status = <Pill>Draft</Pill>;
    detail = "Check the requirements, then find people";
  } else if (role.status === "open") {
    status = <Pill>Not searched yet</Pill>;
  } else if (role.status === "matched") {
    if (shortlisted > 0) {
      // The one state with people to look at, so it is the dark pill in the list.
      status = <Pill tone="ink">Shortlist ready</Pill>;
      detail = `${plural(shortlisted, "person", "people")} on the shortlist`;
    } else {
      status = <Pill>Searched</Pill>;
      detail = run && run.shortlisted > 0 ? "No one on the shortlist right now" : "No one cleared the bar this time";
    }
  } else {
    status = <Pill>Closed</Pill>;
  }

  return (
    // On a phone the title keeps the first line with the arrow, and where the search stands goes under it.
    <Link
      href={href ?? `/startup/${startupId}/roles/${role.id}`}
      className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-2 px-5 py-3 transition-colors duration-150 hover:bg-sunken/50 focus-visible:-outline-offset-2! sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:px-6"
    >
      <div className="min-w-0">
        <p className="line-clamp-2 font-semibold text-ink sm:line-clamp-1">{role.title}</p>
        <p className="truncate text-small text-ink-3">
          {[roleTypeWord(role.type), role.location].filter(Boolean).join(", ")}
          {role.createdAt ? `. Posted ${timeAgo(role.createdAt)}` : ""}
        </p>
      </div>
      <div className="col-span-2 row-start-2 flex min-w-0 items-center gap-3 sm:col-span-1 sm:col-start-2 sm:row-start-1 sm:flex-row-reverse">
        <span className="shrink-0">{status}</span>
        {detail ? <span className="min-w-0 truncate text-small text-ink-2">{detail}</span> : null}
      </div>
      <IconArrowRight className="col-start-2 row-start-1 size-4 shrink-0 text-ink-4 transition-[color,transform] duration-200 group-hover:translate-x-0.5 group-hover:text-ink motion-reduce:transform-none sm:col-start-3" />
    </Link>
  );
}
