/** Shared tables: the model ledger, the model cache and run events. */
import { pgTable, text, integer, doublePrecision, boolean, jsonb, timestamp, primaryKey, index } from "drizzle-orm/pg-core";

/** Every real model call, with tokens and cost. Cache hits are recorded too (cached = true, cost 0). */
export const llmCalls = pgTable(
  "llm_calls",
  {
    id: text("id").primaryKey(),
    purpose: text("purpose").notNull(),
    model: text("model").notNull(),
    tier: text("tier").notNull(), // fast | smart | embed
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    thinkingTokens: integer("thinking_tokens").notNull().default(0),
    costUsd: doublePrecision("cost_usd").notNull().default(0),
    ms: integer("ms").notNull().default(0),
    cached: boolean("cached").notNull().default(false),
    ok: boolean("ok").notNull().default(true),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("llm_calls_created_idx").on(t.createdAt), index("llm_calls_purpose_idx").on(t.purpose)],
);

/** Response cache keyed by a hash of (system, prompt, schema, settings). The model is stored but is not part of the key. */
export const llmCache = pgTable(
  "llm_cache",
  {
    key: text("key").primaryKey(),
    model: text("model").notNull(),
    purpose: text("purpose").notNull(),
    response: jsonb("response").notNull(),
    /** Set for answers about a private repo, so removing that source deletes them too. Null for everything else. */
    sourceId: text("source_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("llm_cache_source_idx").on(t.sourceId)],
);

/** Progress events for long jobs. seq is 1, 2, 3 ... per run. */
export const runEvents = pgTable(
  "run_events",
  {
    runId: text("run_id").notNull(),
    seq: integer("seq").notNull(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    type: text("type").notNull(),
    data: jsonb("data").notNull().$type<Record<string, unknown>>(),
  },
  (t) => [primaryKey({ columns: [t.runId, t.seq] })],
);

/**
 * Request slots for the cross-process rate limiter (dev server, seeds and eval share one Gemini project quota).
 * One row per model request; a model may take a slot only while fewer than its per-minute limit exist in the
 * last 60 s. Taken under pg_advisory_xact_lock(hashtext(model)). Rows older than two days are pruned.
 */
export const llmSlots = pgTable(
  "llm_slots",
  {
    id: text("id").primaryKey(),
    model: text("model").notNull(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("llm_slots_model_at_idx").on(t.model, t.at)],
);

/** Models out of quota for the day (or with a limit of 0), skipped by every process until exhaustedUntil. */
export const llmModelState = pgTable("llm_model_state", {
  model: text("model").primaryKey(),
  exhaustedUntil: timestamp("exhausted_until", { withTimezone: true }),
  reason: text("reason"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Who may change a profile or a startup on a shared copy of Patron (PATRON_REQUIRE_OWNER=1). One row per student or
 * startup made while the check was on: the SHA-256 of the secret key in its owner's cookie and edit link. The key
 * itself is never stored. A profile with no row belongs to nobody until `npm run owner-link` makes it a key.
 */
export const ownerKeys = pgTable("owner_keys", {
  subjectId: text("subject_id").primaryKey(),
  kind: text("kind").notNull(), // student | startup
  keyHash: text("key_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
