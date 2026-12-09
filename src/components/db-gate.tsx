"use client";

import { usePathname } from "next/navigation";

/**
 * What shows when Patron can't reach its database. The home page needs no database (its samples and recordings are
 * files), so it still renders. Every other page gets the notice instead of its content.
 */
export function DbGate({ error, local, children }: { error: string; local: boolean; children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/") return <>{children}</>;
  return (
    <div className="mx-auto mt-10 max-w-[720px] rounded-card border border-hairline bg-surface p-6">
      <p className="text-heading font-medium">Patron can&apos;t reach its database.</p>
      {local ? (
        <>
          <p className="mt-1 text-ink-2">
            Start it with <code className="rounded bg-sunken px-1.5 py-0.5 font-mono text-label">npm run db</code> in another terminal, then reload this page.
          </p>
          <p className="mt-3 font-mono text-label text-ink-3">{error}</p>
        </>
      ) : (
        <p className="mt-1 text-ink-2">This page needs it. Try again in a minute. The home page still works.</p>
      )}
    </div>
  );
}
