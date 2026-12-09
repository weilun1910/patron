/**
 * Who is working on a profile build or a search right now (src/server/run-lease.ts). A job started from the app holds
 * a row and renews `beat_at` every few seconds while it runs. A row that has gone quiet means the job was cut off, and
 * the page following the run starts it again under the same run id. Scripts hold no row, so their runs are never
 * picked up. The table is optional: when it is missing, jobs run as they did before it existed.
 */
import { integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const runLeases = pgTable("run_leases", {
  runId: text("run_id").primaryKey(),
  /** A random id for the job holding the run, new for each pass. */
  worker: text("worker").notNull(),
  /** The last time that job said it was alive, by the database clock. */
  beatAt: timestamp("beat_at", { withTimezone: true }).notNull().defaultNow(),
  /** How many passes the run has had, counting the first. */
  attempts: integer("attempts").notNull().default(1),
});
