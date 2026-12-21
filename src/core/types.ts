/**
 * Patron core contract.
 * Every part of the app (reading and profiles, roles and matching, the UI) codes against these types.
 * Do not rename fields. If you need a new field, add it as optional.
 */
import { z } from "zod";

/* ---------- shared enums ---------- */

export const Stage = z.enum(["pre_seed", "seed", "series_a", "series_b", "growth"]);
export type Stage = z.infer<typeof Stage>;

export const RoleType = z.enum(["internship", "full_time"]);
export type RoleType = z.infer<typeof RoleType>;

/**
 * Kinds of day-to-day work. One list serves both sides: a student says which they want to do more of, a founder
 * says which the hire will spend most of their time on. Labels and helpers live in src/core/activities.ts.
 */
export const Activity = z.enum(["building", "infrastructure", "customers", "data", "research", "design", "writing", "selling", "coordinating"]);
export type Activity = z.infer<typeof Activity>;

/** What working somewhere is like. One list serves both sides. Topics, labels and rules live in src/core/practices.ts. */
export const Practice = z.enum([
  "in_person", "hybrid", "remote",
  "regular_mentoring", "side_by_side", "self_directed",
  "own_projects", "shared_projects", "guided_projects",
  "regular_hours", "flexible_hours", "extended_hours",
  "steady_priorities", "monthly_priorities", "changing_priorities",
  "customer_contact", "some_customer_contact", "little_customer_contact",
]);
export type Practice = z.infer<typeof Practice>;

/** What a founder says working at the company is like. Their word for it: Patron hasn't checked any of it. */
export const WorkStyle = z.object({
  /** `example` is the last time it happened, "" when they gave none. */
  practices: z.array(z.object({ id: Practice, status: z.enum(["now", "intended"]), example: z.string().default("") })).max(3),
  notFor: z.string().default(""), // "something about working here that isn't for everyone"
});
export type WorkStyle = z.infer<typeof WorkStyle>;

/** How much Patron can vouch for a piece of evidence. Higher trust counts for more in matching. */
export const Trust = z.enum([
  "verified", // Patron read the work itself: a repo with the student's commits, a live page, a publication
  "document", // an uploaded file Patron read: a paper, a deck, a report
  "self_reported", // the student described it; nothing to open
]);
export type Trust = z.infer<typeof Trust>;

/* ---------- student side ---------- */

export const StudentPreferences = z.object({
  openTo: z.array(RoleType).default(["internship", "full_time"]),
  roleKinds: z.array(z.string()).default([]), // free text: "product engineer", "forward deployed", "design"
  stages: z.array(Stage).default([]), // empty = any
  domains: z.array(z.string()).default([]), // "fintech", "dev tools", "healthcare"
  blockedCompanies: z.array(z.string()).default([]), // startup names or domains that never see this student
  note: z.string().default(""), // in the student's words: what they want next
  /** Up to 3 kinds of work the student wants to do more of. Orders qualified candidates only, never decides who qualifies. */
  activities: z.array(Activity).max(3).optional(),
  /** What matters most to the student in a workplace, up to 3. Private: shown only to them, never used in scoring or order. */
  priorities: z.array(Practice).max(3).optional(),
  /** What they rule out, up to 3. Private. A company that says one is true now is left out of their matches. */
  dealbreakers: z.array(Practice).max(3).optional(),
  /** Industries they rule out, in their words ("gambling"). Private. */
  blockedDomains: z.array(z.string()).optional(),
});
export type StudentPreferences = z.infer<typeof StudentPreferences>;

export const Student = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  classYear: z.number(), // 2027, 2028
  major: z.string(),
  isSample: z.boolean(),
  published: z.boolean(), // false = not matchable yet
  autoApplyUpdates: z.boolean(),
  preferences: StudentPreferences,
  anonymizedHeadline: z.string().nullable(), // "Junior, CS + Economics. Built a budgeting app with 400 users."
  anonymizedBullets: z.array(z.string()).default([]),
  createdAt: z.string(),
  /** The uploaded photo's file name, "" once removed, null for none (src/core/photos.ts decides what shows). */
  photoKey: z.string().nullable().optional(),
});
export type Student = z.infer<typeof Student>;

