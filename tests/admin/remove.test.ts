/**
 * Remove and put back on the TEST database (TEST_DATABASE_URL), never the dev one. Skipped when no test database is
 * reachable. Every row here is made up and carries the tsad_ marker. No model calls: nothing builds a profile, and the
 * one search attempt is refused before it starts.
 */
import "../../src/core/env";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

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

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));

// Every made-up row carries this marker. Students and startups keep the real id prefixes the admin actions accept.
const P = "tsad_";
const STU = `stu_${P}`;
const SU = `su_${P}`;
const spec = {
  summary: "Builds bookkeeping software.",
  outcomes: [],
  requirements: [{ id: "r1", text: "Has built data pipelines that ran on a schedule", kind: "must", weight: 3, evidenceHint: "pipeline jobs" }],
  greatLooksLike: [],
  notUsed: [],
};

describe.skipIf(!ok)("remove and put back (test database)", () => {
  let m: {
    db: typeof import("../../src/db/client")["db"];
    s: typeof import("../../src/db/schema");
    orm: typeof import("drizzle-orm");
    admin: typeof import("../../src/server/admin");
    actions: typeof import("../../src/app/admin/actions");
    owner: typeof import("../../src/server/ownership");
    startups: typeof import("../../src/server/startups");
    students: typeof import("../../src/profile/service");
    store: typeof import("../../src/match/store");
    run: typeof import("../../src/match/run");
    intros: typeof import("../../src/intros/intros");
    ocs: typeof import("../../src/server/ocs");
    directory: typeof import("../../src/lib/directory");
  };

  async function cleanup() {
    const { db, s, orm } = m;
    const like = orm.like;
    const introIds = (await db.select({ id: s.intros.id }).from(s.intros).where(like(s.intros.roleId, `${P}%`))).map((r) => r.id);
    if (introIds.length) {
      await db.delete(s.checkIns).where(orm.inArray(s.checkIns.introId, introIds));
      await db.delete(s.outcomes).where(orm.inArray(s.outcomes.introId, introIds));
    }
    await db.delete(s.intros).where(like(s.intros.roleId, `${P}%`));
    await db.delete(s.candidates).where(like(s.candidates.roleId, `${P}%`));
    await db.delete(s.matchRuns).where(like(s.matchRuns.roleId, `${P}%`));
    await db.delete(s.viewLogs).where(like(s.viewLogs.roleId, `${P}%`));
    await db.delete(s.roles).where(like(s.roles.id, `${P}%`));
    await db.delete(s.startups).where(like(s.startups.id, `${SU}%`));
    for (const t of [s.evidence, s.artifacts, s.sources, s.graphNodes]) await db.delete(t).where(like(t.studentId, `${STU}%`));
    await db.delete(s.students).where(like(s.students.id, `${STU}%`));
    await db.delete(s.adminActions).where(orm.or(like(s.adminActions.subjectId, `${STU}%`), like(s.adminActions.subjectId, `${SU}%`)));
  }

  beforeAll(async () => {
    const client = await import("../../src/db/client");
    await client.ready();
    m = {
      db: client.db,
      s: await import("../../src/db/schema"),
      orm: await import("drizzle-orm"),
      admin: await import("../../src/server/admin"),
      actions: await import("../../src/app/admin/actions"),
      owner: await import("../../src/server/ownership"),
      startups: await import("../../src/server/startups"),
      students: await import("../../src/profile/service"),
      store: await import("../../src/match/store"),
      run: await import("../../src/match/run"),
      intros: await import("../../src/intros/intros"),
      ocs: await import("../../src/server/ocs"),
      directory: await import("../../src/lib/directory"),
    };
    await cleanup();
  }, 120_000);

  afterAll(async () => {
    if (m) await cleanup();
    vi.unstubAllEnvs();
  });

  async function seedStartup(id: string) {
    await m.db.insert(m.s.startups).values({ id: SU + id, name: `Tallyloft ${id}`, domain: `${id}.example`, oneLiner: "Bookkeeping", stage: "series_b", industry: "Fintech", verified: true, isSample: true });
    await m.db.insert(m.s.roles).values({ id: P + "role_" + id, startupId: SU + id, title: "Data Engineer", type: "internship", location: "NYC", rawText: "x", spec: spec as never, status: "matched" });
    return { startupId: SU + id, roleId: P + "role_" + id };
  }

  async function seedStudent(id: string) {
    const sid = STU + id;
    await m.db.insert(m.s.students).values({
      id: sid,
      name: "Wren Ostrava",
      email: `wren.${id}@example.edu`,
      classYear: 2028,
      major: "Computer Science",
      published: true,
      isSample: true,
      // Series B only: other test files share this database, and their searches must not find these students.
      preferences: { openTo: ["internship", "full_time"], roleKinds: [], stages: ["series_b"], domains: [], blockedCompanies: [], note: "" },
    });
    await m.db.insert(m.s.sources).values({ id: sid + "_src", studentId: sid, kind: "github_repo", label: "github.com/wreno/tally", locator: "wreno/tally", readAllowed: true, status: "read" } as never);
    await m.db.insert(m.s.artifacts).values({ id: sid + "_art", sourceId: sid + "_src", studentId: sid, kind: "repo", title: "tally", url: "https://github.com/wreno/tally", text: "", trust: "verified", contentHash: "h" } as never);
    await m.db.insert(m.s.graphNodes).values({ id: sid + "_node", studentId: sid, type: "project", label: "Tally", summary: "", visible: true, key: sid + "_tally" } as never);
    await m.db.insert(m.s.evidence).values({ id: sid + "_ev", studentId: sid, artifactId: sid + "_art", claim: "Built the nightly ETL jobs", quote: "built the nightly ETL jobs", locator: "README", kind: "built", trust: "verified", status: "done", actor: "student", workNodeId: sid + "_node" } as never);
    return sid;
  }

  async function seedCard(roleId: string, studentId: string, runId: string) {
    await m.db.insert(m.s.matchRuns).values({ id: runId, roleId, status: "done", finishedAt: new Date(), judged: 4, shortlisted: 1 });
    const id = runId + "_cand";
    await m.db.insert(m.s.candidates).values({
      id,
      matchRunId: runId,
      roleId,
      studentId,
      alias: "Candidate A",
      rank: 1,
      score: 80,
      workFit: 80,
      verdict: "shortlisted",
      headline: "Junior, engineering. Built nightly data jobs.",
      why: [{ text: "Built the nightly data jobs for a bookkeeping app.", evidenceIds: [studentId + "_ev"] }],
      gaps: [],
      requirementResults: [{ requirementId: "r1", level: 2, evidenceIds: [studentId + "_ev"], note: "Built nightly data jobs." }],
      previews: { [studentId + "_ev"]: { kind: "built", trust: "verified", description: "A repo for a bookkeeping app", sourceType: "public repo" } },
    } as never);
    return id;
  }

  it("takes a removed student off every list, the pool and the shortlist, and put back returns the card", async () => {
    const { roleId } = await seedStartup("a");
    const sid = await seedStudent("a");
    const cardId = await seedCard(roleId, sid, P + "run_a");

    expect((await m.startups.getShortlist(roleId)).candidates.map((c) => c.id)).toEqual([cardId]);
    expect((await m.students.listStudents()).some((s) => s.id === sid)).toBe(true);

    await m.admin.removeSubject("student", sid);

    // The pickers, the student list and the directory.
    expect((await m.students.listStudents()).some((s) => s.id === sid)).toBe(false);
    expect((await m.directory.loadStudentDirectory()).some((s) => s.id === sid)).toBe(false);
    // Matching never sees them again.
    expect(await m.store.loadBundles([sid])).toEqual([]);
    expect((await m.store.loadPool(roleId)).some((p) => p.id === sid)).toBe(false);
    // The card leaves the founder's shortlist and is retired the way a student who left would be.
    expect((await m.startups.getShortlist(roleId)).candidates).toEqual([]);
    const [card] = await m.db.select().from(m.s.candidates).where(m.orm.eq(m.s.candidates.id, cardId));
    expect(card.verdict).toBe("withdrawn");
    expect(card.filterReason).toBe("Student no longer on Patron");
    // The career office counts leave them out too (tests/admin/ocs-removed.test.ts; other test files share this database).
    // No pages, no changes.
    await expect(m.owner.studentPage(sid)).rejects.toThrow("NOT_FOUND");
    expect(await m.owner.studentPreviewAccess(sid)).toBe("none");
    await expect(m.owner.requireStudentEdit(sid)).rejects.toThrow("This profile was removed from Patron.");
    // The admin's own lists move it to Removed.
    expect((await m.admin.adminStudents("live")).some((s) => s.id === sid)).toBe(false);
    expect((await m.admin.adminStudents("removed")).find((s) => s.id === sid)).toMatchObject({ sources: 1, evidence: 1 });

    // Removing twice changes nothing and logs once.
    await m.admin.removeSubject("student", sid);
    const back = await m.admin.putBackSubject("student", sid);
    expect(back.cardsBack).toBe(1);
    expect((await m.startups.getShortlist(roleId)).candidates.map((c) => c.id)).toEqual([cardId]);
    expect((await m.students.listStudents()).some((s) => s.id === sid)).toBe(true);
    await expect(m.owner.studentPage(sid)).resolves.toBe("edit");

    const log = await m.admin.adminActionsFor(sid);
    expect(log.map((a) => a.action)).toEqual(["put_back", "remove"]);
    expect(log[0]).toMatchObject({ subjectName: "Wren Ostrava", subjectKind: "student", isSample: true, detail: { cardsBack: 1 } });
  });

  it("put back leaves alone a card retired for another reason", async () => {
    const { roleId, startupId } = await seedStartup("b");
    const sid = await seedStudent("b");
    const cardId = await seedCard(roleId, sid, P + "run_b");
    await m.db.update(m.s.candidates).set({ verdict: "withdrawn", filterReason: "Student withdrew from this startup", withdrawnAt: new Date() }).where(m.orm.eq(m.s.candidates.id, cardId));
    await m.admin.removeSubject("student", sid);
    expect((await m.admin.putBackSubject("student", sid)).cardsBack).toBe(0);
    const [card] = await m.db.select().from(m.s.candidates).where(m.orm.eq(m.s.candidates.id, cardId));
    expect(card.verdict).toBe("withdrawn");
    expect(startupId).toBeTruthy();
  });

  it("takes a removed startup off the lists, refuses a search, and hides it from the student's intros and views", async () => {
    const { startupId, roleId } = await seedStartup("c");
    const sid = await seedStudent("c");
    const cardId = await seedCard(roleId, sid, P + "run_c");
    await m.db.insert(m.s.intros).values({ id: P + "intro_c", candidateId: cardId, roleId, startupId, studentId: sid, status: "requested" });
    await m.db.insert(m.s.viewLogs).values({ id: P + "view_c", studentId: sid, startupId, roleId, what: "anonymized_summary" });
    expect((await m.intros.getIntrosForStudent(sid)).length).toBe(1);
    expect((await m.intros.getViewLog(sid)).length).toBe(1);

    await m.admin.removeSubject("startup", startupId);

    expect((await m.startups.listStartups()).some((s) => s.id === startupId)).toBe(false);
    expect((await m.directory.loadDirectory()).startups.some((s) => s.id === startupId)).toBe(false);
    expect(await m.intros.getIntrosForStudent(sid)).toEqual([]);
    expect(await m.intros.getViewLog(sid)).toEqual([]);
    expect((await m.ocs.getOcsStats()).byStartup.some((s) => s.startupId === startupId)).toBe(false);
    await expect(m.run.runMatch(roleId)).rejects.toThrow("This startup was removed from Patron, so its roles can't be searched.");
    await expect(m.owner.startupPage(startupId)).rejects.toThrow("NOT_FOUND");
    await expect(m.owner.requireStartupEdit(startupId)).rejects.toThrow("This startup was removed from Patron.");
    expect((await m.admin.adminStartups("removed")).find((s) => s.id === startupId)).toMatchObject({ roles: 1, searches: 1, intros: 1 });

    await m.admin.putBackSubject("startup", startupId);
    expect((await m.startups.listStartups()).some((s) => s.id === startupId)).toBe(true);
    expect((await m.intros.getIntrosForStudent(sid)).length).toBe(1);
    await expect(m.owner.startupPage(startupId)).resolves.toBeUndefined();
  });

  it("frees an approved intro slot when its startup is removed, and hides its pending request too", async () => {
    const sid = await seedStudent("cap");
    const gone = await seedStartup("gone");
    const { roleId, startupId } = await seedStartup("stays");
    const add = async (role: string, startup: string, status: "approved" | "requested") => {
      const candidateId = await seedCard(role, sid, role + "_run");
      const id = role + "_intro";
      await m.db.insert(m.s.intros).values({ id, candidateId, roleId: role, startupId: startup, studentId: sid, status });
      return id;
    };
    const approved = await add(gone.roleId, gone.startupId, "approved");
    const pending = await add(roleId, startupId, "requested");
    const [template] = await m.db.select().from(m.s.roles).where(m.orm.eq(m.s.roles.id, roleId));
    const extraRole = async (suffix: string, owner: string) => {
      const id = P + "role_cap_" + suffix;
      await m.db.insert(m.s.roles).values({ ...template, id, startupId: owner });
      return id;
    };
    const hidden = await add(await extraRole("hidden", gone.startupId), gone.startupId, "requested");
    for (let i = 0; i < 4; i++) await add(await extraRole(String(i), startupId), startupId, "approved");
    const inbox = () => m.intros.getIntrosForStudent(sid);
    expect((await inbox()).find((i) => i.id === pending)).toMatchObject({ activeIntros: 5, canApprove: false });
    await expect(m.intros.respondToIntro(pending, true)).rejects.toThrow(/5 active/);
    await m.admin.removeSubject("startup", gone.startupId);
    const visible = await inbox();
    expect(visible.map((i) => i.id)).not.toContain(approved);
    expect(visible.map((i) => i.id)).not.toContain(hidden);
    expect(visible.find((i) => i.id === pending)).toMatchObject({ activeIntros: 4, canApprove: true });
    expect((await m.store.loadPool(roleId)).find((s) => s.id === sid)?.activeIntros).toBe(4);
    await m.admin.putBackSubject("startup", gone.startupId);
    expect((await inbox()).find((i) => i.id === hidden)).toMatchObject({ activeIntros: 5, canApprove: false });
    await m.admin.removeSubject("startup", gone.startupId);
    await expect(m.intros.respondToIntro(pending, true)).resolves.toMatchObject({ status: "approved" });
  });

  it("refuses every admin action on a hosted copy, and checks the id it is given", async () => {
    const sid = await seedStudent("d");
    vi.stubEnv("VERCEL", "1");
    await expect(m.actions.removeAction(sid)).rejects.toThrow("NOT_FOUND");
    await expect(m.actions.putBackAction(sid)).rejects.toThrow("NOT_FOUND");
    // With a key set online, an action without the admin cookie is refused the same way.
    vi.stubEnv("PATRON_ADMIN_KEY", "made-up-test-key");
    await expect(m.actions.removeAction(sid)).rejects.toThrow("NOT_FOUND");
    await expect(m.actions.deleteForGoodAction(sid, "x")).rejects.toThrow("NOT_FOUND");
    vi.unstubAllEnvs();
    expect((await m.admin.adminStudents("live")).some((s) => s.id === sid)).toBe(true);

    expect(await m.actions.removeAction("../etc")).toEqual({ failed: "Patron couldn't find that profile." });
    expect(await m.actions.removeAction(sid)).toEqual({ ok: true });
    expect((await m.admin.adminStudents("removed")).some((s) => s.id === sid)).toBe(true);
    expect(await m.actions.putBackAction(sid)).toEqual({ cardsBack: 0 });
  });
});
