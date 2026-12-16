"use client";

/**
 * The demo's career office tabs, Overview and Activity. The counts are made-up history with this visit added on top
 * (./ocs-counts.ts), so they move when the visitor searches a role, requests an intro or the student says yes, and go
 * back on Reset demo.
 * The workspace passes in what happened in the demo. Nothing here reads a database or the browser's storage.
 *
 * Counts only. Nothing here takes a student's name, and the activity lines arrive already anonymous.
 */
import { InfoTip } from "../kit/info-tip";
import { About, Panel, Tile } from "../kit/tool";
import { Funnel, Split } from "../ocs/parts";
import { OCS_HISTORY, ocsCounts, visitLine } from "./ocs-counts";

/** `roles` and `shortlisted` are the demo's searched roles and their shortlist places now. Left out, the demo's start is used. */
export function DemoOcs({ tab, published, requested, approved, roles, shortlisted, activity }: { tab: string; published: boolean; requested: number; approved: number; roles?: number; shortlisted?: number; activity: string[] }) {
  if (tab === "activity") return <Activity lines={activity} />;
  const counts = ocsCounts({ published, requested, approved, roles, shortlisted });
  return (
    <div>
      {/* The Overview tab names the page, so its heading is for screen readers. The line under it is what changed. */}
      <About title="Overview">{visitLine(counts)}</About>
      <div className="grid gap-4 md:grid-cols-3">
        <Tile i={1} title="Students" stats={[{ value: counts.published, label: "Published" }]} />
        <Tile
          i={2}
          title="Startups"
          stats={[
            { value: counts.startups, label: "Active" },
            { value: counts.roles, label: "Roles searched" },
          ]}
        />
        <Tile
          i={3}
          title="Intros"
          stats={[
            { value: counts.requested, label: "Requested", accent: true },
            { value: counts.approved, label: "Approved" },
          ]}
        />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Panel
          i={4}
          title="From shortlist to hire"
          aside={
            <InfoTip label="How to read the funnel">
              Each row is one step, from a shortlist to a hire. Shortlisted counts each person once for each role, and it includes the roles searched in this demo. A student you requested an intro for stays counted on that role, even after leaving its list. Your visit can also add an intro request and the student&apos;s yes. The steps after that are sample history and don&apos;t change.
            </InfoTip>
          }
        >
          <Funnel steps={counts.funnel} />
        </Panel>
        <Panel
          i={5}
          title="Worth continuing"
          aside={
            <InfoTip label="About worth continuing">
              After a first conversation, the student and the startup each say whether it was worth continuing. These are sample answers, and nothing in the demo adds to them.
            </InfoTip>
          }
        >
          <Side label="Students" {...OCS_HISTORY.worth.students} />
          <Side label="Startups" {...OCS_HISTORY.worth.startups} spaced />
        </Panel>
      </div>
    </div>
  );
}

/** One side's answers: the counts in words, and the bar they split. */
function Side({ label, yes, no, spaced }: { label: string; yes: number; no: number; spaced?: boolean }) {
  return (
    <div className={spaced ? "mt-4" : undefined}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <p className="text-small font-medium text-ink">{label}</p>
        {/* The bar says the same to a screen reader. */}
        <p aria-hidden className="text-label tabular-nums text-ink-3">
          {yes} said yes, {no} said no
        </p>
      </div>
      <Split yes={yes} no={no} className="mt-1.5" />
    </div>
  );
}

/** What happened in this demo, newest first, as the workspace wrote it. */
function Activity({ lines }: { lines: string[] }) {
  const shown = (lines ?? []).filter((line) => typeof line === "string" && line.trim());
  return (
    <Panel as="h1" flush title="Recent activity" hint="What happened in this demo, newest first.">
      {shown.length ? (
        <ul className="divide-y divide-hairline border-t border-hairline">
          {shown.map((line, idx) => (
            // Newest first, so counting from the oldest keeps each line's key as new ones arrive on top.
            <li key={shown.length - idx} className="px-5 py-2.5 text-small text-ink sm:px-6">
              {line}
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-5 pb-5 text-small text-ink-2 sm:px-6 sm:pb-6">Nothing yet. When the startup requests an intro, it shows up here.</p>
      )}
    </Panel>
  );
}
