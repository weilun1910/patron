/**
 * Startup-side service functions the UI calls.
 * Founder-facing results never contain a student id, name, email, handle or source URL before approval.
 */
import { createHash } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { ai as realAi, type Ai } from "../ai/gemini";
import { cleanActivities } from "../core/activities";
import { writeGuide, type GuideQuestion } from "../intros/guide";
import { id as newId } from "../core/ids";
import { startupDetails, startupDetailPatch, type StartupDetailPatch } from "../core/startup-details";
import type { CheckIn, Intro, LogoRef, ProfileGraph, Role, RoleSpec, Startup, ViewLog, WorkStyle } from "../core/types";
import { db, ready } from "../db/client";
import { candidates, intros, learningNotes, matchRuns, roles, startups } from "../db/schema/matching";
import {
  founderCandidates,
  getIntrosForStartup as introsForStartup,
  getIntrosForStudent as introsForStudent,
  getRevealedProfile as revealed,
  getViewLog as viewLog,
  recheckConsent,
  recordOutcome as outcome,
  undoOutcome as undoStage,
  requestIntro as request,
  respondToIntro as respond,
  submitCheckIn as checkIn,
  submitFeedback as feedback,
  endIntro as end,
  undoEnding as undoEnd,
  saveHireReason as hireReason,
  toStartup,
  withdrawFromStartup as withdraw,
} from "../intros/intros";
import { answerSuggestion, deleteNote as learnDelete, editNote as learnEdit, learnFrom, setNoteOn as learnSetOn, settleSuggestions, suggestionChange, type LearnOpts, type ReasonSource } from "../learning/learn";
import { learnedFor, roleNotesFor, roleSuggestionsFor, type Learned, type RoleNote } from "../learning/learned";
import type { FounderNoteView, NoteResult } from "../learning/lines";
import type { Seer } from "../intros/sandbox";
import { ENDED_REASON } from "../intros/lines";
import { CLOSED_EDIT, CLOSED_SEARCH, SEARCH_STOPPED } from "../roles/lifecycle";
import { hostOf } from "../match/eligibility";
import { latestRun, startMatch as start, toMatchRun, type MatchRunRecord } from "../match/run";
import type { FounderCandidate, FounderIntro, StudentIntro } from "../match/views";
import { requirementIssues } from "../roles/clean";
import { guardFounderText } from "../roles/guard";
import { checkWorkStyle } from "../roles/work-style";
import { foldGreatLooksLike, parseRole } from "../roles/parse";

export type { FounderCandidate, FounderIntro, StudentIntro } from "../match/views";
/** A match run as the portals see it. `requirements` is the snapshot the run judged (null for runs before 9 Dec 2026). */
export type MatchRunView = MatchRunRecord;

let aiClient: Ai = realAi;
/** Tests inject a stub model client here. */
export function __setAi(a: Ai) {
  aiClient = a;
}

function toRole(r: typeof roles.$inferSelect): Role {
  const spec = r.spec as RoleSpec;
  return {
    id: r.id,
    startupId: r.startupId,
    title: r.title,
    type: r.type as Role["type"],
    location: r.location,
    sourceUrl: r.sourceUrl,
    rawText: r.rawText,
    spec: { ...spec, greatLooksLike: spec.greatLooksLike ?? [], notUsed: spec.notUsed ?? [] },
    shortlistSize: r.shortlistSize,
    status: r.status as Role["status"],
    createdAt: r.createdAt.toISOString(),
  };
}

export async function listStartups(): Promise<Startup[]> {
  await ready();
  const rows = await db.select().from(startups).where(isNull(startups.removedAt)).orderBy(asc(startups.name));
  return rows.map(toStartup);
}

export async function getStartup(startupId: string): Promise<Startup & { roles: Role[] }> {
  await ready();
  const [s] = await db.select().from(startups).where(eq(startups.id, startupId));
  if (!s) throw new Error("Startup not found");
  const rs = await db.select().from(roles).where(eq(roles.startupId, startupId)).orderBy(asc(roles.createdAt));
  return { ...toStartup(s), roles: rs.map(toRole) };
}

