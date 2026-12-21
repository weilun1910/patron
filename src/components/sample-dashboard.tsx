"use client";

/**
 * The fictional /sample dashboards that the three sample emails open. Each role's tabs live in ./sample/, and they
 * share one state kept in this browser (./sample/store.ts), separate from the /demo pages. Reset puts every view
 * back to how the sample starts.
 */
import Link from "next/link";
import { useState } from "react";
import type { PilotRole } from "@/core/pilot-auth";
import { SAMPLE_EMAILS, SAMPLE_TABS } from "@/core/patron-sample";
import { Board, Strip } from "@/components/kit/tool";
import { Button, SampleTag } from "@/components/ui";
import { STARTUP } from "@/components/home/sample";
import { FounderIntros, FounderLearned, FounderRoles } from "@/components/sample/founder";
import { SampleOcs } from "@/components/sample/ocs";
import { resetSample, useSampleResets, useSampleState } from "@/components/sample/store";
import { StudentIntros, StudentPreferences, StudentPreview, StudentWork } from "@/components/sample/student";
import { JANE, candidateAlias, candidateLink, introRoles, roleOf, sampleTarget } from "@/components/sample/workflow";

const roleNames: Record<PilotRole, string> = { students: "Students", startups: "Startups", ocs: "OCS" };
const tabNames: Record<string, string> = {
  work: "Your work", preview: "What startups see", intros: "Intros", preferences: "Preferences",
  roles: "Roles", learned: "What Patron learned", overview: "Overview", activity: "Activity",
};

type DashboardProps = { role: PilotRole; tab: string; candidateId?: string };

export function SampleDashboard(props: DashboardProps) {
  const resets = useSampleResets();
  return <Dashboard key={`${resets}/${props.role}/${props.tab}/${props.candidateId}`} {...props} />;
}

function Dashboard({ role, tab, candidateId }: DashboardProps) {
  const state = useSampleState();
  const target = sampleTarget(candidateId);
  const [openId, setOpenId] = useState(target.roleId);
  const selectedRole = roleOf(state, openId) ?? state.roles[0];
  const student = tab === "intros" && role === "students" ? target.candidateId ?? "c1" : "c1";
  const other = student !== "c1";
  const waiting = introRoles(state, student).filter((i) => i.status === "requested").length;
  const compact: Record<string, string> = { work: "Work", preview: "Preview", learned: "Learned" };
  const nav = (
    <nav aria-label="Sample dashboard tabs" className="flex flex-wrap items-center gap-x-3 sm:gap-1">
      {other && <Link href="/sample/students" className="shrink-0 px-3 py-3 text-small font-medium text-ember underline">Back to student dashboard</Link>}
      {SAMPLE_TABS[role].filter((item) => !other || item === "intros").map((item) => (
        <Link
          key={item}
          href={`/sample/${role}?tab=${item}${role === "startups" ? candidateLink(selectedRole.id) : other ? candidateLink(target.roleId, student) : ""}`}
          aria-current={item === tab ? "page" : undefined}
          className={`flex shrink-0 items-center justify-center min-h-11 gap-1 border-b-2 px-1 py-2 text-small font-medium sm:gap-1.5 sm:px-3 sm:py-3 ${item === tab ? "border-copper text-copper" : "border-transparent text-ink-3 hover:text-ink"}`}
        >
          {compact[item] && compact[item] !== tabNames[item] ? <>
            <span className="sm:hidden">{compact[item]}</span>
            <span className="hidden sm:inline">{tabNames[item]}</span>
          </> : tabNames[item]}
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
        compact
        title={other ? candidateAlias(student) : role === "students" ? JANE.name : role === "startups" ? STARTUP.name : "Yale OCS"}
        line={<>
          <span className="sm:hidden">{other ? "Fictional candidate" : SAMPLE_EMAILS[role]} | Saved in this browser</span>
          <span className="hidden sm:inline">{other ? "Fictional candidate. Changes stay in this browser." : `Fictional sample - ${SAMPLE_EMAILS[role]}. Changes stay in this browser.`}</span>
        </>}
        aside={<SampleTag />}
        nav={nav}
      />
      <Board>
        {role === "students" && tab === "work" ? <StudentWork state={state} /> : null}
        {role === "students" && tab === "preview" ? <StudentPreview state={state} /> : null}
        {role === "students" && tab === "intros" ? <StudentIntros state={state} candidateId={student} roleId={target.candidateId && target.roleId} /> : null}
        {role === "students" && tab === "preferences" ? <StudentPreferences state={state} /> : null}
        {role === "startups" && tab === "roles" ? <FounderRoles state={state} role={selectedRole} setOpenId={setOpenId} candidateId={target.roleId === selectedRole.id ? target.candidateId : undefined} /> : null}
        {role === "startups" && tab === "intros" ? <FounderIntros state={state} candidateId={target.candidateId} roleId={target.roleId} /> : null}
        {role === "startups" && tab === "learned" ? <FounderLearned state={state} role={selectedRole} setOpenId={setOpenId} /> : null}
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
