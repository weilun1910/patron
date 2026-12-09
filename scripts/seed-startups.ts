/**
 * Seeds the startup side: every fixtures/startups/<id>/startup.json becomes a startup, each role is parsed with
 * the real model and opened, matches run for all but two roles, and sample students get intros in several states.
 *
 *   npm run seed:startups                         match and add intros (parses roles only if none are seeded yet)
 *   npm run seed:startups -- --roles-only         startups and parsed, opened roles only (no students needed)
 *   npm run seed:startups -- --reparse            delete the fixture startups and parse every role again
 *   npm run seed:startups -- --rehearse-restore   no model calls: take the intros off and put them back on the
 *                                                 current shortlists, to check the re-run's restore step
 * Prints spend and API calls at the end.
 *
 * Every model call is in batch mode (waits for the shared rate limiter, never spends the scarce models).
 * Re-running reuses the parsed roles (zero parse calls) and clears their runs, so each role ends with exactly one.
 * Intros, check-ins, outcomes, founder feedback and full-profile views made before the re-run are kept (same ids
 * and times) when the student is still on that role's new shortlist; the rest are dropped and listed. Matching
 * itself runs on a clean pool (as the eval does), so the eval replays the seed's answers from the cache.
 * Matches run one role at a time in demo order, so a seed stopped early still leaves a good demo:
 *   1. the role where the real student should be a strong match (left with no intros, for driving by hand),
 *   2. a role with three clear sample-student matches, which gets intros in several states right away,
 *   3. Harvey's role, where nobody should be sent,
 *   4. the rest.
 * A role whose match cannot finish (every model out of quota) is left open and unmatched, and listed at the end.
 * The real student (isSample = false) only ever gets real match results: no intros, approvals, check-ins,
 * outcomes or founder feedback are created for them.
 */
