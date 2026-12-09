/**
 * Learning from what founders say, against real rows on the TEST database (TEST_DATABASE_URL), never the dev one.
 * Skipped when no test database is reachable. Models are stubbed; nothing here calls Gemini.
 */
import "../../src/core/env";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { draft, learnStub, type NoteAnswer } from "./helpers";

const TEST_URL = process.env.TEST_DATABASE_URL;
const DEV_URL = process.env.DATABASE_URL;

async function reachable(): Promise<boolean> {
  if (!TEST_URL || TEST_URL === DEV_URL) return false;
  try {
    const s = postgres(TEST_URL, { max: 1, connect_timeout: 3, onnotice: () => {} });
    await s`select 1`;
    await s.end();
    return true;
  } catch {
    return false;
  }
}
const ok = await reachable();
if (ok) process.env.DATABASE_URL = TEST_URL; // before the db client opens its pool

const P = "tst_l_";
/** Tables this feature adds: outcome_reasons and learning_notes. */
const NEW_TABLES = 2;
const spec = {
  summary: "Builds bookkeeping software.",
  outcomes: [],
  requirements: [
    { id: "r1", text: "Has built data pipelines that ran on a schedule", kind: "must", weight: 3, evidenceHint: "pipeline jobs" },
    { id: "r2", text: "Has shipped a product that real people used", kind: "nice", weight: 2, evidenceHint: "launched app" },
  ],
  greatLooksLike: [],
  notUsed: [],
};

