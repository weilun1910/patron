import Link from "next/link";
import { notFound } from "next/navigation";
import { IconArrowUpRight, IconChevronRight, IconPlus, IconVerified } from "@/components/icons";
import type { Role } from "@/core/types";
import { Button, EmptyState, Heading, LinkButton, Pill, SampleTag, Title, plural, roleTypeWord, stageWord, timeAgo } from "@/components/ui";
import { Working } from "@/components/ui-client";
import { StartupLogo } from "@/components/faces";
import { VerifyCard } from "@/components/startup/home-verify";
import { CopyNote } from "@/components/startup/copy-note";
import { type MatchRunView, getShortlist, getStartup } from "@/server/startups";
import { startupPage, startupView } from "@/server/ownership";

interface RoleRow {
  role: Role;
  shortlisted: number;
  run: MatchRunView | null;
}

export default async function StartupHome({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await startupPage(id);
  const startup = await getStartup(id).catch(() => null);
  if (!startup) notFound();
  // Start over is for the visitor whose copy it is, not for the admin who opened it from the admin page.
  const mine = startup.sampleOf ? (await startupView(id)).copy : false;

  const rows: RoleRow[] = await Promise.all(
    startup.roles
      .slice()
      .reverse()
      .map(async (role) => {
        if (role.status !== "matched" && role.status !== "open") return { role, shortlisted: 0, run: null };
        try {
          const { run, candidates } = await getShortlist(role.id);
          return { role, run, shortlisted: candidates.filter((c) => c.verdict === "shortlisted").length };
        } catch {
          return { role, shortlisted: 0, run: null };
        }
      }),
  );

  const website = startup.website ? startup.website.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "") : null;

  return (
    <div>
      <div className="flex max-w-[800px] items-start gap-5">
        {/* On a phone the logo sits in the title row, smaller. */}
        <span className="mt-1 hidden sm:block">
          <StartupLogo name={startup.name} logo={startup.logo} size={64} />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="sm:hidden">
              <StartupLogo name={startup.name} logo={startup.logo} size={40} />
            </span>
            <Title>{startup.name}</Title>
            {startup.isSample || startup.sampleOf ? <SampleTag className="mt-1.5" /> : null}
          </div>
          <p className="mt-1.5 text-ink-2">{startup.oneLiner}</p>
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <Pill>{stageWord(startup.stage)}</Pill>
            {startup.headcount ? <Pill>{`${startup.headcount.toLocaleString("en-US")} ${startup.headcount === 1 ? "person" : "people"}`}</Pill> : null}
            {startup.industry ? <Pill>{startup.industry}</Pill> : null}
            {startup.verified ? (
              <Pill tone="moss">
                <IconVerified className="-ml-0.5 size-3.5" />
                Verified
              </Pill>
            ) : (
              <Pill>Not verified yet</Pill>
            )}
            {website ? (
              <a href={startup.website!} target="_blank" rel="noreferrer" className="ml-1 inline-flex items-center gap-0.5 text-small text-ink-3 underline decoration-line underline-offset-2 hover:text-ink">
                {website}
                <IconArrowUpRight className="size-3" />
              </a>
            ) : null}
          </div>
        </div>
      </div>

      {startup.sampleOf ? <CopyNote startupId={startup.id} name={startup.name} mine={mine} /> : null}
      {startup.verified ? null : <VerifyCard startupId={startup.id} name={startup.name} domain={startup.domain} />}

      <section className="mt-12">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div>
            <Heading>Roles</Heading>
            <p className="text-small text-ink-3">Each role gets a short list of up to three people, with reasons tied to their real work.</p>
          </div>
          {startup.verified ? (
            <LinkButton href={`/startup/${startup.id}/roles/new`} variant="primary">
              <IconPlus className="size-4" />
              Post a role
            </LinkButton>
          ) : (
            <div className="flex items-center gap-3">
              <span className="text-label text-ink-3">Verify first. Students only see requests from verified startups.</span>
              <Button variant="secondary" disabled>
                <IconPlus className="size-4" />
                Post a role
              </Button>
            </div>
          )}
        </div>

        {rows.length ? (
          <ul className="mt-4 space-y-2">
            {rows.map((r) => (
              <li key={r.role.id}>
                <RoleRowCard startupId={startup.id} row={r} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState className="mt-4" title="No roles yet">
            Paste a job link or the text of a posting. Patron turns it into a list of things the person should have done, then sends back a few people with reasons you can check against their work.
          </EmptyState>
        )}
      </section>

      <p className="mt-12 text-small text-ink-3">Posting roles is free. Patron charges $1,000 only when you hire someone you met here.</p>
    </div>
  );
}

function RoleRowCard({ startupId, row }: { startupId: string; row: RoleRow }) {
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
      status = (
        <Pill tone="moss" dot>
          Shortlist ready
        </Pill>
      );
      detail = `${plural(shortlisted, "person", "people")} on the shortlist`;
    } else {
      status = <Pill>Searched</Pill>;
      detail = run && run.shortlisted > 0 ? "No one on the shortlist right now" : "No one cleared the bar this time";
    }
  } else {
    status = <Pill>Closed</Pill>;
  }

  return (
    <Link
      href={`/startup/${startupId}/roles/${role.id}`}
      className="group flex items-center gap-4 rounded-card border border-hairline bg-surface px-4 py-3.5 transition-colors hover:border-line hover:bg-raised"
    >
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-ink">{role.title}</p>
        <p className="truncate text-small text-ink-3">
          {[roleTypeWord(role.type), role.location].filter(Boolean).join(", ")}
          {role.createdAt ? `. Posted ${timeAgo(role.createdAt)}` : ""}
        </p>
      </div>
      {detail ? <span className="hidden shrink-0 text-small text-ink-2 sm:inline">{detail}</span> : null}
      <span className="shrink-0">{status}</span>
      <IconChevronRight className="size-4 shrink-0 text-ink-4 transition-[color,transform] duration-150 group-hover:translate-x-0.5 group-hover:text-ink" />
    </Link>
  );
}
