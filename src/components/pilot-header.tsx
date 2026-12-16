import Link from "next/link";
import { LogoMark } from "@/components/logo-mark";
import type { PilotSession } from "@/server/pilot-auth";
import { dashboardPath } from "@/server/pilot-auth";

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
      <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-4 px-6">
        <div className="flex items-center gap-4">
          <Link href="/" className="flex items-center gap-2 text-heading font-semibold text-ink" aria-label="Patron home">
            <LogoMark className="size-6" /> Patron
          </Link>
          <span className="border-l border-line pl-4 font-serif text-heading text-ink">Yale pilot</span>
        </div>
        {session ? (
          <div className="flex items-center gap-4 text-small">
            {hasDashboard(session) ? <Link href={dashboardPath(session)} className="font-medium text-ember hover:underline">Dashboard</Link> : null}
            <form action="/api/auth/logout" method="post"><button className="text-ink-2 hover:text-ink" type="submit">Sign out</button></form>
          </div>
        ) : null}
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
