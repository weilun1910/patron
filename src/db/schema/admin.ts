/** What the admin page did (src/server/admin.ts). A row deleted for good leaves nothing else behind, so each row keeps the name. */
import { pgTable, text, boolean, jsonb, timestamp, index } from "drizzle-orm/pg-core";

export const adminActions = pgTable(
  "admin_actions",
  {
    id: text("id").primaryKey(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    action: text("action").notNull(), // remove | put_back | delete | open_workspace
    subjectKind: text("subject_kind").notNull(), // student | startup
    subjectId: text("subject_id").notNull(),
    /** The name as it was at the time, so the feed can still say who a deleted row was. */
    subjectName: text("subject_name").notNull(),
    isSample: boolean("is_sample").notNull().default(false),
    /** Counts only (cards put back, rows and files deleted). Never source text, quotes or file contents. */
    detail: jsonb("detail").notNull().default({}).$type<Record<string, unknown>>(),
  },
  (t) => [index("admin_actions_at_idx").on(t.at), index("admin_actions_subject_idx").on(t.subjectId)],
);
