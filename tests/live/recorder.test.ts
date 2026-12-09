/**
 * The recorder against real rows on the TEST database (TEST_DATABASE_URL), never the dev one. A made-up student and
 * startup, a profile build with no events (the seed's case), one still running with events, and a finished search.
 * Skipped when no test database is reachable. Nothing here calls a model.
 */
import "../../src/core/env";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { startupName } from "../../src/core/recording";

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

const P = "tlive_";
const STU = `${P}stu`;
/** A word planted in every field of a private repo's rows. It must never reach a recording. */
const MARKER = "Zirconwharf";
/** The owner of a second private repo, a handle on none of the student's public sources. It must never reach a recording either. */
const PRIVATE_OWNER = "Brindlecove";
const README = "Ledger keeps the books. First it imports bank feeds every night. Then it reconciles them against invoices. It also exports a monthly close report.";

describe.skipIf(!ok)("recorder (test database)", () => {
  let db: typeof import("../../src/db/client")["db"];
  let S: typeof import("../../src/db/schema");
  let rec: typeof import("../../src/server/recorder");
  let orm: typeof import("drizzle-orm");

  async function cleanup() {
    const { like, inArray } = orm;
    const runIds = [
      ...(await db.select({ id: S.profileRuns.id }).from(S.profileRuns).where(like(S.profileRuns.studentId, `${P}%`))).map((r) => r.id),
      ...(await db.select({ id: S.matchRuns.id }).from(S.matchRuns).where(like(S.matchRuns.roleId, `${P}%`))).map((r) => r.id),
    ];
    if (runIds.length) await db.delete(S.runEvents).where(inArray(S.runEvents.runId, runIds));
    await db.delete(S.suggestions).where(like(S.suggestions.studentId, `${P}%`));
    await db.delete(S.candidates).where(like(S.candidates.roleId, `${P}%`));
    await db.delete(S.matchRuns).where(like(S.matchRuns.roleId, `${P}%`));
    await db.delete(S.roles).where(like(S.roles.id, `${P}%`));
    await db.delete(S.startups).where(like(S.startups.id, `${P}%`));
    await db.delete(S.profileRuns).where(like(S.profileRuns.studentId, `${P}%`));
    for (const t of [S.evidence, S.artifacts, S.sources, S.graphNodes, S.graphEdges]) await db.delete(t).where(like(t.studentId, `${P}%`));
    await db.delete(S.students).where(like(S.students.id, `${P}%`));
  }

  beforeAll(async () => {
    const client = await import("../../src/db/client");
    await client.ready();
    db = client.db;
    S = await import("../../src/db/schema");
    orm = await import("drizzle-orm");
    rec = await import("../../src/server/recorder");
    await cleanup();

    // Unpublished: the recorder doesn't look, and a published student would join every search's pool in the shared
    // test database (tests/matching/db.test.ts runs a search that expects an empty one).
    await db.insert(S.students).values({
      id: STU,
      name: "Quinn Zephyrine",
      email: "qzeph@example.edu",
      classYear: 2028,
      major: "Computer Science",
      published: false,
      preferences: { openTo: ["internship"], roleKinds: [], stages: [], domains: [], blockedCompanies: [], note: "" },
    } as never);
    await db.insert(S.students).values({
      id: `${P}other`,
      name: "Rowan Alder",
      email: "ralder@example.edu",
      classYear: 2027,
      major: "Economics",
      published: false,
      preferences: { openTo: ["internship"], roleKinds: [], stages: [], domains: [], blockedCompanies: [], note: "" },
    } as never);
    await db.insert(S.sources).values([
      { id: `${P}src1`, studentId: STU, kind: "github_repo", label: "github.com/quinnz/ledger", locator: "https://github.com/quinnz/ledger", readAllowed: true, status: "read", createdAt: new Date("2026-12-01T10:00:00Z") },
      { id: `${P}src2`, studentId: STU, kind: "text", label: "Bookkeeping internship", locator: "note", readAllowed: true, status: "read", createdAt: new Date("2026-12-01T10:01:00Z") },
    ] as never);
    await db.insert(S.artifacts).values([
      { id: `${P}art1`, sourceId: `${P}src1`, studentId: STU, kind: "repo", title: "ledger", url: "https://github.com/quinnz/ledger", text: README, trust: "verified", contentHash: "h1" },
      { id: `${P}art2`, sourceId: `${P}src2`, studentId: STU, kind: "note", title: "Bookkeeping internship", url: null, text: "Closed the books for a 40 person firm. Secretproject notes.", trust: "self_reported", contentHash: "h2" },
    ] as never);
    await db.insert(S.graphNodes).values([
      { id: `${P}work`, studentId: STU, type: "project", label: "Ledger", summary: "A bookkeeping app.", visible: true, key: `${P}ledger` },
      { id: `${P}skill`, studentId: STU, type: "skill", label: "Data pipelines", summary: "", visible: true, key: `${P}pipelines` },
    ] as never);
    // Saved out of reading order on purpose: the recorder should put them back in the order they appear in the text.
    const ev = (id: string, artifactId: string, quote: string, at: string, workNodeId: string | null = `${P}work`) => ({
      id: `${P}${id}`,
      studentId: STU,
      artifactId,
      claim: `Claim for ${id}`,
      quote,
      locator: "src/import.ts",
      kind: "built",
      trust: "verified",
      status: "done",
      actor: "student",
      workNodeId,
      createdAt: new Date(at),
    });
    await db.insert(S.evidence).values([
      ev("ev3", `${P}art1`, "It also exports a monthly close report.", "2026-12-01T10:02:00Z"),
      ev("ev1", `${P}art1`, "First it imports bank feeds every night.", "2026-12-01T10:03:00Z"),
      ev("ev2", `${P}art1`, "Then it reconciles them against invoices.", "2026-12-01T10:04:00Z"),
      ev("ev4", `${P}art2`, "Closed the books for a 40 person firm.", "2026-12-01T10:05:00Z", null),
      ev("ev5", `${P}art2`, "Secretproject notes.", "2026-12-01T10:06:00Z", null),
    ] as never);
    // A private repo, its stored artifact (private text is never stored) and one quote, all naming the marker.
    await db.insert(S.sources).values({ id: `${P}srcp`, studentId: STU, kind: "github_repo", label: `quinnz/${MARKER}`, locator: `https://github.com/quinnz/${MARKER}`, readAllowed: true, status: "read", access: "private", createdAt: new Date("2026-12-01T10:02:00Z") } as never);
    await db.insert(S.artifacts).values({ id: `${P}artp`, sourceId: `${P}srcp`, studentId: STU, kind: "repo", title: MARKER, url: `https://github.com/quinnz/${MARKER}`, text: "", trust: "verified", contentHash: "hp", isPrivate: true, meta: { repo: MARKER, filesRead: [`src/${MARKER}/core.ts`] } } as never);
    await db.insert(S.graphNodes).values({ id: `${P}privwork`, studentId: STU, type: "project", label: `${MARKER} engine`, summary: `Built ${MARKER}.`, visible: true, key: `${P}priv` } as never);
    await db.insert(S.evidence).values({ id: `${P}evp`, studentId: STU, artifactId: `${P}artp`, claim: `Wrote the ${MARKER} scheduler`, quote: `the ${MARKER} scheduler runs every job twice`, locator: `src/${MARKER}/core.ts`, kind: "built", trust: "verified", status: "done", actor: "student", workNodeId: `${P}privwork`, isPrivate: true, createdAt: new Date("2026-12-01T10:07:00Z") } as never);
    // A second private repo whose owner shows up nowhere public: not in a public source, the name or the email.
    await db.insert(S.sources).values({ id: `${P}srcq`, studentId: STU, kind: "github_repo", label: `${PRIVATE_OWNER}/tidepool`, locator: `https://github.com/${PRIVATE_OWNER}/tidepool`, readAllowed: true, status: "read", access: "private", createdAt: new Date("2026-12-01T10:03:00Z") } as never);
    await db.insert(S.artifacts).values({ id: `${P}artq`, sourceId: `${P}srcq`, studentId: STU, kind: "repo", title: "tidepool", url: `https://github.com/${PRIVATE_OWNER}/tidepool`, text: "", trust: "verified", contentHash: "hq", isPrivate: true, meta: { repo: "tidepool" } } as never);
    await db.insert(S.graphEdges).values({ id: `${P}edge`, studentId: STU, fromId: `${P}work`, toId: `${P}skill`, type: "demonstrates", strength: 0.8, evidenceIds: [`${P}ev1`, `${P}ev2`] } as never);
    await db.insert(S.profileRuns).values({ id: `${P}build`, studentId: STU, kind: "profile", status: "done", startedAt: new Date("2026-12-01T10:00:00Z"), finishedAt: new Date("2026-12-01T10:01:38Z") } as never);

    // A startup, its role and a finished search with events, as a search writes them.
    await db.insert(S.startups).values({ id: `${P}su`, name: "Ledgerline", domain: "ledgerline.example", oneLiner: "Bookkeeping", stage: "seed", industry: "Fintech" } as never);
    const requirements = [
      { id: "r1", text: "Has built data pipelines that ran on a schedule", kind: "must", weight: 3, evidenceHint: "" },
      { id: "r2", text: "Has worked with accounting data", kind: "nice", weight: 1, evidenceHint: "" },
    ];
    await db.insert(S.roles).values({ id: `${P}role`, startupId: `${P}su`, title: "Data Engineer", type: "internship", location: "NYC", rawText: "x", spec: { summary: "", outcomes: [], requirements, greatLooksLike: [], notUsed: [] }, status: "open" } as never);
    const t0 = new Date("2026-12-02T15:00:00Z");
    const plus = (ms: number) => new Date(t0.getTime() + ms);
    await db.insert(S.matchRuns).values({ id: `${P}search`, roleId: `${P}role`, status: "done", pool: 2, eligible: 2, judged: 1, shortlisted: 1, filteredBy: {}, stats: { requirements }, startedAt: t0, finishedAt: plus(1400) } as never);
    // A visitor's copy of the startup (src/core/sample-copies.ts) with a search of its own.
    await db.insert(S.startups).values({ id: `${P}copy`, name: "Ledgerline", domain: "ledgerline.example", oneLiner: "Bookkeeping", stage: "seed", industry: "Fintech", sampleOf: `${P}su` } as never);
    await db.insert(S.roles).values({ id: `${P}crole`, startupId: `${P}copy`, title: "Data Engineer", type: "internship", location: "NYC", rawText: "x", spec: { summary: "", outcomes: [], requirements, greatLooksLike: [], notUsed: [] }, status: "open" } as never);
    await db.insert(S.matchRuns).values({ id: `${P}csearch`, roleId: `${P}crole`, status: "done", pool: 2, eligible: 2, judged: 0, shortlisted: 0, filteredBy: {}, stats: { requirements }, startedAt: plus(5000), finishedAt: plus(6000) } as never);
    await db.insert(S.candidates).values([
      {
        id: `${P}cand_a`,
        matchRunId: `${P}search`,
        roleId: `${P}role`,
        studentId: STU,
        alias: "Candidate A",
        rank: 1,
        score: 85,
        workFit: 83,
        verdict: "shortlisted",
        requirementResults: [
          { requirementId: "r1", level: 3, evidenceIds: [`${P}ev1`, `${P}ev2`], note: "Imports bank feeds every night." },
          { requirementId: "r2", level: 1, evidenceIds: [`${P}evp`, `${P}ev5`], note: `Some bookkeeping, and the ${MARKER} scheduler.` },
        ],
      },
      { id: `${P}cand_b`, matchRunId: `${P}search`, roleId: `${P}role`, studentId: `${P}other`, alias: "", rank: 0, score: 0, workFit: 0, verdict: "below_bar" },
    ] as never);
    const events: Array<[number, string, Record<string, unknown>]> = [
      [10, "run.started", { kind: "match", roleId: `${P}role`, pool: 2 }],
      [20, "filter.applied", { eligible: 2, filteredBy: { blocked_company: 0 } }],
      [40, "retrieval.done", { considered: 2, kept: 1 }],
      [60, "candidate.judging", { alias: "Candidate A" }],
      [900, "candidate.judged", { alias: "Candidate A", workFit: 83, mutualFit: null, score: 85 }],
      [1200, "shortlist.ready", { candidateIds: [`${P}cand_a`], shortlisted: 1 }],
      [1400, "run.finished", { shortlisted: 1, judged: 1, costUsd: 0, ms: 1400 }],
    ];
    await db.insert(S.runEvents).values(events.map(([ms, type, data], i) => ({ runId: `${P}search`, seq: i + 1, at: plus(ms), type, data })) as never);
  });

  afterAll(async () => {
    if (db) await cleanup();
    vi.unstubAllEnvs();
  });

  it("rebuilds a build with no events in reading order", async () => {
    const r = (await rec.recordRun(`${P}build`))!;
    expect(r.kind).toBe("profile");
    expect(r.status).toBe("done");
    expect(r.ms).toBe(98_000);
    expect(r.sources.map((s) => s.title)).toEqual(["ledger", "Bookkeeping internship", "Private repo", "Private repo"]);
    const quotes = r.steps.filter((s) => s.kind === "quote").map((s) => (s.kind === "quote" ? s.quote.id : ""));
    expect(quotes.slice(0, 3)).toEqual([`${P}ev1`, `${P}ev2`, `${P}ev3`]);
    const kinds = r.steps.map((s) => s.kind);
    expect(kinds[0]).toBe("start");
    expect(kinds.at(-1)).toBe("end");
    // Work before what it shows, and an edge only after both its ends.
    expect(kinds.indexOf("grouping")).toBeLessThan(kinds.indexOf("node"));
    const nodeIds = r.steps.filter((s) => s.kind === "node").map((s) => (s.kind === "node" ? s.node.id : ""));
    expect(nodeIds).toEqual([`${P}work`, `${P}privwork`, `${P}skill`]);
    expect(kinds.lastIndexOf("node")).toBeLessThan(kinds.indexOf("edge"));
    expect(r.notes.join(" ")).toMatch(/order Patron reads in/);
    // The words that would name the student, including their handle.
    expect(r.student?.terms).toEqual(expect.arrayContaining(["Quinn Zephyrine", "Quinn", "quinnz", "qzeph"]));
    // A code file is set in mono.
    const first = r.steps.find((s) => s.kind === "quote");
    expect(first?.kind === "quote" && first.quote.code).toBe(true);
  });

  it("never puts a private repo's words in a recording", async () => {
    for (const run of [`${P}build`, `${P}search`]) {
      const r = (await rec.recordRun(run))!;
      expect(JSON.stringify(r).toLowerCase()).not.toContain(MARKER.toLowerCase());
    }
    const build = (await rec.recordRun(`${P}build`))!;
    // The quote is still there, as a dot with nothing on it.
    const q = build.steps.find((s) => s.kind === "quote" && s.quote.id === `${P}evp`);
    expect(q?.kind === "quote" && { quote: q.quote.quote, claim: q.quote.claim, where: q.quote.where, code: q.quote.code }).toEqual({ quote: "", claim: "", where: "", code: false });
    expect(build.sources.find((s) => s.id === `${P}srcp`)).toMatchObject({ title: "Private repo", private: true });
    const search = (await rec.recordRun(`${P}search`))!;
    const level = search.steps.find((s) => s.kind === "level" && s.requirementId === "r2");
    expect(level?.kind === "level" && level.cited.find((c) => c.evidenceId === `${P}evp`)).toMatchObject({ quote: "", claim: "", where: "", from: "Private repo" });
  });

  it("never carries the owner of a private-only repo, not even in the words it masks", async () => {
    for (const run of [`${P}build`, `${P}search`]) {
      const r = (await rec.recordRun(run))!;
      expect(JSON.stringify(r).toLowerCase()).not.toContain(PRIVATE_OWNER.toLowerCase());
    }
    // The public handle still masks, so Hide names keeps working.
    const build = (await rec.recordRun(`${P}build`))!;
    expect(build.student?.terms).toContain("quinnz");
    const search = (await rec.recordRun(`${P}search`))!;
    expect(search.people[0].terms).toContain("quinnz");
    expect(search.people[0].terms.map((t) => t.toLowerCase())).not.toContain(PRIVATE_OWNER.toLowerCase());
  });

  it("drops anything that names a private term", async () => {
    vi.stubEnv("PATRON_PRIVATE_TERMS", "Secretproject");
    const r = (await rec.recordRun(`${P}build`))!;
    const text = JSON.stringify(r);
    expect(text).not.toMatch(/Secretproject/i);
    vi.unstubAllEnvs();
  });

  it("checks blocked terms for a student with no private repo at all", async () => {
    // A student whose every source is public: a work card and a file path both carry a blocked term.
    const BLOCKED = "Halcyonbrook";
    const PUB = `${P}pubstu`;
    await db.insert(S.students).values({ id: PUB, name: "Tamsin Vell", email: "tvell@example.edu", classYear: 2027, major: "History", published: false, preferences: { openTo: ["internship"], roleKinds: [], stages: [], domains: [], blockedCompanies: [], note: "" } } as never);
    await db.insert(S.sources).values({ id: `${P}pubsrc`, studentId: PUB, kind: "github_repo", label: "github.com/tvell/archive", locator: "https://github.com/tvell/archive", readAllowed: true, status: "read" } as never);
    await db.insert(S.artifacts).values({ id: `${P}pubart`, sourceId: `${P}pubsrc`, studentId: PUB, kind: "repo", title: "archive", url: "https://github.com/tvell/archive", text: "It indexes letters by date.", trust: "verified", contentHash: "hpub" } as never);
    await db.insert(S.graphNodes).values({ id: `${P}pubwork`, studentId: PUB, type: "project", label: `${BLOCKED} archive`, summary: "A letter index.", visible: true, key: `${P}pubwork` } as never);
    await db.insert(S.graphNodes).values({ id: `${P}pubskill`, studentId: PUB, type: "skill", label: `${BLOCKED} tooling`, summary: "", visible: true, key: `${P}pubskill` } as never);
    await db.insert(S.evidence).values({ id: `${P}pubev`, studentId: PUB, artifactId: `${P}pubart`, claim: "Indexed letters by date", quote: "It indexes letters by date.", locator: `docs/${BLOCKED}/index.md`, kind: "built", trust: "verified", status: "done", actor: "student", workNodeId: `${P}pubwork` } as never);
    await db.insert(S.profileRuns).values({ id: `${P}pubbuild`, studentId: PUB, kind: "profile", status: "done", startedAt: new Date("2026-12-03T10:00:00Z"), finishedAt: new Date("2026-12-03T10:00:30Z") } as never);

    // Without the term configured it is just a word.
    const plain = (await rec.recordRun(`${P}pubbuild`))!;
    expect(JSON.stringify(plain)).toContain(BLOCKED);

    vi.stubEnv("PATRON_PRIVATE_TERMS", BLOCKED);
    try {
      const r = (await rec.recordRun(`${P}pubbuild`))!;
      expect(JSON.stringify(r).toLowerCase()).not.toContain(BLOCKED.toLowerCase());
      // The quote stays, without its place; the work card and the skill keep plain names.
      const q = r.steps.find((x) => x.kind === "quote");
      expect(q?.kind === "quote" && { quote: q.quote.quote, where: q.quote.where }).toEqual({ quote: "It indexes letters by date.", where: "" });
      const labels = r.steps.flatMap((x) => (x.kind === "node" ? [x.node.label] : []));
      expect(labels).toEqual(["A piece of work", "A skill"]);
      // The ids the player keys on are left alone.
      expect(q?.kind === "quote" && q.quote.workId).toBe(`${P}pubwork`);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("screens a private repo's names even when only the source or one quote carries the flag", async () => {
    const W = `${P}flagstu`;
    await db.insert(S.students).values({ id: W, name: "Ines Corwell", email: "icorwell@example.edu", classYear: 2027, major: "Statistics", published: false, preferences: { openTo: ["internship"], roleKinds: [], stages: [], domains: [], blockedCompanies: [], note: "" } } as never);
    await db.insert(S.sources).values([
      // Added as a private repo, but what was read from it isn't flagged itself.
      { id: `${P}fsrc1`, studentId: W, kind: "github_repo", label: "github.com/icorwell/tallow", locator: "https://github.com/icorwell/tallow", access: "private", readAllowed: true, status: "read" },
      { id: `${P}fsrc2`, studentId: W, kind: "github_repo", label: "github.com/icorwell/notes", locator: "https://github.com/icorwell/notes", readAllowed: true, status: "read" },
    ] as never);
    await db.insert(S.artifacts).values([
      { id: `${P}fart1`, sourceId: `${P}fsrc1`, studentId: W, kind: "repo", title: "tallow", url: "https://github.com/icorwell/tallow", text: "", trust: "verified", contentHash: "hf1", meta: { filesRead: ["src/Quillforge/engine.ts"] } },
      { id: `${P}fart2`, sourceId: `${P}fsrc2`, studentId: W, kind: "repo", title: "notes", url: "https://github.com/icorwell/notes", text: "Notes on sampling.", trust: "verified", contentHash: "hf2" },
    ] as never);
    await db.insert(S.graphNodes).values([
      { id: `${P}fwork1`, studentId: W, type: "project", label: "Quillforge engine", summary: "A pricing engine.", visible: true, key: `${P}fwork1` },
      { id: `${P}fwork2`, studentId: W, type: "project", label: "Marrowgate survey", summary: "A survey tool.", visible: true, key: `${P}fwork2` },
      { id: `${P}fwork3`, studentId: W, type: "project", label: "Sampling notes", summary: "Notes.", visible: true, key: `${P}fwork3` },
    ] as never);
    await db.insert(S.evidence).values([
      { id: `${P}fev1`, studentId: W, artifactId: `${P}fart1`, claim: "Built a pricing engine", quote: "The engine prices each order.", locator: "src/Quillforge/engine.ts", kind: "built", trust: "verified", status: "done", actor: "student", workNodeId: `${P}fwork1` },
      // One quote flagged private under an artifact that isn't.
      { id: `${P}fev2`, studentId: W, artifactId: `${P}fart2`, claim: "Built a survey tool", quote: "Marrowgate weights each answer.", locator: "src/Marrowgate/weights.py", kind: "built", trust: "verified", status: "done", actor: "student", workNodeId: `${P}fwork2`, isPrivate: true },
      { id: `${P}fev3`, studentId: W, artifactId: `${P}fart2`, claim: "Wrote sampling notes", quote: "Notes on sampling.", locator: "README.md", kind: "wrote", trust: "verified", status: "done", actor: "student", workNodeId: `${P}fwork3` },
    ] as never);
    await db.insert(S.profileRuns).values({ id: `${P}flagbuild`, studentId: W, kind: "profile", status: "done", startedAt: new Date("2026-12-03T11:00:00Z"), finishedAt: new Date("2026-12-03T11:00:30Z") } as never);
    const r = (await rec.recordRun(`${P}flagbuild`))!;
    const json = JSON.stringify(r).toLowerCase();
    for (const word of ["quillforge", "marrowgate", "tallow"]) expect(json).not.toContain(word);
    const labels = r.steps.flatMap((x) => (x.kind === "node" && x.node.type === "project" ? [x.node.label] : []));
    expect(labels).toEqual(["Work in a private repo", "Work in a private repo", "Sampling notes"]);
    expect(json).toContain("notes on sampling.");
  });

  it("follows a build that is still running from its events", async () => {
    const started = new Date(Date.now() - 4000);
    await db.insert(S.profileRuns).values({ id: `${P}live`, studentId: STU, kind: "profile", status: "running", startedAt: started } as never);
    await db.insert(S.runEvents).values([
      { runId: `${P}live`, seq: 1, at: new Date(started.getTime() + 100), type: "run.started", data: { kind: "profile", studentId: STU, sources: [] } },
      { runId: `${P}live`, seq: 2, at: new Date(started.getTime() + 300), type: "source.reading", data: { sourceId: `${P}src1`, label: "ledger" } },
      { runId: `${P}live`, seq: 3, at: new Date(started.getTime() + 900), type: "evidence.found", data: { evidenceId: `${P}ev2`, artifactId: `${P}art1`, claim: "x", kind: "built", trust: "verified" } },
    ] as never);
    const r = (await rec.recordRun(`${P}live`))!;
    expect(r.status).toBe("running");
    expect(r.steps.map((s) => s.kind)).toEqual(["start", "source", "quote"]);
    expect(r.steps.map((s) => s.at)).toEqual([100, 300, 900]);
    const q = r.steps[2];
    expect(q.kind === "quote" && q.quote.quote).toBe("Then it reconciles them against invoices.");

    // With a newer build on record, the finished one replays the profile as it is now, and says so.
    const { REWRITTEN_NOTE } = await import("../../src/core/recording");
    expect((await rec.recordRun(`${P}build`))!.notes).toContain(REWRITTEN_NOTE);

    const list = await rec.recentRuns(50);
    const mine = list.filter((x) => x.runId.startsWith(P));
    expect(mine[0].runId).toBe(`${P}live`);
    expect(mine[0].student?.name).toBe("Quinn Zephyrine");
  });

  it("gives a re-check suggestion from a private repo only its kind and a plain title", async () => {
    const started = new Date("2026-12-05T10:00:00Z");
    const plus = (ms: number) => new Date(started.getTime() + ms);
    await db.insert(S.profileRuns).values({ id: `${P}recheck`, studentId: STU, kind: "recheck", status: "done", startedAt: started, finishedAt: plus(5000) } as never);
    await db.insert(S.runEvents).values([
      { runId: `${P}recheck`, seq: 1, at: plus(100), type: "run.started", data: { kind: "recheck", studentId: STU } },
      { runId: `${P}recheck`, seq: 2, at: plus(200), type: "source.reading", data: { sourceId: `${P}src1` } },
      { runId: `${P}recheck`, seq: 3, at: plus(900), type: "evidence.found", data: { evidenceId: `${P}ev1` } },
      { runId: `${P}recheck`, seq: 4, at: plus(4900), type: "run.finished", data: {} },
    ] as never);
    // A new file in the private repo that its stored identity doesn't know yet, and a public suggestion.
    await db.insert(S.suggestions).values([
      { id: `${P}sug_priv`, studentId: STU, kind: "new_work", title: "New project found: Kestrelmoor sync (kestrelmoor/sync.ts)", detail: "x", payload: { sourceId: `${P}srcp` }, status: "open", createdAt: plus(3000) },
      { id: `${P}sug_pub`, studentId: STU, kind: "new_evidence", title: "New evidence for Ledger: exports a monthly close report", detail: "x", payload: { sourceId: `${P}src1` }, status: "open", createdAt: plus(3500) },
    ] as never);
    const r = (await rec.recordRun(`${P}recheck`))!;
    const sugg = r.steps.filter((x) => x.kind === "suggestion");
    expect(sugg).toEqual([
      { kind: "suggestion", at: 3000, title: "New work found in a private repo", change: "new_work", private: true },
      { kind: "suggestion", at: 3500, title: "New evidence for Ledger: exports a monthly close report", change: "new_evidence", private: false },
    ]);
    expect(JSON.stringify(r).toLowerCase()).not.toContain("kestrelmoor");
  });

  it("shows a second look's passage only with public evidence behind it", async () => {
    const t0 = new Date("2026-11-30T15:00:00Z"); // before the fixture search, so it stays the role's latest
    const plus = (ms: number) => new Date(t0.getTime() + ms);
    await db.insert(S.matchRuns).values({ id: `${P}search4`, roleId: `${P}role`, status: "done", pool: 1, eligible: 1, judged: 1, shortlisted: 1, filteredBy: {}, stats: { requirements: [{ id: "r1", text: "Has built data pipelines that ran on a schedule", kind: "must", weight: 3 }, { id: "r2", text: "Has worked with accounting data", kind: "nice", weight: 1 }] }, startedAt: t0, finishedAt: plus(2000) } as never);
    await db.insert(S.candidates).values({
      id: `${P}cand_4`,
      matchRunId: `${P}search4`,
      roleId: `${P}role`,
      studentId: STU,
      alias: "Candidate A",
      rank: 1,
      score: 80,
      workFit: 80,
      verdict: "shortlisted",
      requirementResults: [
        { requirementId: "r1", level: 2, evidenceIds: [], note: "Lifted with nothing behind it." },
        { requirementId: "r2", level: 2, evidenceIds: [`${P}ev2`], note: "Reconciles against invoices." },
      ],
      debug: {
        secondLook: {
          lift: ["r1", "r2"],
          looks: [
            { requirementId: "r1", lifted: true, passage: "a passage with no row behind it", evidenceIds: [] },
            { requirementId: "r2", lifted: true, passage: "Then it reconciles them against invoices.", evidenceIds: [`${P}ev2`] },
          ],
        },
      },
    } as never);
    await db.insert(S.runEvents).values([
      { runId: `${P}search4`, seq: 1, at: plus(10), type: "run.started", data: { pool: 1 } },
      { runId: `${P}search4`, seq: 2, at: plus(60), type: "candidate.judging", data: { alias: "Candidate A" } },
      { runId: `${P}search4`, seq: 3, at: plus(900), type: "candidate.judged", data: { alias: "Candidate A" } },
      { runId: `${P}search4`, seq: 4, at: plus(1500), type: "candidate.second_look", data: { alias: "Candidate A" } },
      { runId: `${P}search4`, seq: 5, at: plus(1600), type: "candidate.judged", data: { alias: "Candidate A" } },
      { runId: `${P}search4`, seq: 6, at: plus(1900), type: "shortlist.ready", data: { candidateIds: [`${P}cand_4`] } },
      { runId: `${P}search4`, seq: 7, at: plus(2000), type: "run.finished", data: {} },
    ] as never);
    const r = (await rec.recordRun(`${P}search4`))!;
    const look = r.steps.find((x) => x.kind === "second_look");
    expect(look?.kind === "second_look" && look.lifted.map((l) => [l.requirementId, l.passage])).toEqual([
      ["r1", ""],
      ["r2", "Then it reconciles them against invoices."],
    ]);
    expect(JSON.stringify(r)).not.toContain("no row behind it");
    // The first pass shows the level the judge gave, without the evidence the second look found later.
    const first = r.steps.filter((x) => x.kind === "level");
    expect(first.map((x) => (x.kind === "level" ? [x.requirementId, x.level, x.cited.length, x.note] : null))).toEqual([
      ["r1", 1, 0, rec.FIRST_READING_NOTE],
      ["r2", 1, 0, rec.FIRST_READING_NOTE],
    ]);
    expect(look?.kind === "second_look" && look.lifted.map((l) => [l.level, l.cited.map((c) => c.evidenceId)])).toEqual([
      [2, []],
      [2, [`${P}ev2`]],
    ]);

    // A search with no events still tells its second look, right after judging.
    await db.insert(S.matchRuns).values({ id: `${P}search5`, roleId: `${P}role`, status: "done", pool: 1, eligible: 1, judged: 1, shortlisted: 1, filteredBy: {}, stats: {}, startedAt: new Date("2026-11-29T15:00:00Z"), finishedAt: new Date("2026-11-29T15:00:02Z") } as never);
    await db.insert(S.candidates).values({ id: `${P}cand_5`, matchRunId: `${P}search5`, roleId: `${P}role`, studentId: STU, alias: "Candidate A", rank: 1, score: 80, workFit: 80, verdict: "shortlisted", requirementResults: [{ requirementId: "r1", level: 3, evidenceIds: [`${P}ev1`], note: "Imports nightly." }, { requirementId: "r2", level: 2, evidenceIds: [`${P}ev2`], note: "Reconciles." }], debug: { secondLook: { lift: ["r2"], looks: [{ requirementId: "r2", lifted: true, passage: "Then it reconciles them against invoices.", evidenceIds: [`${P}ev2`] }] } } } as never);
    const r5 = (await rec.recordRun(`${P}search5`))!;
    expect(r5.steps.map((x) => x.kind)).toEqual(["role", "filter", "retrieval", "judging", "level", "level", "judged", "second_look", "shortlist", "end"]);
  });

  it("gives a search still going the pool size from its start event", async () => {
    const started = new Date(Date.now() - 3000);
    // A search saves its pool size only when it finishes, so the row still says 0.
    await db.insert(S.matchRuns).values({ id: `${P}livesearch`, roleId: `${P}role`, status: "running", pool: 0, eligible: 0, judged: 0, shortlisted: 0, filteredBy: {}, stats: {}, startedAt: started } as never);
    await db.insert(S.runEvents).values({ runId: `${P}livesearch`, seq: 1, at: new Date(started.getTime() + 50), type: "run.started", data: { kind: "match", roleId: `${P}role`, pool: 7 } } as never);
    const r = (await rec.recordRun(`${P}livesearch`))!;
    expect(r.status).toBe("running");
    expect(r.pool).toBe(7);
    const role = r.steps[0];
    expect(role.kind === "role" && role.pool).toBe(7);
    await db.update(S.matchRuns).set({ status: "failed" }).where(orm.eq(S.matchRuns.id, `${P}livesearch`));
  });

  it("rebuilds a search with the levels and the evidence the judge cited", async () => {
    const r = (await rec.recordRun(`${P}search`))!;
    expect(r.kind).toBe("search");
    expect(r.startup?.name).toBe("Ledgerline");
    expect(r.role?.title).toBe("Data Engineer");
    expect(r.steps.map((s) => s.kind)).toEqual(["role", "filter", "retrieval", "judging", "level", "level", "judged", "shortlist", "end"]);
    const level = r.steps.find((s) => s.kind === "level" && s.requirementId === "r1");
    expect(level?.kind === "level" && level.level).toBe(3);
    expect(level?.kind === "level" && level.cited.map((c) => c.quote)).toEqual(["First it imports bank feeds every night.", "Then it reconciles them against invoices."]);
    const judged = r.steps.find((s) => s.kind === "judged");
    expect(judged?.kind === "judged" && judged.clears).toBe(true);
    const shortlist = r.steps.find((s) => s.kind === "shortlist");
    expect(shortlist?.kind === "shortlist" && shortlist.aliases).toEqual(["Candidate A"]);
    // Only the people the search judged are in it, under their aliases.
    expect(r.people.map((p) => p.alias)).toEqual(["Candidate A"]);
    expect(JSON.stringify(r)).not.toMatch(/Rowan|Alder/);
  });

  it("shows a failed search's plain reason, never its raw error", async () => {
    const RAW = "TypeError: cannot read judgeTier of undefined at pipeline.ts:812";
    await db.insert(S.matchRuns).values({ id: `${P}fsearch`, roleId: `${P}role`, status: "failed", pool: 2, eligible: 0, judged: 0, shortlisted: 0, filteredBy: {}, error: RAW, note: "Matching failed. Try again.", startedAt: new Date("2026-12-02T16:00:00Z"), finishedAt: new Date("2026-12-02T16:00:02Z") } as never);
    const r = (await rec.recordRun(`${P}fsearch`))!;
    expect(r.status).toBe("failed");
    const end = r.steps.at(-1);
    expect(end?.kind === "end" && { ok: end.ok, message: end.message }).toEqual({ ok: false, message: "Matching failed. Try again." });
    expect(JSON.stringify(r)).not.toMatch(/TypeError|pipeline\.ts|judgeTier/);
  });

  it("names a search in a visitor's copy the way the admin feed does", async () => {
    const r = (await rec.recordRun(`${P}csearch`))!;
    expect(r.startup).toMatchObject({ name: "Ledgerline", copy: true });
    expect(startupName(r.startup, true)).toBe("A visitor's copy of Ledgerline");
    expect((await rec.recordRun(`${P}search`))!.startup?.copy).toBe(false);
    const listed = (await rec.recentRuns(500)).find((x) => x.runId === `${P}csearch`);
    expect(listed?.startup).toMatchObject({ name: "Ledgerline", copy: true });
  });

  it("checks what a search can't show about itself before it may go public", async () => {
    // The fixture search judged a student with private repos and cited a private quote.
    expect(await rec.publicSearchProblems(`${P}search`)).toEqual(["Someone the search judged has a private repo.", "The judge cited evidence from a private repo."]);
    // A visitor's copy, whose pool isn't on record either.
    const copy = await rec.publicSearchProblems(`${P}csearch`);
    expect(copy).toContain("The search ran in a visitor's copy of a sample startup.");
    expect(copy.join(" ")).toMatch(/only 0 are on record/);

    // A clean sample search: a sample startup, one sample student in the pool, judged with public evidence only.
    const requirements = [{ id: "r1", text: "Has kept accounts for a real business", kind: "must", weight: 3, evidenceHint: "" }];
    await db.insert(S.startups).values({ id: `${P}su2`, name: "Tallyhouse", domain: "tallyhouse.example", oneLiner: "Accounts", stage: "seed", industry: "Fintech" } as never);
    await db.insert(S.roles).values({ id: `${P}role2`, startupId: `${P}su2`, title: "Finance Intern", type: "internship", location: "NYC", rawText: "x", spec: { summary: "", outcomes: [], requirements, greatLooksLike: [], notUsed: [] }, status: "open" } as never);
    await db.insert(S.sources).values({ id: `${P}rsrc`, studentId: `${P}other`, kind: "github_repo", label: "github.com/ralder/tally", locator: "https://github.com/ralder/tally", readAllowed: true, status: "read" } as never);
    await db.insert(S.artifacts).values({ id: `${P}rart`, sourceId: `${P}rsrc`, studentId: `${P}other`, kind: "repo", title: "tally", url: "https://github.com/ralder/tally", text: "Rowan Alder kept the books for the co-op.", trust: "verified", contentHash: "hr" } as never);
    await db.insert(S.evidence).values({ id: `${P}rev`, studentId: `${P}other`, artifactId: `${P}rart`, claim: "Kept the co-op's books", quote: "Rowan Alder kept the books for the co-op.", locator: "ralder/tally/README.md", kind: "built", trust: "verified", status: "done", actor: "student" } as never);
    const t0 = new Date("2026-12-04T15:00:00Z");
    await db.insert(S.matchRuns).values({ id: `${P}search2`, roleId: `${P}role2`, status: "done", pool: 1, eligible: 1, judged: 1, shortlisted: 1, filteredBy: {}, stats: { requirements }, startedAt: t0, finishedAt: new Date(t0.getTime() + 900) } as never);
    await db.insert(S.candidates).values({ id: `${P}cand_r`, matchRunId: `${P}search2`, roleId: `${P}role2`, studentId: `${P}other`, alias: "Candidate A", rank: 1, score: 80, workFit: 80, verdict: "shortlisted", requirementResults: [{ requirementId: "r1", level: 3, evidenceIds: [`${P}rev`], note: "Rowan kept the co-op's books." }] } as never);
    expect(await rec.publicSearchProblems(`${P}search2`)).toEqual([]);
    const { publicRecording } = await import("../../src/core/public-recording");
    const pub = publicRecording((await rec.recordRun(`${P}search2`))!);
    const json = JSON.stringify(pub).toLowerCase();
    for (const word of ["rowan", "alder", "ralder", `${P}other`]) expect(json).not.toContain(word);
    expect(json).toContain("candidate a kept the books for the co-op.");

    // The same search with one real student in its pool, filtered out before judging, is refused.
    await db.insert(S.students).values({ id: `${P}real`, name: "Sol Mercer", email: "smercer@yale.edu", classYear: 2027, major: "Physics", published: false, isSample: false, preferences: { openTo: ["internship"], roleKinds: [], stages: [], domains: [], blockedCompanies: [], note: "" } } as never);
    await db.insert(S.matchRuns).values({ id: `${P}search3`, roleId: `${P}role2`, status: "done", pool: 2, eligible: 1, judged: 1, shortlisted: 1, filteredBy: {}, stats: { requirements }, startedAt: new Date(t0.getTime() + 5000), finishedAt: new Date(t0.getTime() + 6000) } as never);
    await db.insert(S.candidates).values([
      { id: `${P}cand_r3`, matchRunId: `${P}search3`, roleId: `${P}role2`, studentId: `${P}other`, alias: "Candidate A", rank: 1, score: 80, workFit: 80, verdict: "shortlisted", requirementResults: [{ requirementId: "r1", level: 3, evidenceIds: [`${P}rev`], note: "Kept the books." }] },
      { id: `${P}cand_s3`, matchRunId: `${P}search3`, roleId: `${P}role2`, studentId: `${P}real`, alias: "", rank: 0, score: 0, workFit: 0, verdict: "filtered", filterReason: "Not open to this kind of role" },
    ] as never);
    expect(await rec.publicSearchProblems(`${P}search3`)).toEqual(["One person in the pool is not a sample student, or no longer on record."]);
  });

  it("finds a student's latest build and a role's latest search", async () => {
    expect(await rec.resolveRun(STU)).toBe(`${P}build`);
    expect(await rec.resolveRun(`${P}role`)).toBe(`${P}search`);
    expect(await rec.recordRun(`${P}nothing`)).toBeNull();
  });
});