export async function createStartup(input: {
  name: string;
  domain: string;
  oneLiner: string;
  stage: Startup["stage"];
  headcount: number | null;
  industry: string;
  website?: string | null;
  isSample?: boolean;
  verified?: boolean;
  sourceNote?: string | null;
  fixtureKey?: string | null;
}, writer: Pick<typeof db, "insert"> = db): Promise<Startup> {
  const details = startupDetails({ name: input.name, oneLiner: input.oneLiner, stage: input.stage });
  await ready();
  const row = {
    id: newId("su"),
    ...details,
    domain: (input.verified ? input.domain : hostOf(input.domain) ?? input.domain).trim().toLowerCase(),
    website: input.website ?? null,
    headcount: input.headcount ?? null,
    industry: input.industry.trim(),
    verified: input.verified ?? false,
    isSample: input.isSample ?? false,
    sourceNote: input.sourceNote ?? null,
    fixtureKey: input.fixtureKey ?? null,
    sampleOf: null,
  };
  const [saved] = await writer.insert(startups).values(row).returning();
  return toStartup(saved);
}

function checkEditableStartup(startup: { isSample: boolean; removedAt: Date | null } | undefined) {
  if (!startup) throw new Error("Startup not found.");
  if (startup.removedAt) throw new Error("This startup was removed from Patron.");
  if (startup.isSample) throw new Error("Sample startups can’t be changed here.");
}

/** Saves "What it's like here". What the founder wrote is checked first, outside the row lock, since it can take a model call. */
export async function updateWorkStyle(startupId: string, input: WorkStyle, mode?: CallMode): Promise<Startup> {
  await ready();
  const [before] = await db.select().from(startups).where(eq(startups.id, startupId));
  checkEditableStartup(before);
  const style = await checkWorkStyle(aiClient, input, before.workStyle, live(mode));
  return db.transaction(async (tx) => {
    const [startup] = await tx.select().from(startups).where(eq(startups.id, startupId)).for("update");
    checkEditableStartup(startup);
    const workStyle = style.practices.length || style.notFor ? style : null;
    const [saved] = await tx.update(startups).set({ workStyle }).where(eq(startups.id, startupId)).returning();
    return toStartup(saved);
  });
}

export async function updateStartup(startupId: string, patch: StartupDetailPatch): Promise<Startup> {
  await ready();
  return db.transaction(async (tx) => {
    const [startup] = await tx.select().from(startups).where(eq(startups.id, startupId)).for("update");
    checkEditableStartup(startup);
    const changes = startupDetailPatch(patch);
    const previousNames = changes.name && changes.name !== startup.name
      ? [...new Set([...startup.previousNames, startup.name])]
      : startup.previousNames;
    const [saved] = await tx.update(startups).set({ ...changes, previousNames }).where(eq(startups.id, startupId)).returning();
    return toStartup(saved);
  });
}

/** The founder's email domain must match the startup's domain (or a subdomain of it). */
export function emailMatchesDomain(email: string, domain: string): { ok: boolean; reason?: string } {
  const m = email.trim().toLowerCase().match(/^[^@\s]+@([^@\s]+\.[^@\s]+)$/);
  if (!m) return { ok: false, reason: "That does not look like an email address." };
  const host = m[1];
  const d = (hostOf(domain) ?? domain).toLowerCase();
  if (host === d || host.endsWith("." + d)) return { ok: true };
  return { ok: false, reason: `Use an email at ${d} to verify this startup.` };
}

export async function verifyStartup(startupId: string, email: string): Promise<{ ok: boolean; reason?: string }> {
  await ready();
  const [s] = await db.select().from(startups).where(eq(startups.id, startupId));
  if (!s) return { ok: false, reason: "Startup not found." };
  const r = emailMatchesDomain(email, s.domain);
  if (r.ok) await db.update(startups).set({ verified: true }).where(eq(startups.id, startupId));
  return r;
}

