import "../../src/core/env";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { addSource, createStudent, getProfile, rereadSource, updateSource, setPublished, removeSource, setSourceReadAllowed, setNodeVisible, setNodePinned, removeNode, updateNode, startRecheck, startProfileBuild } from "../../src/profile/service";
import { buildProfile, rebuildGraph } from "../../src/profile/build";
import { applySuggestion } from "../../src/profile/recheck";
import { cleanupStudent, openDb, scriptedAi, testDbReachable, type Db } from "../private/helpers";

vi.mock("../../src/profile/build", async (orig) => ({
  ...await orig<typeof import("../../src/profile/build")>(),
  refreshSummary: vi.fn(async () => ({ headline: "", bullets: [] })),
  rebuildGraph: vi.fn(async () => ({})),
}));

const ok = await testDbReachable();
if (ok) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
const sid = "stu_test_source_edit";
const runId = "run_test_source_edit";
const oldText = "I designed and built the practice room booking calendar for our dorm.";
const newText = "I interviewed musicians about finding rehearsal space on campus.";

describe.skipIf(!ok)("editing and reading one source", () => {
  let m: Db;
  let original: string;
  let other: string;

  beforeAll(async () => { m = await openDb(); });
  beforeEach(async () => {
    await cleanupStudent(m, sid);
    await createStudent({ id: sid, name: "Rowan", email: "rowan@example.edu", classYear: 2028, major: "Music" });
    original = (await addSource(sid, { kind: "text", label: "Calendar", locator: oldText })).id;
    other = (await addSource(sid, { kind: "text", label: "Research", locator: newText })).id;
    for (const [id, text] of [[original, oldText], [other, newText]]) {
      await m.db.update(m.p.sources).set({ status: "read", lastReadAt: new Date(), contentHash: "previous" }).where(m.orm.eq(m.p.sources.id, id));
      await m.db.insert(m.p.artifacts).values({ id, studentId: sid, sourceId: id, kind: "note", title: "Note", text, trust: "self_reported", contentHash: "old" });
      await m.db.insert(m.p.evidence).values({ id, studentId: sid, artifactId: id, workNodeId: id, quote: text, claim: text, locator: "", kind: "built", trust: "self_reported" });
      await m.db.insert(m.p.graphNodes).values({ id, studentId: sid, key: id, type: "project", label: text });
      await m.db.insert(m.p.suggestions).values({ id, studentId: sid, kind: "new_evidence", title: text, detail: text, payload: { sourceId: id } });
    }
  });
  afterEach(() => vi.unstubAllEnvs());
  afterAll(async () => {
    if (m) {
      await m.db.delete(m.core.runEvents).where(m.orm.eq(m.core.runEvents.runId, runId));
      await cleanupStudent(m, sid);
    }
  });

  it.each(["profile", "recheck"])("blocks source and work edits during a %s read", async (kind) => {
    await m.db.insert(m.p.profileRuns).values({ id: runId, studentId: sid, kind, status: "running" });
    const before = await getProfile(sid);
    for (const change of [
      () => addSource(sid, { kind: "text", label: "Calendar", locator: oldText }),
      () => updateSource(original, { label: "Changed" }), () => removeSource(original),
      () => setSourceReadAllowed(original, false), () => setNodeVisible(original, false),
      () => setNodePinned(original, true), () => updateNode(original, { label: "Changed" }),
      () => removeNode(original), () => setPublished(sid, true),
      () => kind === "profile" ? startRecheck(sid) : startProfileBuild(sid),
    ]) await expect(change()).rejects.toThrow("Wait for the current read");
    expect(await getProfile(sid)).toEqual(before);
    expect(rebuildGraph).not.toHaveBeenCalled();
  });

  it.each(["hide", "remove", "replace", "disable", "delete"])("unpublishes on the last visible work (%s) and stays private until republished", async (action) => {
    await setPublished(sid, true);
    await setNodeVisible(other, false);
    expect((await getProfile(sid)).student.published).toBe(true);
    if (action === "hide") await setNodeVisible(original, false);
    if (action === "remove") await removeNode(original);
    if (action === "replace") await updateSource(original, { locator: newText });
    if (action === "disable") await setSourceReadAllowed(original, false);
    if (action === "delete") await removeSource(original);
    expect((await getProfile(sid)).student.published).toBe(false);
    await expect(setPublished(sid, true)).rejects.toThrow("at least one piece");
    await setNodeVisible(other, true);
    expect((await getProfile(sid)).student.published).toBe(false);
    await setPublished(sid, true);
    expect((await getProfile(sid)).student.published).toBe(true);
    expect(await m.db.select().from(m.p.profilePublications).where(m.orm.eq(m.p.profilePublications.studentId, sid))).toHaveLength(2);
  });

  it("a label-only edit changes exactly the label", async () => {
    const before = await getProfile(sid);
    await updateSource(original, { label: "Renamed" });
    const after = await getProfile(sid);
    expect(after).toEqual({ ...before, sources: before.sources.map((s) => s.id === original ? { ...s, label: "Renamed" } : s) });
    expect(await m.db.select().from(m.p.suggestions).where(m.orm.eq(m.p.suggestions.studentId, sid))).toHaveLength(2);
  });

  it("rejects invalid input without discarding anything", async () => {
    const before = await getProfile(sid);
    await expect(updateSource(original, { locator: "short" })).rejects.toThrow("Say a little more");
    expect(await getProfile(sid)).toEqual(before);
  });

  it("a new locator keeps the row, retires its receipts and suggestions, and leaves the other source alone", async () => {
    const before = await getProfile(sid);
    await updateSource(original, { locator: newText });
    const after = await getProfile(sid);
    expect(after.sources.find((s) => s.id === original)).toMatchObject({ id: original, locator: newText, readAllowed: true, status: "changed", contentHash: null, lastReadAt: null });
    expect(after.sources.find((s) => s.id === other)).toEqual(before.sources.find((s) => s.id === other));
    for (const key of ["artifacts", "evidence", "nodes"] as const) expect(after[key]).toEqual(before[key].filter((v) => v.id === other));
    expect((await m.db.select().from(m.p.suggestions).where(m.orm.eq(m.p.suggestions.studentId, sid))).map((s) => s.id)).toEqual([other]);
    await expect(applySuggestion(original)).rejects.toThrow("Suggestion not found");
  });

  it("applies the add flow's excluded-term rule even to a label, and keeps reading off", async () => {
    vi.stubEnv("PATRON_PRIVATE_TERMS", "blocked-example");
    await updateSource(original, { label: "blocked-example" });
    expect((await getProfile(sid)).sources.find((s) => s.id === original)).toMatchObject({ status: "error", error: "This source is excluded.", readAllowed: false });
    await expect(rereadSource(original)).rejects.toThrow("while reading is off");
    await updateSource(original, { label: "Allowed again" });
    expect((await getProfile(sid)).sources.find((s) => s.id === original)).toMatchObject({ status: "changed", error: null, readAllowed: false });
  });

  it("renames a legacy PDF and requires a new upload to belong to the same student", async () => {
    vi.stubEnv("BLOB_STORE_ID", "");
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
    await m.db.update(m.p.sources).set({ kind: "pdf", locator: "data/uploads/legacy.pdf" }).where(m.orm.eq(m.p.sources.id, original));
    await updateSource(original, { label: "Paper" });
    await expect(updateSource(original, { locator: "data/uploads/stu_else/other.pdf" })).rejects.toThrow("Upload the PDF again.");
    expect((await getProfile(sid)).evidence.map((e) => e.id)).toContain(original);
    const locator = `data/uploads/${sid}/replacement.pdf`;
    await updateSource(original, { locator });
    const g = await getProfile(sid);
    expect(g.sources.find((s) => s.id === original)).toMatchObject({ label: "Paper", locator, status: "changed" });
    expect(g.evidence.map((e) => e.id)).toEqual([other]);
  });

  it("keeps private repos in their own panel and refuses a source that no longer exists", async () => {
    await m.db.update(m.p.sources).set({ access: "private", kind: "github_repo" }).where(m.orm.eq(m.p.sources.id, original));
    await expect(updateSource(original, { label: "Changed" })).rejects.toThrow("This source can’t be changed here.");
    await expect(rereadSource(original)).rejects.toThrow("This source can’t be changed here.");
    await expect(updateSource("missing", { label: "Changed" })).rejects.toThrow("Source not found");
    await expect(rereadSource("missing")).rejects.toThrow("Source not found");
  });

  it("keeps a shared piece of work and its other quotes when editing one source", async () => {
    await m.db.update(m.p.evidence).set({ workNodeId: original, workLabel: "Music research" }).where(m.orm.eq(m.p.evidence.id, other));
    await m.db.update(m.p.graphNodes).set({ summary: oldText, meta: { evidenceIds: [original, other] } }).where(m.orm.eq(m.p.graphNodes.id, original));
    const skill = sid + "_skill";
    await m.db.insert(m.p.graphNodes).values({ id: skill, studentId: sid, type: "skill", key: skill, label: "Research" });
    await m.db.insert(m.p.graphEdges).values({ id: sid, studentId: sid, fromId: original, toId: skill, type: "shows", strength: 1, evidenceIds: [original, other] });
    await updateSource(original, { locator: newText });
    const g = await getProfile(sid);
    expect(g.nodes.find((n) => n.id === original)).toMatchObject({ label: "Music research", summary: "", meta: { evidenceIds: [other] } });
    expect(g.evidence[0]).toMatchObject({ id: other, quote: newText });
    // The profile view doesn't carry work links, so read the kept quote's link from its row.
    const [kept] = await m.db.select({ work: m.p.evidence.workNodeId }).from(m.p.evidence).where(m.orm.eq(m.p.evidence.id, other));
    expect(kept.work).toBe(original);
    expect(g.edges[0].evidenceIds).toEqual([other]);
    expect(JSON.stringify(g.nodes)).not.toContain(oldText);
  });

  it("keeps the pin on a shared piece of work when one of its sources changes", async () => {
    await m.db.update(m.p.evidence).set({ workNodeId: original }).where(m.orm.eq(m.p.evidence.id, other));
    await m.db.update(m.p.graphNodes).set({ meta: { evidenceIds: [original, other], userPinned: true } }).where(m.orm.eq(m.p.graphNodes.id, original));
    await updateSource(original, { locator: newText });
    expect((await getProfile(sid)).nodes.find((n) => n.id === original)?.meta).toMatchObject({ evidenceIds: [other], userPinned: true });
  });

  it("a resumed read fetches and prunes only its recorded source", async () => {
    await setPublished(sid, true);
    await m.db.insert(m.p.profileRuns).values({ id: runId, studentId: sid, kind: "profile", stats: { sourceId: original } });
    const { ai } = scriptedAi({ publicItems: [{ claim: "Built the booking calendar", quote: oldText }] });
    await buildProfile(sid, runId, { ai });
    expect((await getProfile(sid)).student.published).toBe(true);
    const events = await m.db.select().from(m.core.runEvents).where(m.orm.eq(m.core.runEvents.runId, runId));
    expect(events.filter((e) => e.type === "source.reading").map((e) => e.data.sourceId)).toEqual([original]);
    expect((await m.db.select().from(m.p.sources).where(m.orm.eq(m.p.sources.id, other)))[0].contentHash).toBe("previous");
    expect((await m.db.select().from(m.p.evidence).where(m.orm.eq(m.p.evidence.id, other)))[0].quote).toBe(newText);
    expect((await m.db.select().from(m.p.artifacts).where(m.orm.eq(m.p.artifacts.id, other)))[0].text).toBe(newText);
  });
});
