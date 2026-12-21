import type { PilotSession } from "@/server/pilot-auth";
import { dashboardPath } from "@/server/pilot-auth";
import { PilotHeaderNav } from "./pilot-header-nav";

/**
 * A new student or startup has no dashboard until they finish setup, and the link would only lead back to it.
 * The career office always has one.
 */
function hasDashboard(session: PilotSession): boolean {
  return session.role === "ocs" || Boolean(session.subjectId);
}

export function PilotHeader({ session }: { session: PilotSession | null }) {
  return <PilotHeaderNav signedIn={Boolean(session)} dashboardHref={session && hasDashboard(session) ? dashboardPath(session) : null} />;
}

/** On the setup pages, which verified email the new profile or workspace will belong to, and a way to switch before making it. */
export function SignedIn({ email }: { email: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="min-w-0 break-all">
        Signed in as <span className="text-ink-2">{email}</span>
      </span>
      <form action="/api/auth/logout" method="post">
        <button type="submit" className="min-h-8 rounded-sm font-medium text-ember hover:underline">
          Sign out and use another email
        </button>
      </form>
    </div>
  );
}