/**
 * Model calls a founder waits on (draft parse, requirement and great-looks-like guards, the fold, the feedback
 * guard) run in interactive mode: they give up after ~45 s with ModelBusyError ("Patron's model is busy right now.
 * Give it a minute and try again."), which the UI should show as is. Seeds and scripts pass { batch: true }.
 */
export interface CallMode {
  batch?: boolean;
}
const live = (m?: CallMode) => ({ interactive: !m?.batch });

export async function draftRole(startupId: string, input: { url?: string; text?: string; fixtureKey?: string }, mode?: CallMode): Promise<Role> {
  await ready();
  const [s] = await db.select().from(startups).where(eq(startups.id, startupId));
  if (!s) throw new Error("Startup not found");
  const parsed = await parseRole({ url: input.url, text: input.text }, { ai: aiClient, ...live(mode) });
  const row = {
    id: newId("role"),
    startupId,
    title: parsed.title,
    type: parsed.type,
    location: parsed.location,
    sourceUrl: parsed.sourceUrl,
    rawText: parsed.rawText,
    spec: parsed.spec,
    shortlistSize: 3,
    status: "draft",
    fixtureKey: input.fixtureKey ?? null,
  };
  const [saved] = await db.insert(roles).values(row).returning();
  return toRole(saved);
}

/**
 * Founder edits. Edited or new requirement texts go through the founder text guard: anything about who a person is
 * moves to spec.notUsed with a reason instead of being matched on.
 */
export async function updateRole(roleId: string, patch: Partial<Pick<Role, "title" | "type" | "location" | "spec" | "shortlistSize">>, mode?: CallMode): Promise<Role> {
  await ready();
  const [r] = await db.select().from(roles).where(eq(roles.id, roleId));
  if (!r) throw new Error("Role not found");
  if (r.status === "closed") throw new Error(CLOSED_EDIT);
  const set: Partial<typeof roles.$inferInsert> = {};
  if (patch.title !== undefined) set.title = patch.title.trim();
  if (patch.type !== undefined) set.type = patch.type;
  if (patch.location !== undefined) set.location = patch.location.trim();
  if (patch.shortlistSize !== undefined) set.shortlistSize = Math.max(1, Math.min(3, Math.round(patch.shortlistSize)));
  if (patch.spec !== undefined) {
    const prev = r.spec as RoleSpec;
    const next: RoleSpec = { ...prev, ...patch.spec, greatLooksLike: (patch.spec.greatLooksLike ?? prev.greatLooksLike ?? []).slice(0, 3), notUsed: patch.spec.notUsed ?? prev.notUsed ?? [] };
    // A fixed list, so no guard call: unknown values and anything past three are dropped. An empty list clears it.
    if (patch.spec.activities !== undefined) next.activities = cleanActivities(patch.spec.activities);
    const prevTexts = new Set((prev.requirements ?? []).map((q) => q.text.trim()));
    const changed = next.requirements.filter((q) => !prevTexts.has(q.text.trim()));
    if (changed.length) {
      const g = await guardFounderText(aiClient, changed.map((q) => q.text), "guard:requirement-edit", live(mode));
      const drop = new Set<string>();
      changed.forEach((q, i) => {
        if (!g[i].usable) {
          drop.add(q.id);
          next.notUsed = [...next.notUsed, { text: q.text, why: g[i].why ?? "Not about the work." }];
          if (g[i].workCriterion) {
            // Keep the job-related part as the requirement text.
            drop.delete(q.id);
            q.text = /^has\b/i.test(g[i].workCriterion) ? g[i].workCriterion : `Has ${g[i].workCriterion.charAt(0).toLowerCase()}${g[i].workCriterion.slice(1)}`;
          }
        }
      });
      next.requirements = next.requirements.filter((q) => !drop.has(q.id));
    }
    // Ids stay unique and stable; new requirements get the next free id.
    const used = new Set<string>();
    let n = Math.max(0, ...next.requirements.map((q) => Number(/^r(\d+)$/.exec(q.id)?.[1] ?? 0)));
    next.requirements = next.requirements.map((q) => {
      let id = q.id && /^r\d+$/.test(q.id) && !used.has(q.id) ? q.id : `r${++n}`;
      if (used.has(id)) id = `r${++n}`;
      used.add(id);
      return { ...q, id, weight: Math.max(1, Math.min(3, Math.round(q.weight || 1))), kind: q.kind === "must" ? "must" : "nice" };
    });
    set.spec = next;
  }
  if (!Object.keys(set).length) return toRole(r);
  // A founder in another tab can close the role while the text guard is running.
  const [u] = await db.update(roles).set(set).where(and(eq(roles.id, roleId), ne(roles.status, "closed"))).returning();
  if (!u) throw new Error(CLOSED_EDIT);
  // A suggestion from feedback counts as added once the saved role does what it asks.
  if (set.spec) await settleSuggestions(roleId, u.spec as RoleSpec);
  return toRole(u);
}