export const SourceKind = z.enum(["github_repo", "url", "pdf", "text", "sample_pack"]);
export type SourceKind = z.infer<typeof SourceKind>;

export const Source = z.object({
  id: z.string(),
  studentId: z.string(),
  kind: SourceKind,
  label: z.string(), // "github.com/someone/project", "Portfolio", "Senior essay.pdf"
  locator: z.string(), // "owner/repo", a URL, a file path, or the text itself for kind "text"
  readAllowed: z.boolean(), // student's read permission. false = Patron must not fetch or use it
  status: z.enum(["pending", "changed", "reading", "read", "error", "no_access"]), // no_access: a private repo Patron can't open anymore
  error: z.string().nullable(),
  contentHash: z.string().nullable(),
  lastReadAt: z.string().nullable(),
  /** Set only for a private repo the student picked on GitHub. Missing means public. */
  access: z.enum(["public", "private"]).optional(),
  repoId: z.string().nullable().optional(), // GitHub's numeric repo id, private repos only
});
export type Source = z.infer<typeof Source>;

export const Artifact = z.object({
  id: z.string(),
  sourceId: z.string(),
  studentId: z.string(),
  kind: z.enum(["repo", "page", "document", "writing", "note"]),
  title: z.string(),
  url: z.string().nullable(),
  text: z.string(), // extracted plain text Patron read. Quotes must be substrings of this.
  trust: Trust,
  meta: z.record(z.string(), z.unknown()).default({}), // repo: {languages, stars, commitShare, studentCommits, totalCommits}
});
export type Artifact = z.infer<typeof Artifact>;

export const EvidenceKind = z.enum([
  "built", "shipped", "measured_result", "designed", "wrote", "researched", "led", "customer_work", "coursework", "other",
]);
export type EvidenceKind = z.infer<typeof EvidenceKind>;

/** One checkable thing the student did. The atom everything else points to. */
export const Evidence = z.object({
  id: z.string(),
  studentId: z.string(),
  artifactId: z.string(),
  claim: z.string(), // one plain sentence: what the student did. "Built the calendar-matching engine in Swift."
  quote: z.string(), // verbatim excerpt from artifact.text that supports the claim
  locator: z.string(), // file path, section heading, or URL where the quote lives
  kind: EvidenceKind,
  trust: Trust,
  /** Did it happen? "planned" or "unclear" evidence can never lift a requirement above level 1. */
  status: z.enum(["done", "planned", "unclear"]).default("done"),
  /** Whose work the quote describes. "team" needs the student's own part shown elsewhere to count fully. */
  actor: z.enum(["student", "team", "unclear"]).default("student"),
  /** Same underlying accomplishment seen in several artifacts shares one key, so it is counted once. */
  claimKey: z.string().nullable().default(null),
  /** From a private repo. Missing means false. A founder only ever sees the claim. */
  private: z.boolean().optional(),
  /** The student's check. Missing means approved. Only approved evidence is used. */
  review: z.enum(["pending", "approved", "hidden"]).optional(),
});
export type Evidence = z.infer<typeof Evidence>;

export const NodeType = z.enum(["project", "experience", "writing", "course", "skill", "signal", "interest"]);
export type NodeType = z.infer<typeof NodeType>;

export const SignalKey = z.enum([
  "shipped_to_users", "measured_impact", "customer_facing", "self_started", "led_others", "ai_fluency", "writes_publicly", "depth_in_domain",
]);
export type SignalKey = z.infer<typeof SignalKey>;

export const GraphNode = z.object({
  id: z.string(),
  studentId: z.string(),
  type: NodeType,
  label: z.string(), // "Coachmark", "Swift", "Shipped to real users"
  summary: z.string(), // one or two sentences
  visible: z.boolean(), // student's per-project toggle. Hidden work nodes take their evidence out of matching.
  signalKey: SignalKey.nullable().default(null),
  meta: z.record(z.string(), z.unknown()).default({}), // project: {timeframe, role, url, teamSize, commitShare}
});
export type GraphNode = z.infer<typeof GraphNode>;

