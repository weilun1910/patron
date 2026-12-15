import { createHash, randomBytes } from "node:crypto";
import { sampleEmail } from "./patron-sample";

export const PILOT_COOKIE = "patron_pilot";
export const LINK_MINUTES = 15;
export const SESSION_SECONDS = 7 * 24 * 60 * 60;
export const PILOT_ROLES = ["students", "startups", "ocs"] as const;
export type PilotRole = (typeof PILOT_ROLES)[number];

export function pilotRole(value: unknown): PilotRole | null {
  return PILOT_ROLES.find((role) => role === value) ?? null;
}

export function yaleEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= 120 && /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@yale\.edu$/.test(email) ? email : null;
}

export function startupInvite(email: string, env: Record<string, string | undefined> = process.env): string | null {
  try {
    const invites: unknown = JSON.parse(env.PATRON_STARTUP_INVITES || "{}");
    if (!invites || typeof invites !== "object" || Array.isArray(invites)) return null;
    const value = (invites as Record<string, unknown>)[email];
    return typeof value === "string" && (value === "new" || /^su_[a-z0-9_-]{1,60}$/i.test(value)) ? value : null;
  } catch { return null; }
}

export function roleAllowed(role: PilotRole, email: string, env: Record<string, string | undefined> = process.env): boolean {
  if (yaleEmail(email) !== email || sampleEmail(email)) return false;
  if (role === "students") return true;
  if (role === "startups") return !!startupInvite(email, env);
  return (env.PATRON_OCS_EMAILS || "").split(",").some((e) => yaleEmail(e) === email);
}

export const newToken = () => randomBytes(32).toString("base64url");
export const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
export const validToken = (token: unknown): token is string => typeof token === "string" && /^[A-Za-z0-9_-]{43}$/.test(token);

/** The configured origin is used for links and POST checks, never an untrusted Host header. */
export function appOrigin(env: Record<string, string | undefined> = process.env): string | null {
  const raw = env.PATRON_APP_URL || (env.NODE_ENV !== "production" ? "http://localhost:3000" : "");
  try {
    const u = new URL(raw);
    if (u.username || u.password || u.pathname !== "/" || u.search || u.hash) return null;
    if (u.protocol !== "https:" && !(u.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname))) return null;
    return u.origin;
  } catch { return null; }
}
