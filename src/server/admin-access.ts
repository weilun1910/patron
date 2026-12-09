/**
 * Who may use the admin page (src/app/admin). The modes are in src/core/admin-key.ts. On a laptop it is open. Online
 * it asks for PATRON_ADMIN_KEY once and keeps a hash of it in a cookie. Online with no key, every admin page and
 * action is not found, the passcode page included.
 */
import "server-only";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { ADMIN_COOKIE, adminKey, adminMode, adminTokenMatches } from "@/core/admin-key";

export { adminMode };

/** True on a laptop, or online when this browser has typed the key. Reads no cookie on a laptop. */
export async function isAdmin(): Promise<boolean> {
  const mode = adminMode();
  if (mode === "open") return true;
  const key = adminKey();
  if (mode === "off" || !key) return false;
  return adminTokenMatches((await cookies()).get(ADMIN_COOKIE)?.value, key);
}

/** For every admin page and layout. Online without the cookie it sends the browser to the passcode page. */
export async function adminPage(): Promise<void> {
  const mode = adminMode();
  if (mode === "off") notFound();
  if (!(await isAdmin())) redirect("/admin/enter");
}

/** For every admin action, checked inside the action itself and never taken from the page. */
export async function requireAdmin(): Promise<void> {
  if (!(await isAdmin())) notFound();
}
