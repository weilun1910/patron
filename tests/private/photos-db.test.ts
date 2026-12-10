/**
 * A student's photo, end to end on the TEST database (TEST_DATABASE_URL), never the dev one. A made-up student with a
 * photo is shortlisted and asked for an intro. Every read a founder or the career office gets is searched for the
 * photo's file name before the student says yes, and the photo shows up next to the name after. Skipped when no test
 * database is reachable. Every row carries the tsph_ marker. No model calls.
 */
import "../../src/core/env";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { testDbReachable } from "./helpers";

const ok = await testDbReachable();
if (ok) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL; // before the db client opens its pool

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }) }));

const P = "tsph_";
const STU = `stu_${P}a`;
const SU = `su_${P}a`;
const ROLE = `${P}role_a`;
const RUN = `${P}run_a`;
const CARD = `${P}cand_a`;
const INTRO = `${P}intro_a`;
// Random like the real file names, and built at runtime so no fixed string in the repo is it.
const FILE = ["w7xq", "2mfd"].join("");
vi.mock("../../src/core/photos", () => ({ photoOf: (s: string | { id: string }) => ((typeof s === "string" ? s : s.id) === "stu_tsph_a" ? `/people/${["w7xq", "2mfd"].join("")}.jpg` : null), photoFiles: () => [] }));

const spec = {
  summary: "Builds bookkeeping software.",
  outcomes: [],
  requirements: [{ id: "r1", text: "Has built data pipelines that ran on a schedule", kind: "must", weight: 3, evidenceHint: "pipeline jobs" }],
  greatLooksLike: [],
  notUsed: [],
};