/**
 * The one-click relax on a search's blocker: turns one must-have into a nice-to-have and starts a search on the new
 * list. The text check, the last-must-have check and the write happen under the role's row lock, so an edit from
 * another tab is never overwritten. The search starts after the write commits, and a running search only counts as
 * the same search if it judged exactly this list.
 */
export async function relaxRequirement(
  roleId: string,
  requirementId: string,
  expectedText?: string,
  deps?: Parameters<typeof start>[1],
): Promise<{ runId: string; role: Role }> {
  await ready();
  const role = await db.transaction(async (tx) => {
    const [r] = await tx.select().from(roles).where(eq(roles.id, roleId)).for("update");
    if (!r) throw new Error("Role not found");
    if (r.status === "closed") throw new Error(CLOSED_SEARCH);
    const spec = r.spec as RoleSpec;
    const target = spec.requirements.find((q) => q.id === requirementId);
    if (!target || (expectedText !== undefined && target.text.trim() !== expectedText.trim())) {
      throw new Error("That requirement was edited or removed. Reload the role and try again.");
    }
    if (target.kind !== "must") return toRole(r);
    if (spec.requirements.filter((q) => q.kind === "must").length <= 1) throw new Error("This is the role’s only must have, so it can’t be relaxed.");
    const next: RoleSpec = { ...spec, requirements: spec.requirements.map((q) => (q.id === requirementId ? { ...q, kind: "nice" as const } : q)) };
    await tx.update(roles).set({ spec: next }).where(eq(roles.id, roleId));
    return toRole({ ...r, spec: next });
  });
  const { runId } = await start(roleId, deps);
  return { runId, role };
}