import "../src/core/env";
import fs from "node:fs";
import path from "node:path";
import { and, eq, gte, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { spendSoFar } from "../src/ai/gemini";
import { llmCalls } from "../src/db/schema";
import { runEvents } from "../src/db/schema/core";
import { closeDb, db, ready } from "../src/db/client";
import { candidates, checkIns, founderFeedback, intros, learningNotes, matchRuns, outcomeReasons, outcomes, roles, startups, viewLogs, withdrawals } from "../src/db/schema/matching";
import { students } from "../src/db/schema/profile";
import { mapLimit } from "../src/match/pipeline";
import { runMatch } from "../src/match/run";
import {
  createStartup,
  draftRole,
  openRole,
  recordOutcome,
  requestIntro,
  respondToIntro,
  submitCheckIn,
  endIntro,
  saveHireReason,
  submitFeedback,
  updateRole,
} from "../src/server/startups";
import type { RoleSpec } from "../src/core/types";
import { loadSampleNotes, sampleTag, type SampleReason } from "../src/learning/samples";

const ROOT = process.cwd();
/** One role stays open and unmatched so the UI can show a founder starting a first match. */
const LEAVE_UNMATCHED = ["letta/Software Engineer, Agent Harness"];
const MATCH_CONCURRENCY = Number(process.env.PATRON_SEED_MATCH_CONCURRENCY ?? 1);
const BATCH = { batch: true } as const;
/** Demo order. The first role keeps no intros, the second gets intros in several states as soon as it matches. */
const REAL_STUDENT_ROLE = "sola/Forward Deployed Engineer";
/**
 * Roles with the most sample students expected near the bar (fixtures/eval/expectations.json). The first one that
 * shortlists three sample students gets the intro states; the last one takes whatever it has.
 */
const INTRO_STATES_ROLES = ["extend/Founding GTM Ops Lead", "morphlabs/Research Intern", "sapien/Product Engineer"];
const NOBODY_ROLE = "harvey/Associate Legal Engineer";
/** Other roles where the real student is expected on the shortlist: matched next so four fresh shortlists exist early. */
const REAL_STUDENT_NEXT = ["sapien/Customer Engineer", "eragon/Member of Technical Staff - Product", "magic-patterns/Product Engineer"];
const DEMO_ORDER = [REAL_STUDENT_ROLE, INTRO_STATES_ROLES[0], NOBODY_ROLE, ...INTRO_STATES_ROLES.slice(1), ...REAL_STUDENT_NEXT];

interface FixtureRole {
  title: string;
  type: "internship" | "full_time";
  location: string;
  sourceUrl: string;
  rawText: string;
}
interface FixtureStartup {
  id: string;
  name: string;
  domain: string;
  website: string | null;
  oneLiner: string;
  stage: "pre_seed" | "seed" | "series_a" | "series_b" | "growth";
  headcount: number | null;
  industry: string;
  verified: boolean;
  isSample: boolean;
  sourceNote: string | null;
  roles: FixtureRole[];
}

function loadFixtures(): FixtureStartup[] {
  const dir = path.join(ROOT, "fixtures/startups");
  return fs
    .readdirSync(dir)
    .filter((d) => fs.existsSync(path.join(dir, d, "startup.json")))
    .sort()
    .map((d) => JSON.parse(fs.readFileSync(path.join(dir, d, "startup.json"), "utf8")) as FixtureStartup);
}

/** email -> fixture key, so the seed can name sample students in its own console output. */
function studentKeys(): Map<string, string> {
  const dir = path.join(ROOT, "fixtures/students");
  const m = new Map<string, string>();
  if (!fs.existsSync(dir)) return m;
  for (const d of fs.readdirSync(dir)) {
    const f = path.join(dir, d, "student.json");
    if (!fs.existsSync(f)) continue;
    const s = JSON.parse(fs.readFileSync(f, "utf8")) as { email: string };
    m.set(s.email.toLowerCase(), d);
  }
  return m;
}

/** The sample startups removed on the admin page, by id and fixture key. The seed leaves them exactly as they are. */
async function removedFixtures(): Promise<{ ids: Set<string>; keys: Set<string> }> {
  const rows = await db.select({ id: startups.id, key: startups.fixtureKey }).from(startups).where(and(isNotNull(startups.fixtureKey), isNotNull(startups.removedAt)));
  return { ids: new Set(rows.map((r) => r.id)), keys: new Set(rows.map((r) => r.key!)) };
}

async function resetFixtureStartups() {
  const old = await db.select({ id: startups.id }).from(startups).where(and(isNotNull(startups.fixtureKey), isNull(startups.removedAt)));
  if (!old.length) return;
  const sIds = old.map((s) => s.id);
  const rIds = (await db.select({ id: roles.id }).from(roles).where(inArray(roles.startupId, sIds))).map((r) => r.id);
  if (rIds.length) {
    const iIds = (await db.select({ id: intros.id }).from(intros).where(inArray(intros.roleId, rIds))).map((i) => i.id);
    if (iIds.length) {
      await db.delete(checkIns).where(inArray(checkIns.introId, iIds));
      await db.delete(outcomes).where(inArray(outcomes.introId, iIds));
      await db.delete(outcomeReasons).where(inArray(outcomeReasons.introId, iIds));
    }
    await db.delete(intros).where(inArray(intros.roleId, rIds));
    await db.delete(founderFeedback).where(inArray(founderFeedback.roleId, rIds));
    await db.delete(candidates).where(inArray(candidates.roleId, rIds));
    await db.delete(matchRuns).where(inArray(matchRuns.roleId, rIds));
    await db.delete(viewLogs).where(inArray(viewLogs.roleId, rIds));
    await db.delete(roles).where(inArray(roles.id, rIds));
  }
  await db.delete(withdrawals).where(inArray(withdrawals.startupId, sIds));
  await db.delete(learningNotes).where(inArray(learningNotes.startupId, sIds));
  await db.delete(startups).where(inArray(startups.id, sIds));
  console.log(`Reset ${sIds.length} fixture startups and ${rIds.length} roles.`);
}

async function main() {
  await ready();
  const t0 = Date.now();
  const spend0 = await spendSoFar();
  const since = new Date();
  const rolesOnly = process.argv.includes("--roles-only");
  const reparse = process.argv.includes("--reparse");
  const studentRows = await db.select().from(students);
  if (!studentRows.length && !rolesOnly) {
    console.error("No students in the database. Seed the students first (npm run seed:students), then rerun.");
    process.exitCode = 1;
    return;
  }
  const keyByEmail = studentKeys();
  const keyOf = (studentId: string) => {
    const s = studentRows.find((x) => x.id === studentId);
    return s ? keyByEmail.get(s.email.toLowerCase()) ?? s.name : studentId;
  };
  const isReal = (studentId: string) => studentRows.find((x) => x.id === studentId)?.isSample === false;
  console.log(`${studentRows.length} students (${studentRows.filter((s) => s.published).length} published, ${studentRows.filter((s) => !s.isSample).length} real).`);

  let parsed: Array<{ key: string; startupId: string; roleId: string }>;
  let snapshot: Snapshot | null = null;
  const removed = await removedFixtures();
  if (removed.keys.size) console.log(`Leaving ${[...removed.keys].join(", ")} alone: removed on the admin page. Put them back there to seed them again.`);
  const existing = (await db.select().from(roles).where(isNotNull(roles.fixtureKey))).filter((r) => !removed.ids.has(r.startupId));
  if (process.argv.includes("--rehearse-restore")) {
    await rehearseRestore(existing, keyOf, isReal);
    return;
  }
  if (existing.length && !reparse) {
    const want = loadFixtures().filter((f) => !removed.keys.has(f.id)).reduce((n, f) => n + f.roles.length, 0);
    if (existing.length < want) console.warn(`  note: ${want - existing.length} fixture roles are not seeded; run with --reparse to parse them all again.`);
    snapshot = await snapshotIntros(existing.map((r) => r.id));
    await clearMatching(existing.map((r) => r.id));
    await clearNotes(existing.map((r) => r.id));
    for (const r of existing) if (r.status === "matched") await db.update(roles).set({ status: "open" }).where(eq(roles.id, r.id));
    parsed = existing.map((r) => ({ key: r.fixtureKey!, startupId: r.startupId, roleId: r.id }));
    console.log(`Reusing ${parsed.length} parsed roles (no parse calls); their runs were cleared. ${snapshot.intros.length} intros, ${snapshot.feedback.length} feedback rows and ${snapshot.notes?.length ?? 0} notes are put back after matching where the student is still shortlisted.`);
  } else {
    parsed = await seedRoles();
  }
  if (rolesOnly) {
    const spend1 = await spendSoFar();
    console.log(`Roles only: ${parsed.length} roles parsed and open. Done in ${((Date.now() - t0) / 1000).toFixed(0)}s. ${await callSummary(since)} Spend this script: $${(spend1 - spend0).toFixed(4)}. Total spend so far: $${spend1.toFixed(4)}.`);
    return;
  }
  const rank = (k: string) => (DEMO_ORDER.includes(k) ? DEMO_ORDER.indexOf(k) : DEMO_ORDER.length);
  parsed.sort((a, b) => rank(a.key) - rank(b.key) || a.key.localeCompare(b.key));
  await matchAndIntros(parsed, { t0, spend0, since, keyOf, isReal, snapshot });
}

/** API calls made since `since` (cache hits excluded), by purpose, for the cost report. */
async function callSummary(since: Date): Promise<string> {
  const rows = await db
    .select({ purpose: llmCalls.purpose, n: sql<number>`count(*)::int`, cached: sql<number>`sum(case when ${llmCalls.cached} then 1 else 0 end)::int` })
    .from(llmCalls)
    .where(gte(llmCalls.createdAt, since))
    .groupBy(llmCalls.purpose);
  const live = rows.reduce((n, r) => n + Number(r.n) - Number(r.cached), 0);
  const cached = rows.reduce((n, r) => n + Number(r.cached), 0);
  const by = rows
    .filter((r) => Number(r.n) - Number(r.cached) > 0)
    .sort((a, b) => a.purpose.localeCompare(b.purpose))
    .map((r) => `${r.purpose} ${Number(r.n) - Number(r.cached)}`)
    .join(", ");
  return `API calls: ${live} (${cached} answered from cache)${by ? ` [${by}]` : ""}.`;
}

async function seedRoles(): Promise<Array<{ key: string; startupId: string; roleId: string }>> {
  await resetFixtureStartups();

  /* ---- startups and roles ---- */
  const removed = await removedFixtures();
  const fixtures = loadFixtures().filter((f) => !removed.keys.has(f.id));
  const roleJobs: Array<{ key: string; startupId: string; f: FixtureRole }> = [];
  for (const f of fixtures) {
    const s = await createStartup({
      name: f.name,
      domain: f.domain,
      website: f.website,
      oneLiner: f.oneLiner,
      stage: f.stage,
      headcount: f.headcount,
      industry: f.industry,
      isSample: f.isSample,
      sourceNote: f.sourceNote,
      fixtureKey: f.id,
    });
    if (f.verified) await db.update(startups).set({ verified: true }).where(eq(startups.id, s.id));
    for (const r of f.roles) roleJobs.push({ key: `${f.id}/${r.title}`, startupId: s.id, f: r });
  }
  console.log(`Created ${fixtures.length} startups. Parsing ${roleJobs.length} roles...`);

  const parsedAll = await mapLimit(roleJobs, 2, async (j) => {
    const t = Date.now();
    let role;
    try {
      role = await draftRole(j.startupId, { text: j.f.rawText, fixtureKey: j.key }, BATCH);
    } catch (e) {
      console.error(`  FAILED to parse ${j.key}: ${e instanceof Error ? e.message : e}`);
      return null;
    }
    const detected = role.type;
    // The fixture's title, type, location and URL are the posting's own; keep them.
    await db.update(roles).set({ title: j.f.title, type: j.f.type, location: j.f.location || role.location, sourceUrl: j.f.sourceUrl }).where(eq(roles.id, role.id));
    await updateRole(role.id, { shortlistSize: 3 }, BATCH);
    const opened = await openRole(role.id, BATCH);
    const typeNote = detected === j.f.type ? "" : `  (parser said ${detected}, posting says ${j.f.type})`;
    console.log(`  parsed ${j.key}: ${opened.spec.requirements.length} requirements, ${opened.spec.notUsed.length} not used, ${((Date.now() - t) / 1000).toFixed(1)}s${typeNote}`);
    return { ...j, roleId: role.id };
  });
  return parsedAll.filter((p): p is NonNullable<typeof p> => !!p).map((p) => ({ key: p.key, startupId: p.startupId, roleId: p.roleId }));
}

/** Clears match runs, candidates, intros, check-ins, outcomes, feedback and view logs for these roles. */
type Snapshot = {
  intros: Array<typeof intros.$inferSelect>;
  checkIns: Array<typeof checkIns.$inferSelect>;
  outcomes: Array<typeof outcomes.$inferSelect>;
  /** Older snapshot files have none. */
  outcomeReasons?: Array<typeof outcomeReasons.$inferSelect>;
  feedback: Array<typeof founderFeedback.$inferSelect>;
  fullViews: Array<typeof viewLogs.$inferSelect>;
  /** What Patron learned from these startups. Older snapshot files have none. */
  notes?: Array<typeof learningNotes.$inferSelect>;
};

/**
 * Everything a re-run would otherwise lose: intros with their check-ins and outcomes, feedback, full-profile views.
 * Also written to tmp/ so a crash between clearing and restoring loses nothing.
 */
/** The startups these roles belong to. */
async function startupsOf(rIds: string[]): Promise<string[]> {
  if (!rIds.length) return [];
  return [...new Set((await db.select({ s: roles.startupId }).from(roles).where(inArray(roles.id, rIds))).map((r) => r.s))];
}

/**
 * Takes what Patron learned from these roles' startups off before their searches run again, so a re-run searches
 * on the same clean slate as the first seed and its answers come from the cache. restoreSnapshot puts them back.
 */
async function clearNotes(rIds: string[]) {
  const sIds = await startupsOf(rIds);
  if (sIds.length) await db.delete(learningNotes).where(inArray(learningNotes.startupId, sIds));
}

async function snapshotIntros(rIds: string[]): Promise<Snapshot> {
  if (!rIds.length) return { intros: [], checkIns: [], outcomes: [], outcomeReasons: [], feedback: [], fullViews: [], notes: [] };
  const ins = await db.select().from(intros).where(inArray(intros.roleId, rIds));
  const iIds = ins.map((i) => i.id);
  const sIds = await startupsOf(rIds);
  const snap: Snapshot = {
    intros: ins,
    checkIns: iIds.length ? await db.select().from(checkIns).where(inArray(checkIns.introId, iIds)) : [],
    outcomes: iIds.length ? await db.select().from(outcomes).where(inArray(outcomes.introId, iIds)) : [],
    outcomeReasons: iIds.length ? await db.select().from(outcomeReasons).where(inArray(outcomeReasons.introId, iIds)) : [],
    feedback: await db.select().from(founderFeedback).where(inArray(founderFeedback.roleId, rIds)),
    fullViews: await db.select().from(viewLogs).where(and(inArray(viewLogs.roleId, rIds), eq(viewLogs.what, "full_profile"))),
    notes: sIds.length ? await db.select().from(learningNotes).where(inArray(learningNotes.startupId, sIds)) : [],
  };
  const file = path.join(ROOT, "tmp", `seed-snapshot-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(snap, null, 1));
  console.log(`Saved the intro snapshot to ${path.relative(ROOT, file)}.`);
  return snap;
}

/** --rehearse-restore: the restore step on the current shortlists, with no matching and no model calls. */
async function rehearseRestore(existing: Array<typeof roles.$inferSelect>, keyOf: (id: string) => string, isReal: (id: string) => boolean) {
  const rIds = existing.map((r) => r.id);
  const runs: MatchedRun[] = [];
  for (const r of existing) {
    const done = (await db.select().from(matchRuns).where(and(eq(matchRuns.roleId, r.id), eq(matchRuns.status, "done")))).sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())[0];
    if (!done) continue;
    const sl = (await db.select().from(candidates).where(and(eq(candidates.matchRunId, done.id), eq(candidates.verdict, "shortlisted")))).sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
    runs.push({ key: r.fixtureKey!, roleId: r.id, run: done as never, shortlisted: sl });
  }
  const snap = await snapshotIntros(rIds);
  const iIds = snap.intros.map((i) => i.id);
  if (iIds.length) {
    await db.delete(checkIns).where(inArray(checkIns.introId, iIds));
    await db.delete(outcomes).where(inArray(outcomes.introId, iIds));
    await db.delete(outcomeReasons).where(inArray(outcomeReasons.introId, iIds));
  }
  await db.delete(intros).where(inArray(intros.roleId, rIds));
  await db.delete(founderFeedback).where(inArray(founderFeedback.roleId, rIds));
  await db.delete(viewLogs).where(and(inArray(viewLogs.roleId, rIds), eq(viewLogs.what, "full_profile")));
  await clearNotes(rIds);
  const log: string[] = [];
  const kept = await restoreSnapshot(snap, runs, keyOf, log);
  await fillIntroStates(runs, kept, { keyOf, isReal, log });
  console.log("Rehearsal:\n  " + log.join("\n  "));
}

/**
 * Puts back what the snapshot held, pointed at the new shortlist: same ids, states and times. An intro or a piece of
 * feedback whose student is no longer shortlisted on that role is dropped and reported. Returns the kept intros.
 */
async function restoreSnapshot(snap: Snapshot, runs: Array<{ key: string; roleId: string; shortlisted: Array<typeof candidates.$inferSelect> }>, keyOf: (id: string) => string, log: string[]) {
  const roleKey = new Map(runs.map((r) => [r.roleId, r.key]));
  const newCand = (roleId: string, studentId: string) => runs.find((r) => r.roleId === roleId)?.shortlisted.find((c) => c.studentId === studentId) ?? null;
  const kept: Array<typeof intros.$inferSelect> = [];
  // The ids of the reasons that came back, so the notes keep only those.
  const back = new Set<string>();
  for (const i of [...snap.intros].sort((a, b) => a.requestedAt.getTime() - b.requestedAt.getTime())) {
    const label = `${roleKey.get(i.roleId) ?? i.roleId} -> ${keyOf(i.studentId)} (${i.id}, ${i.status}${i.stage !== "none" ? `, ${i.stage}` : ""})`;
    const c = newCand(i.roleId, i.studentId);
    if (!c) {
      log.push(`dropped    ${label}: no longer on the shortlist`);
      continue;
    }
    await db.insert(intros).values({ ...i, candidateId: c.id });
    const chk = snap.checkIns.filter((x) => x.introId === i.id);
    const out = snap.outcomes.filter((x) => x.introId === i.id);
    if (chk.length) await db.insert(checkIns).values(chk);
    if (out.length) await db.insert(outcomes).values(out);
    const why = (snap.outcomeReasons ?? []).filter((x) => x.introId === i.id);
    if (why.length) await db.insert(outcomeReasons).values(why);
    for (const w of why) back.add(w.id);
    const views = snap.fullViews.filter((v) => v.roleId === i.roleId && v.studentId === i.studentId);
    if (views.length) await db.insert(viewLogs).values(views);
    kept.push({ ...i, candidateId: c.id });
    log.push(`kept       ${label}`);
  }
  for (const f of snap.feedback) {
    const c = newCand(f.roleId, f.studentId);
    const label = `${roleKey.get(f.roleId) ?? f.roleId} -> ${keyOf(f.studentId)} (${f.verdict})`;
    if (!c) {
      log.push(`dropped    feedback ${label}: no longer on the shortlist`);
      continue;
    }
    await db.insert(founderFeedback).values({ ...f, candidateId: c.id });
    back.add(f.id);
    log.push(`kept       feedback ${label}`);
  }
  // A note keeps the reasons that came back. One left with none goes, as it would if the founder took the reason
  // back, unless the founder edited it.
  let notesKept = 0;
  for (const n of snap.notes ?? []) {
    const left = (n.sources ?? []).filter((x) => back.has(x.id));
    if (!left.length && !n.edited) {
      log.push(`dropped    note "${n.text.slice(0, 60)}...": the reasons behind it are gone`);
      continue;
    }
    await db
      .insert(learningNotes)
      .values({ ...n, sources: left, createdAt: new Date(n.createdAt), updatedAt: new Date(n.updatedAt) })
      .onConflictDoUpdate({ target: learningNotes.id, set: { sources: left } });
    notesKept++;
  }
  if (snap.notes?.length) log.push(`kept       ${notesKept} of ${snap.notes.length} notes`);
  return kept;
}

/**
 * Sample notes for one sample startup: an intro its founder ended after the interview, a hire, and a "yes" on the
 * shortlist, each with a made-up reason from fixtures/learning/sample-notes.json, so the "What Patron learned" page and
 * the lines under each reason have something to show. It runs after every search has finished, so no seeded search
 * reads them. Every reason is about a sample student and every note is marked as a sample, so a real student's results
 * never depend on them. The writer is never called. The guard screens each reason, and a re-run answers that from the
 * cache. Skipped when an ending's sample note is already there, so a re-run makes no call here at all.
 */
async function seedSampleNotes(runs: MatchedRun[], o: { keyOf: (id: string) => string; isReal: (id: string) => boolean; log: string[]; prefer: string | null }) {
  const { keyOf, isReal, log } = o;
  const roleIds = runs.map((r) => r.roleId);
  const sIds = await startupsOf(roleIds);
  if (!sIds.length) return;
  const notes = await db.select({ sources: learningNotes.sources }).from(learningNotes).where(inArray(learningNotes.startupId, sIds));
  if (notes.some((n) => (n.sources ?? []).some((x) => x.kind === "seed") && (n.sources ?? []).some((x) => x.kind === "ended"))) {
    log.push("note       sample notes are already there, so none were added (no model calls)");
    return;
  }
  const fx = loadSampleNotes(ROOT);
  const roleRows = await db.select({ id: roles.id, startupId: roles.startupId, spec: roles.spec }).from(roles).where(inArray(roles.id, roleIds));
  const startupOf = new Map(roleRows.map((r) => [r.id, r.startupId]));
  const reqsOf = (roleId: string) => ((roleRows.find((r) => r.id === roleId)?.spec as RoleSpec | undefined)?.requirements ?? []);
  // Shortlisted sample students with no intro and no feedback yet, on roles that already have intros, so the roles
  // kept fresh for the demo stay fresh.
  const introRows = await db.select({ roleId: intros.roleId, candidateId: intros.candidateId }).from(intros).where(inArray(intros.roleId, roleIds));
  const fbRows = await db.select({ candidateId: founderFeedback.candidateId }).from(founderFeedback).where(inArray(founderFeedback.roleId, roleIds));
  const withIntro = new Set(introRows.map((r) => r.roleId));
  const used = new Set([...introRows.map((r) => r.candidateId), ...fbRows.map((r) => r.candidateId)]);
  const free = runs
    .filter((r) => r.key !== REAL_STUDENT_ROLE && withIntro.has(r.roleId))
    .flatMap((r) => r.shortlisted.filter((c) => !isReal(c.studentId) && !used.has(c.id)).map((c) => ({ r, c })));
  if (!free.length) {
    log.push("note       no free sample student on a role with intros, so no sample notes were added");
    return;
  }
  // The startup with the most free students, the intro-states role's first.
  const preferred = o.prefer ? startupOf.get(o.prefer) : undefined;
  const bySu = new Map<string, typeof free>();
  for (const f of free) bySu.set(startupOf.get(f.r.roleId)!, [...(bySu.get(startupOf.get(f.r.roleId)!) ?? []), f]);
  const [, pool] = [...bySu.entries()].sort((a, b) => Math.min(3, b[1].length) - Math.min(3, a[1].length) || Number(b[0] === preferred) - Number(a[0] === preferred))[0];
  const take = (avoid: { students: Set<string>; roles?: Set<string> }) => {
    const pick = pool.find((f) => !avoid.students.has(f.c.studentId) && !avoid.roles?.has(f.r.roleId)) ?? pool.find((f) => !avoid.students.has(f.c.studentId));
    if (pick) pool.splice(pool.indexOf(pick), 1);
    return pick;
  };
  const seed = (x: SampleReason) => ({ canned: x.answer, sample: true });
  const said = (r: { usedInMatching: boolean; notes?: unknown[]; why?: string }) => `usedInMatching=${r.usedInMatching}, ${r.notes?.length ?? 0} notes${r.why ? ` (${r.why})` : ""}`;
  const students = new Set<string>();
  const roleSet = new Set<string>();
  const step = async (what: string, f: (typeof free)[number] | undefined, run: (f: (typeof free)[number]) => Promise<string>) => {
    if (!f) return log.push(`note       no free sample student left for the sample ${what}`);
    students.add(f.c.studentId);
    roleSet.add(f.r.roleId);
    try {
      log.push(`${what.padEnd(10)} ${f.r.key} -> ${keyOf(f.c.studentId)}: ${await run(f)}`);
    } catch (e) {
      log.push(`note       the sample ${what} on ${f.r.key} didn't go in: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  await step("ended", take({ students }), async (f) => {
    const fi = await requestIntro(f.c.id, "Your work looked close to what we need. Up for a short call?");
    await respondToIntro(fi.id, true);
    await submitCheckIn(fi.id, "student", true, "");
    await submitCheckIn(fi.id, "startup", true, "");
    await recordOutcome(fi.id, "interviewed");
    return `after the interview, ${said(await endIntro(fi.id, "startup", fx.ended.reason, { requirementId: sampleTag(fx.ended.about, reqsOf(f.r.roleId)) }, BATCH, seed(fx.ended)))}`;
  });
  await step("hired", take({ students }), async (f) => {
    const fi = await requestIntro(f.c.id, "We'd like to talk about the role.");
    await respondToIntro(fi.id, true);
    await submitCheckIn(fi.id, "student", true, "");
    await submitCheckIn(fi.id, "startup", true, "");
    for (const stage of ["interviewed", "offer", "hired"] as const) await recordOutcome(fi.id, stage);
    return said(await saveHireReason(fi.id, fx.hired.reason, { requirementId: sampleTag(fx.hired.about, reqsOf(f.r.roleId)) }, BATCH, seed(fx.hired)));
  });
  await step("yes", take({ students, roles: roleSet }), async (f) => `would interview, ${said(await submitFeedback(f.c.id, "would_interview", fx.yes.reason, sampleTag(fx.yes.about, reqsOf(f.r.roleId)), BATCH, seed(fx.yes)))}`);
}