describe.skipIf(!ok)("photos on the test database", () => {
  let m: {
    db: typeof import("../../src/db/client")["db"];
    s: typeof import("../../src/db/schema");
    orm: typeof import("drizzle-orm");
    startups: typeof import("../../src/server/startups");
    students: typeof import("../../src/server/students");
    ocs: typeof import("../../src/server/ocs");
    admin: typeof import("../../src/server/admin");
    directory: typeof import("../../src/lib/directory");
  };

  async function cleanup() {
    const { db, s, orm } = m;
    const like = orm.like;
    await db.delete(s.viewLogs).where(like(s.viewLogs.roleId, `${P}%`));
    await db.delete(s.intros).where(like(s.intros.roleId, `${P}%`));
    await db.delete(s.candidates).where(like(s.candidates.roleId, `${P}%`));
    await db.delete(s.matchRuns).where(like(s.matchRuns.roleId, `${P}%`));
    await db.delete(s.roles).where(like(s.roles.id, `${P}%`));
    await db.delete(s.startups).where(like(s.startups.id, `su_${P}%`));
    for (const t of [s.evidence, s.artifacts, s.sources, s.graphNodes]) await db.delete(t).where(like(t.studentId, `stu_${P}%`));
    await db.delete(s.students).where(like(s.students.id, `stu_${P}%`));
  }

  beforeAll(async () => {
    const client = await import("../../src/db/client");
    await client.ready();
    m = {
      db: client.db,
      s: await import("../../src/db/schema"),
      orm: await import("drizzle-orm"),
      startups: await import("../../src/server/startups"),
      students: await import("../../src/server/students"),
      ocs: await import("../../src/server/ocs"),
      admin: await import("../../src/server/admin"),
      directory: await import("../../src/lib/directory"),
    };
    await cleanup();
    const { db, s } = m;
    await db.insert(s.startups).values({ id: SU, name: "Tallyloft", domain: "tallyloft.example", oneLiner: "Bookkeeping", stage: "series_b", industry: "Fintech", verified: true, isSample: true });
    await db.insert(s.roles).values({ id: ROLE, startupId: SU, title: "Data Engineer", type: "internship", location: "NYC", rawText: "x", spec: spec as never, status: "matched" });
    await db.insert(s.students).values({
      id: STU,
      name: "Wren Ostrava",
      email: "wren.tsph@example.edu",
      classYear: 2028,
      major: "Computer Science",
      published: true,
      isSample: true,
      anonymizedHeadline: "Junior, engineering. Built nightly data jobs.",
      anonymizedBullets: ["Built the nightly data jobs for a bookkeeping app."],
      // Series B only: other test files share this database, and their searches must not find this student.
      preferences: { openTo: ["internship", "full_time"], roleKinds: [], stages: ["series_b"], domains: [], blockedCompanies: [], note: "" },
    } as never);
    await db.insert(s.sources).values({ id: STU + "_src", studentId: STU, kind: "github_repo", label: "github.com/wreno/tally", locator: "wreno/tally", readAllowed: true, status: "read" } as never);
    await db.insert(s.artifacts).values({ id: STU + "_art", sourceId: STU + "_src", studentId: STU, kind: "repo", title: "tally", url: "https://github.com/wreno/tally", text: "", trust: "verified", contentHash: "h" } as never);
    await db.insert(s.graphNodes).values({ id: STU + "_node", studentId: STU, type: "project", label: "Tally", summary: "", visible: true, key: STU + "_tally" } as never);
    await db.insert(s.evidence).values({ id: STU + "_ev", studentId: STU, artifactId: STU + "_art", claim: "Built the nightly ETL jobs", quote: "built the nightly ETL jobs", locator: "README", kind: "built", trust: "verified", status: "done", actor: "student", workNodeId: STU + "_node" } as never);
    await db.insert(s.matchRuns).values({ id: RUN, roleId: ROLE, status: "done", finishedAt: new Date(), judged: 4, shortlisted: 1 });
    await db.insert(s.candidates).values({
      id: CARD,
      matchRunId: RUN,
      roleId: ROLE,
      studentId: STU,
      alias: "Candidate A",
      rank: 1,
      score: 80,
      workFit: 80,
      verdict: "shortlisted",
      headline: "Junior, engineering. Built nightly data jobs.",
      why: [{ text: "Built the nightly data jobs for a bookkeeping app.", evidenceIds: [STU + "_ev"] }],
      gaps: [],
      requirementResults: [{ requirementId: "r1", level: 2, evidenceIds: [STU + "_ev"], note: "Built nightly data jobs." }],
      previews: { [STU + "_ev"]: { kind: "built", trust: "verified", description: "A repo for a bookkeeping app", sourceType: "public repo" } },
    } as never);
    await db.insert(s.intros).values({ id: INTRO, candidateId: CARD, roleId: ROLE, startupId: SU, studentId: STU, status: "requested" });
    await db.insert(s.viewLogs).values({ id: `${P}view_a`, studentId: STU, startupId: SU, roleId: ROLE, what: "anonymized_summary" });
  }, 120_000);

  afterAll(async () => {
    if (m) await cleanup();
  });

  const leaks = (v: unknown) => {
    const json = JSON.stringify(v);
    return json.includes(FILE) || json.includes("/people/");
  };

  it("keeps the photo out of every founder and career office read before the student says yes", async () => {
    const shortlist = await m.startups.getShortlist(ROLE);
    expect(shortlist.candidates.map((c) => c.id)).toEqual([CARD]);
    expect(leaks(shortlist)).toBe(false);
    const intros = await m.startups.getIntrosForStartup(SU);
    expect(intros.map((i) => i.id)).toEqual([INTRO]);
    expect(leaks(intros)).toBe(false);
    expect(leaks(await m.students.getAnonymizedPreview(STU))).toBe(false);
    expect(leaks(await m.ocs.getOcsStats())).toBe(false);
    // The startup's own list and the student's view of the startup carry no student photo either.
    expect(leaks(await m.startups.listStartups())).toBe(false);
    expect(leaks(await m.startups.getIntrosForStudent(STU))).toBe(false);
  });

  it("shows the photo next to the name where the name already shows", async () => {
    // The student's own picker and the admin page show names, so they show the photo.
    expect((await m.directory.loadStudentDirectory()).find((e) => e.id === STU)?.photo).toBe(`/people/${FILE}.jpg`);
    expect((await m.admin.adminStudents("live")).find((r) => r.id === STU)?.photo).toBe(`/people/${FILE}.jpg`);
    expect((await m.admin.adminStartup(SU))?.introList.find((i) => i.studentId === STU)?.studentPhoto).toBe(`/people/${FILE}.jpg`);
  });

  it("gives the founder the photo with the name once the student approves, and takes it back with the name", async () => {
    const { db, s, orm } = m;
    await db.update(s.intros).set({ status: "approved", respondedAt: new Date() }).where(orm.eq(s.intros.id, INTRO));
    const [intro] = await m.startups.getIntrosForStartup(SU);
    expect(intro.revealed).toMatchObject({ name: "Wren Ostrava", photo: `/people/${FILE}.jpg` });
    const card = (await m.startups.getShortlist(ROLE)).candidates[0];
    expect(card.revealed).toMatchObject({ name: "Wren Ostrava", photo: `/people/${FILE}.jpg` });
    // The career office never sees a name, so never a photo.
    expect(leaks(await m.ocs.getOcsStats())).toBe(false);

    // Blocking the startup takes the name off, and the photo with it.
    await db.update(s.students).set({ preferences: { openTo: ["internship", "full_time"], roleKinds: [], stages: ["series_b"], domains: [], blockedCompanies: ["Tallyloft"], note: "" } } as never).where(orm.eq(s.students.id, STU));
    expect(leaks(await m.startups.getIntrosForStartup(SU))).toBe(false);
    expect(leaks(await m.startups.getShortlist(ROLE))).toBe(false);
  });
});
