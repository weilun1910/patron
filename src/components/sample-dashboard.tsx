"use client";

/**
 * The fictional /sample dashboards that the three sample emails open. Each role's tabs live in ./sample/, and they
 * share one state kept in this browser (./sample/store.ts), separate from the /demo pages. Reset puts every view
 * back to how the sample starts.
 */
import Link from "next/link";
import type { PilotRole } from "@/core/pilot-auth";
import { SAMPLE_EMAILS, SAMPLE_TABS } from "@/core/patron-sample";
import { Board, Strip } from "@/components/kit/tool";
import { Button, SampleTag } from "@/components/ui";
import { STARTUP } from "@/components/home/sample";
import { FounderIntros, FounderLearned, FounderRoles } from "@/components/sample/founder";
import { SampleOcs } from "@/components/sample/ocs";
import { resetSample, useSampleState } from "@/components/sample/store";
import { StudentIntros, StudentPreferences, StudentPreview, StudentWork } from "@/components/sample/student";
import { JANE, introRoles } from "@/components/sample/workflow";

const roleNames: Record<PilotRole, string> = { students: "Students", startups: "Startups", ocs: "OCS" };
const tabNames: Record<string, string> = {
  work: "Your work", preview: "What startups see", intros: "Intros", preferences: "Preferences",
  roles: "Roles", learned: "What Patron learned", overview: "Overview", activity: "Activity",
};

export function SampleDashboard({ role, tab }: { role: PilotRole; tab: string; candidateId?: string }) {
  const state = useSampleState();
  const waiting = introRoles(state).filter((i) => i.status === "requested").length;
  const nav = (
    <nav aria-label="Sample dashboard tabs" className="no-scrollbar flex gap-1 overflow-x-auto">
      {SAMPLE_TABS[role].map((item) => (
        <Link
          key={item}
          href={`/sample/${role}?tab=${item}`}
          aria-current={item === tab ? "page" : undefined}
          className={`flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-3 text-small font-medium ${item === tab ? "border-copper text-copper" : "border-transparent text-ink-3 hover:text-ink"}`}
        >
          {tabNames[item]}
          {role === "students" && item === "intros" && waiting ? (
            <span className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-ember px-1 text-[11px] font-semibold text-on-ink">
              {waiting}
              <span className="sr-only"> waiting for you</span>
            </span>
          ) : null}
        </Link>
      ))}
    </nav>
  );
  return (
    <main>
      <Strip
        title={role === "students" ? JANE.name : role === "startups" ? STARTUP.name : "Yale OCS"}
        line={`Fictional sample, signed in as ${SAMPLE_EMAILS[role]}. Changes stay in this browser until you reset the sample.`}
        aside={<SampleTag />}
        nav={nav}
      />
      <Board>
        {role === "students" && tab === "work" ? <StudentWork state={state} /> : null}
        {role === "students" && tab === "preview" ? <StudentPreview state={state} /> : null}
        {role === "students" && tab === "intros" ? <StudentIntros state={state} /> : null}
        {role === "students" && tab === "preferences" ? <StudentPreferences state={state} /> : null}
        {role === "startups" && tab === "roles" ? <FounderRoles state={state} /> : null}
        {role === "startups" && tab === "intros" ? <FounderIntros state={state} /> : null}
        {role === "startups" && tab === "learned" ? <FounderLearned state={state} /> : null}
        {role === "ocs" ? <SampleOcs state={state} tab={tab} /> : null}
        <footer className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-hairline pt-5 text-small">
          <span className="text-ink-3">Sample views</span>
          {(Object.keys(roleNames) as PilotRole[]).map((r) => (
            <Link key={r} href={`/sample/${r}`} aria-current={r === role ? "page" : undefined} className="font-medium text-ember underline underline-offset-2 hover:text-ember-ink">
              {roleNames[r]}
            </Link>
          ))}
          <Button variant="quiet" onClick={resetSample}>Reset sample</Button>
          <Link href="/" className="text-ember underline underline-offset-2 hover:text-ember-ink">Back to sign-in</Link>
        </footer>
      </Board>
    </main>
  );
}
