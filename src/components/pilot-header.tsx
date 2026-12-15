import Link from "next/link";
import { LogoMark } from "@/components/logo-mark";
import type { PilotSession } from "@/server/pilot-auth";
import { dashboardPath } from "@/server/pilot-auth";

export function PilotHeader({ session }: { session: PilotSession | null }) {
  return (
    <header className="border-b border-hairline bg-paper">
      <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-4 px-6">
        <Link href="/" className="flex items-center gap-2 text-heading font-semibold text-ink" aria-label="Patron home">
          <LogoMark className="size-6" /> Patron
        </Link>
        {session ? (
          <div className="flex items-center gap-4 text-small">
            <Link href="/demo" className="text-ink-2 hover:text-ink">Demo</Link>
            <Link href={dashboardPath(session)} className="font-medium text-ink hover:underline">Dashboard</Link>
            <form action="/api/auth/logout" method="post"><button className="text-ink-2 hover:text-ink" type="submit">Sign out</button></form>
          </div>
        ) : <Link href="/demo" className="rounded-full border border-line px-4 py-1.5 text-small font-medium text-ink-2 hover:text-ink">Demo</Link>}
      </div>
    </header>
  );
}
