import Link from "next/link";
import { IconArrowRight, IconPlus, IconVerified } from "@/components/icons";
import type { Startup } from "@/core/types";
import { EmptyState, SampleTag, stageWord } from "@/components/ui";
import { StartupLogo } from "@/components/faces";
import { Arrive, CardFoot, Count, Opening, RaisedLink, Section } from "@/components/kit";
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

  const owned = ownerCheckOn();
  // Said once for the whole list when it is true of every startup on it. Otherwise only the one that hasn't says so.
  const allVerified = startups.length > 1 && startups.every((s) => s.verified);

  return (
    <main>
      <Opening
        tall
        title="Choose a startup"
        lead={owned ? "There is no login yet, so you pick who you are. You'll see the sample startups here, plus any you added in this browser. Opening a sample gives you your own copy of it, so nobody else sees what you do there." : "There is no login in this build, so you pick who you are. Each startup here can post roles and get a short list of Yale students back."}
        aside={
          startups.length ? (
            <Count
              value={startups.length}
              label={startups.length === 1 ? "Startup" : "Startups"}
              hint={
                allVerified ? (
                  <span className="mt-1 flex items-center gap-1.5">
                    <IconVerified className="size-3.5 shrink-0 text-moss" />
                    All have verified a work email
                  </span>
                ) : undefined
              }
              i={2}
            />
          ) : undefined
        }
      />

      <Section>
        {failed ? (
          <EmptyState title="Patron couldn't load the startups">Reload the page in a moment.</EmptyState>
        ) : (
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {startups.map((s, i) => (
              <Arrive as="li" key={s.id} i={Math.min(i, 8) * 0.5}>
                <RaisedLink {...startupLink(s, copies, owned)} className="h-full">
                  <div className="flex h-full flex-col">
                    <div className="flex items-center gap-3.5 px-5 pt-5">
                      <StartupLogo name={s.name} logo={s.logo} size={40} />
                      <div className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-heading font-semibold text-ink">{s.name}</span>
                          {s.isSample ? <SampleTag /> : null}
                        </span>
                        {s.industry ? <p className="truncate text-small text-ink-3">{s.industry}</p> : null}
                      </div>
                      <IconArrowRight className="size-4 shrink-0 text-ink-4 transition-[color,transform] duration-200 group-hover:translate-x-0.5 group-hover:text-ink" />
                    </div>
                    <div className="px-5 pb-5 pt-4">
                      <p className="line-clamp-2 text-body text-ink-2">{s.oneLiner}</p>
                    </div>
                    <CardFoot className="mt-auto flex items-center gap-x-4 px-5 py-3 text-small text-ink-2">
                      <span className="font-medium text-ink">{stageWord(s.stage)}</span>
                      {s.headcount ? <span className="tabular-nums">{people(s.headcount)}</span> : null}
                      {s.verified ? null : <span className="ml-auto text-ink-3">Not verified yet</span>}
                    </CardFoot>
                  </div>
                </RaisedLink>
              </Arrive>
            ))}
            <Arrive as="li" i={Math.min(startups.length, 9) * 0.5}>
              <Link
                href="/startup/new"
                className="group flex h-full min-h-[176px] flex-col items-center justify-center gap-2.5 rounded-card border border-dashed border-line p-5 text-center transition-colors duration-200 hover:border-ink-3"
              >
                <span className="grid size-10 place-items-center rounded-full bg-sunken text-ink-2 transition-colors duration-200 group-hover:bg-ink group-hover:text-on-ink">
                  <IconPlus className="size-4" />
                </span>
                <span className="font-medium text-ink">Add your startup</span>
                <span className="text-small text-ink-3">Posting a role is free</span>
              </Link>
            </Arrive>
          </ul>
        )}
      </Section>
    </main>
  );
}
