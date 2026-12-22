/**
 * The admin activity feed on the TEST database (TEST_DATABASE_URL), never the dev one. Skipped when no test database
 * is reachable. Every row is made up and carries the tsfd_ marker. Other test files share the database, so every
 * check is narrowed to these rows with the "about" filter.
 */
import "../../src/core/env";
import postgres from "postgres";
import { addVisibleWork } from "../profile/visible-work";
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

const P = "tsfd_";
const STU = `stu_${P}a`;
const SU = `su_${P}a`;
const SECRET = "DO-NOT-SHOW";
const spec = { summary: "x", outcomes: [], requirements: [{ id: "r1", text: "x", kind: "must", weight: 3, evidenceHint: "x" }], greatLooksLike: [], notUsed: [] };
const t = (min: number) => new Date(Date.UTC(2001, 0, 1, 12, min));

describe("feed lines", () => {
  it("names a private repo without its label, and words a failure as the person saw it", async () => {
    const { feedItem } = await import("../../src/server/admin-feed");
    const stu = { stu_id: "stu_x", stu_name: "Wren Calloway", stu_sample: true, stu_removed: false };
    const priv = feedItem({ k: "b-source:s1", at_ms: 0, ...stu, source_kind: "github_repo", source_label: "wren/secret-repo", source_access: "private" });
    expect(priv?.text).toBe("{0} added a private repo.");
    expect(priv?.detail).toBeNull();
    expect(JSON.stringify(priv)).not.toContain("secret-repo");

    const failed = feedItem({ k: "c-build:r1", at_ms: 0, ...stu, run_kind: "profile", status: "failed", stats: {}, error: `TypeError: ${SECRET} at line 4` });
    expect(failed?.tone).toBe("bad");
    expect(failed?.detail).toMatch(/^The student saw: "/);
    expect(JSON.stringify(failed)).not.toContain(SECRET);
  });
});

describe.skipIf(!ok)("activity feed (test database)", () => {
  let m: {
    db: typeof import("../../src/db/client")["db"];
    s: typeof import("../../src/db/schema");
    orm: typeof import("drizzle-orm");
    feed: typeof import("../../src/server/admin-feed");
  };

  async function cleanup() {
    const { db, s, orm } = m;
    const like = orm.like;
    for (const t of [s.checkIns, s.outcomes]) await db.delete(t).where(like(t.introId, `${P}%`));
    for (const t of [s.intros, s.candidates, s.matchRuns, s.founderFeedback]) await db.delete(t).where(like(t.roleId, `${P}%`));
    await db.delete(s.roles).where(like(s.roles.id, `${P}%`));
    await db.delete(s.startups).where(like(s.startups.id, `su_${P}%`));
    for (const t of [s.evidence, s.artifacts, s.sources, s.profileRuns, s.graphNodes]) await db.delete(t).where(like(t.studentId, `stu_${P}%`));
    await db.delete(s.students).where(like(s.students.id, `stu_${P}%`));
    await db.delete(s.ownerKeys).where(like(s.ownerKeys.subjectId, `%_${P}%`));
    await db.delete(s.adminActions).where(like(s.adminActions.subjectId, `%_${P}%`));
  }

  beforeAll(async () => {
    const client = await import("../../src/db/client");
    await client.ready();
    m = { db: client.db, s: await import("../../src/db/schema"), orm: await import("drizzle-orm"), feed: await import("../../src/server/admin-feed") };
    await cleanup();
    const { db, s } = m;
    await db.insert(s.students).values({ id: STU, name: "Wren Calloway", email: "wren@example.edu", classYear: 2027, major: "History", isSample: true, published: true, preferences: { openTo: ["internship"], roleKinds: ["product engineering"], stages: ["growth"], domains: [], blockedCompanies: [], note: SECRET }, createdAt: t(0) });
    await db.insert(s.sources).values([
      { id: `${P}src1`, studentId: STU, kind: "github_repo", label: "github.com/wren/ledger", locator: "wren/ledger", status: "read", createdAt: t(1) },
      { id: `${P}src2`, studentId: STU, kind: "text", label: "What I built", locator: SECRET, status: "read", createdAt: t(1) },
    ] as never);
    await db.insert(s.artifacts).values({ id: `${P}art1`, sourceId: `${P}src1`, studentId: STU, kind: "repo", title: "x", text: SECRET, trust: "verified", contentHash: "h" } as never);
    await db.insert(s.profileRuns).values([
      { id: `${P}run1`, studentId: STU, kind: "profile", status: "done", stats: { nodes: 4, evidence: 3, ms: 41_000 }, startedAt: t(2), finishedAt: t(3) },
      { id: `${P}run2`, studentId: STU, kind: "recheck", status: "failed", error: `TypeError: Cannot read ${SECRET}`, startedAt: t(4), finishedAt: t(4) },
    ]);
    await db.insert(s.startups).values({ id: SU, name: "Tallowmere", domain: "tallowmere.example", oneLiner: SECRET, stage: "growth", industry: "Logistics", verified: true, isSample: true, createdAt: t(5) });
    await db.insert(s.roles).values({ id: `${P}role`, startupId: SU, title: "Ops Intern", type: "internship", location: "NYC", rawText: SECRET, spec: spec as never, status: "matched", createdAt: t(6) });
    await db.insert(s.matchRuns).values({ id: `${P}mrun`, roleId: `${P}role`, status: "done", judged: 7, shortlisted: 2, startedAt: t(7), finishedAt: t(8) });
    await db.insert(s.candidates).values({ id: `${P}cand`, matchRunId: `${P}mrun`, roleId: `${P}role`, studentId: STU, alias: "Candidate A", rank: 1, score: 70, workFit: 70, verdict: "shortlisted" } as never);
    await db.insert(s.founderFeedback).values({ id: `${P}fb`, candidateId: `${P}cand`, roleId: `${P}role`, studentId: STU, verdict: "would_interview", reason: SECRET, createdAt: t(9) });
    await db.insert(s.intros).values({ id: `${P}intro`, candidateId: `${P}cand`, roleId: `${P}role`, startupId: SU, studentId: STU, status: "closed", founderNote: SECRET, requestedAt: t(9), respondedAt: t(10), closedReason: "hired", closedAt: t(12), stage: "hired" });
    await db.insert(s.checkIns).values({ id: `${P}chk`, introId: `${P}intro`, side: "student", worthContinuing: true, note: SECRET, createdAt: t(11) });
    await db.insert(s.outcomes).values({ id: `${P}out`, introId: `${P}intro`, stage: "hired", at: t(12) });
    await db.insert(s.ownerKeys).values({ subjectId: STU, kind: "student", keyHash: "made-up", createdAt: t(0) });
    await db.insert(s.adminActions).values([
      { id: `${P}adm1`, at: t(13), action: "remove", subjectKind: "student", subjectId: STU, subjectName: "Wren Calloway", isSample: true, detail: {} },
      { id: `${P}adm2`, at: t(14), action: "delete", subjectKind: "student", subjectId: `stu_${P}gone`, subjectName: "Ivo Marchetti", isSample: true, detail: { rows: 12, files: 1 } },
    ]);
  }, 120_000);

  afterAll(async () => {
    if (m) await cleanup();
  });

  it("lists what happened to one student, newest first, with no text they wrote", async () => {
    const page = await m.feed.activityFeed({ who: STU, limit: 100 });
    expect(page.next).toBeNull();
    const lines = page.items.map((i) => i.text);
    // Rows at the same moment keep a fixed order: the later step of a profile or intro comes first.
    expect(lines).toEqual([
      "You removed {0}.",
      "{1} was hired by {0}.",
      "The intro between {0} and {1} closed.",
      "{1} said the first conversation with {0} was worth continuing.",
      "{1} said yes to meeting {0}.",
      "{0} would interview {1} for Ops Intern.",
      "{0} asked to meet {1} for Ops Intern.",
      "Re-checking {0}'s sources failed.",
      "Patron built {0}'s profile.",
      "{0} added a note in their own words.",
      "{0} added a GitHub repo.",
      "Patron made an edit key for {0}'s profile.",
      "{0} made a profile.",
    ]);
    const all = JSON.stringify(page);
    expect(all).not.toContain(SECRET);
    expect(page.items.every((i) => i.subjects.some((s) => s.id === STU))).toBe(true);
    expect(page.items.find((i) => i.kind === "builds" && i.tone === "good")?.detail).toBe("4 pieces of work, 3 pieces of evidence, took 41 s.");
    expect(page.items.find((i) => i.kind === "profiles")?.detail).toBe("Class of 2027, History. Wants product engineering.");
    expect(page.items.find((i) => i.text.includes("closed"))?.detail).toBe("The student was hired.");
  });

  it("pages without gaps or repeats, including rows at the same moment", async () => {
    const full = (await m.feed.activityFeed({ who: STU, limit: 100 })).items.map((i) => i.key);
    const seen: string[] = [];
    let before: string | null = null;
    for (let i = 0; i < 20; i++) {
      const page = await m.feed.activityFeed({ who: STU, limit: 2, before });
      seen.push(...page.items.map((x) => x.key));
      if (!page.next) break;
      before = page.next;
    }
    expect(seen).toEqual(full);
  });

  it("records each move to published once, even on a retry, with no profile content", async () => {
    const { db, s } = m;
    const { setPublished } = await import("../../src/profile/service");
    const studentId = `stu_${P}publish`;
    await db.insert(s.students).values({ id: studentId, name: "Rowan Finch", email: "rowan@example.edu", classYear: 2028, major: "History", preferences: { openTo: [], roleKinds: [], stages: [], domains: [], blockedCompanies: [], note: SECRET }, anonymizedHeadline: SECRET });
    await addVisibleWork(db, studentId);
    const publications = async () => (await m.feed.activityFeed({ who: studentId, kind: "profiles" })).items.filter((i) => i.text === "{0} published their profile.");
    expect(await publications()).toEqual([]);
    await Promise.all([setPublished(studentId, true), setPublished(studentId, true)]);
    await setPublished(studentId, false);
    const first = await publications();
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({ kind: "profiles", detail: null, subjects: [{ id: studentId }] });
    expect(JSON.stringify(first)).not.toContain(SECRET);
    await setPublished(studentId, true);
    const again = await publications();
    expect(again).toHaveLength(2);
    expect(new Set(again.map((i) => i.key)).size).toBe(2);
    expect((await m.feed.activityFeed({ who: STU, kind: "profiles" })).items.map((i) => i.text)).not.toContain("{0} published their profile.");
  });

  it("filters by kind and by startup", async () => {
    const intros = await m.feed.activityFeed({ who: SU, kind: "intros", limit: 100 });
    expect(intros.items.length).toBe(5);
    expect(intros.items.every((i) => i.kind === "intros")).toBe(true);
    const startup = await m.feed.activityFeed({ who: SU, limit: 100 });
    expect(startup.items.map((i) => i.text)).toEqual(expect.arrayContaining(["{0} searched for Ops Intern.", "{0} posted an internship, Ops Intern.", "{0} joined Patron."]));
    expect(startup.items.find((i) => i.kind === "searches")?.detail).toBe("Patron judged 7 students and shortlisted 2.");
    expect(JSON.stringify(startup)).not.toContain(SECRET);
  });

  it("keeps the name of someone deleted for good, without a link", async () => {
    const page = await m.feed.activityFeed({ who: `stu_${P}gone`, kind: "admin" });
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({ text: "You deleted {0} for good.", detail: "Patron deleted 12 saved records and 1 file." });
    expect(page.items[0].subjects[0]).toMatchObject({ name: "Ivo Marchetti", exists: false });
  });

  it("ignores a cursor it can't read", async () => {
    expect(m.feed.decodeCursor("not a cursor")).toBeNull();
    const page = await m.feed.activityFeed({ who: STU, before: "%%%", limit: 1 });
    expect(page.items[0].text).toBe("You removed {0}.");
  });
});
