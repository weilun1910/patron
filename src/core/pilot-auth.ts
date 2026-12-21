import { createHash, randomBytes } from "node:crypto";
import { sampleRole } from "./patron-sample";

export const PILOT_COOKIE = "patron_pilot";
export const LINK_MINUTES = 15;
export const SESSION_SECONDS = 7 * 24 * 60 * 60;
export const PILOT_ROLES = ["students", "startups", "ocs"] as const;
export type PilotRole = (typeof PILOT_ROLES)[number];

export function pilotRole(value: unknown): PilotRole | null {
  return PILOT_ROLES.find((role) => role === value) ?? null;
}

/** Normalize a mailbox without accepting malformed addresses or embedded whitespace. */
export function normalizedEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  const parts = email.split("@");
  if (email.length > 254 || parts.length !== 2) return null;
  const [local, domain] = parts;
  if (!local || local.length > 64 || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)
    || local.startsWith(".") || local.endsWith(".") || local.includes("..")) return null;
  const labels = domain.split(".");
  if (labels.length < 2 || domain.length > 253
    || labels.some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))
    || !/^(?:[a-z]{2,63}|xn--[a-z0-9-]+)$/.test(labels.at(-1) ?? "")) return null;
  return email;
}

export function yaleEmail(value: unknown): string | null {
  const email = normalizedEmail(value);
  return email?.endsWith("@yale.edu") ? email : null;
}

/** One explicitly authorized mailbox for testing startup verification. */
export const STARTUP_TEST_EMAIL = "opusignotum@gmail.com";
export const isStartupTestEmail = (value: unknown) => normalizedEmail(value) === STARTUP_TEST_EMAIL;

// Common consumer mailbox providers cannot establish a company domain.
const PERSONAL_DOMAINS = [
  "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "msn.com",
  "yahoo.com", "ymail.com", "rocketmail.com", "icloud.com", "me.com", "mac.com",
  "aol.com", "proton.me", "protonmail.com", "pm.me", "mail.com", "gmx.com",
  "gmx.net", "zoho.com", "yandex.com", "fastmail.com", "hey.com", "yale.edu",
];

export function companyEmail(value: unknown): string | null {
  const email = normalizedEmail(value);
  if (!email) return null;
  if (isStartupTestEmail(email)) return email;
  const domain = email.split("@")[1];
  if (PERSONAL_DOMAINS.some((blocked) => domain === blocked || domain.endsWith("." + blocked))) return null;
  return email;
}

export function emailForRole(role: PilotRole, value: unknown): string | null {
  return role === "startups" ? companyEmail(value) : yaleEmail(value);
}

export function roleAllowed(role: PilotRole, email: string, env: Record<string, string | undefined> = process.env): boolean {
  if (emailForRole(role, email) !== email || sampleRole(email)) return false;
  if (role !== "ocs") return true;
  return (env.PATRON_OCS_EMAILS || "").split(",").some((e) => yaleEmail(e) === email);
}

export const newToken = () => randomBytes(32).toString("base64url");
export const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
export const validToken = (token: unknown): token is string => typeof token === "string" && /^[A-Za-z0-9_-]{43}$/.test(token);

/** The configured origin is used for links and POST checks, never an untrusted Host header. */
export function appOrigin(env: Record<string, string | undefined> = process.env): string | null {
  // Vercel supplies the project's production domain at runtime. Never trust the request Host.
  const vercelDomain = env.VERCEL === "1" && env.VERCEL_ENV === "production"
    && /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/i.test(env.VERCEL_PROJECT_PRODUCTION_URL ?? "")
    ? env.VERCEL_PROJECT_PRODUCTION_URL : null;
  const raw = env.PATRON_APP_URL || (vercelDomain ? `https://${vercelDomain}` : "")
    || (env.NODE_ENV !== "production" ? "http://localhost:3000" : "");
  try {
    const u = new URL(raw);
    if (u.username || u.password || u.pathname !== "/" || u.search || u.hash) return null;
    if (u.protocol !== "https:" && !(u.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname))) return null;
    return u.origin;
  } catch { return null; }
}
