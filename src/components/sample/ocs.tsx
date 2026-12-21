"use client";

/** Every count here comes from the fictional sample in this browser. There is no prior intro history. */
import type { SampleState } from "@/core/patron-sample";
import { Panel } from "../kit/tool";
import { ApprovalLine, Funnel, FunnelTitle, Participation, StartupTable, StatusLine } from "../ocs/parts";
import { STARTUP } from "../home/sample";
import { ocsFigures, type OcsFigures } from "./workflow";

function NextStep({ counts }: { counts: OcsFigures }) {
  if (counts.scheduled) return <StatusLine>The sample records confirmed times. It doesn&apos;t track attendance or hires.</StatusLine>;
  if (counts.approved) return <StatusLine>An interview counts as scheduled once the student accepts a time.</StatusLine>;
  if (counts.requested) return <StatusLine>Only students can approve an intro.</StatusLine>;
  return (
    <StatusLine href="/sample/startups?tab=roles">
      {counts.shortlisted ? "Try requesting an intro" : "Try another search as the startup"}
    </StatusLine>
  );
}

export function SampleOcs({ state, tab }: { state: SampleState; tab: string }) {
  const f = ocsFigures(state);
  if (tab === "activity") {
    return (
      <div className="space-y-4">
        <Panel title="By startup" hint="Only confirmed times count as scheduled interviews." flush>
          <StartupTable scheduled rows={[{ startupId: "sample", name: STARTUP.name, roles: f.roles, intros: f.requested, interviews: f.scheduled, hires: 0, sample: true }]} />
        </Panel>
        <Panel title="Recent activity" hint="Requests and replies in this sample, newest first." flush>
          {f.activity.length ? (
            <ul className="divide-y divide-hairline border-t border-hairline">
              {f.activity.map((line, i) => (
                <li key={f.activity.length - i} className="px-5 py-2.5 text-small text-ink sm:px-6">{line}</li>
              ))}
            </ul>
          ) : (
            <p className="px-5 pb-5 text-small text-ink-2 sm:px-6 sm:pb-6">Nothing yet. When the startup asks for an intro, it shows up here.</p>
          )}
        </Panel>
      </div>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
      <Panel
        title={
          <FunnelTitle>
            Each student counts once per role, even if they left a shortlist after an intro request.
            The sample counts confirmed interview times. It doesn&apos;t track attendance or hires.
          </FunnelTitle>
        }
        hint={<ApprovalLine approved={f.approved} requested={f.requested} />}
      >
        <NextStep counts={f} />
        <Funnel steps={[
          { label: "Shortlisted", value: f.shortlisted },
          { label: "Intros requested", value: f.requested },
          { label: "Approved by the student", value: f.approved, tone: "yes" },
          { label: "Interviews scheduled", value: f.scheduled },
          { label: "Hires recorded", value: 0, tone: "hire" },
        ]} />
      </Panel>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
        <Panel i={1} title="Participation">
          <Participation rows={[
            { label: "Students signed up", value: f.students },
            { label: "Published profiles", value: f.published },
            { label: "Active startups", value: 1 },
            { label: "Roles searched", value: f.roles },
          ]} />
        </Panel>
        <Panel i={2} title="Worth continuing?">
          <p className="text-small text-ink-2">No answers yet. Students and startups answer after their first conversation.</p>
        </Panel>
      </div>
    </div>
  );
}
