"use client";

/**
 * The career office's tabs in the sample. Every count is worked out from the sample itself (./workflow.ts), so it
 * starts at zero intros and moves when the startup asks or the student answers. Counts only, and the activity lines
 * name the startup and the role, never a student.
 */
import type { SampleState } from "@/core/patron-sample";
import { InfoTip } from "../kit/info-tip";
import { About, Panel, Tile } from "../kit/tool";
import { Answer, Funnel, Split, StartupTable } from "../ocs/parts";
import { STARTUP } from "../home/sample";
import { ocsFigures } from "./workflow";

const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];

export function SampleOcs({ state, tab }: { state: SampleState; tab: string }) {
  const f = ocsFigures(state);
  if (tab === "activity") {
    return (
      <div className="space-y-4">
        <Panel title="By startup" flush>
          <StartupTable rows={[{ startupId: "sample", name: STARTUP.name, roles: f.roles, intros: f.requested, interviews: 0, hires: 0, sample: true }]} />
        </Panel>
        <Panel title="Recent activity" hint="What happened in this sample, newest first." flush>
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
    <div>
      <About title="Overview">
        These counts come from this sample alone, with one startup and {WORDS[f.students] ?? f.students} sample students. They move when the startup asks for an intro and when the student answers.
      </About>
      <div className="grid gap-4 md:grid-cols-3">
        <Tile i={1} title="Students" stats={[{ label: "Signed up", value: f.students }, { label: "Published", value: f.published }]} />
        <Tile i={2} title="Startups" stats={[{ label: "Active", value: 1 }, { label: "Roles searched", value: f.roles }]} />
        <Tile i={3} title="Intros" stats={[{ label: "Requested", value: f.requested, accent: true }, { label: "Approved", value: f.approved }]} />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Panel
          i={4}
          title="From shortlist to hire"
          aside={
            <InfoTip label="How to read the funnel">
              Each row counts places at one step, from a shortlist to a hire. A student on two roles&apos; shortlists counts twice. A confirmed time counts as scheduled. The sample has no record of who attended or got hired.
            </InfoTip>
          }
        >
          <Funnel steps={[
            { label: "Shortlisted", value: f.shortlisted },
            { label: "Intros requested", value: f.requested },
            { label: "Approved by the student", value: f.approved, tone: "yes" },
            { label: "Interviews scheduled", value: f.scheduled },
            { label: "Hires", value: 0, tone: "hire" },
          ]} />
        </Panel>
        <Panel i={5} title="Worth continuing" hint="Nobody has answered yet. Students and startups answer this after a first conversation.">
          <dl className="flex gap-8">
            <Answer tone="yes" value={0} label="Yes" />
            <Answer tone="no" value={0} label="No" />
          </dl>
          <Split yes={0} no={0} className="mt-3" />
        </Panel>
      </div>
    </div>
  );
}
