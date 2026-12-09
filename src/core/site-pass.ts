/**
 * One passcode for the whole site (PATRON_SITE_PASSCODE), for a copy online where Vercel's own login can't keep
 * strangers out, like the free Hobby plan. Unset, nothing here runs and the site is open as before.
 *
 * Once someone types the passcode, their browser keeps a hash of it in a cookie. Changing the passcode on Vercel
 * makes every old cookie stop working, so everyone types the new one.
 */
import { createHash, timingSafeEqual } from "node:crypto";

export const SITE_PASS_COOKIE = "patron_site";
/** 90 days. */
export const SITE_PASS_MAX_AGE = 90 * 24 * 60 * 60;

export function sitePasscode(env: Record<string, string | undefined> = process.env): string | null {
  const p = env.PATRON_SITE_PASSCODE?.trim();
  return p ? p : null;
}

/** What the cookie holds. The passcode itself never sits in a browser. */
export function passToken(passcode: string): string {
  return createHash("sha256").update(`patron-site:${passcode}`).digest("hex");
}

/** Constant time, whatever the lengths: both sides are hashed to 32 bytes first. */
function same(a: string, b: string): boolean {
  return timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());
}

export function passcodeMatches(given: unknown, passcode: string): boolean {
  if (typeof given !== "string" || !given.trim() || given.length > 512) return false;
  return same(given.trim(), passcode);
}

export function passTokenMatches(cookie: string | undefined, passcode: string): boolean {
  if (!cookie || !/^[0-9a-f]{64}$/.test(cookie)) return false;
  return same(cookie, passToken(passcode));
}

/** Where to go after the passcode: a path on this site, or the home page. Never another site. */
export function safeNext(next: unknown): string {
  if (typeof next !== "string" || next.length > 2000) return "/";
  return /^\/(?![/\\])[^\s\\]*$/.test(next) ? next : "/";
}