export const GraphEdge = z.object({
  id: z.string(),
  studentId: z.string(),
  from: z.string(), // work node id (project / experience / writing / course)
  to: z.string(), // skill / signal / interest node id
  type: z.enum(["demonstrates", "shows", "about"]), // work -> skill, work -> signal, work -> interest
  strength: z.number(), // 0..1, from evidence count and trust
  evidenceIds: z.array(z.string()), // never empty
});
export type GraphEdge = z.infer<typeof GraphEdge>;

export const ProfileGraph = z.object({
  student: Student,
  sources: z.array(Source),
  nodes: z.array(GraphNode),
  edges: z.array(GraphEdge),
  evidence: z.array(Evidence),
  artifacts: z.array(Artifact.omit({ text: true })),
  /** For each private repo source: how many of its findings wait for the student's check, are in use, or were left out. */
  privateReview: z.record(z.string(), z.object({ pending: z.number(), approved: z.number(), hidden: z.number() })).optional(),
});
export type ProfileGraph = z.infer<typeof ProfileGraph>;

export const Suggestion = z.object({
  id: z.string(),
  studentId: z.string(),
  kind: z.enum(["new_work", "new_evidence", "new_skill", "changed_work", "stale_work"]),
  title: z.string(), // "New project found: Rain browser"
  detail: z.string(), // what Patron saw and where
  payload: z.record(z.string(), z.unknown()), // nodes / edges / evidence to add when accepted
  status: z.enum(["open", "accepted", "dismissed"]),
  createdAt: z.string(),
});
export type Suggestion = z.infer<typeof Suggestion>;

/* ---------- startup side ---------- */

/**
 * A startup's logo as a file under public/logos (src/core/logos.ts). "bleed" is the company's own square app icon and
 * fills the tile. "inset" is a bare mark, drawn smaller on a tile of the `tile` colour: a dark mark needs "light", a
 * white mark "dark".
 */
export const LogoRef = z.object({
  src: z.string(),
  fit: z.enum(["bleed", "inset"]),
  tile: z.enum(["light", "dark"]),
});
export type LogoRef = z.infer<typeof LogoRef>;

export const Startup = z.object({
  id: z.string(),
  name: z.string(),
  domain: z.string(), // email domain used for verification
  website: z.string().nullable(),
  oneLiner: z.string(), // "AI analyst for enterprise finance teams"
  stage: Stage,
  headcount: z.number().nullable(),
  industry: z.string(),
  verified: z.boolean(),
  isSample: z.boolean(),
  sourceNote: z.string().nullable(), // where the public facts came from
  /** A visitor's own copy of a sample startup: the sample's id (src/core/sample-copies.ts). */
  sampleOf: z.string().nullable().optional(),
  /** The sample's logo, for a sample or a visitor's copy of one (src/core/logos.ts). Null for everything else. */
  logo: LogoRef.nullable().optional(),
  /** Null until the founder fills in "What it's like here". */
  workStyle: WorkStyle.nullable().optional(),
});
export type Startup = z.infer<typeof Startup>;

export const Requirement = z.object({
  id: z.string(), // "r1", "r2"
  text: z.string(), // "Has shipped a product real people used"
  kind: z.enum(["must", "nice"]),
  weight: z.number().int().min(1).max(3), // 1..3
  evidenceHint: z.string(), // what would prove it: "a live app, user counts, feedback from users"
});
export type Requirement = z.infer<typeof Requirement>;

