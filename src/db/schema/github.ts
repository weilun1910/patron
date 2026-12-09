/**
 * A student's link to Patron's GitHub App, for reading private repos they picked. One row per student.
 * Holds no token: Patron mints a one-hour installation token, cut down to one repo, each time it reads.
 */
import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const githubConnections = pgTable("github_connections", {
  studentId: text("student_id").primaryKey(),
  installationId: text("installation_id").notNull(),
  githubUserId: text("github_user_id").notNull(),
  githubLogin: text("github_login").notNull(),
  repositorySelection: text("repository_selection").notNull(), // selected (Patron refuses "all")
  status: text("status").notNull().default("active"), // active | suspended | gone
  /** When the student agreed to the consent text on the opt-in screen. */
  consentedAt: timestamp("consented_at", { withTimezone: true }).notNull(),
  connectedAt: timestamp("connected_at", { withTimezone: true }).notNull().defaultNow(),
  /** Last time Patron asked GitHub whether the install and its repos are still there. */
  checkedAt: timestamp("checked_at", { withTimezone: true }),
});
