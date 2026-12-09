import Link from "next/link";
import { IconArrowRight, IconPlus, IconVerified } from "@/components/icons";
import type { Startup } from "@/core/types";
import { EmptyState, Page, Pill, SampleTag, Title, stageWord } from "@/components/ui";
import { StartupLogo } from "@/components/faces";
import { startupLink } from "@/core/sample-copies";
import { listStartups } from "@/server/startups";
import { copyBySample, ownerCheckOn, visibleIds } from "@/server/ownership";

const people = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "person" : "people"}`;

// Reads live data on every request. Without this the production build freezes the page at build time.
export const dynamic = "force-dynamic";

export default async function ChooseStartup() {
  let startups: Startup[] = [];
  let copies = new Map<string, string>();
  let failed = false;
  try {
    // With the owner check on, only the samples and the startups this browser added (src/server/ownership.ts). A sample
    // opens this browser's own copy of it (src/core/sample-copies.ts).
    [startups, copies] = await Promise.all([listStartups().then(visibleIds), copyBySample()]);
  } catch {
    failed = true;
  }

  return (
    <Page>
      <Title>Choose a startup</Title>
      <p className="mt-1.5 max-w-[620px] text-ink-2">{ownerCheckOn() ? "There is no login yet, so you pick who you are. You'll see the sample startups here, plus any you added in this browser. Opening a sample gives you your own copy of it, so nobody else sees what you do there." : "There is no login in this build, so you pick who you are. Each startup here can post roles and get a short list of Yale students back."}</p>

      {failed ? (
        <EmptyState className="mt-8" title="Patron couldn't load the startups">
          Reload the page in a moment.
        </EmptyState>
      ) : (
        <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {startups.map((s) => (
            <li key={s.id}>
              <StartupCardLink {...startupLink(s, copies, ownerCheckOn())}>
                <div className="flex items-start justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <StartupLogo name={s.name} logo={s.logo} size={28} />
                    <span className="truncate text-heading font-semibold text-ink">{s.name}</span>
                    {s.isSample ? <SampleTag /> : null}
                  </span>
                  <IconArrowRight className="mt-1 size-4 shrink-0 text-ink-4 transition-[color,transform] duration-150 group-hover:translate-x-0.5 group-hover:text-ink" />
                </div>
                <p className="mt-1 line-clamp-2 text-small text-ink-2">{s.oneLiner}</p>
                {s.industry ? <p className="mt-1.5 truncate text-label text-ink-3">{s.industry}</p> : null}
                <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-4">
                  <Pill>{stageWord(s.stage)}</Pill>
                  {s.headcount ? <Pill>{people(s.headcount)}</Pill> : null}
                  {s.verified ? (
                    <Pill tone="moss">
                      <IconVerified className="-ml-0.5 size-3.5" />
                      Verified
                    </Pill>
                  ) : null}
                </div>
              </StartupCardLink>
            </li>
          ))}
          <li>
            <Link
              href="/startup/new"
              className="flex h-full min-h-[148px] flex-col items-center justify-center gap-2 rounded-card border border-dashed border-line p-4 text-center transition-colors hover:border-ink-3"
            >
              <span className="grid size-8 place-items-center rounded-full bg-sunken text-ink-2">
                <IconPlus className="size-4" />
              </span>
              <span className="text-small font-medium text-ink">Add your startup</span>
              <span className="text-label text-ink-3">Posting a role is free</span>
            </Link>
          </li>
        </ul>
      )}
    </Page>
  );
}

/** A plain link for the route that makes a copy of a sample (src/core/sample-copies.ts), so it is never prefetched. */
function StartupCardLink({ href, fullLoad, children }: { href: string; fullLoad: boolean; children: React.ReactNode }) {
  const className = "group flex h-full flex-col rounded-card border border-hairline bg-surface p-4 transition-colors hover:border-line hover:bg-raised";
  return fullLoad ? (
    <a href={href} className={className}>
      {children}
    </a>
  ) : (
    <Link href={href} className={className}>
      {children}
    </Link>
  );
}
