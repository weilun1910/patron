import { Arrive, BackLink } from "@/components/kit";
import { Board, PanelHead, Strip } from "@/components/kit/tool";
import { Card } from "@/components/ui";
import { ownerCheckOn } from "@/core/owner-keys";
import { OnboardingForm } from "@/components/student/onboarding-form";
import { dashboardPath, pageRole } from "@/server/pilot-auth";
import { redirect } from "next/navigation";

const STEPS = [
  { title: "Link your work", body: "Add repos, a portfolio, papers or a few lines about work you can't link, and choose what Patron may read." },
  { title: "Watch Patron read it", body: "It pulls out what you did and quotes the exact line behind each claim. Check the result and hide anything you'd rather not show." },
  { title: "Publish when you're happy", body: "Then startups with a role that fits your work can find you." },
];

export default async function NewStudent() {
  const session = await pageRole("students");
  if (session.subjectId) redirect(dashboardPath(session));
  return (
    <main>
      <Strip
        eyebrow={<BackLink href="/student">All students</BackLink>}
        title="Start with who you are"
        line="Fill in four things, then link your work. It takes a few minutes."
      />
      <Board>
        <div className="grid max-w-[560px] grid-cols-[minmax(0,1fr)] items-start gap-4 md:max-w-[920px] md:grid-cols-[minmax(0,5fr)_minmax(0,3fr)] md:gap-6">
          <Arrive>
            <OnboardingForm verifiedEmail={session.email} />
          </Arrive>
          <Arrive as="aside" i={1}>
            <Card className="p-5 sm:p-6">
              <PanelHead title="What happens next" />
              <ol className="mt-4 space-y-4">
                {STEPS.map((s, i) => (
                  <li key={s.title} className="flex gap-3">
                    <span className="grid size-5 shrink-0 place-items-center rounded-full border border-line text-[11px] font-semibold tabular-nums text-ink-2">{i + 1}</span>
                    <div className="min-w-0">
                      <p className="text-small font-medium text-ink">{s.title}</p>
                      <p className="mt-0.5 text-small text-ink-3">{s.body}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <p className="mt-5 border-t border-hairline pt-4 text-small text-ink-3">
                Nothing is visible to any startup until you publish. Even then, a startup never sees your name until you approve an intro.
                {ownerCheckOn() ? " Anyone with the team passcode can look at your profile in the list of students." : ""}
              </p>
            </Card>
          </Arrive>
        </div>
      </Board>
    </main>
  );
}
