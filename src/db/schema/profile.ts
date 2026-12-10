/** Student side tables: sources, what was read, evidence and the work graph. Shapes follow src/core/types.ts. */
import { pgTable, text, integer, boolean, jsonb, timestamp, doublePrecision, real, index } from "drizzle-orm/pg-core";
import type { StudentPreferences } from "../../core/types";

export const students = pgTable("students", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  classYear: integer("class_year").notNull(),
  major: text("major").notNull(),
  isSample: boolean("is_sample").notNull().default(true),
  published: boolean("published").notNull().default(false),
  autoApplyUpdates: boolean("auto_apply_updates").notNull().default(false),
  preferences: jsonb("preferences").notNull().$type<StudentPreferences>(),
  anonymizedHeadline: text("anonymized_headline"),
  anonymizedBullets: jsonb("anonymized_bullets").notNull().default([]).$type<string[]>(),
  /** Anonymized evidence previews for the summary (EvidencePreview[]), written by the profile build. */
  anonymizedEvidence: jsonb("anonymized_evidence").notNull().default([]).$type<unknown[]>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  /** Set when the admin page removes the profile: it leaves every list, search and shortlist until put back. */
  removedAt: timestamp("removed_at", { withTimezone: true }),
  /**
   * The photo the student uploaded (src/core/photo-keys.ts): a random file name like "Xk3...q.jpg", stored privately
   * under data/photos/ (or the same path in Blob) and served only to people who may see the name. null means no
   * upload, so src/core/photos.ts falls back to the hand-kept list. "" means the student removed their photo.
   */
  photoKey: text("photo_key"),
});

/** One event for each time a student makes their profile public. */
export const profilePublications = pgTable(
  "profile_publications",
  {
    id: text("id").primaryKey(),
    studentId: text("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("profile_publications_at_idx").on(t.at), index("profile_publications_student_idx").on(t.studentId)],
);

export const sources = pgTable(
  "sources",
  {
    id: text("id").primaryKey(),
    studentId: text("student_id").notNull(),
    kind: text("kind").notNull(), // SourceKind
    label: text("label").notNull(),
    locator: text("locator").notNull(),
    readAllowed: boolean("read_allowed").notNull().default(true),
    status: text("status").notNull().default("pending"), // pending | changed | reading | read | error | no_access
    error: text("error"),
    /** "private" for a repo the student picked on GitHub through Patron's GitHub App. Read with care (src/ingest/github.ts). */
    access: text("access").notNull().default("public"), // public | private
    /** GitHub's numeric repo id, for a private repo. The name can change on GitHub; the id doesn't. */
    repoId: text("repo_id"),
    /** Files in a private repo the student unticked before the first read. Patron never opens or names them. */
    skipPaths: jsonb("skip_paths").$type<string[]>().notNull().default([]),
    contentHash: text("content_hash"),
    lastReadAt: timestamp("last_read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("sources_student_idx").on(t.studentId)],
);

export const artifacts = pgTable(
  "artifacts",
  {
    id: text("id").primaryKey(),
    sourceId: text("source_id").notNull(),
    studentId: text("student_id").notNull(),
    kind: text("kind").notNull(), // repo | page | document | writing | note
    title: text("title").notNull(),
    url: text("url"),
    text: text("text").notNull(),
    trust: text("trust").notNull(), // Trust
    meta: jsonb("meta").notNull().default({}).$type<Record<string, unknown>>(),
    contentHash: text("content_hash").notNull(),
    /** Read from a private repo. Its text is never stored (text is ""), only the content hash and counts in meta. */
    isPrivate: boolean("private").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("artifacts_student_idx").on(t.studentId), index("artifacts_source_idx").on(t.sourceId)],
);

export const evidence = pgTable(
  "evidence",
  {
    id: text("id").primaryKey(),
    studentId: text("student_id").notNull(),
    artifactId: text("artifact_id").notNull(),
    claim: text("claim").notNull(),
    quote: text("quote").notNull(),
    locator: text("locator").notNull(),
    kind: text("kind").notNull(), // EvidenceKind
    trust: text("trust").notNull(), // Trust
    status: text("status").notNull().default("done"), // done | planned | unclear
    actor: text("actor").notNull().default("student"), // student | team | unclear
    claimKey: text("claim_key"),
    /** The work node (project / experience / writing / course) this evidence belongs to. Hidden work hides its evidence. */
    workNodeId: text("work_node_id"),
    /** Canonical skill names and signal keys the extractor attached (before consolidation). */
    skills: jsonb("skills").notNull().default([]).$type<string[]>(),
    signals: jsonb("signals").notNull().default([]).$type<string[]>(),
    /** The extractor's work label and type, used to merge work across artifacts. */
    workLabel: text("work_label"),
    workType: text("work_type"),
    /** The claim with project, company and person names replaced by generic words (founder-safe). */
    anonClaim: text("anon_claim"),
    /** Broad subject areas the extractor saw ("fintech", "AI infrastructure"). */
    domains: jsonb("domains").notNull().default([]).$type<string[]>(),
    /** 768-d embedding of claim + quote (the claim alone for private evidence). Null until embedded. */
    embedding: real("embedding").array(),
    /** From a private repo: a founder only ever sees the claim (src/core/private-evidence.ts). */
    isPrivate: boolean("private").notNull().default(false),
    /** The student's check: pending | approved | hidden. Only approved evidence is used. Never in an upsert's set. */
    review: text("review").notNull().default("approved"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("evidence_student_idx").on(t.studentId), index("evidence_artifact_idx").on(t.artifactId)],
);

export const graphNodes = pgTable(
  "graph_nodes",
  {
    id: text("id").primaryKey(),
    studentId: text("student_id").notNull(),
    type: text("type").notNull(), // NodeType
    label: text("label").notNull(),
    summary: text("summary").notNull().default(""),
    visible: boolean("visible").notNull().default(true),
    signalKey: text("signal_key"),
    meta: jsonb("meta").notNull().default({}).$type<Record<string, unknown>>(),
    /** Normalized key used to keep nodes stable across rebuilds (keeps the student's visibility toggles). */
    key: text("key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("graph_nodes_student_idx").on(t.studentId)],
);

export const graphEdges = pgTable(
  "graph_edges",
  {
    id: text("id").primaryKey(),
    studentId: text("student_id").notNull(),
    fromId: text("from_id").notNull(),
    toId: text("to_id").notNull(),
    type: text("type").notNull(), // demonstrates | shows | about
    strength: doublePrecision("strength").notNull(),
    evidenceIds: jsonb("evidence_ids").notNull().$type<string[]>(),
  },
  (t) => [index("graph_edges_student_idx").on(t.studentId)],
);

export const suggestions = pgTable(
  "suggestions",
  {
    id: text("id").primaryKey(),
    studentId: text("student_id").notNull(),
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    detail: text("detail").notNull(),
    payload: jsonb("payload").notNull().$type<Record<string, unknown>>(),
    status: text("status").notNull().default("open"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("suggestions_student_idx").on(t.studentId)],
);

/** One row per profile build or re-check, so the UI can find the latest run for a student. */
export const profileRuns = pgTable(
  "profile_runs",
  {
    id: text("id").primaryKey(),
    studentId: text("student_id").notNull(),
    kind: text("kind").notNull(), // profile | recheck
    status: text("status").notNull().default("running"), // running | done | failed
    stats: jsonb("stats").notNull().default({}).$type<Record<string, unknown>>(),
    error: text("error"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [index("profile_runs_student_idx").on(t.studentId)],
);
