import { pgTable, text, timestamp, index, integer, uniqueIndex } from "drizzle-orm/pg-core";

export const pilotChallenges = pgTable("pilot_challenges", {
  tokenHash: text("token_hash").primaryKey(),
  email: text("email").notNull(),
  role: text("role").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
}, (t) => [index("pilot_challenges_email_created_idx").on(t.email, t.createdAt)]);

export const pilotSessions = pgTable("pilot_sessions", {
  tokenHash: text("token_hash").primaryKey(),
  email: text("email").notNull(),
  role: text("role").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

// A new startup invitation can create exactly one workspace for its email.
export const pilotStartupAccounts = pgTable("pilot_startup_accounts", {
  email: text("email").primaryKey(),
  startupId: text("startup_id").notNull().unique(),
});

/** Passwords are stored as salted scrypt hashes after the inbox has been verified. */
export const pilotPasswords = pgTable("pilot_passwords", {
  email: text("email").notNull(),
  role: text("role").notNull(),
  passwordHash: text("password_hash").notNull(),
}, (t) => [uniqueIndex("pilot_passwords_email_role_idx").on(t.email, t.role)]);

export const pilotLoginLimits = pgTable("pilot_login_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
});
