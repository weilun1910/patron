/**
 * The promise, end to end on the TEST database (TEST_DATABASE_URL): nothing from a private repo but its checked claim
 * reaches a founder, before or after an intro. A student with a public source and a private repo is read through a
 * stubbed GitHub, approves the private findings, and is matched by a stub model that echoes everything it's given into
 * every field it writes. Then every founder-facing read, the stored cards, the run events and the prompts are searched
 * for words planted in the repo (built at runtime). Removing the repo afterwards takes its lines off the approved card
 * and intro, with a plain line saying so. Skipped when no test database is reachable. No model and no GitHub.
 */
import "../../src/core/env";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { FULL_NAME, LOGIN, REPO_NAME, cleanupStudent, fakeGithub, openDb, privateReposEnv, scriptedAi, seedPrivateStudent, settleJobs, testDbReachable, type Db, type Recorded } from "./helpers";
import type { Ai, JsonRequest } from "../../src/ai/gemini";

const ok = await testDbReachable();
if (ok) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

const holder = vi.hoisted(() => ({ ai: null as Ai | null }));
vi.mock("../../src/ai/gemini", async (orig) => {
  const real = (await orig()) as typeof import("../../src/ai/gemini");
  const fail = () => {
    throw new Error("no scripted model set");
  };
  return { ...real, ai: { json: (o: never) => (holder.ai ? holder.ai.json(o) : fail()), embed: (t: string[]) => (holder.ai ? holder.ai.embed(t) : fail()) } };
});

// The student stays unpublished in the database, so searches in other test files running at the same time never see
// them. This file's founder reads and its own search see them as published, through the store's two loaders.
vi.mock("../../src/match/store", async (orig) => {
  const real = (await orig()) as typeof import("../../src/match/store");
  const me = "tst_pl_stu";
  const loadBundles: typeof real.loadBundles = async (ids, q) => (await real.loadBundles(ids, q)).map((b) => (b.student.id === me ? { ...b, student: { ...b.student, published: true } } : b));
  const loadPool: typeof real.loadPool = async (roleId) => {
    if (!roleId.startsWith("tst_pl_")) return real.loadPool(roleId);
    const [b] = await loadBundles([me]);
    return b ? [real.bundleToPool(b, { activeIntros: 0, declinedStartupIds: [], withdrawnStartupIds: [], founderPassedOnRole: false, introducedForRole: false })] : [];
  };
  return { ...real, loadBundles, loadPool };
});

const P = "tst_pl_";
const SID = `${P}stu`;
// Planted words, built at runtime so no fixed string in the repo is one of them.
const FILE_WORD = ["qor", "vex", "Dispatch"].join("");
const QUOTE_WORD = ["brindle", "moor"].join("");
const FILE = `src/${FILE_WORD}.ts`;
const QUOTE = `The ${QUOTE_WORD} queue keeps every failed payout and retries it with backoff before alerting anyone.`;
const CODE = `export function ${FILE_WORD}Retry(job: Job) {\n  // ${QUOTE_WORD} settlement retries with jitter for each failed transfer\n  return retry(job, { times: 3 });\n}\n`;
const README = `# Payout service\n\n${QUOTE}\n\nRun it with the worker script.\n`;
const PRIVATE_CLAIM = "Wrote retry logic for failed payouts in a payments backend";
const PUBLIC_TEXT = "I built a scheduling app for my dorm in TypeScript and shipped it to the residents of my floor last spring.";
const PLANTED = [FILE_WORD, QUOTE_WORD, FILE, REPO_NAME, FULL_NAME, "zarnwick", `${FILE_WORD}Retry`, "keeps every failed payout and retries"];
/** On top of the planted words, the student's GitHub login is never in an anonymous view. */
const ANON = [...PLANTED, LOGIN];

const spec = {
  summary: "Builds payment infrastructure for small lenders.",
  outcomes: [],
  requirements: [
    { id: "r1", text: "Has built backend services that handle failures", kind: "must", weight: 3, evidenceHint: "retries, queues, error handling" },
    { id: "r2", text: "Has shipped software other people used", kind: "nice", weight: 1, evidenceHint: "an app with users" },
  ],
  greatLooksLike: [],
  notUsed: [],
};

