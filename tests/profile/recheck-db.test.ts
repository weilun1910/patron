import "../../src/core/env";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { recheckSources } from "../../src/profile/recheck";
import { stableId } from "../../src/profile/store";
import { cleanupStudent, openDb, scriptedAi, testDbReachable, type Db } from "../private/helpers";

const ok = await testDbReachable();
if (ok) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

describe.skipIf(!ok)("re-check suggestions on the test database", () => {
  let m: Db;
  const kinds = ["new_work", "new_evidence", "changed_work"] as const;
  const studentId = (kind: string) => `tst_recheck_${kind}`;
  const label = "Dorm scheduling app";
  const quote = "I built a calendar for reserving the dorm practice room.";

  async function cleanup() {
    for (const kind of kinds) {
      const sid = studentId(kind);
      await m.db.delete(m.core.runEvents).where(m.orm.inArray(m.core.runEvents.runId, ["a", "b", "c"].map((pass) => sid + pass)));
      await cleanupStudent(m, sid);
    }
  }

  beforeAll(async () => {
    m = await openDb();
    await cleanup();
  }, 120_000);
  afterAll(async () => { if (m) await cleanup(); });

  it.each(kinds)("leaves one open %s, skill and removal per finding across overlapping and repeated checks", async (kind) => {
    const sid = studentId(kind);
    const sourceId = sid + "_note";
    const { db, p, orm } = m;
    await db.insert(p.students).values({
      id: sid, name: "Rowan Finch", email: "rowan@example.edu", classYear: 2028, major: "Music",
      preferences: { openTo: [], roleKinds: [], stages: [], domains: [], blockedCompanies: [], note: "" },
    });
    await db.insert(p.sources).values({ id: sourceId, studentId: sid, kind: "text", label, locator: quote });
    if (kind !== "new_work") await db.insert(p.graphNodes).values({ id: sid + "_work", studentId: sid, key: "dorm", type: "project", label });
    const artifact = { studentId: sid, sourceId, kind: "note", title: "Same title", text: "Old text", trust: "self_reported", contentHash: "old" };
    const missing = [sid + "_old1", sid + "_old2"];
    await db.insert(p.artifacts).values(missing.map((id) => ({ ...artifact, id })));
    if (kind === "changed_work") await db.insert(p.artifacts).values({ ...artifact, id: stableId.artifact(sourceId, null, label), title: label });
    // Another piece of work already suggested TypeScript. A genuinely new skill should still get through.
    await db.insert(p.suggestions).values({
      id: sid + "_skill", studentId: sid, kind: "new_skill", title: "Earlier skill", detail: "",
      payload: { sourceId, skills: ["typescript"] }, status: "open",
    });
    const { ai } = scriptedAi({ publicItems: [{ claim: "Built a practice room calendar", quote, skills: ["TypeScript", "SQL"] }] });
    const check = (pass: string) => recheckSources(sid, sid + pass, { ai });
    const overlapping = await Promise.all([check("a"), check("b")]);
    expect(overlapping.reduce((n, r) => n + r.suggestions, 0)).toBe(4);
    expect((await check("c")).suggestions).toBe(0);
    const rows = await db.select().from(p.suggestions).where(orm.eq(p.suggestions.studentId, sid));
    expect(rows.filter((r) => r.kind === kind)).toHaveLength(1);
    expect(rows.filter((r) => r.kind === "new_skill").flatMap((r) => r.payload.skills).sort()).toEqual(["SQL", "typescript"]);
    expect(rows.filter((r) => r.kind === "stale_work").map((r) => r.payload.removeArtifactId).sort()).toEqual(missing);
  });
});
