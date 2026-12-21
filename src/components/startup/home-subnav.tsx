"use client";

/**
 * The startup's tabs. "Roles" stays underlined on every page under /roles, which the kit's exact flag alone
 * cannot express, so the flag flips with the path.
 */
import { usePathname } from "next/navigation";
import { SubNav } from "../ui-client";

export function StartupSubNav({ startupId, waiting }: { startupId: string; waiting: number }) {
  const pathname = usePathname();
  const base = `/startup/${startupId}`;
  const inRoles = pathname.startsWith(`${base}/roles`);
  return (
    <SubNav
      items={[
        { href: base, label: "Roles", exact: !inRoles },
        { href: `${base}/intros`, label: "Intros", count: waiting },
        { href: `${base}/learned`, label: "What Patron learned", short: "Learned" },
      ]}
    />
  );
}
