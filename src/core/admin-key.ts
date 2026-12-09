/**
 * The admin page's passcode online (PATRON_ADMIN_KEY). On a laptop (no VERCEL) the admin page is open and this isn't
 * used. On a hosted copy the admin page exists only when the key is set, and a browser gets in once it types the key.
 *
 * The browser keeps a hash of the key in an httpOnly cookie, never the key itself. Changing the key on Vercel makes
 * every old cookie stop working. Felix sets the key himself.
 */
import { createHash, timingSafeEqual } from "node:crypto";

export const ADMIN_COOKIE = "patron_admin";
/** 30 days. */
export const ADMIN_MAX_AGE = 30 * 24 * 60 * 60;

/** open: a laptop. passcode: online with a key set. off: online with no key, so there is no admin page at all. */
export type AdminMode = "open" | "passcode" | "off";

export function adminKey(env: Record<string, string | undefined> = process.env): string | null {
  const k = env.PATRON_ADMIN_KEY?.trim();
  return k ? k : null;
}

export function adminMode(env: Record<string, string | undefined> = process.env): AdminMode {
  if (!env.VERCEL) return "open";
  return adminKey(env) ? "passcode" : "off";
}

/** What the cookie holds. */
export function adminToken(key: string): string {
  return createHash("sha256").update(`patron-admin:${key}`).digest("hex");
}

/** Constant time, whatever the lengths: both sides are hashed to 32 bytes first. */
function same(a: string, b: string): boolean {
  return timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());
}

export function adminKeyMatches(given: unknown, key: string): boolean {
  if (typeof given !== "string" || !given.trim() || given.length > 512) return false;
  return same(adminToken(given.trim()), adminToken(key));
}

export function adminTokenMatches(cookie: string | undefined, key: string): boolean {
  if (!cookie || !/^[0-9a-f]{64}$/.test(cookie)) return false;
  return same(cookie, adminToken(key));
}

/** Where to go after the passcode: an admin page, or the first one. */
export function adminNext(next: unknown): string {
  if (typeof next !== "string" || next.length > 500) return "/admin";
  return /^\/admin(\/[a-zA-Z0-9_\-/]*)?(\?[^\s\\]*)?$/.test(next) && !next.startsWith("/admin/enter") ? next : "/admin";
}

/**
 * Opening one workspace with edit rights from the admin page (only online, with PATRON_REQUIRE_OWNER=1). The browser
 * keeps one grant at a time: the id it opened and a hash tied to the admin key, so it stops working when the key
 * changes, and it only counts next to a valid admin cookie (src/server/admin-access.ts).
 */
export const ADMIN_OPEN_COOKIE = "patron_admin_open";
/** Two hours. */
export const ADMIN_OPEN_MAX_AGE = 2 * 60 * 60;

export function openGrant(key: string, subjectId: string): string {
  return `${subjectId}.${createHash("sha256").update(`patron-admin-open:${adminToken(key)}:${subjectId}`).digest("hex")}`;
}

export function openGrantMatches(cookie: string | undefined, key: string, subjectId: string): boolean {
  if (!cookie || cookie.length > 200) return false;
  return same(cookie, openGrant(key, subjectId));
}