describe.skipIf(!ok)("learning from founders (test database)", () => {
  let m: {
    db: typeof import("../../src/db/client")["db"];
    s: typeof import("../../src/db/schema/matching");
    p: typeof import("../../src/db/schema/profile");
    intros: typeof import("../../src/intros/intros");
    notes: typeof import("../../src/learning/notes");
    learn: typeof import("../../src/learning/learn");
    learned: typeof import("../../src/learning/learned");
    startups: typeof import("../../src/server/startups");
    store: typeof import("../../src/match/store");
    eq: typeof import("drizzle-orm")["eq"];
    like: typeof import("drizzle-orm")["like"];
    inArray: typeof import("drizzle-orm")["inArray"];
  };

  async function cleanup() {
    const { db, s, p, like, inArray } = m;
    const introIds = (await db.select({ id: s.intros.id }).from(s.intros).where(like(s.intros.roleId, `${P}%`))).map((r) => r.id);
    if (introIds.length) {
      await db.delete(s.checkIns).where(inArray(s.checkIns.introId, introIds));
      await db.delete(s.outcomes).where(inArray(s.outcomes.introId, introIds));
      await db.delete(s.outcomeReasons).where(inArray(s.outcomeReasons.introId, introIds));
    }
    await db.delete(s.intros).where(like(s.intros.roleId, `${P}%`));
    await db.delete(s.learningNotes).where(like(s.learningNotes.startupId, `${P}%`));
    await db.delete(s.founderFeedback).where(like(s.founderFeedback.roleId, `${P}%`));
    await db.delete(s.candidates).where(like(s.candidates.roleId, `${P}%`));
    await db.delete(s.matchRuns).where(like(s.matchRuns.roleId, `${P}%`));
    await db.delete(s.withdrawals).where(like(s.withdrawals.studentId, `${P}%`));
    await db.delete(s.roles).where(like(s.roles.id, `${P}%`));
    await db.delete(s.startups).where(like(s.startups.id, `${P}%`));
    for (const t of [p.evidence, p.artifacts, p.sources, p.graphNodes]) await db.delete(t).where(like(t.studentId, `${P}%`));
    await db.delete(p.students).where(like(p.students.id, `${P}%`));
  }

  beforeAll(async () => {
    const client = await import("../../src/db/client");
    await client.ready();
    // ready() only pushes when its core tables are missing, so add this feature's tables to the test database here.
    const have = await client.sqlClient()`select table_name from information_schema.tables where table_schema = 'public' and table_name in ('outcome_reasons', 'learning_notes')`;
    const col = await client.sqlClient()`select 1 from information_schema.columns where table_name = 'founder_feedback' and column_name = 'not_listed'`;
    if (have.length < NEW_TABLES || !col.length) await (await import("../../src/db/push")).pushSchemaNow();
    const orm = await import("drizzle-orm");
    m = {
      db: client.db,
      s: await import("../../src/db/schema/matching"),
      p: await import("../../src/db/schema/profile"),
      intros: await import("../../src/intros/intros"),
      notes: await import("../../src/learning/notes"),
      learn: await import("../../src/learning/learn"),
      learned: await import("../../src/learning/learned"),
      startups: await import("../../src/server/startups"),
      store: await import("../../src/match/store"),
      eq: orm.eq,
      like: orm.like,
      inArray: orm.inArray,
    };
    await cleanup();
  }, 120_000);

  afterAll(async () => {
    if (m) await cleanup();
  });

  async function seedStartup(id: string, roleCount = 1) {
    const startupId = P + id;
    await m.db.insert(m.s.startups).values({ id: startupId, name: `Ledgerline ${id}`, domain: `${id}.example`, oneLiner: "Bookkeeping", stage: "seed", industry: "Fintech", verified: true });
    const roleIds: string[] = [];
    for (let n = 0; n < roleCount; n++) {
      const roleId = `${P}role_${id}_${n}`;
      await m.db.insert(m.s.roles).values({ id: roleId, startupId, title: `Data Engineer ${n}`, type: "internship", location: "NYC", rawText: "x", spec: spec as never, status: "matched" });
      roleIds.push(roleId);
    }
    return { startupId, roleIds };
  }

  async function seedStudent(id: string, isSample = false) {
    const sid = P + id;
    await m.db.insert(m.p.students).values({
      id: sid,
      name: "Quinn Zephyrine",
      email: `quinn.${id}@example.edu`,
      classYear: 2028,
      major: "Computer Science",
      published: true,
      isSample,
      preferences: { openTo: ["internship", "full_time"], roleKinds: [], stages: [], domains: [], blockedCompanies: [], note: "" },
    } as never);
    return sid;
  }

  /** A shortlisted card and an intro in `status` at `stage` for this student and role. */
  async function seedIntro(roleId: string, startupId: string, studentId: string, status = "approved", stage = "none") {
    const runId = `${roleId}_${studentId}_run`;
    await m.db.insert(m.s.matchRuns).values({ id: runId, roleId, status: "done", finishedAt: new Date() });
    const candidateId = runId + "_cand";
    await m.db.insert(m.s.candidates).values({ id: candidateId, matchRunId: runId, roleId, studentId, alias: "Candidate A", rank: 1, score: 80, workFit: 80, verdict: "shortlisted", headline: "Built nightly data jobs.", why: [], gaps: [], requirementResults: [], previews: {} } as never);
    const introId = runId + "_intro";
    await m.db.insert(m.s.intros).values({ id: introId, candidateId, roleId, startupId, studentId, status, stage, respondedAt: status === "requested" ? null : new Date() });
    return introId;
  }

  const REASON = "They had never run a pipeline on a schedule, only one-off scripts";
  const NOTE_R1 = "This founder doesn't count one-off scripts as data pipelines that ran on a schedule.";
  const NOTE_SHIPPED = "This founder counts an internal tool that a real team used every week as a shipped product.";
  /** The writer: one reading note for REASON (a repeat when the company already has it), a broader note for praise. */
  const writer = (prompt: string): NoteAnswer => {
    const said = /What they said: (.*)/.exec(prompt)?.[1] ?? "";
    const known = new RegExp(`^(\\S+): ${NOTE_R1.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "m").exec(prompt)?.[1] ?? null;
    if (/one-off scripts/.test(said)) return { vague: false, notes: [draft({ requirementId: "r1", text: NOTE_R1, repeats: known })] };
    if (/internal tool/.test(said)) return { vague: false, notes: [draft({ direction: "broader", requirementId: "r2", text: NOTE_SHIPPED })] };
    if (/tests/.test(said)) return { vague: false, notes: [draft({ kind: "missing", text: "This founder needs people who have written tests for their data jobs.", suggestion: { action: "add", text: "Has written tests for data jobs" } })] };
    return { vague: true, notes: [] };
  };
  const notesOf = (startupId: string) => m.db.select().from(m.s.learningNotes).where(m.eq(m.s.learningNotes.startupId, startupId));

  it("a founder ends an intro after the interview: it closes, the founder keeps the reason, the student sees only who and when", async () => {
    const su = await seedStartup("end1");
    const stu = await seedStudent("end1_student");
    const introId = await seedIntro(su.roleIds[0], su.startupId, stu, "approved", "interviewed");
    const { ai } = learnStub(writer);
    const res = await m.intros.endIntro(ai, introId, "startup", REASON, { requirementId: "r1" });
    expect(res.line).toBe("Patron will read work this way in your searches from now on.");
    expect(res.notes?.map((n) => n.text)).toEqual([NOTE_R1]);
    const [i] = await m.db.select().from(m.s.intros).where(m.eq(m.s.intros.id, introId));
    expect(i.status).toBe("closed");
    expect(i.closedReason).toBe("startup ended it");
    const [why] = await m.db.select().from(m.s.outcomeReasons).where(m.eq(m.s.outcomeReasons.introId, introId));
    expect(why).toMatchObject({ kind: "ended", stage: "interviewed", endedBy: "startup", reason: REASON, requirementId: "r1", notListed: false });

    expect(why).toMatchObject({ usedInMatching: true, workCriterion: REASON });
    // The note belongs to the company and its role, with no trace of the student.
    const [note] = await notesOf(su.startupId);
    expect(note).toMatchObject({ roleId: su.roleIds[0], requirementId: "r1", requirementText: spec.requirements[0].text, kind: "reading", status: "on", sources: [{ kind: "ended", id: why.id }] });
    expect(JSON.stringify(note)).not.toContain(stu);

    const [founder] = await m.intros.getIntrosForStartup(su.startupId);
    expect(founder.ending).toMatchObject({ endedBy: "startup", stage: "interviewed", reason: REASON, requirementId: "r1", notListed: false, line: res.line });
    expect(founder.ending?.notes?.map((n) => n.text)).toEqual([NOTE_R1]);

    const [student] = await m.intros.getIntrosForStudent(stu);
    expect(student.ending).toEqual({ endedBy: "startup", stage: "interviewed" });
    const json = JSON.stringify(student);
    expect(json).not.toContain("one-off scripts");
    expect(json).not.toContain(NOTE_R1);
    expect(json).not.toContain("r1");
  });

  it("a student's decision or a closed role keeps no reason and no tag, so it can never count against them", async () => {
    const su = await seedStartup("end2", 2);
    const stu = await seedStudent("end2");
    const a = await seedIntro(su.roleIds[0], su.startupId, stu, "approved", "conversation");
    const b = await seedIntro(su.roleIds[1], su.startupId, stu, "approved", "none");
    const { ai, calls } = learnStub(writer);
    await m.intros.endIntro(ai, a, "student", "They took another offer", { requirementId: "r1" });
    await m.intros.endIntro(ai, b, "role_closed", "We filled it", { notListed: true });
    // Nothing to learn from, so nothing is asked.
    expect(calls).toHaveLength(0);
    expect(await notesOf(su.startupId)).toHaveLength(0);
    const rows = await m.db.select().from(m.s.outcomeReasons).where(m.inArray(m.s.outcomeReasons.introId, [a, b]));
    expect(rows.map((r) => [r.endedBy, r.reason, r.requirementId, r.notListed]).sort()).toEqual([
      ["role_closed", "", null, false],
      ["student", "", null, false],
    ]);
    const lines = (await m.intros.getIntrosForStudent(stu)).map((x) => x.ending);
    expect(lines).toContainEqual({ endedBy: "student", stage: "conversation" });
    expect(lines).toContainEqual({ endedBy: "role_closed", stage: "none" });
  });

  it("only an approved intro before a hire can end, and a tag for a requirement the role doesn't have is dropped", async () => {
    const su = await seedStartup("end3", 3);
    const stu = await seedStudent("end3");
    const { ai } = learnStub(writer);
    const requested = await seedIntro(su.roleIds[0], su.startupId, stu, "requested");
    await expect(m.intros.endIntro(ai, requested, "startup", "", {})).rejects.toThrow(/under way/);
    const hired = await seedIntro(su.roleIds[1], su.startupId, stu, "approved", "hired");
    await expect(m.intros.endIntro(ai, hired, "startup", "", {})).rejects.toThrow(/hire/);
    const c = await seedIntro(su.roleIds[2], su.startupId, stu, "approved", "conversation");
    const bare = await m.intros.endIntro(ai, c, "startup", "", { requirementId: "r9" });
    expect(bare.line).toBe("Saved. If you add what was missing in their work, Patron can learn from it.");
    // A reason added later updates the same row, and Patron learns from it then.
    await m.intros.endIntro(ai, c, "startup", REASON, { notListed: true });
    const [row] = await m.db.select().from(m.s.outcomeReasons).where(m.eq(m.s.outcomeReasons.introId, c));
    expect(row).toMatchObject({ reason: REASON, requirementId: null, notListed: true, stage: "conversation" });
    // "Something the role doesn't list yet" means no requirement, whatever the writer said.
    const [n] = await notesOf(su.startupId);
    expect(n).toMatchObject({ requirementId: null, sources: [{ kind: "ended", id: row.id }] });
  });

  it("ending an intro frees one of the student's five, and undo reopens it unless they've since filled them", async () => {
    const su = await seedStartup("cap", 7);
    const stu = await seedStudent("cap");
    const active: string[] = [];
    for (let n = 0; n < 5; n++) active.push(await seedIntro(su.roleIds[n], su.startupId, stu, "approved", "conversation"));
    const sixth = await seedIntro(su.roleIds[5], su.startupId, stu, "requested");
    await expect(m.intros.respondToIntro(sixth, true)).rejects.toThrow(/5 active/);
    const { ai } = learnStub(writer);
    await m.intros.endIntro(ai, active[0], "startup", REASON, {});
    expect(await notesOf(su.startupId)).toHaveLength(1);
    await m.intros.respondToIntro(sixth, true);
    // Five again, so undoing the ending can't reopen it: it stays closed, and the founder is told why.
    await m.intros.undoEnding(active[0]);
    const [kept] = await m.db.select().from(m.s.intros).where(m.eq(m.s.intros.id, active[0]));
    expect(kept.status).toBe("closed");
    expect(kept.closedReason).toBe(m.intros.ENDING_UNDONE_AT_CAP);
    expect(await m.db.select().from(m.s.outcomeReasons).where(m.eq(m.s.outcomeReasons.introId, active[0]))).toHaveLength(0);
    // The reason went with the ending, and so did the note it alone made.
    expect(await notesOf(su.startupId)).toHaveLength(0);
    const view = (await m.intros.getIntrosForStartup(su.startupId)).find((v) => v.id === active[0])!;
    expect(view.ending).toBeNull();
    expect(view.closedNote).toBe(m.intros.HIRE_UNDONE_AT_CAP_LINE);

    // With a slot free, undo reopens it.
    await m.intros.endIntro(ai, active[1], "role_closed", "", {});
    const seventh = await seedIntro(su.roleIds[6], su.startupId, stu, "approved", "none");
    await m.intros.endIntro(ai, seventh, "startup", "", {});
    await m.intros.undoEnding(active[1]);
    const [back] = await m.db.select().from(m.s.intros).where(m.eq(m.s.intros.id, active[1]));
    expect(back).toMatchObject({ status: "approved", closedReason: null });
  });

  async function addNote(startupId: string, p: Record<string, unknown>) {
    const id = `${P}note_${Math.random().toString(36).slice(2, 10)}`;
    await m.db.insert(m.s.learningNotes).values({ id, startupId, kind: "reading", direction: "stricter", status: "on", text: "This founder reads work this way.", sources: [{ kind: "feedback", id: "x" }], ...p } as never);
    return id;
  }

  it("a search reads its own company's notes and never another company's", async () => {
    const a = await seedStartup("notesa", 2);
    const b = await seedStartup("notesb", 1);
    const stu = await seedStudent("notes");
    const r1 = spec.requirements[0].text;
    await addNote(a.startupId, { roleId: a.roleIds[0], requirementId: "r1", requirementText: r1, text: "This founder doesn't count a one-off script as a scheduled pipeline." });
    await addNote(a.startupId, { roleId: a.roleIds[1], text: "This founder doesn't count a class project as shipped unless people outside the class used it." });
    await addNote(a.startupId, { roleId: a.roleIds[1], status: "off", text: "This founder note is switched off." });
    await addNote(a.startupId, { roleId: a.roleIds[0], kind: "missing", status: "open", text: "This founder wants something the role doesn't list." });
    // A shortlist reason reaches a search only as a note, so this one, saved before notes existed, isn't read.
    const runId = `${a.roleIds[0]}_fb_run`;
    await m.db.insert(m.s.matchRuns).values({ id: runId, roleId: a.roleIds[0], status: "done", finishedAt: new Date() });
    await m.db.insert(m.s.founderFeedback).values({ id: `${P}fb_1`, candidateId: `${runId}_cand`, roleId: a.roleIds[0], studentId: stu, verdict: "not_a_fit", reason: "Only ran scripts by hand", usedInMatching: true, workCriterion: "Ran pipelines by hand only" });

    const roleA = { id: a.roleIds[0], startupId: a.startupId, spec: spec as never };
    const inA = await m.notes.searchInputs(roleA);
    expect(inA.feedback).toEqual([{ requirementId: "r1", reason: "This founder doesn't count a one-off script as a scheduled pipeline.", sample: false }]);
    expect(inA.companyNotes).toEqual([{ text: "This founder doesn't count a class project as shipped unless people outside the class used it.", sample: false }]);
    expect(inA.noteIds).toHaveLength(2);

    const inB = await m.notes.searchInputs({ id: b.roleIds[0], startupId: b.startupId, spec: spec as never });
    expect(inB).toEqual({ feedback: [], companyNotes: [], noteIds: [] });
  });

  /** A shortlisted card for this student, with no intro. */
  async function seedCard(roleId: string, studentId: string) {
    const runId = `${roleId}_${studentId}_card`;
    await m.db.insert(m.s.matchRuns).values({ id: runId, roleId, status: "done", finishedAt: new Date() });
    const candidateId = runId + "_c";
    await m.db.insert(m.s.candidates).values({ id: candidateId, matchRunId: runId, roleId, studentId, alias: "Candidate B", rank: 1, score: 80, workFit: 80, verdict: "shortlisted", headline: "Built nightly data jobs.", why: [], gaps: [], requirementResults: [], previews: {} } as never);
    return candidateId;
  }

  it("shortlist answers teach Patron either way, and saying the same thing twice adds to one note", async () => {
    const su = await seedStartup("fb", 2);
    const s1 = await seedStudent("fb1");
    const s2 = await seedStudent("fb2");
    const s3 = await seedStudent("fb3");
    const { ai } = learnStub(writer);
    const pass = await m.intros.submitFeedback(ai, await seedCard(su.roleIds[0], s1), "not_a_fit", REASON, "r1");
    expect(pass).toMatchObject({ usedInMatching: true, line: "Patron will read work this way in your searches from now on." });
    const yes = await m.intros.submitFeedback(ai, await seedCard(su.roleIds[1], s2), "would_interview", "They'd built an internal tool a real team used every week");
    expect(yes).toMatchObject({ usedInMatching: true, line: "Patron will count work like this in your searches from now on." });
    const again = await m.intros.submitFeedback(ai, await seedCard(su.roleIds[1], s3), "not_a_fit", REASON);
    expect(again.line).toBe("You've told Patron this before, so it's already using it.");
    const rows = await notesOf(su.startupId);
    expect(rows.map((r) => [r.text, r.sources.length]).sort()).toEqual([
      [NOTE_SHIPPED, 1],
      [NOTE_R1, 2],
    ]);
    // Role 1's search reads the shortlist note under r1; role 2 reads both as company notes or its own.
    const one = await m.notes.searchInputs({ id: su.roleIds[0], startupId: su.startupId, spec: spec as never });
    expect(one.feedback).toEqual([{ requirementId: "r1", reason: NOTE_R1, sample: false }]);
    expect(one.companyNotes).toEqual([{ text: NOTE_SHIPPED, sample: false }]);
    // Changing an answer takes it back out of the notes first.
    const c1 = (await m.db.select().from(m.s.candidates).where(m.eq(m.s.candidates.studentId, s1)))[0].id;
    await m.intros.submitFeedback(ai, c1, "not_a_fit", "");
    expect((await notesOf(su.startupId)).find((n) => n.text === NOTE_R1)?.sources).toHaveLength(1);
  });

  it("a reason about who someone is, grades or school changes nothing, and a mixed one keeps only its work part", async () => {
    const su = await seedStartup("zero", 1);
    const { ai, count, calls } = learnStub(writer);
    const before = await m.notes.searchInputs({ id: su.roleIds[0], startupId: su.startupId, spec: spec as never });
    for (const [n, reason] of ["Not a culture fit, felt too young", "Went to a top school, so not hungry enough", "Their GPA was too low for us", "No women on this team"].entries()) {
      const stu = await seedStudent(`zero${n}`);
      const r = await m.intros.submitFeedback(ai, await seedCard(su.roleIds[0], stu), "not_a_fit", reason);
      expect(r.usedInMatching).toBe(false);
      expect(r.line).toMatch(/^Saved, but not used in matching\./);
    }
    expect(count("learn:note")).toBe(0);
    expect(await notesOf(su.startupId)).toHaveLength(0);
    expect(await m.notes.searchInputs({ id: su.roleIds[0], startupId: su.startupId, spec: spec as never })).toEqual(before);

    const stu = await seedStudent("zeromix");
    const mixed = await m.intros.submitFeedback(ai, await seedCard(su.roleIds[0], stu), "not_a_fit", `${REASON}, and too young for us`);
    expect(mixed.usedInMatching).toBe(true);
    expect(mixed.why).toMatch(/Age/);
    expect(mixed.line).toContain("Age");
    const written = calls.filter((c) => c.purpose === "learn:note");
    expect(written).toHaveLength(1);
    expect(written[0].prompt).not.toMatch(/young/);
  });

  it("an outcome with no reason teaches nothing, however far it got", async () => {
    const su = await seedStartup("bare", 3);
    const stu = await seedStudent("bare");
    const { ai, calls } = learnStub(writer);
    for (let n = 0; n < 3; n++) {
      const id = await seedIntro(su.roleIds[n], su.startupId, stu, "approved", "none");
      await m.intros.recordOutcome(id, "offer");
      await m.intros.endIntro(ai, id, "startup", "", {});
    }
    expect(calls).toHaveLength(0);
    expect(await notesOf(su.startupId)).toHaveLength(0);
  });

  it("what one company says about a student never reaches another company's search", async () => {
    const a = await seedStartup("wallA", 1);
    const b = await seedStartup("wallB", 1);
    const stu = await seedStudent("wall");
    const { ai } = learnStub(writer);
    await m.intros.submitFeedback(ai, await seedCard(a.roleIds[0], stu), "not_a_fit", REASON, "r1");
    const other = await seedStartup("wallA2", 1);
    await m.intros.endIntro(ai, await seedIntro(other.roleIds[0], other.startupId, stu, "approved", "interviewed"), "startup", REASON, {});
    expect(await m.notes.searchInputs({ id: b.roleIds[0], startupId: b.startupId, spec: spec as never })).toEqual({ feedback: [], companyNotes: [], noteIds: [] });
    const poolA = (await m.store.loadPool(a.roleIds[0])).find((p) => p.id === stu)!;
    const poolB = (await m.store.loadPool(b.roleIds[0])).find((p) => p.id === stu)!;
    expect(poolA.founderPassedOnRole).toBe(true);
    expect(poolB.founderPassedOnRole).toBe(false);
  });

  it("a hire's reason makes a note, and undoing the hire takes it back", async () => {
    const su = await seedStartup("hire", 2);
    const stu = await seedStudent("hire");
    const { ai } = learnStub(writer);
    const early = await seedIntro(su.roleIds[0], su.startupId, stu, "approved", "interviewed");
    await expect(m.intros.saveHireReason(ai, early, "They'd built an internal tool a real team used every week")).rejects.toThrow(/hire/);
    const id = await seedIntro(su.roleIds[1], su.startupId, stu, "approved", "offer");
    await m.intros.recordOutcome(id, "hired");
    const [asked] = (await m.intros.getIntrosForStartup(su.startupId)).filter((v) => v.id === id);
    expect(asked.hire).toMatchObject({ asked: false, reason: "" });
    const r = await m.intros.saveHireReason(ai, id, "They'd built an internal tool a real team used every week", { requirementId: "r2" });
    expect(r.line).toBe("Patron will count work like this in your searches from now on.");
    const [view] = (await m.intros.getIntrosForStartup(su.startupId)).filter((v) => v.id === id);
    expect(view.hire).toMatchObject({ asked: true, requirementId: "r2", line: r.line });
    expect(view.hire?.notes.map((n) => n.text)).toEqual([NOTE_SHIPPED]);
    expect(JSON.stringify(await m.intros.getIntrosForStudent(stu))).not.toContain("internal tool");
    await m.intros.undoOutcome(id);
    expect(await notesOf(su.startupId)).toHaveLength(0);
    expect(await m.db.select().from(m.s.outcomeReasons).where(m.eq(m.s.outcomeReasons.introId, id))).toHaveLength(0);
  });

  it("a founder's edit is screened like Patron's own words, and an edited note stays when its reason goes", async () => {
    const su = await seedStartup("edit", 1);
    const stu = await seedStudent("edit");
    const { ai } = learnStub(writer);
    const introId = await seedIntro(su.roleIds[0], su.startupId, stu, "approved", "interviewed");
    await m.intros.endIntro(ai, introId, "startup", REASON, { requirementId: "r1" });
    const [n] = await notesOf(su.startupId);
    await expect(m.learn.editNote(ai, n.id, "This founder wants no women on the data team.")).rejects.toThrow(/^Patron can't use this note\./);
    await expect(m.learn.editNote(ai, n.id, "This founder liked how Quinn ran pipelines on a schedule.")).rejects.toThrow(/identifying term/);
    await expect(m.learn.editNote(ai, n.id, "This founder wants people who are young and keen on pipelines.")).rejects.toThrow(/^Patron can't use this note\./);
    expect((await notesOf(su.startupId))[0].text).toBe(NOTE_R1);
    const edited = await m.learn.editNote(ai, n.id, "This founder only counts pipelines that ran on a schedule for weeks.");
    expect(edited).toMatchObject({ text: "This founder only counts pipelines that ran on a schedule for weeks.", edited: true });
    await m.learn.setNoteOn(n.id, false);
    expect((await m.notes.searchInputs({ id: su.roleIds[0], startupId: su.startupId, spec: spec as never })).feedback).toEqual([]);
    await m.intros.undoEnding(introId);
    expect(await notesOf(su.startupId)).toMatchObject([{ id: n.id, sources: [], edited: true, status: "off" }]);
  });

  it("a busy model saves the reason unused and says so", async () => {
    const su = await seedStartup("busy", 1);
    const stu = await seedStudent("busy");
    const busy = {
      async embed() {
        return [];
      },
      async json() {
        const e = new Error("Patron's model is busy right now.");
        e.name = "ModelBusyError";
        throw e;
      },
    } as never;
    const r = await m.intros.submitFeedback(busy, await seedCard(su.roleIds[0], stu), "not_a_fit", REASON);
    expect(r).toMatchObject({ usedInMatching: false, line: "Patron could not check this reason right now, so it is saved but not used in matching." });
    expect(await notesOf(su.startupId)).toHaveLength(0);
  });

  it("a suggestion only changes the role when the founder adds it", async () => {
    const su = await seedStartup("sugg", 1);
    const stu = await seedStudent("sugg");
    const { ai } = learnStub(writer);
    const r = await m.intros.submitFeedback(ai, await seedCard(su.roleIds[0], stu), "not_a_fit", "They had never written tests for anything");
    expect(r.line).toBe("Your role doesn't ask for this yet. Add it as a requirement?");
    const [n] = await notesOf(su.startupId);
    expect(n).toMatchObject({ kind: "missing", status: "open" });
    // Not a reading note, so no search reads it.
    expect(await m.notes.searchInputs({ id: su.roleIds[0], startupId: su.startupId, spec: spec as never })).toEqual({ feedback: [], companyNotes: [], noteIds: [] });
    m.startups.__setAi(ai);
    await m.startups.applySuggestion(n.id);
    const [role] = await m.db.select().from(m.s.roles).where(m.eq(m.s.roles.id, su.roleIds[0]));
    expect((role.spec as typeof spec).requirements.at(-1)).toMatchObject({ id: "r3", text: "Has written tests for data jobs", kind: "nice", weight: 2 });
    expect((await notesOf(su.startupId))[0].status).toBe("applied");
    await expect(m.startups.applySuggestion(n.id)).rejects.toThrow(/already answered/);
  });

  it("the learned page shows a company its own notes by status, what it wrote, and reasons Patron couldn't read", async () => {
    const su = await seedStartup("page", 2);
    const other = await seedStartup("pageOther", 1);
    const kept = await seedStudent("page1");
    const gone = await seedStudent("page2");
    const later = await seedStudent("page3");
    const { ai } = learnStub(writer);
    await m.intros.submitFeedback(ai, await seedCard(su.roleIds[0], kept), "not_a_fit", REASON, "r1");
    await m.intros.submitFeedback(ai, await seedCard(su.roleIds[0], gone), "not_a_fit", `${REASON}, really`, "r1");
    await m.intros.submitFeedback(ai, await seedCard(su.roleIds[1], kept), "not_a_fit", "They had never written tests for anything");
    await m.intros.submitFeedback(ai, await seedCard(other.roleIds[0], kept), "would_interview", "They'd built an internal tool a real team used every week");
    const busy = {
      async embed() {
        return [];
      },
      async json() {
        const e = new Error("busy");
        e.name = "ModelBusyError";
        throw e;
      },
    } as never;
    const busyCard = await seedCard(su.roleIds[1], later);
    await m.intros.submitFeedback(busy, busyCard, "not_a_fit", "They'd only ever built tools for themselves");
    // One of them withdraws: what the founder wrote about them goes from the page, the note stays.
    await m.db.insert(m.s.withdrawals).values({ id: `wd_${gone}`, studentId: gone, startupId: su.startupId });

    let page = await m.learned.learnedFor(su.startupId);
    expect(page.on.map((x) => [x.note.text, x.note.timesSaid, x.wrote])).toEqual([[NOTE_R1, 2, [REASON]]]);
    expect(page.suggestions.map((x) => x.note.suggestion)).toEqual([{ action: "add", text: "Has written tests for data jobs" }]);
    expect(page.off).toEqual([]);
    expect(page.unread).toMatchObject([{ kind: "feedback", reason: "They'd only ever built tools for themselves", roleTitle: "Data Engineer 1" }]);
    expect(JSON.stringify(page)).not.toContain("internal tool");
    expect(JSON.stringify(page)).not.toContain("really");

    await m.learn.setNoteOn(page.on[0].note.id, false);
    page = await m.learned.learnedFor(su.startupId);
    expect(page.on).toEqual([]);
    expect(page.off.map((x) => x.note.text)).toEqual([NOTE_R1]);

    // Learning from it now, once the model answers, makes the note and clears the reason from the list.
    m.startups.__setAi(learnStub(() => ({ vague: false, notes: [draft({ requirementId: "r2", text: "This founder doesn't count tools only the builder used as shipped work." })] })).ai);
    const fb = (await m.db.select().from(m.s.founderFeedback).where(m.eq(m.s.founderFeedback.candidateId, busyCard)))[0];
    const again = await m.startups.learnAgain({ kind: "feedback", id: fb.id });
    expect(again.line).toBe("Patron will read work this way in your searches from now on.");
    page = await m.learned.learnedFor(su.startupId);
    expect(page.unread).toEqual([]);
    expect(page.on.map((x) => x.note.text)).toEqual(["This founder doesn't count tools only the builder used as shipped work."]);
    expect((await m.learned.roleNotesFor(su.roleIds[1])).map((n) => n.requirementId)).toEqual(["r2"]);
  });

  it("a suggestion counts as added once a saved role does what it asks, however the founder got there", async () => {
    const su = await seedStartup("settle", 1);
    const roleId = su.roleIds[0];
    const mk = async (id: string, p: Partial<typeof m.s.learningNotes.$inferInsert>) =>
      m.db.insert(m.s.learningNotes).values({ id: `${P}${id}`, startupId: su.startupId, roleId, direction: "stricter", status: "open", sources: [], kind: "missing", text: "This founder needs it.", ...p });
    await mk("add", { suggestion: { action: "add", text: "Has written tests for data jobs" } });
    await mk("must", { kind: "emphasis", requirementId: "r2", requirementText: spec.requirements[1].text, suggestion: { action: "must", text: null } });
    await mk("odd", { suggestion: { action: "add", text: "Has worked only with women" } });
    m.startups.__setAi(learnStub().ai);
    const status = async () => Object.fromEntries((await notesOf(su.startupId)).map((n) => [n.id.slice(P.length), n.status]));

    // A save that doesn't do what they ask leaves them open.
    await m.startups.updateRole(roleId, { title: "Data Engineer, again" });
    await m.startups.updateRole(roleId, { spec: { ...spec, summary: "Still data." } as never });
    expect(await status()).toEqual({ add: "open", must: "open", odd: "open" });

    // The founder's own edit, from the role editor, settles them.
    const reqs = [...spec.requirements.map((q) => (q.id === "r2" ? { ...q, kind: "must" as const } : q)), { id: "new-1", text: "Has written tests for data jobs", kind: "nice" as const, weight: 2, evidenceHint: "" }];
    await m.startups.updateRole(roleId, { spec: { ...spec, requirements: reqs } as never });
    expect(await status()).toEqual({ add: "applied", must: "applied", odd: "open" });

    // Words the guard sets aside never reach the role, so the suggestion stays open and the founder is told.
    await expect(m.startups.applySuggestion(`${P}odd`)).rejects.toThrow(/couldn't add this/);
    expect((await status()).odd).toBe("open");
    const [role] = await m.db.select().from(m.s.roles).where(m.eq(m.s.roles.id, roleId));
    expect((role.spec as typeof spec).requirements.map((q) => q.text)).not.toContain("Has worked only with women");
  });

  it("the seed's sample notes come from the fixture with no writer call, are read only for sample students, and stay apart from real notes", async () => {
    const { loadSampleNotes } = await import("../../src/learning/samples");
    const fx = loadSampleNotes();
    const su = await seedStartup("sample", 2);
    const stu = await seedStudent("sample1");
    const other = await seedStudent("sample2");
    // The writer, if asked, says the real reason repeats the sample note. It must not be offered that note at all.
    let sampleId = "";
    const { ai, count, calls } = learnStub(() => ({ vague: false, notes: [draft({ text: fx.ended.answer.notes[0].text, repeats: sampleId })] }));
    const introId = await seedIntro(su.roleIds[0], su.startupId, stu, "approved", "interviewed");
    const r = await m.intros.endIntro(ai, introId, "startup", fx.ended.reason, { requirementId: "r1" }, { canned: fx.ended.answer, sample: true });
    expect(count("learn:note")).toBe(0);
    expect(r.notes?.map((n) => [n.kind, n.sample, n.timesSaid])).toEqual([
      ["reading", true, 1],
      ["missing", true, 1],
    ]);
    const [why] = await m.db.select().from(m.s.outcomeReasons).where(m.eq(m.s.outcomeReasons.introId, introId));
    const reading = (await notesOf(su.startupId)).find((n) => n.kind === "reading")!;
    expect(reading.sources).toEqual([
      { kind: "ended", id: why.id },
      { kind: "seed", id: why.id },
    ]);
    expect(reading.requirementId).toBe("r1");
    sampleId = reading.id;
    const read = await m.notes.searchInputs({ id: su.roleIds[0], startupId: su.startupId, spec: spec as never });
    expect(read.feedback).toEqual([{ requirementId: "r1", reason: fx.ended.answer.notes[0].text, sample: true }]);

    // A real founder saying the same thing gets a real note of their own, and the sample note doesn't take it over.
    await m.intros.submitFeedback(ai, await seedCard(su.roleIds[1], other), "not_a_fit", fx.ended.reason);
    expect(count("learn:note")).toBe(1);
    expect(calls.find((c) => c.purpose === "learn:note")?.prompt).not.toContain(sampleId);
    const all = await notesOf(su.startupId);
    expect(all.filter((n) => n.text === fx.ended.answer.notes[0].text).map((n) => m.notes.isSampleNote(n)).sort()).toEqual([false, true]);

    // Taking the made-up reason back takes its sample notes with it.
    await m.intros.undoEnding(introId);
    expect((await notesOf(su.startupId)).map((n) => m.notes.isSampleNote(n))).toEqual([false]);
  });
});
