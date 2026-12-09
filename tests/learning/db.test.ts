/**
 * Learning from what founders say, against real rows on the TEST database (TEST_DATABASE_URL), never the dev one.
 * Skipped when no test database is reachable. Models are stubbed; nothing here calls Gemini.
 */
import "../../src/core/env";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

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
    if (have.length < NEW_TABLES) await (await import("../../src/db/push")).pushSchemaNow();
    const orm = await import("drizzle-orm");
    m = {
      db: client.db,
      s: await import("../../src/db/schema/matching"),
      p: await import("../../src/db/schema/profile"),
      intros: await import("../../src/intros/intros"),
      notes: await import("../../src/learning/notes"),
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

  it("a founder ends an intro after the interview: it closes, the founder keeps the reason, the student sees only who and when", async () => {
    const su = await seedStartup("end1");
    const stu = await seedStudent("end1");
    const introId = await seedIntro(su.roleIds[0], su.startupId, stu, "approved", "interviewed");
    await m.intros.endIntro(introId, "startup", REASON, { requirementId: "r1" });
    const [i] = await m.db.select().from(m.s.intros).where(m.eq(m.s.intros.id, introId));
    expect(i.status).toBe("closed");
    expect(i.closedReason).toBe("startup ended it");
    const [why] = await m.db.select().from(m.s.outcomeReasons).where(m.eq(m.s.outcomeReasons.introId, introId));
    expect(why).toMatchObject({ kind: "ended", stage: "interviewed", endedBy: "startup", reason: REASON, requirementId: "r1", notListed: false });

    const [founder] = await m.intros.getIntrosForStartup(su.startupId);
    expect(founder.ending).toEqual({ endedBy: "startup", stage: "interviewed", reason: REASON, requirementId: "r1", notListed: false });

    const [student] = await m.intros.getIntrosForStudent(stu);
    expect(student.ending).toEqual({ endedBy: "startup", stage: "interviewed" });
    const json = JSON.stringify(student);
    expect(json).not.toContain("one-off scripts");
    expect(json).not.toContain("r1");
  });

  it("a student's decision or a closed role keeps no reason and no tag, so it can never count against them", async () => {
    const su = await seedStartup("end2", 2);
    const stu = await seedStudent("end2");
    const a = await seedIntro(su.roleIds[0], su.startupId, stu, "approved", "conversation");
    const b = await seedIntro(su.roleIds[1], su.startupId, stu, "approved", "none");
    await m.intros.endIntro(a, "student", "They took another offer", { requirementId: "r1" });
    await m.intros.endIntro(b, "role_closed", "We filled it", { notListed: true });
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
    const requested = await seedIntro(su.roleIds[0], su.startupId, stu, "requested");
    await expect(m.intros.endIntro(requested, "startup", "", {})).rejects.toThrow(/under way/);
    const hired = await seedIntro(su.roleIds[1], su.startupId, stu, "approved", "hired");
    await expect(m.intros.endIntro(hired, "startup", "", {})).rejects.toThrow(/hire/);
    const c = await seedIntro(su.roleIds[2], su.startupId, stu, "approved", "conversation");
    await m.intros.endIntro(c, "startup", "", { requirementId: "r9" });
    // A reason added later updates the same row.
    await m.intros.endIntro(c, "startup", REASON, { notListed: true });
    const [row] = await m.db.select().from(m.s.outcomeReasons).where(m.eq(m.s.outcomeReasons.introId, c));
    expect(row).toMatchObject({ reason: REASON, requirementId: null, notListed: true, stage: "conversation" });
  });

  it("ending an intro frees one of the student's five, and undo reopens it unless they've since filled them", async () => {
    const su = await seedStartup("cap", 7);
    const stu = await seedStudent("cap");
    const active: string[] = [];
    for (let n = 0; n < 5; n++) active.push(await seedIntro(su.roleIds[n], su.startupId, stu, "approved", "conversation"));
    const sixth = await seedIntro(su.roleIds[5], su.startupId, stu, "requested");
    await expect(m.intros.respondToIntro(sixth, true)).rejects.toThrow(/5 active/);
    await m.intros.endIntro(active[0], "startup", REASON, {});
    await m.intros.respondToIntro(sixth, true);
    // Five again, so undoing the ending can't reopen it: it stays closed, and the founder is told why.
    await m.intros.undoEnding(active[0]);
    const [kept] = await m.db.select().from(m.s.intros).where(m.eq(m.s.intros.id, active[0]));
    expect(kept.status).toBe("closed");
    expect(kept.closedReason).toBe(m.intros.ENDING_UNDONE_AT_CAP);
    expect(await m.db.select().from(m.s.outcomeReasons).where(m.eq(m.s.outcomeReasons.introId, active[0]))).toHaveLength(0);
    const view = (await m.intros.getIntrosForStartup(su.startupId)).find((v) => v.id === active[0])!;
    expect(view.ending).toBeNull();
    expect(view.closedNote).toBe(m.intros.HIRE_UNDONE_AT_CAP_LINE);

    // With a slot free, undo reopens it.
    await m.intros.endIntro(active[1], "role_closed", "", {});
    const seventh = await seedIntro(su.roleIds[6], su.startupId, stu, "approved", "none");
    await m.intros.endIntro(seventh, "startup", "", {});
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
    // This role's earlier "not a fit" reason still comes first, as it always has.
    const runId = `${a.roleIds[0]}_fb_run`;
    await m.db.insert(m.s.matchRuns).values({ id: runId, roleId: a.roleIds[0], status: "done", finishedAt: new Date() });
    await m.db.insert(m.s.founderFeedback).values({ id: `${P}fb_1`, candidateId: `${runId}_cand`, roleId: a.roleIds[0], studentId: stu, verdict: "not_a_fit", reason: "Only ran scripts by hand", usedInMatching: true, workCriterion: "Ran pipelines by hand only" });

    const roleA = { id: a.roleIds[0], startupId: a.startupId, spec: spec as never };
    const inA = await m.notes.searchInputs(roleA);
    expect(inA.feedback).toEqual([
      { requirementId: null, reason: "Ran pipelines by hand only" },
      { requirementId: "r1", reason: "This founder doesn't count a one-off script as a scheduled pipeline.", sample: false },
    ]);
    expect(inA.companyNotes).toEqual([{ text: "This founder doesn't count a class project as shipped unless people outside the class used it.", sample: false }]);
    expect(inA.noteIds).toHaveLength(2);

    const inB = await m.notes.searchInputs({ id: b.roleIds[0], startupId: b.startupId, spec: spec as never });
    expect(inB).toEqual({ feedback: [], companyNotes: [], noteIds: [] });
  });
});