async function clearMatching(rIds: string[]) {
  const iIds = (await db.select({ id: intros.id }).from(intros).where(inArray(intros.roleId, rIds))).map((i) => i.id);
  if (iIds.length) {
    await db.delete(checkIns).where(inArray(checkIns.introId, iIds));
    await db.delete(outcomes).where(inArray(outcomes.introId, iIds));
    await db.delete(outcomeReasons).where(inArray(outcomeReasons.introId, iIds));
  }
  await db.delete(intros).where(inArray(intros.roleId, rIds));
  await db.delete(founderFeedback).where(inArray(founderFeedback.roleId, rIds));
  await db.delete(candidates).where(inArray(candidates.roleId, rIds));
  const runIds = (await db.select({ id: matchRuns.id }).from(matchRuns).where(inArray(matchRuns.roleId, rIds))).map((r) => r.id);
  if (runIds.length) await db.delete(runEvents).where(inArray(runEvents.runId, runIds));
  await db.delete(matchRuns).where(inArray(matchRuns.roleId, rIds));
  await db.delete(viewLogs).where(inArray(viewLogs.roleId, rIds));
  // Progress events of runs that no longer exist (deleted startups, tests) are dead weight.
  await db.execute(sql`delete from run_events e where not exists (select 1 from match_runs r where r.id = e.run_id)`);
}

