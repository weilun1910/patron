/**
 * Delete for good on the TEST database (TEST_DATABASE_URL), never the dev one. Skipped when no test database is
 * reachable. Every row is made up and carries the tsdel_ marker. Uploaded files are written to a temporary folder,
 * and the Blob store is a stand-in. No model calls.
 */
import "../../src/core/env";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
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

const blob = vi.hoisted(() => ({ deleted: [] as string[] }));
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
vi.mock("@vercel/blob", () => ({ put: async () => ({}), get: async () => null, del: async (p: string) => void blob.deleted.push(p) }));

const P = "tsdel_";
const STU = `stu_${P}`;
const SU = `su_${P}`;
const spec = { summary: "x", outcomes: [], requirements: [{ id: "r1", text: "Has built a backend service", kind: "must", weight: 3, evidenceHint: "x" }], greatLooksLike: [], notUsed: [] };

describe.skipIf(!ok)("delete for good (test database)", () => {
  let m: {
    db: typeof import("../../src/db/client")["db"];
    s: typeof import("../../src/db/schema");
    orm: typeof import("drizzle-orm");
    admin: typeof import("../../src/server/admin");
  };
  let home: string;
  let tmp: string;

  async function cleanup() {
    const { db, s, orm } = m;
    const like = orm.like;
    for (const t of [s.checkIns, s.outcomes]) await db.delete(t).where(like(t.introId, `${P}%`));
    for (const t of [s.intros, s.candidates, s.matchRuns, s.viewLogs, s.founderFeedback]) await db.delete(t).where(like(t.roleId, `${P}%`));
    await db.delete(s.roles).where(like(s.roles.id, `${P}%`));
    await db.delete(s.withdrawals).where(like(s.withdrawals.id, `${P}%`));
    await db.delete(s.startups).where(like(s.startups.id, `${SU}%`));
    for (const t of [s.evidence, s.artifacts, s.sources, s.graphNodes, s.profileRuns]) await db.delete(t).where(like(t.studentId, `${STU}%`));
    await db.delete(s.runEvents).where(like(s.runEvents.runId, `${P}%`));
    await db.delete(s.students).where(like(s.students.id, `${STU}%`));
    await db.delete(s.ownerKeys).where(orm.or(like(s.ownerKeys.subjectId, `${STU}%`), like(s.ownerKeys.subjectId, `${SU}%`)));
    await db.delete(s.adminActions).where(orm.or(like(s.adminActions.subjectId, `${STU}%`), like(s.adminActions.subjectId, `${SU}%`)));
  }

  beforeAll(async () => {
    const client = await import("../../src/db/client");
    await client.ready();
    m = { db: client.db, s: await import("../../src/db/schema"), orm: await import("drizzle-orm"), admin: await import("../../src/server/admin") };
    await cleanup();
    // Uploads are resolved from the working folder, so the test works in a temporary one.
    home = process.cwd();
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "patron-admin-"));
    process.chdir(tmp);
  }, 120_000);

  afterAll(async () => {
    if (home) process.chdir(home);
    if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
    if (m) await cleanup();
    vi.unstubAllEnvs();
  });

  async function student(id: string, opts: { removed?: boolean } = {}) {
    const sid = STU + id;
    const { db, s } = m;
    await db.insert(s.students).values({ id: sid, name: `Rowan ${id} Ellery`, email: `rowan.${id}@example.edu`, classYear: 2027, major: "History", isSample: true, published: true, preferences: { openTo: ["internship"], roleKinds: [], stages: ["growth"], domains: [], blockedCompanies: [], note: "" }, removedAt: opts.removed ? new Date() : null });
    const upload = `data/uploads/${sid}/k3-notes.pdf`;
    fs.mkdirSync(path.join(tmp, path.dirname(upload)), { recursive: true });
    fs.writeFileSync(path.join(tmp, upload), "%PDF-1.4\n");
    await db.insert(s.sources).values([
      { id: `${sid}_s1`, studentId: sid, kind: "github_repo", label: "github.com/rowan/x", locator: "rowan/x", status: "read" },
      { id: `${sid}_s2`, studentId: sid, kind: "pdf", label: "Notes.pdf", locator: upload, status: "read" },
    ] as never);
    await db.insert(s.artifacts).values({ id: `${sid}_a1`, sourceId: `${sid}_s1`, studentId: sid, kind: "repo", title: "x", text: "", trust: "verified", contentHash: "h" } as never);
    await db.insert(s.graphNodes).values({ id: `${sid}_n1`, studentId: sid, type: "project", label: "X", key: `${sid}_x` } as never);
    await db.insert(s.evidence).values({ id: `${sid}_e1`, studentId: sid, artifactId: `${sid}_a1`, claim: "c", quote: "q", locator: "l", kind: "built", trust: "verified", workNodeId: `${sid}_n1` } as never);
    await db.insert(s.profileRuns).values({ id: `${P}prun_${id}`, studentId: sid, kind: "profile", status: "done" });
    await db.insert(s.runEvents).values({ runId: `${P}prun_${id}`, seq: 1, type: "run.finished", data: {} });
    await db.insert(s.ownerKeys).values({ subjectId: sid, kind: "student", keyHash: "made-up" });
    return { sid, upload };
  }

  async function startup(id: string, opts: { removed?: boolean } = {}) {
    const su = SU + id;
    const { db, s } = m;
    await db.insert(s.startups).values({ id: su, name: `Cobblewick ${id}`, domain: `${id}.example`, oneLiner: "x", stage: "growth", industry: "x", verified: true, isSample: true, removedAt: opts.removed ? new Date() : null });
    await db.insert(s.roles).values({ id: `${P}role_${id}`, startupId: su, title: "Intern", type: "internship", location: "NYC", rawText: "x", spec: spec as never, status: "matched" });
    await db.insert(s.matchRuns).values({ id: `${P}mrun_${id}`, roleId: `${P}role_${id}`, status: "done", finishedAt: new Date() });
    await db.insert(s.runEvents).values({ runId: `${P}mrun_${id}`, seq: 1, type: "run.finished", data: {} });
    await db.insert(s.ownerKeys).values({ subjectId: su, kind: "startup", keyHash: "made-up" });
    return { su, roleId: `${P}role_${id}`, runId: `${P}mrun_${id}` };
  }

  async function card(roleId: string, runId: string, sid: string, su: string, tag: string) {
    const { db, s } = m;
    const cid = `${P}cand_${tag}`;
    await db.insert(s.candidates).values({ id: cid, matchRunId: runId, roleId, studentId: sid, alias: "Candidate A", rank: 1, score: 70, workFit: 70, verdict: "shortlisted" } as never);
    await db.insert(s.intros).values({ id: `${P}intro_${tag}`, candidateId: cid, roleId, startupId: su, studentId: sid, status: "approved" });
    await db.insert(s.checkIns).values({ id: `${P}intro_${tag}_chk`, introId: `${P}intro_${tag}`, side: "student", worthContinuing: true, note: "" });
    await db.insert(s.outcomes).values({ id: `${P}intro_${tag}_out`, introId: `${P}intro_${tag}`, stage: "interviewed" });
    await db.insert(s.founderFeedback).values({ id: `${P}fb_${tag}`, candidateId: cid, roleId, studentId: sid, verdict: "would_interview", reason: "x" });
    await db.insert(s.viewLogs).values({ id: `${P}view_${tag}`, studentId: sid, startupId: su, roleId, what: "anonymized_summary" });
    await db.insert(s.withdrawals).values({ id: `${P}wd_${tag}`, studentId: sid, startupId: su });
  }

  const countWhere = async (table: string, column: string, value: string) => {
    const r = (await m.db.execute(m.orm.sql`select count(*)::int as n from ${m.orm.sql.identifier(table)} where ${m.orm.sql.identifier(column)} like ${value + "%"}`)) as unknown as Array<{ n: number }>;
    return r[0].n;
  };

  it("deletes a removed student, their cards and intros and their uploaded file, and nobody else's rows", async () => {
    const { sid, upload } = await student("a", { removed: true });
    const other = await student("b");
    const co = await startup("a");
    await card(co.roleId, co.runId, sid, co.su, "a");
    await card(co.roleId, co.runId, other.sid, co.su, "b");

    await expect(m.admin.deleteForGood("student", other.sid, "Rowan b Ellery")).rejects.toThrow("Remove it first.");
    await expect(m.admin.deleteForGood("student", sid, "Rowan")).rejects.toThrow("Type the name exactly");

    const preview = await m.admin.deletePreview("student", sid);
    expect(preview.rows).toMatchObject({ students: 1, sources: 2, artifacts: 1, evidence: 1, graph_nodes: 1, profile_runs: 1, run_events: 1, owner_keys: 1, candidates: 1, intros: 1, check_ins: 1, outcomes: 1, founder_feedback: 1, view_logs: 1, withdrawals: 1 });
    expect(preview.files).toBe(1);
    expect(preview.fromSeed).toBe(false);

    const report = await m.admin.deleteForGood("student", sid, "  Rowan a  Ellery ");
    expect(report.rows).toEqual(preview.rows);
    expect(report).toMatchObject({ files: 1, filesFailed: 0 });
    expect(fs.existsSync(path.join(tmp, upload))).toBe(false);
    expect(fs.existsSync(path.join(tmp, "data/uploads", sid))).toBe(false);

    for (const [t, c] of [["students", "id"], ["sources", "student_id"], ["evidence", "student_id"], ["candidates", "student_id"], ["intros", "student_id"], ["owner_keys", "subject_id"]] as const) {
      expect(await countWhere(t, c, sid)).toBe(0);
    }
    expect(await countWhere("check_ins", "intro_id", `${P}intro_a`)).toBe(0);
    expect(await countWhere("run_events", "run_id", `${P}prun_a`)).toBe(0);
    // The other student, the startup and its search are untouched.
    expect(await countWhere("students", "id", other.sid)).toBe(1);
    expect(await countWhere("intros", "student_id", other.sid)).toBe(1);
    expect(await countWhere("check_ins", "intro_id", `${P}intro_b`)).toBe(1);
    expect(fs.existsSync(path.join(tmp, other.upload))).toBe(true);
    expect(await countWhere("match_runs", "id", co.runId)).toBe(1);

    const log = await m.admin.adminActionsFor(sid);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ action: "delete", subjectName: "Rowan a Ellery", detail: { files: 1 } });
  });

  it("deletes a removed startup with its roles, searches, cards and intros, and keeps the students", async () => {
    const { sid } = await student("c");
    const co = await startup("c", { removed: true });
    await card(co.roleId, co.runId, sid, co.su, "c");

    const report = await m.admin.deleteForGood("startup", co.su, "Cobblewick c");
    expect(report.rows).toMatchObject({ startups: 1, roles: 1, match_runs: 1, run_events: 1, owner_keys: 1, candidates: 1, intros: 1, check_ins: 1, outcomes: 1, founder_feedback: 1, view_logs: 1, withdrawals: 1 });
    expect(report.files).toBe(0);
    for (const [t, c, v] of [["startups", "id", co.su], ["roles", "startup_id", co.su], ["match_runs", "role_id", co.roleId], ["intros", "startup_id", co.su], ["candidates", "role_id", co.roleId], ["run_events", "run_id", co.runId]] as const) {
      expect(await countWhere(t, c, v)).toBe(0);
    }
    expect(await countWhere("students", "id", sid)).toBe(1);
    expect(await countWhere("sources", "student_id", sid)).toBe(2);
  });

  it("deletes the file from the Blob store when one is connected", async () => {
    const { sid, upload } = await student("d", { removed: true });
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "made-up");
    try {
      const report = await m.admin.deleteForGood("student", sid, "Rowan d Ellery");
      expect(report.files).toBe(1);
      expect(blob.deleted).toEqual([upload]);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
