"use client";

import { usePathname } from "next/navigation";
import { Well } from "./kit";
import { PlainPage } from "./kit/plain";

/**
 * What shows when Patron can't reach its database. The home page needs no database (its samples and recordings are
 * files), so it still renders. Every other page gets the notice instead of its content.
 */
export function DbGate({ error, local, children }: { error: string; local: boolean; children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/") return <>{children}</>;
  if (!local) return <PlainPage title="Patron can't reach its database" lead="This page needs it. Try again in a minute. The home page still works." />;
  return (
    <PlainPage
      title="Patron can't reach its database"
      lead={
        <>
          Start it with <code className="rounded bg-sunken px-1.5 py-0.5 font-mono text-small text-ink">npm run db</code> in another terminal, then reload this page.
        </>
      }
    >
      <Well className="px-4 py-3">
        <p className="break-words font-mono text-label text-ink-3">{error}</p>
      </Well>
    </PlainPage>
  );
}
