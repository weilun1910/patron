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
import { Panel } from "../kit/tool";
import { ApprovalLine, Funnel, FunnelTitle, Participation, Split, StatusLine } from "../ocs/parts";
import { demoHref } from "./links";
import { OCS_HISTORY, ocsCounts, visitLine } from "./ocs-counts";

/** `roles` and `shortlisted` are the demo's searched roles and their shortlist places now. Left out, the demo's start is used. */
export function DemoOcs({ tab, published, requested, approved, roles, shortlisted, activity }: { tab: string; published: boolean; requested: number; approved: number; roles?: number; shortlisted?: number; activity: string[] }) {
  if (tab === "activity") return <Activity lines={activity} />;
  const counts = ocsCounts({ published, requested, approved, roles, shortlisted });
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
      <Panel
        as="h1"
        title={
          <FunnelTitle>
            Each student counts once per role. They still count if they left a shortlist after an intro request.
            The demo adds its shortlists, requests and approvals to fictional history. Booking a time doesn&apos;t count as attending an interview.
          </FunnelTitle>
        }
        hint={<ApprovalLine approved={counts.approved} requested={counts.requested} sample />}
      >
        <StatusLine href={counts.visit.requested ? undefined : demoHref("startup", "role", "maya")}>
          {visitLine(counts)}
        </StatusLine>
        <Funnel steps={counts.funnel} historyFrom={3} />
      </Panel>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
        <Panel i={1} title="Participation">
          <Participation rows={[
            { label: "Published profiles", value: counts.published },
            { label: "Active startups", value: counts.startups },
            { label: "Roles searched", value: counts.roles },
          ]} />
          {!counts.visit.published && <p className="mt-2 text-small text-ink-3">The demo student isn&apos;t published right now.</p>}
        </Panel>
        <Panel
          i={2}
          title={
            <span className="flex items-center gap-2">
              Worth continuing?
              <InfoTip label="About worth continuing">
                After the first conversation, the student and startup each say whether they want to keep talking. These answers come from the fictional history.
              </InfoTip>
            </span>
          }
          hint="Sample answers after the first conversation."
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
            <li key={shown.length - idx} className="px-5 py-2.5 text-small text-ink [overflow-wrap:anywhere] sm:px-6">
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
