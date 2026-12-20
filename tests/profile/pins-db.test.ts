/**
 * Pinning work to lead the anonymous card, on the TEST database. The summary rewrite a pin schedules is stubbed, so
 * no model is called.
 */
import "../../src/core/env";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanupStudent, openDb, testDbReachable, type Db } from "../private/helpers";

vi.mock("../../src/profile/build", async (orig) => ({ ...(await orig<typeof import("../../src/profile/build")>()), refreshSummary: vi.fn(async () => ({ headline: "", bullets: [] })) }));

const ok = await testDbReachable();
if (ok) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
const sid = "stu_test_pins";
const works = ["w1", "w2", "w3", "w4"].map((w) => `${sid}_${w}`);

describe.skipIf(!ok)("pinning work to lead the card", () => {
  let m: Db;
  let svc: typeof import("../../src/profile/service");
  const pinnedNow = async () =>
    (await m.db.select().from(m.p.graphNodes).where(m.orm.eq(m.p.graphNodes.studentId, sid)))
      .filter((n) => (n.meta as Record<string, unknown> | null)?.userPinned === true)
      .map((n) => n.id)
      .sort();

  beforeAll(async () => {
    m = await openDb();
    svc = await import("../../src/profile/service");
  });
  beforeEach(async () => {
    await cleanupStudent(m, sid);
    await svc.createStudent({ id: sid, name: "Rowan", email: "rowan@example.edu", classYear: 2028, major: "Music" });
    for (const [i, id] of works.entries()) await m.db.insert(m.p.graphNodes).values({ id, studentId: sid, key: id, type: "project", label: `Work ${i}`, visible: true });
    await m.db.insert(m.p.graphNodes).values({ id: `${sid}_hidden`, studentId: sid, key: `${sid}_hidden`, type: "project", label: "Hidden", visible: false });
    await m.db.insert(m.p.graphNodes).values({ id: `${sid}_skill`, studentId: sid, key: `${sid}_skill`, type: "skill", label: "Swift" });
  });
  afterAll(async () => {
    if (m) await cleanupStudent(m, sid);
  });

  it("pins up to three works and refuses a fourth", async () => {
    for (const id of works.slice(0, 3)) await svc.setNodePinned(id, true);
    await expect(svc.setNodePinned(works[3], true)).rejects.toThrow("You can pin three");
    expect(await pinnedNow()).toEqual(works.slice(0, 3).sort());
    await svc.setNodePinned(works[0], false);
    await svc.setNodePinned(works[3], true);
    expect(await pinnedNow()).toEqual([works[1], works[2], works[3]].sort());
  });

  it("showing hidden work again never makes a fourth pin", async () => {
    for (const id of works.slice(0, 3)) await svc.setNodePinned(id, true);
    await svc.setNodeVisible(works[0], false);
    await svc.setNodePinned(works[3], true);
    await svc.setNodeVisible(works[0], true);
    expect(await pinnedNow()).toEqual([works[1], works[2], works[3]].sort());
  });

  it("gives hidden work its pin back when one is still free", async () => {
    for (const id of works.slice(0, 3)) await svc.setNodePinned(id, true);
    await svc.setNodeVisible(works[0], false);
    await svc.setNodeVisible(works[0], true);
    expect(await pinnedNow()).toEqual(works.slice(0, 3).sort());
  });

  it("two pins at once can't both take the last place", async () => {
    for (const id of works.slice(0, 2)) await svc.setNodePinned(id, true);
    const tries = await Promise.allSettled([svc.setNodePinned(works[2], true), svc.setNodePinned(works[3], true)]);
    expect(tries.map((t) => t.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await pinnedNow()).toHaveLength(3);
  });

  it("only pins work that's included in matching, and never a skill", async () => {
    await expect(svc.setNodePinned(`${sid}_hidden`, true)).rejects.toThrow("Include this work in matching");
    await expect(svc.setNodePinned(`${sid}_skill`, true)).rejects.toThrow("Only a piece of work");
    expect(await pinnedNow()).toEqual([]);
  });

  it("keeps the student's other choices in meta when pinning and unpinning", async () => {
    await m.db.update(m.p.graphNodes).set({ meta: { userVisible: true, userEdited: { label: "Mine" } } }).where(m.orm.eq(m.p.graphNodes.id, works[0]));
    await svc.setNodePinned(works[0], true);
    await svc.setNodePinned(works[0], false);
    const [n] = await m.db.select().from(m.p.graphNodes).where(m.orm.eq(m.p.graphNodes.id, works[0]));
    expect(n.meta).toEqual({ userVisible: true, userEdited: { label: "Mine" } });
  });
});
