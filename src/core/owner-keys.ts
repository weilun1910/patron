/**
 * Owner keys: how a shared copy of Patron tells who made a profile or a startup, with no login.
 *
 * When someone makes a profile or a startup with the check on (PATRON_REQUIRE_OWNER=1), Patron makes a random key,
 * keeps only its SHA-256 in owner_keys, and puts the key in a cookie for that one profile or startup. The same key in
 * an edit link (/claim/<id>#<key>) sets the cookie again in another browser. One browser can hold keys for any number
 * of profiles and startups, one cookie each.
 *
 * Pure functions only, so the rules can be tested without a request (src/server/ownership.ts applies them).
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

type Env = Record<string, string | undefined>;

/** The check is off unless PATRON_REQUIRE_OWNER is exactly "1". Off, Patron behaves as it always has. */
export function ownerCheckOn(env: Env = process.env): boolean {
  return env.PATRON_REQUIRE_OWNER === "1";
}

const COOKIE_PREFIX = "patron_owner_";
const SUBJECT = /^(stu|su)_[a-z0-9_-]{1,60}$/i;

export function isSubjectId(id: string): boolean {
  return SUBJECT.test(id);
}

/** The cookie that holds the key for one profile or startup. Ids are letters, digits, "_" and "-", which a cookie name allows. */
export function ownerCookieName(subjectId: string): string {
  if (!isSubjectId(subjectId)) throw new Error("Not a profile or startup id.");
  return `${COOKIE_PREFIX}${subjectId}`;
}

/** The profile or startup id a cookie holds the key for, or null for any other cookie. */
export function subjectOfCookie(name: string): string | null {
  if (!name.startsWith(COOKIE_PREFIX)) return null;
  const id = name.slice(COOKIE_PREFIX.length);
  return isSubjectId(id) ? id : null;
}

/** 32 random bytes, base64url: 43 characters that are safe in a cookie and a URL fragment. */
export function newOwnerKey(): string {
  return randomBytes(32).toString("base64url");
}

export function hashOwnerKey(key: string): string {
  return createHash("sha256").update(key, "utf8").digest("hex");
}

/**
 * True when `key` is the key behind `storedHash`. Both sides are hashed to 32 bytes first and compared with
 * timingSafeEqual, so the time taken says nothing about how much of a guess was right.
 */
export function ownerKeyMatches(key: string | null | undefined, storedHash: string | null | undefined): boolean {
  if (!key || !storedHash || key.length > 256 || !/^[0-9a-f]{64}$/.test(storedHash)) return false;
  return timingSafeEqual(Buffer.from(hashOwnerKey(key), "hex"), Buffer.from(storedHash, "hex"));
}

/**
 * What a visitor may do with a student profile.
 * - edit: everything, as the student.
 * - view: every page, nothing changes (sample students, with the check on).
 * - shown: a real student's work and the card founders get, and nothing changes. Their intros, preferences and
 *   anything they hid stay theirs (someone else's real profile, with the check on: src/core/shared-profile.ts).
 * - preview: only the anonymous card a founder would see. Nothing gives this any more: it is kept so a profile can be
 *   taken out of the shared list again without touching the pages.
 * - none: no such profile.
 */
export type StudentAccess = "edit" | "view" | "shown" | "preview" | "none";

/**
 * On a shared copy of Patron everyone sees every real profile, so the team works from one list. Anyone can read a
 * profile's work. Only its owner changes it, and only its owner sees its intros and preferences.
 */
export function studentAccessFor(o: { checkOn: boolean; exists: boolean; isSample: boolean; owns: boolean }): StudentAccess {
  if (!o.exists) return "none";
  if (!o.checkOn) return "edit";
  if (o.isSample) return "view";
  return o.owns ? "edit" : "shown";
}

/** The profile at the top of every list of students: the most complete real one. */
const FIRST_PROFILE = "stu_felix";

/** The order of a list of students to choose from: the first profile, then the other real ones, then the samples, each by name. */
export function byWhoToChoose(a: { id: string; name: string; isSample: boolean }, b: { id: string; name: string; isSample: boolean }): number {
  const rank = (s: { id: string; isSample: boolean }) => (s.id === FIRST_PROFILE ? 0 : s.isSample ? 2 : 1);
  return rank(a) - rank(b) || a.name.localeCompare(b.name);
}

/**
 * What a visitor may do with a startup. Startups have no public view.
 * - edit: everything, as the founder.
 * - copy: open the visitor's own copy instead (src/core/sample-copies.ts). With the check on, that is what a sample
 *   startup, or someone else's copy of one, gives.
 * - none: someone else's startup, or no such startup.
 */
export type StartupAccess = "edit" | "copy" | "none";

export function startupAccessFor(o: { checkOn: boolean; exists: boolean; isSample: boolean; owns: boolean; isCopy?: boolean }): StartupAccess {
  if (!o.exists) return "none";
  if (!o.checkOn) return "edit";
  if (o.isSample) return "copy";
  if (o.isCopy) return o.owns ? "edit" : "copy";
  return o.owns ? "edit" : "none";
}

/** The path of an edit link. The key rides in the fragment, which browsers never send to the server or put in logs. */
export function claimPath(subjectId: string, key: string): string {
  return `/claim/${subjectId}#${key}`;
}
