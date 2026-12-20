/** Startup side tables: roles, searches, shortlists, intros and outcomes. Shapes follow src/core/types.ts. */
import { pgTable, text, integer, boolean, jsonb, timestamp, doublePrecision, index, uniqueIndex } from "drizzle-orm/pg-core";
import type { RequirementResult, RoleSpec, WorkStyle } from "../../core/types";

export const startups = pgTable("startups", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  /** Previous names still match a student's company block. */
  previousNames: text("previous_names").array().notNull().default([]),
  domain: text("domain").notNull(),
  website: text("website"),
  oneLiner: text("one_liner").notNull(),
  stage: text("stage").notNull(), // Stage
  headcount: integer("headcount"),
  industry: text("industry").notNull(),
  verified: boolean("verified").notNull().default(false),
  isSample: boolean("is_sample").notNull().default(true),
  sourceNote: text("source_note"),
  /** Fixture folder name, so seeding is idempotent. */
  fixtureKey: text("fixture_key"),
  /**
   * Set on a visitor's own copy of a sample startup, made on a shared copy of Patron (PATRON_REQUIRE_OWNER=1): the
   * sample's id. A copy is not a sample itself (isSample false) and belongs to the browser that opened it.
   * src/core/sample-copies.ts holds the rules.
   */
  sampleOf: text("sample_of"),
  /** What the founder says working there is like (src/core/practices.ts). Null until they say. */
  workStyle: jsonb("work_style").$type<WorkStyle>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  /** Set when the admin page removes the startup: it leaves every list and its roles can't be searched until put back. */
  removedAt: timestamp("removed_at", { withTimezone: true }),
}, (t) => [index("startups_sample_of_idx").on(t.sampleOf)]);

