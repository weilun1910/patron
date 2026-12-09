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