type Parsed = { key: string; startupId: string; roleId: string };
type Slot = { roleKey: string; roleId: string; c: typeof candidates.$inferSelect };

async function activeApproved(studentId: string): Promise<number> {
  const r = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(intros)
    .where(and(eq(intros.studentId, studentId), eq(intros.status, "approved")));
  return Number(r[0]?.n ?? 0);
}

async function matchAndIntros(parsed: Parsed[], ctx: { t0: number; spend0: number; since: Date; keyOf: (id: string) => string; isReal: (id: string) => boolean; snapshot: Snapshot | null }) {
  const { t0, spend0, since, keyOf, isReal, snapshot } = ctx;
  const log: string[] = [];
  const notMatched: Array<{ key: string; why: string }> = [];
  const withIntros = new Set<string>(); // role ids that already have seeded intros

  /* ---- intros in several states on the demo role, right after it matches ---- */
  const seedIntroStates = async (p: Parsed, sl: Array<typeof candidates.$inferSelect>) => {
    const sample = sl.filter((c) => !isReal(c.studentId));
    const states: Array<"approved" | "requested" | "declined"> = ["approved", "requested", "declined"];
    for (let i = 0; i < sample.length && i < states.length; i++) {
      const c = sample[i];
      const fi = await requestIntro(c.id, i === 0 ? "Your work looked close to what we need. Up for a short call?" : undefined);
      if (states[i] !== "requested") await respondToIntro(fi.id, states[i] === "approved");
      log.push(`${states[i].padEnd(10)} ${p.key} -> ${keyOf(c.studentId)}`);
      if (states[i] === "approved") {
        await submitCheckIn(fi.id, "student", true, "Good first call, they walked me through how the team works.");
        await submitCheckIn(fi.id, "startup", true, "Strong first conversation.");
        await recordOutcome(fi.id, "interviewed");
        await recordOutcome(fi.id, "offer");
        log.push(`check-in   ${p.key} -> ${keyOf(c.studentId)}: both worth continuing, interviewed, offer`);
      }
    }
    if (sample.length) withIntros.add(p.roleId);
    if (sample.length < 3) log.push(`note       ${p.key}: only ${sample.length} sample students shortlisted, so fewer intro states here`);
  };

  /* ---- matching, one role at a time in demo order ---- */
  const toMatch = parsed.filter((p) => !LEAVE_UNMATCHED.includes(p.key));
  console.log(`Matching ${toMatch.length} roles (${MATCH_CONCURRENCY} at a time) in this order: ${toMatch.map((p) => p.key).join("; ")}.`);
  console.log(`Leaving ${parsed.length - toMatch.length} open and unmatched on purpose: ${LEAVE_UNMATCHED.join("; ")}.`);
  const results = await mapLimit(toMatch, MATCH_CONCURRENCY, async (p) => {
    const t = Date.now();
    const before = new Date();
    const errorOf = async (runId: string) => (await db.select({ e: matchRuns.error }).from(matchRuns).where(eq(matchRuns.id, runId)))[0]?.e ?? "unknown error";
    let run = await runMatch(p.roleId);
    let error = run.status === "done" ? "" : await errorOf(run.id);
    if (run.status !== "done" && !/out of quota|spend cap/i.test(error)) {
      console.error(`  run for ${p.key} failed (${error}); retrying once`);
      run = await runMatch(p.roleId);
      error = run.status === "done" ? "" : await errorOf(run.id);
    }
    if (run.status !== "done") {
      // Never half-seeded: drop the failed runs and leave the role open and unmatched.
      const failed = (await db.select({ id: matchRuns.id }).from(matchRuns).where(eq(matchRuns.roleId, p.roleId))).map((r) => r.id);
      if (failed.length) {
        await db.delete(candidates).where(inArray(candidates.matchRunId, failed));
        await db.delete(matchRuns).where(inArray(matchRuns.id, failed));
      }
      await db.update(roles).set({ status: "open" }).where(eq(roles.id, p.roleId));
      notMatched.push({ key: p.key, why: error });
      console.error(`  NOT MATCHED ${p.key}: ${error}. Left open and unmatched.`);
      return null;
    }
    const sl = await db
      .select()
      .from(candidates)
      .where(and(eq(candidates.matchRunId, run.id), eq(candidates.verdict, "shortlisted")));
    sl.sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
    console.log(
      `  matched ${p.key}: pool ${run.pool}, eligible ${run.eligible}, judged ${run.judged}, shortlisted ${run.shortlisted} [${sl.map((c) => `${keyOf(c.studentId)} ${c.workFit}`).join(", ")}], ${await callSummary(before)} ${((Date.now() - t) / 1000).toFixed(1)}s`,
    );
    return { ...p, run, shortlisted: sl };
  });
  const runs = results.filter((r): r is NonNullable<typeof r> => !!r);

  // Intro states go on the one role with the most sample students shortlisted (three is enough), never the real
  // student's demo role. Ties go to the preferred roles in order. Chosen after every role has matched, so a role
  // that shortlists only one sample student no longer takes the states.
  const pref = (k: string) => (INTRO_STATES_ROLES.indexOf(k) + 100) % 100;
  const statesRole = runs
    .filter((r) => r.key !== REAL_STUDENT_ROLE)
    .map((r) => ({ r, n: Math.min(3, r.shortlisted.filter((c) => !isReal(c.studentId)).length) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n || pref(a.r.key) - pref(b.r.key))[0];
  if (snapshot && (snapshot.intros.length || snapshot.feedback.length)) {
    // A re-run: keep what was there, then fill in only the intro states the demo still lacks.
    const kept = await restoreSnapshot(snapshot, runs, keyOf, log);
    await fillIntroStates(runs, kept, { keyOf, isReal, log });
    await seedSampleNotes(runs, { keyOf, isReal, log, prefer: statesRole?.r.roleId ?? null });
    await printSummary({ runs, notMatched, log, keyOf, isReal, t0, spend0, since });
    return;
  }
  if (statesRole) await seedIntroStates(statesRole.r, statesRole.r.shortlisted);
  else log.push("note       no matched role shortlisted a sample student, so no intro states were seeded");

  /* ---- the cap student, more intros, check-ins and feedback (sample students only) ---- */
  const realRoles = new Set(runs.filter((r) => r.shortlisted.some((c) => isReal(c.studentId))).map((r) => r.roleId));
  // At least four matched roles keep no intro at all, starting with the real student's demo role.
  const fresh = new Set<string>();
  const freshOrder = [...runs].sort((a, b) => Number(b.key === REAL_STUDENT_ROLE) - Number(a.key === REAL_STUDENT_ROLE) || Number(realRoles.has(b.roleId)) - Number(realRoles.has(a.roleId)));
  for (const r of freshOrder) {
    if (fresh.size >= 4) break;
    if (r.shortlisted.length && !withIntros.has(r.roleId)) fresh.add(r.roleId);
  }
  const slots: Slot[] = runs.flatMap((r) => r.shortlisted.filter((c) => !isReal(c.studentId)).map((c) => ({ roleKey: r.key, roleId: r.roleId, c })));
  const open = slots.filter((s) => !fresh.has(s.roleId) && !withIntros.has(s.roleId));
  // The cap student: the sample student with the most open shortlists, counting intros they already have.
  const byStudent = new Map<string, Slot[]>();
  for (const s of open) byStudent.set(s.c.studentId, [...(byStudent.get(s.c.studentId) ?? []), s]);
  const scored = await Promise.all([...byStudent.entries()].map(async ([id, list]) => ({ id, list, have: await activeApproved(id) })));
  scored.sort((a, b) => b.list.length + b.have - (a.list.length + a.have));
  const cap = scored[0] ?? null;
  const capUsed: Slot[] = [];
  if (cap) {
    for (const s of cap.list) {
      if ((await activeApproved(cap.id)) >= 5) break;
      const fi = await requestIntro(s.c.id, "Your work on this looked close to what we need. Up for a short call?");
      await respondToIntro(fi.id, true);
      capUsed.push(s);
      log.push(`approved   ${s.roleKey} -> ${keyOf(s.c.studentId)} (cap student)`);
    }
    const n = await activeApproved(cap.id);
    console.log(`Cap student ${keyOf(cap.id)}: ${n} active intros${n < 5 ? " (fewer than five shortlists available, so the cap is not reached)" : " (at the five-intro cap)"}.`);
  }
  const used = new Set(capUsed.map((s) => s.c.id));
  const others = open.filter((s) => s.c.studentId !== cap?.id && !used.has(s.c.id));
  const plan: Array<"approved" | "requested" | "declined"> = ["approved", "requested", "approved", "declined", "requested", "approved"];
  const approvedIds: Array<{ introId: string; label: string }> = [];
  const touched = new Set<string>();
  let k = 0;
  for (const s of others) {
    const state = plan[k];
    if (!state) break;
    k++;
    touched.add(s.c.id);
    const fi = await requestIntro(s.c.id, k % 2 ? "We'd like to talk about the role." : undefined);
    if (state !== "requested") await respondToIntro(fi.id, state === "approved");
    if (state === "approved") approvedIds.push({ introId: fi.id, label: `${s.roleKey} -> ${keyOf(s.c.studentId)}` });
    log.push(`${state.padEnd(10)} ${s.roleKey} -> ${keyOf(s.c.studentId)}`);
  }
  // Check-ins on the approved intros (the offer is on the intro-states role).
  const steps: Array<(id: string) => Promise<string>> = [
    async (id) => {
      await submitCheckIn(id, "student", true, "Interesting problem space.");
      await submitCheckIn(id, "startup", true, "");
      await recordOutcome(id, "interviewed");
      return "both worth continuing, interviewed";
    },
    async (id) => {
      await submitCheckIn(id, "startup", false, "Timing does not work for them this cycle.");
      return "startup said not worth continuing (intro closed)";
    },
    async (id) => {
      await submitCheckIn(id, "student", true, "");
      return "student said worth continuing; waiting on the startup";
    },
  ];
  for (let i = 0; i < approvedIds.length && i < steps.length; i++) log.push(`check-in   ${approvedIds[i].label}: ${await steps[i](approvedIds[i].introId)}`);

  // Founder feedback on a few shortlisted sample candidates with no intro, including one reason that is not about the work.
  const fbTargets = others.filter((s) => !touched.has(s.c.id)).concat(capUsed.slice(0, 1));
  // The notes Patron keeps from them are fixed in fixtures/learning/sample-notes.json and marked as samples.
  const fbPlan = loadSampleNotes(ROOT).shortlist;
  for (let i = 0; i < fbPlan.length && i < fbTargets.length; i++) {
    const t = fbTargets[i];
    const r = await submitFeedback(t.c.id, fbPlan[i].verdict, fbPlan[i].reason, null, BATCH, { canned: fbPlan[i].answer, sample: true });
    log.push(`feedback   ${t.roleKey} -> ${keyOf(t.c.studentId)}: ${fbPlan[i].verdict}, usedInMatching=${r.usedInMatching}, ${r.notes?.length ?? 0} notes${r.why ? ` (${r.why})` : ""}`);
  }
  await seedSampleNotes(runs, { keyOf, isReal, log, prefer: statesRole?.r.roleId ?? null });
  await printSummary({ runs, notMatched, log, keyOf, isReal, t0, spend0, since, fresh });
}

type MatchedRun = { key: string; roleId: string; run: Awaited<ReturnType<typeof runMatch>>; shortlisted: Array<typeof candidates.$inferSelect> };

async function printSummary(o: { runs: MatchedRun[]; notMatched: Array<{ key: string; why: string }>; log: string[]; keyOf: (id: string) => string; isReal: (id: string) => boolean; t0: number; spend0: number; since: Date; fresh?: Set<string> }) {
  const { runs, notMatched, log, isReal, t0, spend0, since } = o;
  const realRoles = new Set(runs.filter((r) => r.shortlisted.some((c) => isReal(c.studentId))).map((r) => r.roleId));
  const withIntro = new Set((await db.select({ roleId: intros.roleId }).from(intros).where(inArray(intros.roleId, runs.map((r) => r.roleId).concat("-")))).map((r) => r.roleId));
  const fresh = o.fresh ?? new Set(runs.filter((r) => r.shortlisted.length && !withIntro.has(r.roleId)).map((r) => r.roleId));
  console.log("Intros and feedback:\n  " + (log.length ? log.join("\n  ") : "(none)"));

  const fresher = runs.filter((r) => fresh.has(r.roleId)).map((r) => r.key);
  const realHits = runs.filter((r) => realRoles.has(r.roleId)).map((r) => r.key);
  console.log(`Freshly matched with no intro requested: ${fresher.join("; ") || "none"}`);
  console.log(`Roles open and unmatched on purpose: ${LEAVE_UNMATCHED.join("; ")}`);
  if (notMatched.length) {
    console.log(`Roles NOT matched (left open with no run; re-run this seed after the quota resets or with billing on):`);
    for (const n of notMatched) console.log(`  ${n.key}: ${n.why}`);
  }
  console.log(`Real student shortlisted on: ${realHits.length ? realHits.join("; ") : "none"} (no intros created for them).`);

  const spend1 = await spendSoFar();
  const runCosts = runs.map((r) => r.run.costUsd);
  console.log(
    `Done in ${((Date.now() - t0) / 1000).toFixed(0)}s. Match runs: ${runs.length} done, ${notMatched.length} not matched, avg $${(runCosts.reduce((a, b) => a + b, 0) / Math.max(1, runs.length)).toFixed(4)}, max $${Math.max(0, ...runCosts).toFixed(4)}.`,
  );
  console.log(`${await callSummary(since)} Spend this script: $${(spend1 - spend0).toFixed(4)} (paid-tier equivalent; the free tier charges nothing). Total so far: $${spend1.toFixed(4)}.`);
}

/**
 * After a re-run, makes sure one role shows the demo's intro states with sample students only: approved with both
 * check-ins and a stage, requested, and declined. Uses the role with the most sample students shortlisted (never
 * the real student's demo role), counting the states its kept intros already show, and adds only what is missing.
 */
async function fillIntroStates(runs: MatchedRun[], kept: Array<typeof intros.$inferSelect>, o: { keyOf: (id: string) => string; isReal: (id: string) => boolean; log: string[] }) {
  const { keyOf, isReal, log } = o;
  const chk = kept.length ? await db.select().from(checkIns).where(inArray(checkIns.introId, kept.map((i) => i.id))) : [];
  const statesOf = (roleId: string) => {
    const mine = kept.filter((i) => i.roleId === roleId && !isReal(i.studentId));
    return {
      approved: mine.some((i) => (i.status === "approved" || i.status === "closed") && new Set(chk.filter((c) => c.introId === i.id && c.worthContinuing).map((c) => c.side)).size === 2),
      requested: mine.some((i) => i.status === "requested"),
      declined: mine.some((i) => i.status === "declined"),
    };
  };
  const pref = (k: string) => (INTRO_STATES_ROLES.indexOf(k) + 100) % 100;
  const ranked = runs
    .filter((r) => r.key !== REAL_STUDENT_ROLE)
    .map((r) => {
      const st = statesOf(r.roleId);
      return { r, st, n: Math.min(3, r.shortlisted.filter((c) => !isReal(c.studentId)).length), have: Number(st.approved) + Number(st.requested) + Number(st.declined) };
    })
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n || b.have - a.have || pref(a.r.key) - pref(b.r.key));
  const best = ranked[0];
  if (!best) {
    log.push("note       no matched role shortlisted a sample student, so no intro states were seeded");
    return;
  }
  const taken = new Set(kept.filter((i) => i.roleId === best.r.roleId).map((i) => i.studentId));
  const free = best.r.shortlisted.filter((c) => !isReal(c.studentId) && !taken.has(c.studentId));
  const missing = (["approved", "requested", "declined"] as const).filter((k) => !best.st[k]);
  for (const state of missing) {
    const c = free.shift();
    if (!c) break;
    const fi = await requestIntro(c.id, state === "approved" ? "Your work looked close to what we need. Up for a short call?" : undefined);
    if (state !== "requested") await respondToIntro(fi.id, state === "approved");
    log.push(`${state.padEnd(10)} ${best.r.key} -> ${keyOf(c.studentId)}`);
    if (state === "approved") {
      await submitCheckIn(fi.id, "student", true, "Good first call, they walked me through how the team works.");
      await submitCheckIn(fi.id, "startup", true, "Strong first conversation.");
      await recordOutcome(fi.id, "interviewed");
      log.push(`check-in   ${best.r.key} -> ${keyOf(c.studentId)}: both worth continuing, interviewed`);
    }
  }
  const after = missing.length ? statesOf(best.r.roleId) : best.st;
  const still = missing.filter((k) => !after[k] && !log.some((l) => l.startsWith(k.padEnd(10) + " " + best.r.key)));
  log.push(`note       intro states on ${best.r.key}${still.length ? `; missing ${still.join(", ")} (not enough sample students shortlisted)` : ": approved with check-ins, requested and declined are all shown"}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
