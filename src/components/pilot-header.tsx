import Link from "next/link";
import { LogoMark } from "@/components/logo-mark";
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
  return (
    <header className="border-b border-hairline bg-paper">
      <div className="mx-auto flex min-h-16 max-w-[1200px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-3 sm:px-6">
        <div className="flex shrink-0 items-center gap-4">
          <Link href="/" className="flex items-center gap-2 text-heading font-semibold text-ink" aria-label="Patron home">
            <LogoMark className="size-6" /> Patron
          </Link>
          <span className="border-l border-line pl-4 font-serif text-heading text-ink">Yale Pilot</span>
        </div>
        <PilotHeaderNav signedIn={Boolean(session)} dashboardHref={session && hasDashboard(session) ? dashboardPath(session) : null} />
      </div>
    </header>
  );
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
