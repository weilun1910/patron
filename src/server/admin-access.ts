/**
 * Who may use the admin page (src/app/admin). The modes are in src/core/admin-key.ts. On a laptop it is open. Online
 * it asks for PATRON_ADMIN_KEY once and keeps a hash of it in a cookie. Online with no key, every admin page and
 * action is not found, the passcode page included.
 */
import "server-only";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { ADMIN_COOKIE, ADMIN_OPEN_COOKIE, ADMIN_OPEN_MAX_AGE, adminKey, adminMode, adminTokenMatches, openGrant, openGrantMatches } from "@/core/admin-key";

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

/**
 * True when this browser opened this workspace from the admin page and still holds a valid admin cookie. Only online
 * with a key: on a laptop there is no admin cookie, so this is always false there. Read by src/server/ownership.ts.
 */
export async function adminOpened(subjectId: string): Promise<boolean> {
  const key = adminKey();
  if (adminMode() !== "passcode" || !key) return false;
  const c = await cookies();
  return adminTokenMatches(c.get(ADMIN_COOKIE)?.value, key) && openGrantMatches(c.get(ADMIN_OPEN_COOKIE)?.value, key, subjectId);
}

/** Whether the admin page can hand out edit rights here: online, with a key and the owner check on. */
export function canGrantOpen(env: Record<string, string | undefined> = process.env): boolean {
  return adminMode(env) === "passcode" && env.PATRON_REQUIRE_OWNER === "1";
}

/** Puts the grant for one workspace in this browser, replacing any earlier one. Only inside a server action. */
export async function grantOpen(subjectId: string): Promise<void> {
  const key = adminKey();
  if (!canGrantOpen() || !key) throw new Error("Opening a workspace with edit rights only works online, with the admin passcode.");
  (await cookies()).set(ADMIN_OPEN_COOKIE, openGrant(key, subjectId), { httpOnly: true, sameSite: "lax", secure: process.env.VERCEL === "1", path: "/", maxAge: ADMIN_OPEN_MAX_AGE });
}