export const roles = pgTable(
  "roles",
  {
    id: text("id").primaryKey(),
    startupId: text("startup_id").notNull(),
    title: text("title").notNull(),
    type: text("type").notNull(), // internship | full_time
    location: text("location").notNull(),
    sourceUrl: text("source_url"),
    rawText: text("raw_text").notNull(),
    spec: jsonb("spec").notNull().$type<RoleSpec>(),
    shortlistSize: integer("shortlist_size").notNull().default(3),
    status: text("status").notNull().default("draft"), // draft | open | matched | closed
    statusBeforeClose: text("status_before_close").$type<"draft" | "open" | "matched">(),
    /** Hash of the greatLooksLike answers already folded into the requirements. */
    foldedHash: text("folded_hash"),
    fixtureKey: text("fixture_key"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("roles_startup_idx").on(t.startupId)],
);

export const matchRuns = pgTable(
  "match_runs",
  {
    id: text("id").primaryKey(),
    roleId: text("role_id").notNull(),
    status: text("status").notNull().default("running"), // running | done | failed
    pool: integer("pool").notNull().default(0),
    eligible: integer("eligible").notNull().default(0),
    judged: integer("judged").notNull().default(0),
    shortlisted: integer("shortlisted").notNull().default(0),
    filteredBy: jsonb("filtered_by").notNull().default({}).$type<Record<string, number>>(),
    costUsd: doublePrecision("cost_usd").notNull().default(0),
    /** Honest line when fewer candidates qualified than asked for. */
    note: text("note"),
    error: text("error"),
    /** Internal stats for the eval report (timings, lint and grounding counts). Never sent to the UI. */
    stats: jsonb("stats").notNull().default({}).$type<Record<string, unknown>>(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [index("match_runs_role_idx").on(t.roleId)],
);

export const candidates = pgTable(
  "candidates",
  {
    id: text("id").primaryKey(),
    matchRunId: text("match_run_id").notNull(),
    roleId: text("role_id").notNull(),
    studentId: text("student_id").notNull(),
    alias: text("alias").notNull(),
    rank: integer("rank").notNull(),
    score: doublePrecision("score").notNull(),
    workFit: doublePrecision("work_fit").notNull(),
    mutualFit: doublePrecision("mutual_fit"),
    verdict: text("verdict").notNull(), // shortlisted | qualified_not_selected | below_bar | filtered | withdrawn
    filterReason: text("filter_reason"),
    headline: text("headline").notNull().default(""),
    /** [{ text, evidenceIds }] with real evidence ids. Server only; founder views map ids to role-scoped refs. */
    why: jsonb("why").notNull().default([]).$type<Array<{ text: string; evidenceIds: string[] }>>(),
    gaps: jsonb("gaps").notNull().default([]).$type<string[]>(),
    requirementResults: jsonb("requirement_results").notNull().default([]).$type<RequirementResult[]>(),
    /** real evidence id -> { kind, trust, description, sourceType } */
    previews: jsonb("previews").notNull().default({}).$type<Record<string, { kind: string; trust: string; description: string; sourceType: string }>>(),
    debug: jsonb("debug").$type<Record<string, unknown>>(),
    withdrawnAt: timestamp("withdrawn_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("candidates_run_idx").on(t.matchRunId), index("candidates_role_idx").on(t.roleId), index("candidates_student_idx").on(t.studentId)],
);

export const founderFeedback = pgTable(
  "founder_feedback",
  {
    id: text("id").primaryKey(),
    candidateId: text("candidate_id").notNull(),
    roleId: text("role_id").notNull(),
    studentId: text("student_id").notNull(),
    verdict: text("verdict").notNull(), // would_interview | not_a_fit
    reason: text("reason").notNull(),
    requirementId: text("requirement_id"),
    /** The founder said it was about something the role doesn't list yet. */
    notListed: boolean("not_listed").notNull().default(false),
    usedInMatching: boolean("used_in_matching").notNull().default(true),
    /** The job-related part of the reason used in matching, and why anything was set aside. */
    workCriterion: text("work_criterion"),
    why: text("why"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("founder_feedback_candidate_uq").on(t.candidateId), index("founder_feedback_role_idx").on(t.roleId)],
);

export const intros = pgTable(
  "intros",
  {
    id: text("id").primaryKey(),
    candidateId: text("candidate_id").notNull(),
    roleId: text("role_id").notNull(),
    startupId: text("startup_id").notNull(),
    studentId: text("student_id").notNull(),
    status: text("status").notNull().default("requested"), // requested | approved | declined | withdrawn | closed
    founderNote: text("founder_note"),
    requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
    respondedAt: timestamp("responded_at", { withTimezone: true }),
    stage: text("stage").notNull().default("none"), // none | conversation | interviewed | offer | hired
    closedReason: text("closed_reason"),
    closedAt: timestamp("closed_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("intros_student_role_uq").on(t.studentId, t.roleId),
    index("intros_startup_idx").on(t.startupId),
    index("intros_student_idx").on(t.studentId),
  ],
);

export const checkIns = pgTable(
  "check_ins",
  {
    id: text("id").primaryKey(),
    introId: text("intro_id").notNull(),
    side: text("side").notNull(), // student | startup
    worthContinuing: boolean("worth_continuing").notNull(),
    note: text("note").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("check_ins_intro_side_uq").on(t.introId, t.side)],
);

/** Outcome history (the intro row keeps the furthest stage; this keeps when each was reached). */
export const outcomes = pgTable(
  "outcomes",
  {
    id: text("id").primaryKey(),
    introId: text("intro_id").notNull(),
    stage: text("stage").notNull(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  // One row per stage: recordOutcome and check-ins add a stage once, undo removes it.
  (t) => [index("outcomes_intro_idx").on(t.introId), uniqueIndex("outcomes_intro_stage_uq").on(t.introId, t.stage)],
);

export const viewLogs = pgTable(
  "view_logs",
  {
    id: text("id").primaryKey(),
    studentId: text("student_id").notNull(),
    startupId: text("startup_id").notNull(),
    roleId: text("role_id").notNull(),
    what: text("what").notNull(), // anonymized_summary | full_profile
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("view_logs_student_idx").on(t.studentId)],
);

/** One-click withdrawals: the student never appears to this startup again. */
export const withdrawals = pgTable(
  "withdrawals",
  {
    id: text("id").primaryKey(),
    studentId: text("student_id").notNull(),
    startupId: text("startup_id").notNull(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("withdrawals_student_startup_uq").on(t.studentId, t.startupId)],
);

/**
 * Why an intro ended, or what made a hire: one row per intro and kind. Only the startup that wrote `reason` ever reads
 * it. The student sees who ended it and at which stage, never the reason (StudentIntro.ending).
 */
export const outcomeReasons = pgTable(
  "outcome_reasons",
  {
    id: text("id").primaryKey(),
    introId: text("intro_id").notNull(),
    kind: text("kind").notNull(), // ended | hired
    /** The intro's stage when it happened: none | conversation | interviewed | offer | hired. */
    stage: text("stage").notNull(),
    endedBy: text("ended_by"), // ended only: startup | student | role_closed
    reason: text("reason").notNull().default(""),
    /** The requirement the founder said it was about, or null. */
    requirementId: text("requirement_id"),
    /** The founder said it was about something the role doesn't list yet. */
    notListed: boolean("not_listed").notNull().default(false),
    usedInMatching: boolean("used_in_matching").notNull().default(false),
    /** The work-related part of the reason, and why anything was set aside, as founder_feedback keeps them. */
    workCriterion: text("work_criterion"),
    why: text("why"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("outcome_reasons_intro_kind_uq").on(t.introId, t.kind)],
);

/**
 * What Patron learned from one company's reasons about people's work: one sentence each, which the founder can read,
 * edit, switch off or delete. A note belongs to the company, never to a student, so there is no student column, on
 * purpose (AGENTS.md "A verdict stays with the company that gave it"). src/learning/notes.ts reads them.
 */
export const learningNotes = pgTable(
  "learning_notes",
  {
    id: text("id").primaryKey(),
    startupId: text("startup_id").notNull(),
    /** The role the reason was about. null once that role is deleted. */
    roleId: text("role_id"),
    /** The requirement in that role it's about, and its text when the note was made. */
    requirementId: text("requirement_id"),
    requirementText: text("requirement_text"),
    kind: text("kind").notNull(), // reading | missing | emphasis
    direction: text("direction").notNull(), // stricter | broader
    /** The sentence the judge reads and the founder sees. */
    text: text("text").notNull(),
    /** A few words naming the kind of work, like "shipping software to real users". */
    appliesTo: text("applies_to").notNull().default(""),
    /** missing: { action: "add", text }. emphasis: { action: "must" | "weight", text: null }. */
    suggestion: jsonb("suggestion").$type<{ action: "add" | "must" | "weight"; text: string | null } | null>(),
    /** reading: on | off. missing and emphasis: open | applied | dismissed. */
    status: text("status").notNull(),
    /** Where it came from: [{ kind: feedback | ended | hired | converted | seed, id }]. A seed source marks sample data. */
    sources: jsonb("sources").$type<Array<{ kind: string; id: string }>>().notNull().default([]),
    edited: boolean("edited").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("learning_notes_startup_idx").on(t.startupId)],
);