export const RoleSpec = z.object({
  summary: z.string(), // two sentences in plain words
  outcomes: z.array(z.string()), // what the hire will actually do in the first months
  requirements: z.array(Requirement), // 4..7, phrased as things a person has done, not keywords
  greatLooksLike: z.array(z.object({ question: z.string(), answer: z.string() })).default([]),
  /** Founder criteria Patron will not use because they are not about the work (see "Founder text guard"). */
  notUsed: z.array(z.object({ text: z.string(), why: z.string() })).default([]),
  /** Up to 3 kinds of work the hire will spend most of their time on, confirmed by the founder. Absent until they do. */
  activities: z.array(Activity).max(3).optional(),
});
export type RoleSpec = z.infer<typeof RoleSpec>;

export const Role = z.object({
  id: z.string(),
  startupId: z.string(),
  title: z.string(),
  type: RoleType,
  location: z.string(),
  sourceUrl: z.string().nullable(),
  rawText: z.string(),
  spec: RoleSpec,
  shortlistSize: z.number().int().min(1).max(3), // 1..3
  status: z.enum(["draft", "open", "matched", "closed"]),
  createdAt: z.string(),
});
export type Role = z.infer<typeof Role>;

/* ---------- matching ---------- */

/**
 * 0 not shown.
 * 1 some sign: only self-described, or planned, or unclear who did it.
 * 2 solid: the student really did this, shown by work Patron read (verified or document).
 * 3 strong: level 2 plus a concrete observed result (users, numbers, adoption, a publication).
 */
export const FitLevel = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]);
export type FitLevel = z.infer<typeof FitLevel>;

export const RequirementResult = z.object({
  requirementId: z.string(),
  level: FitLevel,
  evidenceIds: z.array(z.string()),
  note: z.string(), // anonymized one-liner: why this level
});
export type RequirementResult = z.infer<typeof RequirementResult>;

/** What a founder may see about one piece of evidence before the student approves. */
export const EvidencePreview = z.object({
  /** Role-scoped opaque reference, NOT the real evidence id, so cards cannot be linked across roles. */
  evidenceId: z.string(),
  kind: EvidenceKind,
  trust: Trust,
  /** Anonymized, with broad quantities only: "A Swift repo, where the candidate wrote 200+ commits, most of the repo's total". */
  description: z.string(),
  sourceType: z.string(), // "GitHub repo", "Live site", "Paper", "Self-described"
  /** Present only after the student approved the intro. */
  revealed: z.object({ title: z.string(), url: z.string().nullable(), locator: z.string(), quote: z.string(), claim: z.string() }).nullable().default(null),
  /** Read in a private repo: no quote, file, repo name or link, before or after an intro. Missing means false. */
  privateSource: z.boolean().optional(),
});
export type EvidencePreview = z.infer<typeof EvidencePreview>;

export const WhyLine = z.object({
  text: z.string(), // anonymized. No names, handles, project names, URLs.
  evidence: z.array(EvidencePreview), // never empty
});
export type WhyLine = z.infer<typeof WhyLine>;

export const Candidate = z.object({
  id: z.string(),
  matchRunId: z.string(),
  roleId: z.string(),
  studentId: z.string(), // server only. Never sent to the startup portal before approval.
  alias: z.string(), // "Candidate A"
  rank: z.number(), // 1 = best
  score: z.number(), // 0..100. Ordering among qualified candidates only. Never decides who qualifies.
  workFit: z.number(), // 0..100. The bar is set on this alone.
  mutualFit: z.number().nullable(), // 0..100, null when the student stated no preferences (neutral)
  /**
   * shortlisted: qualified and sent. qualified_not_selected: cleared the bar but the slots went to stronger fits.
   * below_bar: judged, did not qualify. filtered: removed by a two-way rule before judging.
   * withdrawn: was shortlisted, then the student hid the work, unpublished or blocked this startup.
   */
  verdict: z.enum(["shortlisted", "qualified_not_selected", "below_bar", "filtered", "withdrawn"]),
  filterReason: z.string().nullable(),
  headline: z.string(), // anonymized
  why: z.array(WhyLine),
  gaps: z.array(z.string()), // "No sign yet of customer-facing work"
  requirementResults: z.array(RequirementResult),
});
export type Candidate = z.infer<typeof Candidate>;