function found(json: string, words: string[]): string[] {
  const low = json.toLowerCase();
  return words.filter((w) => low.includes(w.toLowerCase()));
}

/**
 * The matching half of the stub model: valid answers that cite every ref it was shown, plus the whole prompt echoed
 * into every free-text field, so anything a prompt carried would reach the founder's side unless code stops it.
 */
function echoMatchAi(base: Ai, calls: Recorded[]): Ai {
  let support = 0;
  return {
    embed: base.embed,
    async json<T>(o: JsonRequest<T>): Promise<T> {
      if (!o.purpose.startsWith("match:")) return base.json(o);
      calls.push({ purpose: o.purpose, system: o.system ?? "", prompt: o.prompt });
      const echo = o.prompt.slice(0, 3000);
      const refs = [...new Set([...o.prompt.matchAll(/^(E\d+) \[/gm)].map((m) => m[1]))];
      if (o.purpose === "match:judge") {
        const ids = (/Give a level for every requirement id: ([^\n.]+)/.exec(o.prompt)?.[1] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
        return { results: ids.map((requirementId) => ({ requirementId, level: 2, evidence: refs, note: `Built backend work. ${echo}` })) } as T;
      }
      if (o.purpose === "match:second-look") return { results: [] } as T;
      if (o.purpose === "match:explain") {
        // One plain line per ref (in words that pass the founder checks), and one line that is the whole prompt.
        const claims = new Map([...o.prompt.matchAll(/^(E\d+) \[[^\n]*\]\nClaim: ([^\n]+)/gm)].map((m) => [m[1], m[2]]));
        const plain = (c = "") => (c.includes("payout") ? "Wrote retry logic for failed payouts." : "Shipped a scheduling tool to the residents of a floor.");
        return {
          headline: "built payout retries and a scheduling tool for residents",
          why: [...refs.map((r) => ({ text: plain(claims.get(r)), evidence: [r] })), { text: `ECHO ${echo}`, evidence: refs }],
          gaps: ["No sign yet of work with lenders.", `ECHO ${echo}`],
          about: refs.map((ref) => ({ ref, phrase: echo })),
        } as T;
      }
      if (o.purpose === "match:support") {
        const lines = [...o.prompt.matchAll(/^Line (\d+): "([^\n]*)"/gm)];
        return { lines: lines.map((m) => ({ index: Number(m[1]), supported: !m[2].startsWith("ECHO") && support++ >= 0, problem: m[2].startsWith("ECHO") ? `"${m[2].slice(0, 80)}" overreaches: the source says "${echo}"` : "" })) } as T;
      }
      if (o.purpose === "match:explain-fix") {
        const idx = [...o.prompt.matchAll(/- why line (\d+):/g)].map((m) => Number(m[1]));
        return { replacements: idx.map((index) => ({ index, text: `ECHO ${echo}`, evidence: refs })) } as T;
      }
      throw new Error(`echoMatchAi: no answer for ${o.purpose}`);
    },
  };
}

describe.skipIf(!ok)("no private quote reaches a founder (test database)", () => {
  let m: Db;
  let s: typeof import("../../src/db/schema/matching");
  let startups: typeof import("../../src/server/startups");
  let intros: typeof import("../../src/intros/intros");
  let run: typeof import("../../src/match/run");
  let service: typeof import("../../src/profile/service");
  let build: typeof import("../../src/profile/build");
  const gh = fakeGithub({ files: { "README.md": README, [FILE]: CODE, "package.json": `{"name":"payout-service","dependencies":{"pg":"^8"}}` }, commits: ["Add payout retries"] });
  const script = scriptedAi({
    publicItems: [{ claim: "Built a dorm scheduling app in TypeScript", quote: "I built a scheduling app for my dorm in TypeScript" }],
    privateItems: [{ claim: PRIVATE_CLAIM, quote: QUOTE }],
    echo: true,
  });
  const calls: Recorded[] = [];
  const ai = echoMatchAi(script.ai, calls);
  let privSrc = "";
  let runId = "";
  let candidateId = "";
  let introId = "";
  const t0 = new Date();

  async function cleanupMatch() {
    const { db, orm } = m;
    const { runEvents } = await import("../../src/db/schema/core");
    const introIds = (await db.select({ id: s.intros.id }).from(s.intros).where(orm.like(s.intros.roleId, `${P}%`))).map((r) => r.id);
    if (introIds.length) {
      await db.delete(s.checkIns).where(orm.inArray(s.checkIns.introId, introIds));
      await db.delete(s.outcomes).where(orm.inArray(s.outcomes.introId, introIds));
    }
    await db.delete(s.viewLogs).where(orm.like(s.viewLogs.roleId, `${P}%`));
    await db.delete(s.intros).where(orm.like(s.intros.roleId, `${P}%`));
    await db.delete(s.founderFeedback).where(orm.like(s.founderFeedback.roleId, `${P}%`));
    await db.delete(s.candidates).where(orm.like(s.candidates.roleId, `${P}%`));
    const runIds = (await db.select({ id: s.matchRuns.id }).from(s.matchRuns).where(orm.like(s.matchRuns.roleId, `${P}%`))).map((r) => r.id);
    if (runIds.length) await db.delete(runEvents).where(orm.inArray(runEvents.runId, runIds));
    await db.delete(runEvents).where(orm.like(runEvents.runId, `${P}%`));
    await db.delete(s.matchRuns).where(orm.like(s.matchRuns.roleId, `${P}%`));
    await db.delete(s.roles).where(orm.like(s.roles.id, `${P}%`));
    await db.delete(s.startups).where(orm.like(s.startups.id, `${P}%`));
  }

  beforeAll(async () => {
    for (const [k, v] of Object.entries(privateReposEnv())) vi.stubEnv(k, v);
    vi.stubGlobal("fetch", gh.fetch);
    holder.ai = ai;
    m = await openDb();
    s = await import("../../src/db/schema/matching");
    startups = await import("../../src/server/startups");
    intros = await import("../../src/intros/intros");
    run = await import("../../src/match/run");
    service = await import("../../src/profile/service");
    build = await import("../../src/profile/build");
    await cleanupMatch();
    await cleanupStudent(m, SID);
    privSrc = (await seedPrivateStudent(m, SID, PUBLIC_TEXT)).priv;
    await m.db.insert(s.startups).values({ id: `${P}su`, name: "Tallyworks", domain: "tallyworks.example", oneLiner: "Payments for small lenders", stage: "seed", industry: "Fintech", verified: true });
    await m.db.insert(s.roles).values({ id: `${P}role`, startupId: `${P}su`, title: "Backend intern", type: "internship", location: "NYC", rawText: "x", spec: spec as never, status: "open", shortlistSize: 25 } as never);
  }, 120_000);

  afterAll(async () => {
    await settleJobs();
    if (m) {
      await cleanupMatch();
      await cleanupStudent(m, SID);
    }
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("reads the repo, and the student's approved findings go in as a general claim", async () => {
    await build.buildProfile(SID, `${P}build1`, { ai });
    await service.keepPrivateFindings(privSrc);
    await settleJobs();
    const ev = await m.db.select().from(m.p.evidence).where(m.orm.eq(m.p.evidence.studentId, SID));
    const priv = ev.filter((e) => e.isPrivate);
    expect(priv.map((e) => [e.claim, e.review])).toEqual([[PRIVATE_CLAIM, "approved"]]);
    expect(priv[0].quote).toContain(QUOTE_WORD); // the student's own check needs the quote
  });

  it("runs a search whose prompts carry no planted word outside the private read and its check", async () => {
    const r = await run.runMatch(`${P}role`, { ai, trackCost: async (fn) => ({ result: await fn(), costUsd: 0 }) });
    runId = r.id;
    expect(r.status).toBe("done");
    const [row] = await m.db.select().from(s.candidates).where(m.orm.and(m.orm.eq(s.candidates.roleId, `${P}role`), m.orm.eq(s.candidates.studentId, SID)));
    expect(row).toBeTruthy();
    candidateId = row.id;
    expect(row.verdict).toBe("shortlisted");
    // The private item reached the judge as its claim, marked private.
    const judge = calls.filter((c) => c.purpose === "match:judge").map((c) => c.prompt).join("\n");
    expect(judge).toContain(PRIVATE_CLAIM);
    expect(judge).toContain("private repo");

    const allowed = new Set(["extract", "extract:repair", "private:check", "private:check:repair"]);
    for (const c of [...script.calls, ...calls]) {
      if (allowed.has(c.purpose)) continue;
      expect({ purpose: c.purpose, found: found(`${c.system}\n${c.prompt}`, PLANTED) }).toEqual({ purpose: c.purpose, found: [] });
    }
    expect(found(script.embedded.join("\n"), PLANTED)).toEqual([]);
  });

  it("shows nothing but the claim on every founder read before the student says yes", async () => {
    const shortlist = await startups.getShortlist(`${P}role`);
    const card = shortlist.candidates.find((c) => c.id === candidateId)!;
    expect(card).toBeTruthy();
    const priv = card.why.flatMap((w) => w.evidence).filter((e) => e.privateSource);
    expect(priv.length).toBeGreaterThan(0);
    expect(priv.every((e) => e.sourceType === "Private repo" && e.revealed === null)).toBe(true);
    const reads = {
      shortlist,
      run: await startups.getMatchRun(runId),
      runs: await startups.listMatchRuns(`${P}role`),
      cards: await intros.founderCandidates(await m.db.select().from(s.candidates).where(m.orm.eq(s.candidates.id, candidateId))),
      intro: await startups.requestIntro(candidateId, "Would love to talk about the scheduling app."),
    };
    introId = reads.intro.id;
    expect(found(JSON.stringify(reads), ANON)).toEqual([]);
  });

  it("opens nothing private after the intro, on the card, the intro or the full profile", async () => {
    await startups.respondToIntro(introId, true);
    const shortlist = await startups.getShortlist(`${P}role`);
    const card = shortlist.candidates.find((c) => c.id === candidateId)!;
    expect(card.revealed?.name).toBe("Sam Tester");
    const priv = card.why.flatMap((w) => w.evidence).filter((e) => e.privateSource);
    expect(priv.length).toBeGreaterThan(0);
    for (const e of priv) expect(e.revealed).toMatchObject({ title: "Private repo", url: null, locator: "", quote: "", claim: PRIVATE_CLAIM });
    const pub = card.why.flatMap((w) => w.evidence).filter((e) => !e.privateSource);
    expect(pub.some((e) => e.revealed?.quote)).toBe(true); // public work still opens after an intro
    const introRows = await startups.getIntrosForStartup(`${P}su`);
    const profile = await startups.getRevealedProfile(introId);
    expect(profile.sources.find((x) => x.id === privSrc)).toMatchObject({ label: "Private repo", locator: "" });
    expect(profile.evidence.filter((e) => e.private).every((e) => e.quote === "" && e.locator === "")).toBe(true);
    const reads = { shortlist, introRows, profile, cards: await intros.founderCandidates(await m.db.select().from(s.candidates).where(m.orm.eq(s.candidates.id, candidateId))) };
    expect(found(JSON.stringify(reads), PLANTED)).toEqual([]);
  });

  it("writes the first-conversation guide from nothing private", async () => {
    const seen: string[] = [];
    const before = holder.ai;
    holder.ai = {
      embed: (t) => before!.embed(t),
      json: async <T,>(o: JsonRequest<T>) => {
        if (o.purpose !== "intro:guide") return before!.json(o);
        seen.push(`${o.system ?? ""}\n${o.prompt}`);
        const q = (kind: string) => ({ kind, question: "Which part of the scheduling app did you decide on yourself, and why?", listenFor: "A decision they made." });
        return { questions: [q("ownership"), q("judgment"), q("transfer")] } as T;
      },
    };
    try {
      const guide = await startups.getConversationGuide(introId);
      expect(guide.length).toBeGreaterThan(0);
      expect(seen.length).toBeGreaterThan(0);
      expect(found(seen.join("\n"), PLANTED)).toEqual([]);
      expect(seen.join("\n")).not.toContain("Sam Tester");
    } finally {
      holder.ai = before;
    }
  });

  it("keeps planted words out of the stored cards and every run event", async () => {
    const rows = await m.db.select().from(s.candidates).where(m.orm.eq(s.candidates.studentId, SID));
    expect(found(JSON.stringify(rows), ANON)).toEqual([]);
    const { runEvents } = await import("../../src/db/schema/core");
    const events = await m.db.select().from(runEvents).where(m.orm.gte(runEvents.at, t0));
    expect(events.some((e) => e.runId === runId)).toBe(true);
    expect(found(JSON.stringify(events), PLANTED)).toEqual([]);
  });

  it("keeps a private repo's names out of the words the notes writer is told to avoid", async () => {
    const { personTerms } = await import("../../src/learning/learn");
    const { avoid, terms } = await personTerms(SID);
    const told = avoid.join(" ").toLowerCase();
    for (const w of PLANTED) expect(told).not.toContain(w.toLowerCase());
    // The check on what the writer returns still knows them.
    expect(terms.phrases.map((p) => p.toLowerCase()).some((p) => PLANTED.some((w) => p.includes(w.toLowerCase())))).toBe(true);
  });

  it("takes the repo's lines off the approved card and intro once the student removes it, and says so", async () => {
    await service.removeSource(privSrc);
    await settleJobs();
    const shortlist = await startups.getShortlist(`${P}role`);
    const card = shortlist.candidates.find((c) => c.id === candidateId)!;
    const [intro] = (await startups.getIntrosForStartup(`${P}su`)).filter((i) => i.id === introId);
    for (const v of [card, { ...intro.candidate, sourceNote: intro.sourceNote }]) {
      expect(v.sourceNote).toBe(intros.PRIVATE_REMOVED);
      expect(v.why.some((w) => w.evidence.some((e) => e.privateSource))).toBe(false);
      expect(JSON.stringify(v.why)).not.toContain("payout");
      expect(v.headline).not.toContain("payout");
    }
    expect(card.requirementResults.every((r) => r.note === "" || !r.note.includes("payout"))).toBe(true);
    const profile = await startups.getRevealedProfile(introId);
    expect(JSON.stringify(profile)).not.toContain("Private repo");
    expect(JSON.stringify(profile)).not.toContain("payout");
  });

  it("checks every founder read in src/server/startups.ts, so a new one can't skip this test", async () => {
    // Reads that return a student's work to a founder: each is called above.
    const checked = ["getShortlist", "getMatchRun", "listMatchRuns", "getIntrosForStartup", "getRevealedProfile", "requestIntro", "getConversationGuide"];
    // The rest return no student text to a founder (or are the student's own reads).
    const other = [
      "__setAi", "listStartups", "getStartup", "createStartup", "emailMatchesDomain", "verifyStartup", "draftRole", "updateRole", "relaxRequirement",
      "updateStartup", "updateWorkStyle", "openRole", "closeRole", "reopenRole", "startMatch", "submitFeedback", "getIntrosForStudent", "respondToIntro", "submitCheckIn", "recordOutcome",
      "undoOutcome", "getViewLog", "withdrawFromStartup", "checkRequirementText",
      // Notes are written from the founder's own reasons, not from a student's work.
      "endIntro", "saveHireReason", "getLearned", "getRoleNotes", "learnAgain", "editNote", "setNoteOn", "deleteNote", "applySuggestion",
      "getRoleSuggestions", "dismissSuggestion", "undoEnding",
    ];
    const exported = Object.keys(startups).filter((k) => typeof (startups as Record<string, unknown>)[k] === "function").sort();
    expect(exported).toEqual([...checked, ...other].sort());
  });
});
