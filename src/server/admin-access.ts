/**
 * Who may use the admin page (src/app/admin). On a laptop it is open. A hosted copy (Vercel sets VERCEL) has no
 * admin page: every admin page and action is not found.
 */
import "server-only";
import { notFound } from "next/navigation";

export type AdminMode = "open" | "off";

export function adminMode(env: Record<string, string | undefined> = process.env): AdminMode {
  return env.VERCEL ? "off" : "open";
}

/** For every admin page and layout: not found unless this visitor is the admin. */
export async function adminPage(): Promise<void> {
  if (adminMode() !== "open") notFound();
}

/** For every admin action, checked inside the action itself and never taken from the page. */
export async function requireAdmin(): Promise<void> {
  if (adminMode() !== "open") notFound();
}