/** Opens a role. "What great looks like" answers are screened, then folded into the requirements. */
export async function openRole(roleId: string, mode?: CallMode): Promise<Role> {
  await ready();
  const [r] = await db.select().from(roles).where(eq(roles.id, roleId));
  if (!r) throw new Error("Role not found");
  if (r.status === "closed") throw new Error(CLOSED_SEARCH);
  const spec = r.spec as RoleSpec;
  const answers = (spec.greatLooksLike ?? []).filter((a) => a.answer.trim()).slice(0, 3);
  const hash = createHash("sha256").update(JSON.stringify(answers)).digest("hex").slice(0, 16);
  let next: RoleSpec = { ...spec, greatLooksLike: spec.greatLooksLike ?? [], notUsed: spec.notUsed ?? [] };
  if (answers.length && r.foldedHash !== hash) {
    const g = await guardFounderText(aiClient, answers.map((a) => a.answer), "guard:great-looks-like", live(mode));
    const usable: Array<{ question: string; answer: string }> = [];
    answers.forEach((a, i) => {
      if (g[i].usable) usable.push(a);
      else {
        next.notUsed = [...next.notUsed, { text: a.answer, why: g[i].why ?? "Not about the work." }];
        if (g[i].workCriterion) usable.push({ question: a.question, answer: g[i].workCriterion });
      }
    });
    if (usable.length) next = { ...next, requirements: await foldGreatLooksLike(aiClient, next, usable, live(mode)) };
  }
  const [u] = await db
    .update(roles)
    .set({ spec: next, status: sql`case when ${roles.status} = 'draft' then 'open' else ${roles.status} end`, foldedHash: answers.length ? hash : r.foldedHash })
    .where(and(eq(roles.id, roleId), ne(roles.status, "closed")))
    .returning();
  if (!u) throw new Error(CLOSED_SEARCH);
  return toRole(u);
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function roleForStatusChange(tx: Tx, roleId: string) {
  const [found] = await tx.select({ role: roles, isSample: startups.isSample, removedAt: startups.removedAt })
    .from(roles).innerJoin(startups, eq(roles.startupId, startups.id)).where(eq(roles.id, roleId)).for("update");
  if (!found) throw new Error("Role not found.");
  checkEditableStartup(found);
  return found.role;
}

export async function closeRole(roleId: string): Promise<Role> {
  await ready();
  return db.transaction(async (tx) => {
    const role = toRole(await roleForStatusChange(tx, roleId));
    if (role.status === "closed") return role;
    const now = new Date();
    const [saved] = await tx.update(roles).set({ statusBeforeClose: role.status, status: "closed" }).where(eq(roles.id, roleId)).returning();
    await tx.update(matchRuns).set({ status: "failed", note: SEARCH_STOPPED, finishedAt: now })
      .where(and(eq(matchRuns.roleId, roleId), eq(matchRuns.status, "running")));
    await tx.update(intros).set({ status: "withdrawn", closedReason: ENDED_REASON.role_closed, closedAt: now })
      .where(and(eq(intros.roleId, roleId), eq(intros.status, "requested")));
    return toRole(saved);
  });
}

export async function reopenRole(roleId: string): Promise<Role> {
  await ready();
  return db.transaction(async (tx) => {
    const role = await roleForStatusChange(tx, roleId);
    if (role.status !== "closed") return toRole(role);
    let status = role.statusBeforeClose;
    if (!status) {
      // Older closed rows recorded no prior status. A completed search proves the role was matched.
      const [done] = await tx.select({ id: matchRuns.id }).from(matchRuns)
        .where(and(eq(matchRuns.roleId, roleId), eq(matchRuns.status, "done"))).limit(1);
      status = done ? "matched" : "open";
    }
    const [saved] = await tx.update(roles).set({ status, statusBeforeClose: null }).where(eq(roles.id, roleId)).returning();
    return toRole(saved);
  });
}

export async function startMatch(roleId: string): Promise<{ runId: string }> {
  return start(roleId);
}

export async function getMatchRun(runId: string): Promise<MatchRunView> {
  await ready();
  const [r] = await db.select().from(matchRuns).where(eq(matchRuns.id, runId));
  if (!r) throw new Error("Match run not found");
  return toMatchRun(r);
}

/**
 * The founder's shortlist: the latest run (which may still be running) and the shortlisted cards from the
 * latest finished run, after a consent re-check. Cards whose student withdrew or blocked this startup become
 * "withdrawn"; cards whose student unpublished, changed preferences or hid the cited work are left out while
 * that lasts.
 */
export async function getShortlist(
  roleId: string,
): Promise<{ run: MatchRunView | null; shortlistRun: MatchRunView | null; candidates: FounderCandidate[] }> {
  await ready();
  const latest = await latestRun(roleId);
  const done = latest?.status === "done" ? latest : await latestRun(roleId, "done");
  if (!done) return { run: latest ? toMatchRun(latest) : null, shortlistRun: null, candidates: [] };
  const [role] = await db.select().from(roles).where(eq(roles.id, roleId));
  const [s] = await db.select().from(startups).where(eq(startups.id, role.startupId));
  const rows = await db
    .select()
    .from(candidates)
    .where(and(eq(candidates.matchRunId, done.id), eq(candidates.verdict, "shortlisted")))
    .orderBy(asc(candidates.rank));
  // Candidates already approved keep their card: consent was given to this startup.
  const approved = rows.length
    ? await db.select().from(intros).where(and(inArray(intros.candidateId, rows.map((r) => r.id)), inArray(intros.status, ["approved", "closed"])))
    : [];
  const keep = await recheckConsent(rows, s, new Set(approved.map((i) => i.candidateId)));
  // `run` is the latest run (it may still be going); `shortlistRun` is the finished run these cards come from,
  // whose `requirements` snapshot is what the levels and notes were judged against.
  return { run: toMatchRun(latest ?? done), shortlistRun: toMatchRun(done), candidates: await founderCandidates(keep) };
}

export async function submitFeedback(
  candidateId: string,
  verdict: "would_interview" | "not_a_fit",
  reason: string,
  requirementId?: Parameters<typeof feedback>[4],
  mode?: CallMode,
  seed?: SeedLearn,
): Promise<NoteResult> {
  return feedback(aiClient, candidateId, verdict, reason, requirementId, { ...live(mode), ...seed });
}

/** For the seed only: fixed notes in place of the writer's, marked as samples (see LearnOpts). */
export type SeedLearn = Pick<LearnOpts, "canned" | "sample">;

export async function requestIntro(candidateId: string, founderNote?: string): Promise<FounderIntro> {
  return request(candidateId, founderNote);
}

export async function getIntrosForStartup(startupId: string): Promise<FounderIntro[]> {
  return introsForStartup(startupId);
}

/**
 * Three first-conversation questions for an intro the student approved. Built only from what the founder's intro view
 * already shows, and refused for any intro that isn't approved or whose student can't be shown.
 */
export async function getConversationGuide(introId: string, mode?: CallMode): Promise<GuideQuestion[]> {
  await ready();
  const [row] = await db.select({ startupId: intros.startupId, roleId: intros.roleId }).from(intros).where(eq(intros.id, introId));
  if (!row) throw new Error("Intro not found");
  const view = (await introsForStartup(row.startupId)).find((i) => i.id === introId);
  if (!view || view.status !== "approved" || !view.revealed || view.unavailable) throw new Error("Questions are ready once the student says yes.");
  const [r] = await db.select({ title: roles.title, spec: roles.spec }).from(roles).where(eq(roles.id, row.roleId));
  if (!r) throw new Error("Role not found");
  return writeGuide(aiClient, { roleTitle: r.title, spec: r.spec as RoleSpec, why: view.candidate.why.map((w) => w.text), gaps: view.candidate.gaps }, live(mode));
}

export async function getRevealedProfile(introId: string): Promise<ProfileGraph> {
  return revealed(introId);
}

/** `seer`: whose view it is, from introSeer() in src/server/ownership.ts. See src/intros/sandbox.ts. */
export async function getIntrosForStudent(studentId: string, seer: Seer = null): Promise<StudentIntro[]> {
  return introsForStudent(studentId, seer);
}

export async function respondToIntro(introId: string, approve: boolean): Promise<Intro> {
  return respond(introId, approve);
}

/** Each side checks in once; a second submission changes nothing and returns the answer already stored. */
export async function submitCheckIn(introId: string, side: "student" | "startup", worthContinuing: boolean, note: string): Promise<CheckIn> {
  return checkIn(introId, side, worthContinuing, note);
}

export async function recordOutcome(introId: string, stage: Intro["stage"]): Promise<void> {
  return outcome(introId, stage);
}

/** Takes back the most recent hiring stage, for a founder who clicked the wrong one. */
export async function undoOutcome(introId: string, stage?: Parameters<typeof undoStage>[1], outcomeId?: string | null): Promise<void> {
  // `stage` and `outcomeId` (FounderIntro.stageOutcomeId) are what the founder was looking at: if another tab undid
  // that stage, or undid it and recorded it again, this does nothing.
  return undoStage(introId, stage, outcomeId);
}

/** The founder says an intro under way didn't go further, and optionally why. See endIntro. */
export async function endIntro(introId: string, endedBy: Parameters<typeof end>[2], reason: string, tag: Parameters<typeof end>[4] = {}, mode?: CallMode, seed?: SeedLearn): Promise<NoteResult> {
  return end(aiClient, introId, endedBy, reason, tag, { ...live(mode), ...seed });
}

/** What made a hire the right one. See saveHireReason. */
export async function saveHireReason(introId: string, reason: string, tag: Parameters<typeof hireReason>[3] = {}, mode?: CallMode, seed?: SeedLearn): Promise<NoteResult> {
  return hireReason(aiClient, introId, reason, tag, { ...live(mode), ...seed });
}

/* ---------- what Patron learned (src/learning/learn.ts) ---------- */

/** Everything Patron learned from this startup's founders, for the "What Patron learned" page. */
export async function getLearned(startupId: string): Promise<Learned> {
  return learnedFor(startupId);
}

/** The notes from this role that its searches read now. */
export async function getRoleNotes(roleId: string): Promise<RoleNote[]> {
  return roleNotesFor(roleId);
}

/** Tries again on a reason Patron couldn't read when it was given. */
export async function learnAgain(src: ReasonSource, mode?: CallMode): Promise<NoteResult> {
  await ready();
  return learnFrom(aiClient, src, live(mode));
}

/** The founder rewrites a note. The new words are screened like the ones Patron wrote. */
export async function editNote(noteId: string, text: string, mode?: CallMode): Promise<FounderNoteView> {
  await ready();
  return learnEdit(aiClient, noteId, text, live(mode));
}
export async function setNoteOn(noteId: string, on: boolean): Promise<void> {
  await ready();
  return learnSetOn(noteId, on);
}
export async function deleteNote(noteId: string): Promise<void> {
  await ready();
  return learnDelete(noteId);
}

/**
 * Adds a suggested change to its role, through updateRole like any other edit, which marks it added. If the guard
 * set the new words aside, the role didn't change and the suggestion stays open.
 */
export async function applySuggestion(noteId: string, mode?: CallMode): Promise<Role> {
  await ready();
  const { roleId, spec } = await suggestionChange(noteId);
  const role = await updateRole(roleId, { spec }, mode);
  const [n] = await db.select({ status: learningNotes.status }).from(learningNotes).where(eq(learningNotes.id, noteId));
  if (n?.status === "open") throw new Error("Patron couldn’t add this as it’s worded. Edit the role to add it in your own words.");
  return role;
}

/** Open suggestions from this role's feedback, for the role editor. */
export async function getRoleSuggestions(roleId: string): Promise<FounderNoteView[]> {
  return roleSuggestionsFor(roleId);
}
export async function dismissSuggestion(noteId: string): Promise<void> {
  await ready();
  return answerSuggestion(noteId, "dismissed");
}

/** Takes back an ending chosen by mistake. */
export async function undoEnding(introId: string): Promise<void> {
  return undoEnd(introId);
}

export async function getViewLog(studentId: string, seer: Seer = null): Promise<Array<ViewLog & { startupName: string; startupLogo: LogoRef | null; roleTitle: string }>> {
  return viewLog(studentId, seer);
}

export async function withdrawFromStartup(studentId: string, startupId: string): Promise<void> {
  return withdraw(studentId, startupId);
}

/** All match runs for a role, newest first (for a run history view). */
export async function listMatchRuns(roleId: string): Promise<MatchRunView[]> {
  await ready();
  const rows = await db.select().from(matchRuns).where(eq(matchRuns.roleId, roleId)).orderBy(desc(matchRuns.startedAt));
  return rows.map(toMatchRun);
}

/** Lint used by the role editor to warn about keyword-style requirements before saving. */
export function checkRequirementText(text: string): string[] {
  return requirementIssues(text);
}
