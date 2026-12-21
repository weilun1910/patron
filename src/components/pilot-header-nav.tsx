"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function PilotHeaderNav({ signedIn, dashboardHref }: { signedIn: boolean; dashboardHref: string | null }) {
  const pathname = usePathname();
  const sample = pathname.match(/^\/sample\/(students|startups|ocs)(?:\/|$)/)?.[1];
  if (!sample && !signedIn) return null;
  return (
    <nav aria-label="Workspace navigation" className="flex items-center gap-3 text-small sm:gap-4">
      {sample && <Link href={`/sample/${sample}`} className="font-medium text-ember hover:underline">Sample dashboard</Link>}
      {dashboardHref && (
        <Link href={dashboardHref} className="font-medium text-ember hover:underline">{sample ? "Your dashboard" : "Dashboard"}</Link>
      )}
      {signedIn && (
        <form action="/api/auth/logout" method="post"><button className="text-ink-2 hover:text-ink" type="submit">Sign out</button></form>
      )}
    </nav>
  );
}
