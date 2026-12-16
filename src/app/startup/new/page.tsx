import { Arrive } from "@/components/kit";
import { Board, Strip } from "@/components/kit/tool";
import { IconPeople } from "@/components/icons";
import { AddStartupForm } from "@/components/startup/picker-add-startup";
import { dashboardPath, pageRole } from "@/server/pilot-auth";
import { redirect } from "next/navigation";

export default async function NewStartup() {
  const session = await pageRole("startups");
  if (session.subjectId) redirect(dashboardPath(session));
  const domain = session.email.split("@")[1];
  return (
    <main>
      {/* A new startup has no dashboard to go back to yet, so the strip says which account this is and offers a way to switch. */}
      <Strip
        eyebrow={<SignedIn email={session.email} />}
        title="Tell students who you are"
        line="Students see this when you ask to meet them, before they decide whether to say yes."
        aside={
          // Everyone with a verified address at the domain opens the same workspace (src/server/pilot-auth.ts).
          <p className="flex max-w-[40ch] items-start gap-2.5 text-small text-ink-3">
            <IconPeople className="mt-[3px] size-3.5 shrink-0" />
            <span>
              Anyone who signs in with a work email at <span className="break-all text-ink-2">{domain}</span> will share this workspace with you.
            </span>
          </p>
        }
      />
      <Board>
        <Arrive i={2} className="max-w-[760px]">
          <AddStartupForm verifiedDomain={domain} />
        </Arrive>
      </Board>
    </main>
  );
}

/** Which verified email this startup will belong to, and a way to switch before making it. */
function SignedIn({ email }: { email: string }) {
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="min-w-0 break-all">
        Signed in as <span className="text-ink-2">{email}</span>
      </span>
      <form action="/api/auth/logout" method="post">
        <button type="submit" className="min-h-8 rounded-sm font-medium text-ember hover:underline">
          Sign out and use another email
        </button>
      </form>
    </span>
  );
}
