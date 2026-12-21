"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogoMark } from "./logo-mark";
import { cx } from "./ui";

export function PilotHeaderNav({ signedIn, dashboardHref }: { signedIn: boolean; dashboardHref: string | null }) {
  const pathname = usePathname();
  const sample = pathname.match(/^\/sample\/(students|startups|ocs)(?:\/|$)/)?.[1];
  const compact = sample || (signedIn && /^\/(student|startup|ocs)(?:\/|$)/.test(pathname));
  const link = cx("font-medium text-ember hover:underline", compact && "max-sm:inline-flex max-sm:min-h-10 max-sm:items-center");
  return (
    <header className="border-b border-hairline bg-paper">
      <div className={cx("mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-y-2 sm:px-6", compact ? "min-h-[52px] gap-x-2 px-4 py-1 sm:min-h-16 sm:gap-x-4 sm:py-3" : "min-h-16 gap-x-4 px-5 py-3")}>
        <div className={cx("flex shrink-0 items-center gap-4", compact && "max-sm:gap-2")}>
          <Link href="/" className={cx("flex items-center gap-2 text-heading font-semibold text-ink", compact && "max-sm:-mx-2 max-sm:size-10 max-sm:justify-center")} aria-label="Patron home">
            <LogoMark className="size-6" /> <span className={compact ? "max-sm:hidden" : undefined}>Patron</span>
          </Link>
          <span className={cx("border-l border-line pl-4 font-serif text-heading text-ink", compact && "max-sm:border-0 max-sm:pl-0", sample && signedIn && "max-sm:hidden")}>Yale Pilot</span>
        </div>
        {(sample || signedIn) && (
          <nav aria-label="Workspace navigation" className="flex flex-wrap items-center gap-x-3 gap-y-2 text-small sm:gap-x-4">
            {sample && <Link href={`/sample/${sample}`} className={link}>
              {signedIn ? <><span className="sm:hidden">Sample</span><span className="hidden sm:inline">Sample dashboard</span></> : "Sample dashboard"}
            </Link>}
            {dashboardHref && <Link href={dashboardHref} className={link}>{sample ? "Your dashboard" : "Dashboard"}</Link>}
            {signedIn && (
              <form action="/api/auth/logout" method="post"><button className={cx("text-ink-2 hover:text-ink", compact && "max-sm:min-h-10")} type="submit">Sign out</button></form>
            )}
          </nav>
        )}
      </div>
    </header>
  );
}
