/**
 * The student's check, on the TEST database (TEST_DATABASE_URL), with a stubbed GitHub and a scripted model: private
 * findings wait as pending, using them puts them in, leaving one out hides it, a rebuild keeps both choices, and a
 * recheck's new private findings never apply on their own. Skipped when no test database is reachable.
 */
import "../../src/core/env";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { REPO_NAME, cleanupStudent, fakeGithub, openDb, privateReposEnv, scriptedAi, seedPrivateStudent, settleJobs, testDbReachable, type Db } from "./helpers";
import type { Ai } from "../../src/ai/gemini";

const ok = await testDbReachable();
if (ok) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

// Background rebuilds use the module's model: point it at the scripted one, so nothing can reach Gemini.
const holder = vi.hoisted(() => ({ ai: null as Ai | null }));
vi.mock("../../src/ai/gemini", async (orig) => {
  const real = (await orig()) as typeof import("../../src/ai/gemini");
  const fail = () => {
    throw new Error("no scripted model set");
  };
  return { ...real, ai: { json: (o: never) => (holder.ai ? holder.ai.json(o) : fail()), embed: (t: string[]) => (holder.ai ? holder.ai.embed(t) : fail()) } };
});

const SID = "tst_pr_review";
const PUBLIC_TEXT = "I built a scheduling app for my dorm in TypeScript and shipped it to the residents of my floor last spring.";
const Q1 = "The tests cover every payout path and run on each push to the main branch.";
const Q2 = "Payouts retry three times with backoff before they alert the on-call person.";
const Q3 = "Settlement files are checked against the bank totals every night before posting.";
const README = `# Ledger\n\n${Q1}\n\n${Q2}\n`;