export const MatchRun = z.object({
  id: z.string(),
  roleId: z.string(),
  status: z.enum(["running", "done", "failed"]),
  pool: z.number(), // published students
  eligible: z.number(), // after two-way filters
  judged: z.number(), // read closely by the model
  shortlisted: z.number(),
  filteredBy: z.record(z.string(), z.number()), // reason -> count
  costUsd: z.number(),
  startedAt: z.string(),
  finishedAt: z.string().nullable(),
});
export type MatchRun = z.infer<typeof MatchRun>;

/* ---------- intros and outcomes ---------- */

export const Intro = z.object({
  id: z.string(),
  candidateId: z.string(),
  roleId: z.string(),
  startupId: z.string(),
  studentId: z.string(),
  /** Active (counts toward the five-intro cap) = "approved". "closed" = ended after approval. */
  status: z.enum(["requested", "approved", "declined", "withdrawn", "closed"]),
  founderNote: z.string().nullable(),
  requestedAt: z.string(),
  respondedAt: z.string().nullable(),
  stage: z.enum(["none", "conversation", "interviewed", "offer", "hired"]), // furthest outcome so far
});
export type Intro = z.infer<typeof Intro>;

export const FounderFeedback = z.object({
  id: z.string(),
  candidateId: z.string(),
  verdict: z.enum(["would_interview", "not_a_fit"]),
  reason: z.string(),
  requirementId: z.string().nullable().default(null), // which requirement the reason is about, when it is about one
  usedInMatching: z.boolean().default(true), // false when the reason was not job-related (see architecture "Founder text guard")
  createdAt: z.string(),
});
export type FounderFeedback = z.infer<typeof FounderFeedback>;

export const CheckIn = z.object({
  id: z.string(),
  introId: z.string(),
  side: z.enum(["student", "startup"]),
  worthContinuing: z.boolean(),
  note: z.string(),
  createdAt: z.string(),
});
export type CheckIn = z.infer<typeof CheckIn>;

/** Who was sent what about a student. Drives "Who has your summary". A summary row is written when a search shortlists them. */
export const ViewLog = z.object({
  id: z.string(),
  studentId: z.string(),
  startupId: z.string(),
  roleId: z.string(),
  what: z.enum(["anonymized_summary", "full_profile"]),
  at: z.string(),
});
export type ViewLog = z.infer<typeof ViewLog>;

/* ---------- live progress ---------- */

/**
 * Long jobs (building a profile, running a match) write RunEvents as they go.
 * The UI replays them to animate. Match events must never carry a student's identity: aliases only.
 */
export const RunEvent = z.object({
  runId: z.string(),
  seq: z.number(), // 1, 2, 3 ... per run
  at: z.string(),
  type: z.string(), // the event names are in docs/architecture.md, "Runs and live progress"
  data: z.record(z.string(), z.unknown()),
});
export type RunEvent = z.infer<typeof RunEvent>;

/* ---------- OCS ---------- */

export const OcsStats = z.object({
  students: z.object({ signedUp: z.number(), connectedWork: z.number(), published: z.number() }),
  startups: z.object({ active: z.number(), verified: z.number() }),
  roles: z.object({ open: z.number(), matched: z.number() }),
  funnel: z.object({
    shortlisted: z.number(), introsRequested: z.number(), approved: z.number(), declined: z.number(),
    conversations: z.number(), interviews: z.number(), offers: z.number(), hires: z.number(),
  }),
  worthContinuing: z.object({ yes: z.number(), no: z.number() }), // mutual fit, both sides pooled
  /** Intros that ended before a hire, by the stage they had reached. Counts only: never who, or why. */
  ended: z.object({ none: z.number(), conversation: z.number(), interviewed: z.number(), offer: z.number() }),
  byStartup: z.array(z.object({ startupId: z.string(), name: z.string(), roles: z.number(), intros: z.number(), interviews: z.number(), hires: z.number() })),
  recent: z.array(z.object({ at: z.string(), text: z.string() })), // anonymized activity lines
});
export type OcsStats = z.infer<typeof OcsStats>;
