import { Arrive, BackLink } from "@/components/kit";
import { Board, Strip } from "@/components/kit/tool";
import { AddStartupForm } from "@/components/startup/picker-add-startup";
import { dashboardPath, pageRole } from "@/server/pilot-auth";
import { redirect } from "next/navigation";

export default async function NewStartup() {
  const session = await pageRole("startups");
  if (session.subjectId) redirect(dashboardPath(session));
  return (
    <main>
      <Strip
        eyebrow={<BackLink href="/startup">All startups</BackLink>}
        title="Tell students who you are"
        line="Students see this when you ask to meet them, before they decide whether to say yes."
      />
      <Board>
        <Arrive i={2} className="mx-auto max-w-[760px]">
          <AddStartupForm verifiedDomain={session.email.split("@")[1]} />
        </Arrive>
      </Board>
    </main>
  );
}