describe.skipIf(!ok)("the student's check of a private repo (test database)", () => {
  let m: Db;
  let service: typeof import("../../src/profile/service");
  let build: typeof import("../../src/profile/build");
  let recheck: typeof import("../../src/profile/recheck");
  const gh = fakeGithub({ files: { "README.md": README, "package.json": `{"name":"ledger","dependencies":{"pg":"^8"}}` }, commits: ["Add payout retries"] });
  const script = scriptedAi({
    publicItems: [{ claim: "Built a dorm scheduling app in TypeScript", quote: "I built a scheduling app for my dorm in TypeScript" }],
    privateItems: [
      { claim: "Wrote tests that cover every payout path of a payments backend", quote: Q1 },
      { claim: "Added retries with backoff to a payout job", quote: Q2 },
    ],
  });
  let privSrc = "";
  const rows = async () => m.db.select().from(m.p.evidence).where(m.orm.eq(m.p.evidence.studentId, SID));

  beforeAll(async () => {
    for (const [k, v] of Object.entries(privateReposEnv())) vi.stubEnv(k, v);
    vi.stubGlobal("fetch", gh.fetch);
    holder.ai = script.ai;
    m = await openDb();
    service = await import("../../src/profile/service");
    build = await import("../../src/profile/build");
    recheck = await import("../../src/profile/recheck");
    await cleanupStudent(m, SID);
    privSrc = (await seedPrivateStudent(m, SID, PUBLIC_TEXT)).priv;
  }, 120_000);

  afterAll(async () => {
    await settleJobs();
    if (m) await cleanupStudent(m, SID);
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("stores private findings as pending and keeps them out of the graph, the embeddings and the summary", async () => {
    await build.buildProfile(SID, `${SID}_run1`, { ai: script.ai });
    const ev = await rows();
    const priv = ev.filter((e) => e.isPrivate);
    const pub = ev.filter((e) => !e.isPrivate);
    expect(priv).toHaveLength(2);
    expect(priv.every((e) => e.review === "pending" && e.workNodeId === null)).toBe(true);
    expect(pub).toHaveLength(1);
    expect(pub[0].review).toBe("approved");
    expect(pub[0].workNodeId).not.toBeNull();

    const [art] = await m.db.select().from(m.p.artifacts).where(m.orm.eq(m.p.artifacts.sourceId, privSrc));
    expect(art).toMatchObject({ text: "", url: null, isPrivate: true });
    expect((art.meta as Record<string, unknown>).words).toBeGreaterThan(10);

    const [stu] = await m.db.select().from(m.p.students).where(m.orm.eq(m.p.students.id, SID));
    const shownIds = (stu.anonymizedEvidence as Array<{ evidenceId: string }>).map((x) => x.evidenceId);
    for (const e of priv) expect(shownIds).not.toContain(e.id);
    expect(script.embedded.join("\n")).not.toContain("payout");
    // The repo's name never reached a model outside the private read itself.
    for (const c of script.calls.filter((c) => c.purpose !== "extract")) expect(c.prompt).not.toContain(REPO_NAME);
  });

  it("uses the findings the student keeps, hides the one left out, and a rebuild keeps both choices", async () => {
    const [keep, leave] = (await rows()).filter((e) => e.isPrivate).sort((a, b) => a.quote.localeCompare(b.quote));
    expect(leave.quote).toBe(Q1);
    script.calls.length = 0;
    script.embedded.length = 0;
    expect(await service.keepPrivateFindings(privSrc, [leave.id])).toEqual({ approved: 1, hidden: 1 });
    await settleJobs();

    let ev = await rows();
    const k = ev.find((e) => e.id === keep.id)!;
    const l = ev.find((e) => e.id === leave.id)!;
    expect(k).toMatchObject({ review: "approved" });
    expect(k.workNodeId).not.toBeNull();
    expect(l).toMatchObject({ review: "hidden", workNodeId: null });
    // The kept item reaches the models as its claim alone.
    expect(script.embedded).toContain(keep.claim);
    expect(script.embedded.join("\n")).not.toContain(Q2);
    for (const c of script.calls) {
      expect(c.prompt).not.toContain(Q2);
      expect(c.prompt).not.toContain(Q1);
      expect(c.prompt).not.toContain(REPO_NAME);
    }

    await build.buildProfile(SID, `${SID}_run2`, { ai: script.ai });
    ev = await rows();
    expect(ev.find((e) => e.id === keep.id)?.review).toBe("approved");
    expect(ev.find((e) => e.id === leave.id)?.review).toBe("hidden");

    await service.setEvidenceReview(keep.id, "hidden");
    await settleJobs();
    expect((await rows()).find((e) => e.id === keep.id)).toMatchObject({ review: "hidden", workNodeId: null });
    await service.setEvidenceReview(keep.id, "approved");
    await settleJobs();
    expect((await rows()).find((e) => e.id === keep.id)?.workNodeId).not.toBeNull();

    const pub = (await rows()).find((e) => !e.isPrivate)!;
    await expect(service.setEvidenceReview(pub.id, "hidden")).rejects.toThrow(/private repo/);
  });

  it("never applies a recheck's new private findings on its own, even with automatic updates on", async () => {
    await m.db.update(m.p.students).set({ autoApplyUpdates: true }).where(m.orm.eq(m.p.students.id, SID));
    gh.state.files["README.md"] = `${README}\n${Q3}\n`;
    script.calls.length = 0;
    const scriptWithNew = scriptedAi({
      publicItems: [{ claim: "Built a dorm scheduling app in TypeScript", quote: "I built a scheduling app for my dorm in TypeScript" }],
      privateItems: [
        { claim: "Wrote tests that cover every payout path of a payments backend", quote: Q1 },
        { claim: "Added retries with backoff to a payout job", quote: Q2 },
        { claim: "Wrote a nightly check of settlement files against bank totals", quote: Q3 },
      ],
    });
    holder.ai = scriptWithNew.ai;
    await recheck.recheckSources(SID, `${SID}_recheck`, { ai: scriptWithNew.ai });
    await settleJobs();
    const sug = (await m.db.select().from(m.p.suggestions).where(m.orm.eq(m.p.suggestions.studentId, SID))).filter((s) => (s.payload as Record<string, unknown>).sourceId === privSrc);
    expect(sug.length).toBeGreaterThan(0);
    expect(sug.every((s) => s.status === "open")).toBe(true);
    // The payload keeps no copy of the code.
    for (const s of sug) {
      const a = (s.payload as { artifact?: { text?: string } }).artifact;
      if (a) expect(a.text).toBe("");
    }
    expect((await rows()).some((e) => e.quote === Q3)).toBe(false);
    holder.ai = script.ai;
  });
});
