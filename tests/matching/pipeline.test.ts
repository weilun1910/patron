import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { Ai, JsonRequest } from "../../src/ai/gemini";
import type { RoleSpec } from "../../src/core/types";
import { validateMatchEvent } from "../../src/match/events";
import { buildIdentityTerms } from "../../src/match/lint";
import { buildJudgeInput, runPipeline, type LiveJudgement, type MatchContext, type PoolEvidence, type PoolStudent } from "../../src/match/pipeline";
import { JUDGE_MAX_BRIEF, JUDGE_MAX_EVIDENCE } from "../../src/match/retrieval";
import { EXPLAIN_SYSTEM, JUDGE_SYSTEM, SUPPORT_SYSTEM } from "../../src/match/prompts";
import { assertNoIdentity, buildFounderCandidate, identifyingStrings, IdentityLeakError } from "../../src/match/views";
import { computeOcsStats } from "../../src/server/ocs";

/* ---------- a stub model: bag-of-words embeddings and scripted JSON answers ---------- */

const DIM = 64;
function embedText(t: string): number[] {
  const v = new Array(DIM).fill(0);
  const syn: Record<string, string> = { etl: "pipeline", pipelines: "pipeline", jobs: "pipeline", warehouse: "data", launched: "shipped", users: "used", people: "used" };
  for (const raw of t.toLowerCase().match(/[a-z]+/g) ?? []) {
    const w = syn[raw] ?? raw;
    let h = 0;
    for (const c of w) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    v[h % DIM] += 1;
  }
  return v;
}

function refsIn(prompt: string): string[] {
  return [...new Set(prompt.match(/\bE\d+\b/g) ?? [])];
}

function makeStub(log: string[]): Ai {
  const refMap: Record<string, string> = {};
  return {
    async embed(texts) {
      return texts.map(embedText);
    },
    async json<T>(o: JsonRequest<T>): Promise<T> {
      log.push(o.purpose);
      let out: unknown;
      if (o.purpose === "match:judge") {
        // The judge is generous on purpose: code must enforce the caps.
        const reqIds = [...new Set(o.prompt.match(/^r\d+/gm) ?? [])];
        const lines = o.prompt.split("\n");
        out = {
          results: reqIds.map((rid) => {
            const line = lines.find((l) => l.includes("Closest evidence by wording:") && lines[lines.indexOf(l) - 2]?.startsWith(rid)) ?? "";
            const refs = refsIn(line.split("Closest evidence by wording:")[1] ?? "").slice(0, 2);
            return { requirementId: rid, level: refs.length ? 3 : 0, evidence: refs.length ? refs : ["E99"], note: "Built it, per the code." };
          }),
        };
      } else if (o.purpose === "match:explain") {
        const blocks = [...o.prompt.matchAll(/(E\d+) \[[^\]]*\]\nClaim: ([^\n]*)/g)].map((m) => ({ ref: m[1], claim: m[2] }));
        const etl = blocks.find((b) => /ETL/.test(b.claim))!.ref;
        const launch = blocks.find((b) => /Launched/.test(b.claim))!.ref;
        refMap.etl = etl;
        refMap.launch = launch;
        out = {
          headline: "Built and ran a backend that hundreds of people use",
          why: [
            { text: "Built the data pipeline that loads the warehouse every night, and it has run for months.", evidence: [etl] },
            { text: "Shipped Ledgerlite to about 400 people.", evidence: [launch] }, // names the project
            { text: "Wrote 212 commits of backend code.", evidence: [etl] }, // exact rare figure
            { text: "Built a mobile app with 10,000 users.", evidence: ["E7"] }, // unknown ref
          ],
          gaps: ["No sign yet of customer-facing work."],
          about: [{ ref: etl, phrase: "a nightly data pipeline" }, { ref: launch, phrase: "a personal budgeting app" }],
        };
      } else if (o.purpose === "match:explain-fix") {
        out = {
          replacements: [
            { index: 1, text: "Shipped a budgeting web app that about 400 people use, mostly alone.", evidence: [refMap.launch] },
            { index: 2, text: "Wrote most of the backend: 200+ commits, nearly all their own.", evidence: [refMap.etl] },
            { index: 3, text: "Built a mobile app with 10,000 users.", evidence: ["E7"] }, // still bad: dropped
          ],
        };
      } else if (o.purpose === "match:support") {
        const idx = [...o.prompt.matchAll(/Line (-?\d+): "([^"]*)"/g)].map((m) => ({ index: Number(m[1]), text: m[2] }));
        out = { lines: idx.map((l) => ({ index: l.index, supported: !/UNSUPPORTED/.test(l.text), problem: "" })) };
      } else {
        throw new Error("unexpected purpose " + o.purpose);
      }
      return o.schema.parse(out);
    },
  };
}

/* ---------- fixtures ---------- */

const spec: RoleSpec = {
  summary: "Ledgerline builds bookkeeping software. This person owns data pipelines and ships product.",
  outcomes: ["Ship the import pipeline"],
  requirements: [
    { id: "r1", text: "Has built data pipelines that ran on a schedule", kind: "must", weight: 3, evidenceHint: "pipeline jobs warehouse" },
    { id: "r2", text: "Has shipped a product that real people used", kind: "must", weight: 2, evidenceHint: "launched app users" },
    { id: "r3", text: "Has written about technical work", kind: "nice", weight: 1, evidenceHint: "essay blog" },
  ],
  greatLooksLike: [],
  notUsed: [],
};

let evSeq = 0;
function evidence(p: Partial<PoolEvidence> & { claim: string }): PoolEvidence {
  evSeq++;
  return {
    id: `ev_${evSeq}`,
    artifactId: p.artifactId ?? "art_1",
    claim: p.claim,
    quote: p.quote ?? p.claim,
    context: p.context ?? p.quote ?? p.claim,
    locator: "README.md",
    kind: p.kind ?? "built",
    trust: p.trust ?? "verified",
    status: p.status ?? "done",
    actor: p.actor ?? "student",
    claimKey: p.claimKey ?? null,
    embedding: null,
    workLabel: p.workLabel ?? null,
  };
}

function student(id: string, name: string, ev: PoolEvidence[], extra: Partial<PoolStudent> = {}, meta: Record<string, unknown> = { commitShare: 0.9, studentCommits: 212, totalCommits: 235 }): PoolStudent {
  return {
    id,
    name,
    email: `${name.split(" ")[0].toLowerCase()}@example.edu`,
    classYear: 2028,
    major: "Computer Science and Economics",
    published: true,
    preferences: { openTo: ["internship", "full_time"], roleKinds: [], stages: [], domains: [], blockedCompanies: [], note: "" },
    evidence: ev,
    artifacts: { art_1: { id: "art_1", kind: "repo", title: "ledgerlite", url: `https://github.com/${id}h/ledgerlite`, trust: "verified", meta, words: 2000 } },
    identity: buildIdentityTerms({ name, email: `${name.split(" ")[0].toLowerCase()}@example.edu`, handles: [`${id}h`], hosts: [], workLabels: ["Ledgerlite"], artifactTitles: ["ledgerlite"], extra: [] }),
    nameTerms: [...name.split(" "), `${id}h`],
    activeIntros: 0,
    declinedStartupIds: [],
    withdrawnStartupIds: [],
    founderPassedOnRole: false,
    introducedForRole: false,
    ...extra,
  };
}

function pool(): PoolStudent[] {
  return [
    // Strong: real pipelines and a shipped app, both theirs. Different words: "ETL jobs" for "data pipelines".
    student("stu_strong", "Ada Quill", [
      evidence({ claim: "Wrote the nightly ETL jobs that load the warehouse", quote: "I wrote the nightly ETL jobs that load the warehouse; 212 commits", kind: "built" }),
      evidence({ claim: "Launched Ledgerlite; about 400 people use it", quote: "launched to users: about 400 people use it", kind: "shipped" }),
    ]),
    // Buzzwords only: self-described claims.
    student("stu_buzz", "Bo Vance", [
      evidence({ claim: "Expert in data pipelines, ETL, Spark, Airflow, warehouse", trust: "self_reported", kind: "other" }),
      evidence({ claim: "Shipped products used by millions of users", trust: "self_reported", kind: "shipped" }),
    ]),
    // A small share of a team repo: the team's work is not theirs.
    student(
      "stu_team",
      "Cy Mbeki",
      [
        evidence({ claim: "The team built ETL pipeline jobs for the warehouse", actor: "team", kind: "built" }),
        evidence({ claim: "Our team launched the app; 3,000 people used it", actor: "team", kind: "shipped" }),
      ],
      {},
      { commitShare: 0.05, studentCommits: 6, totalCommits: 120 },
    ),
    // Planned work only.
    student("stu_plan", "Di Okafor", [
      evidence({ claim: "Plans to launch the pipeline to 400 clinics", status: "planned", kind: "shipped" }),
      evidence({ claim: "Will build ETL jobs for the warehouse next term", status: "planned" }),
    ]),
    // Filtered: blocked this startup.
    student("stu_block", "Ed Park", [evidence({ claim: "Wrote ETL jobs" })], {
      preferences: { openTo: ["internship", "full_time"], roleKinds: [], stages: [], domains: [], blockedCompanies: ["ledgerline.com"], note: "" },
    }),
  ];
}

describe("matching pipeline with a stubbed model", () => {
  it.each([true, false])("keeps the same final rows with live judgements (qualified student present: %s)", async (hasQualified) => {
    const ctx: MatchContext = {
      runId: "run_compare",
      role: { id: "role_x", title: "Data Engineer", type: "full_time", spec, shortlistSize: 3 },
      startup: { id: "su_1", name: "Ledgerline", domain: "ledgerline.com", website: null, stage: "seed", industry: "Fintech", oneLiner: "Bookkeeping" },
      pool: pool().filter((s) => hasQualified || s.id !== "stu_strong"), feedback: [], now: new Date("2026-12-09"),
    };
    const expected = await runPipeline(structuredClone(ctx), { ai: makeStub([]), emit: async () => {} });
    const saved = new Map<string, LiveJudgement>();
    const actual = await runPipeline(ctx, {
      ai: makeStub([]), saveJudgement: async (j) => {
        saved.set(j.alias, j);
        return expected.candidates.find((c) => c.studentId === j.studentId)!.id;
      },
      emit: async (type, data) => {
        if (type === "candidate.judged") expect(saved.has(String(data.alias))).toBe(true);
      },
    });
    expect(saved.size).toBe(expected.judged);
    // Unjudged rows still get a fresh, unrelated id on each execution.
    const normalize = (rows: typeof actual.candidates) => rows.map((c) => c.alias ? c : { ...c, id: "" });
    expect({ ...actual, candidates: normalize(actual.candidates) }).toEqual({ ...expected, candidates: normalize(expected.candidates) });
  });

  it("shortlists only the qualified, enforces caps, grounds and lints every line, never pads", async () => {
    const log: string[] = [];
    const events: Array<{ type: string; data: Record<string, unknown> }> = [];
    const thePool = pool();
    const out = await runPipeline(
      {
        runId: "run_test",
        role: { id: "role_x", title: "Data Engineer", type: "full_time", spec, shortlistSize: 3 },
        startup: { id: "su_1", name: "Ledgerline", domain: "ledgerline.com", website: null, stage: "seed", industry: "Fintech", oneLiner: "Bookkeeping" },
        pool: thePool,
        feedback: [],
        now: new Date("2026-12-09T00:00:00Z"),
      },
      { ai: makeStub(log), emit: async (type, data) => void events.push({ type, data }) },
    );

    expect(out.pool).toBe(5);
    expect(out.eligible).toBe(4);
    expect(out.filteredBy).toEqual({ blocked_company: 1 });
    expect(out.judged).toBe(4);

    const v = Object.fromEntries(out.candidates.map((c) => [c.studentId, c]));
    expect(v.stu_strong.verdict).toBe("shortlisted");
    expect(v.stu_buzz.verdict).toBe("below_bar");
    expect(v.stu_team.verdict).toBe("below_bar");
    expect(v.stu_plan.verdict).toBe("below_bar");
    expect(v.stu_block.verdict).toBe("filtered");
    // Never pad: three slots, one qualified.
    expect(out.shortlisted).toBe(1);
    expect(out.note).toMatch(/Only 1 of the 4/);
    expect(out.shortfall).toMatchObject({ cleared: 1, read: 4 });

    // Caps: self-reported, planned and team work at most level 1 even though the stub judge said 3.
    for (const id of ["stu_buzz", "stu_team", "stu_plan"]) {
      expect(Math.max(...v[id].requirementResults.map((r) => r.level))).toBeLessThanOrEqual(1);
    }
    expect(v.stu_strong.requirementResults.find((r) => r.requirementId === "r1")!.level).toBe(3);
    // r3 had no matching evidence and an unknown ref: level 0, no ids.
    const r3 = v.stu_strong.requirementResults.find((r) => r.requirementId === "r3")!;
    expect(r3.evidenceIds.every((id) => id.startsWith("ev_"))).toBe(true);

    // Why-lines: the identity leak and the exact figure were fixed, the unknown-ref line dropped.
    const why = v.stu_strong.why;
    expect(why.length).toBe(3);
    expect(why.map((w) => w.text).join(" ")).not.toMatch(/Ledgerlite|212|10,000/);
    const own = new Set(thePool[0].evidence.map((e) => e.id));
    for (const w of why) {
      expect(w.evidenceIds.length).toBeGreaterThan(0);
      for (const id of w.evidenceIds) expect(own.has(id)).toBe(true);
      expect(v.stu_strong.previews[w.evidenceIds[0]]).toBeTruthy();
    }
    expect(v.stu_strong.headline.startsWith("Junior, engineering.")).toBe(true);
    expect(v.stu_strong.debug?.explain?.dropped).toBe(1);
    // First round: the project name is an anonymity failure, the exact figure an anonymity (broadness) failure, the unknown ref (with an unbacked figure) a grounding failure.
    expect(v.stu_strong.debug?.explain?.first).toMatchObject({ anonymity: 2, grounding: 1 });

    // Events: valid, alias-only, one judging + judged per judged student.
    for (const e of events) expect(validateMatchEvent(e.type, e.data).ok, e.type).toBe(true);
    expect(events.filter((e) => e.type === "candidate.judging")).toHaveLength(4);
    expect(events.filter((e) => e.type === "candidate.judged")).toHaveLength(4);
    expect(JSON.stringify(events)).not.toMatch(/stu_|Ada|Quill|Vance/);

    // Leak test: the founder view of an unapproved shortlisted candidate carries none of the student's identity.
    const s = thePool[0];
    const view = buildFounderCandidate(v.stu_strong, { approved: false, identity: { name: s.name, email: s.email, classYear: 2028, major: s.major }, revealedEvidence: new Map([[why[0].evidenceIds[0], { title: "ledgerlite", url: "https://github.com/stu_strongh/ledgerlite", locator: "README", quote: "q", claim: "c" }]]), feedback: null, intro: null });
    const json = JSON.stringify(view);
    for (const bad of ["stu_strong", "Ada", "Quill", "ada@example.edu", "stu_strongh", "github.com", "ledgerlite", ...why.flatMap((w) => w.evidenceIds)]) {
      expect(json.toLowerCase(), bad).not.toContain(bad.toLowerCase());
    }
    expect(view.revealed).toBeNull();
    expect(view.why.every((w) => w.evidence.every((e) => e.revealed === null && e.evidenceId.startsWith("ref_")))).toBe(true);
    expect(() => assertNoIdentity(view, identifyingStrings({ studentId: s.id, name: s.name, email: s.email, handles: ["stu_strongh"], urls: ["https://github.com/stu_strongh/ledgerlite"] }))).not.toThrow();
    // ...and after approval the identity and links are there.
    const approved = buildFounderCandidate(v.stu_strong, { approved: true, identity: { name: s.name, email: s.email, classYear: 2028, major: s.major }, revealedEvidence: new Map([[why[0].evidenceIds[0], { title: "ledgerlite", url: "https://github.com/stu_strongh/ledgerlite", locator: "README", quote: "q", claim: "c" }]]), feedback: null, intro: null });
    expect(approved.revealed?.name).toBe("Ada Quill");
    expect(approved.why[0].evidence[0].revealed?.url).toContain("github.com");
    expect(() => assertNoIdentity(approved, ["Ada Quill"])).toThrow(IdentityLeakError);
  });

  it("returns none with an honest line when nobody qualifies", async () => {
    const out = await runPipeline(
      {
        runId: "run_none",
        role: { id: "role_y", title: "Data Engineer", type: "full_time", spec, shortlistSize: 2 },
        startup: { id: "su_1", name: "Ledgerline", domain: "ledgerline.com", website: null, stage: "seed", industry: "Fintech", oneLiner: "Bookkeeping" },
        pool: pool().filter((s) => s.id !== "stu_strong"),
        feedback: [{ requirementId: "r1", reason: "Wanted production pipeline work, not class projects" }],
      },
      { ai: makeStub([]), emit: async () => {} },
    );
    expect(out.shortlisted).toBe(0);
    expect(out.candidates.filter((c) => c.verdict === "shortlisted")).toHaveLength(0);
    expect(out.note).toMatch(/none cleared the bar/);
    expect(out.shortfall?.cleared).toBe(0);
    expect(out.shortfall?.blocker?.of).toBe(out.judged);
    expect(out.note).toMatch(/Nobody could show/);
  });
});

describe("founder text is regenerated, never find-and-replaced", () => {
  const ctxFor = (thePool: PoolStudent[]) => ({
    runId: "run_regen",
    role: { id: "role_y", title: "Data Engineer", type: "full_time" as const, spec, shortlistSize: 3 },
    startup: { id: "su_1", name: "Ledgerline", domain: "ledgerline.com", website: null, stage: "seed" as const, industry: "Fintech", oneLiner: "Bookkeeping" },
    pool: thePool,
    feedback: [],
    now: new Date("2026-12-09T00:00:00Z"),
  });

  /** Wraps the stub: the explainer leaks a name and writes a broken sentence; the fixer gets it right only on the second try. */
  function regenStub(log: string[], opts: { fixEver: boolean; headlineEver?: boolean }): { ai: Ai; prompts: string[] } {
    const base = makeStub(log);
    const prompts: string[] = [];
    let fixRound = 0;
    const refs: Record<string, string> = {};
    const ai: Ai = {
      embed: base.embed,
      async json<T>(o: JsonRequest<T>): Promise<T> {
        if (o.purpose === "match:judge") {
          const r = (await base.json(o)) as unknown as { results: Array<{ note: string }> };
          r.results.forEach((x, i) => (x.note = i === 0 ? "Wrote the Ledgerlite pipeline jobs." : x.note));
          return r as unknown as T;
        }
        if (o.purpose === "match:explain") {
          log.push(o.purpose);
          prompts.push(o.prompt);
          const blocks = [...o.prompt.matchAll(/(E\d+) \[[^\]]*\]\nClaim: ([^\n]*)/g)].map((m) => ({ ref: m[1], claim: m[2] }));
          refs.etl = blocks.find((b) => /ETL/.test(b.claim))!.ref;
          refs.launch = blocks.find((b) => /Launched/.test(b.claim))!.ref;
          return o.schema.parse({
            headline: "Built Ledgerlite and the nightly jobs behind it",
            why: [
              { text: "Led the their project of a nightly data pipeline that loads the warehouse.", evidence: [refs.etl] },
              { text: "Shipped Ledgerlite to about 400 people.", evidence: [refs.launch] },
            ],
            gaps: ["No sign yet of written technical work."],
            about: [],
          });
        }
        if (o.purpose === "match:explain-fix") {
          log.push(o.purpose);
          prompts.push(o.prompt);
          fixRound++;
          const good = opts.fixEver && fixRound === 2;
          return o.schema.parse({
            replacements: [
              { index: -1, text: good && opts.headlineEver !== false ? "Built a budgeting web app and the nightly jobs behind it" : "Built the Ledgerlite app", evidence: [] },
              { index: 0, text: good ? "Wrote the nightly data pipeline that loads the warehouse, and it has run for months." : "Led the the pipeline work.", evidence: [refs.etl] },
              { index: 1, text: good ? "Shipped a budgeting web app that about 400 people use." : "Shipped Ledgerlite's app to about 400 people.", evidence: [refs.launch] },
              { index: 100, text: good ? "Wrote the nightly pipeline jobs that load the warehouse." : "Wrote the ledgerlite jobs.", evidence: [] },
            ],
          });
        }
        return base.json(o);
      },
    };
    return { ai, prompts };
  }

  it("passes identity words into the prompt, lists the exact failing words, and retries twice", async () => {
    const log: string[] = [];
    const { ai, prompts } = regenStub(log, { fixEver: true });
    const thePool = pool();
    const out = await runPipeline(ctxFor(thePool), { ai, emit: async () => {} });
    const c = out.candidates.find((x) => x.studentId === "stu_strong")!;
    expect(c.verdict).toBe("shortlisted");
    // The model was told which words identify the candidate and to describe things plainly, never with a placeholder.
    expect(prompts[0]).toMatch(/"ledgerlite"/i);
    expect(prompts[1]).toMatch(/Remove these exact words: .*"ledgerlite"/i);
    expect(prompts[1]).toMatch(/broken sentence \("the their"\)/);
    expect(prompts[1]).toMatch(/Never write a placeholder/);
    expect(log.filter((p) => p === "match:explain-fix")).toHaveLength(2);
    // Second try is clean: lines, headline and the requirement note all come from the model, unmangled.
    expect(c.why.map((w) => w.text)).toEqual([
      "Wrote the nightly data pipeline that loads the warehouse, and it has run for months.",
      "Shipped a budgeting web app that about 400 people use.",
    ]);
    expect(c.headline).toBe("Junior, engineering. Built a budgeting web app and the nightly jobs behind it.");
    expect(c.requirementResults.find((r) => r.requirementId === "r1")!.note).toBe("Wrote the nightly pipeline jobs that load the warehouse.");
    const all = [c.headline, ...c.why.map((w) => w.text), ...c.gaps, ...c.requirementResults.map((r) => r.note)].join(" ");
    expect(all).not.toMatch(/Ledgerlite|the project|their project|\bthe the\b|\bthe their\b/i);
    expect(c.debug?.explain?.first).toMatchObject({ anonymity: 1, readability: 1 });
  });

  it("drops lines that never come clean, falls back to structured text, and does not shortlist without a clean line", async () => {
    const log: string[] = [];
    const { ai } = regenStub(log, { fixEver: false });
    const out = await runPipeline(ctxFor(pool()), { ai, emit: async () => {} });
    const c = out.candidates.find((x) => x.studentId === "stu_strong")!;
    expect(log.filter((p) => p === "match:explain-fix")).toHaveLength(2);
    // Both why-lines stayed broken after two retries, so no clean line: not shortlisted, and nobody is padded in.
    expect(c.verdict).toBe("qualified_not_selected");
    expect(c.why).toEqual([]);
    expect(out.shortlisted).toBe(0);
    // The stored note fell back to a sentence built from the requirement and the level.
    expect(c.requirementResults.find((r) => r.requirementId === "r1")!.note).toBe("Their work shows they have built data pipelines that ran on a schedule, with a concrete result.");
  });

  it("falls back to the student's own profile headline when the role headline never comes clean, and only if it passes the lint", async () => {
    const run = async (profileHeadline: string | null) => {
      const { ai } = regenStub([], { fixEver: true, headlineEver: false });
      const thePool = pool().map((s) => (s.id === "stu_strong" ? { ...s, profileHeadline } : s));
      const out = await runPipeline(ctxFor(thePool), { ai, emit: async () => {} });
      return out.candidates.find((x) => x.studentId === "stu_strong")!;
    };
    // The why lines came clean, so the person is still sent. Only the headline needed a stand-in.
    const own = await run("Junior, engineering. Built a budgeting web app that about 400 people use.");
    expect(own.verdict).toBe("shortlisted");
    expect(own.headline).toBe("Junior, engineering. Built a budgeting web app that about 400 people use.");
    expect(own.debug?.explain?.headlineFallback).toBe(true);
    // A profile headline that names the project is never shown: the count stands in.
    const named = await run("Junior, engineering. Built Ledgerlite and its nightly jobs.");
    expect(named.headline).toMatch(/^Junior, engineering\. Shows \d of \d requirements in work Patron read\.$/);
    // No profile headline at all: the count again.
    const none = await run(null);
    expect(none.headline).toMatch(/^Junior, engineering\. Shows \d of \d requirements in work Patron read\.$/);
  });

  /** A stub whose explainer writes a clean headline and the two why lines given, each on its own evidence. */
  function scriptedStub(why: [string, string], onFix: (launchRef: string) => Array<{ index: number; text: string; evidence: string[] }>, onSupport?: (call: number, indexes: number[]) => Array<{ index: number; supported: boolean; problem: string }>) {
    const base = makeStub([]);
    const fixPrompts: string[] = [];
    const supportPrompts: string[] = [];
    const refsOf = (prompt: string) => {
      const blocks = [...prompt.matchAll(/(E\d+) \[[^\]]*\]\nClaim: ([^\n]*)/g)].map((m) => ({ ref: m[1], claim: m[2] }));
      return { etl: blocks.find((b) => /ETL/.test(b.claim))!.ref, launch: blocks.find((b) => /Launched/.test(b.claim))!.ref };
    };
    const ai: Ai = {
      embed: base.embed,
      async json<T>(o: JsonRequest<T>): Promise<T> {
        if (o.purpose === "match:explain") {
          const r = refsOf(o.prompt);
          return o.schema.parse({
            headline: "Built a budgeting web app and the nightly jobs behind it",
            why: [
              { text: why[0], evidence: [r.etl] },
              { text: why[1], evidence: [r.launch] },
            ],
            gaps: [],
            about: [],
          });
        }
        if (o.purpose === "match:explain-fix") {
          fixPrompts.push(o.prompt);
          return o.schema.parse({ replacements: onFix(refsOf(o.prompt).launch) });
        }
        if (o.purpose === "match:support" && onSupport) {
          supportPrompts.push(o.prompt);
          const indexes = [...o.prompt.matchAll(/Line (-?\d+): "/g)].map((m) => Number(m[1]));
          return o.schema.parse({ lines: onSupport(supportPrompts.length, indexes) });
        }
        return base.json(o);
      },
    };
    return { ai, fixPrompts, supportPrompts };
  }
  const PIPELINE_LINE = "Wrote the nightly data pipeline that loads the warehouse, and it has run for months.";
  const APP_LINE = "Shipped a budgeting web app that about 400 people use.";

  it("sends back a why line that is only a label for the work, and never shows one to a founder", async () => {
    const run = async (rewrite: string) => {
      const { ai, fixPrompts } = scriptedStub([PIPELINE_LINE, "a personal budgeting app"], (launch) => [{ index: 1, text: rewrite, evidence: [launch] }]);
      const out = await runPipeline(ctxFor(pool()), { ai, emit: async () => {} });
      return { c: out.candidates.find((x) => x.studentId === "stu_strong")!, fixPrompts };
    };
    // The label is named in the fix prompt, and the sentence that comes back takes its place.
    const fixed = await run(APP_LINE);
    expect(fixed.fixPrompts[0]).toMatch(/why line 1: "a personal budgeting app"\n {2}Problem: is not a full sentence/);
    expect(fixed.fixPrompts).toHaveLength(1);
    expect(fixed.c.why.map((w) => w.text)).toEqual([PIPELINE_LINE, APP_LINE]);
    // A rewrite that is still a label is dropped after two tries. The person is still sent on the line that held up.
    const never = await run("a budgeting app for students");
    expect(never.fixPrompts).toHaveLength(2);
    expect(never.c.verdict).toBe("shortlisted");
    expect(never.c.why.map((w) => w.text)).toEqual([PIPELINE_LINE]);
    expect(never.c.debug?.explain?.droppedLines.map((d) => d.text)).toEqual(["a budgeting app for students"]);
  });

  it("numbers the support check from 1 and asks again about lines the model skipped, so no line passes unchecked", async () => {
    const { ai, fixPrompts, supportPrompts } = scriptedStub(
      [PIPELINE_LINE, "Shipped a budgeting web app that about 400 people rely on every day."],
      (launch) => [{ index: 1, text: APP_LINE, evidence: [launch] }],
      (call, indexes) =>
        call === 1
          ? [{ index: 1, supported: true, problem: "" }] // answers the headline, skips both why lines
          : call === 2
            ? [
                { index: 1, supported: true, problem: "" },
                { index: 2, supported: false, problem: 'the source says people use it, not that they "rely on it every day"' },
              ]
            : indexes.map((index) => ({ index, supported: true, problem: "" })),
    );
    const out = await runPipeline(ctxFor(pool()), { ai, emit: async () => {} });
    const c = out.candidates.find((x) => x.studentId === "stu_strong")!;
    // First call: headline and both why lines, numbered 1 to 3.
    expect([...supportPrompts[0].matchAll(/Line (-?\d+): "/g)].map((m) => Number(m[1]))).toEqual([1, 2, 3]);
    // Second call: only the two lines that got no answer, numbered again from 1.
    expect([...supportPrompts[1].matchAll(/Line (-?\d+): "([^"]*)"/g)].map((m) => [Number(m[1]), m[2]])).toEqual([
      [1, PIPELINE_LINE],
      [2, "Shipped a budgeting web app that about 400 people rely on every day."],
    ]);
    // The skipped line that overstates is caught on the second ask, rewritten, checked again and kept.
    expect(fixPrompts[0]).toMatch(/why line 1: .*\n {2}Problem: not supported by the evidence: the source says people use it/);
    expect(supportPrompts).toHaveLength(3);
    expect(c.why.map((w) => w.text)).toEqual([PIPELINE_LINE, APP_LINE]);
    expect(c.debug?.explain?.first.support).toBe(1);
  });
});

describe("OCS stats arithmetic", () => {
  it("counts from rows without double counting re-runs", () => {
    const d = (s: string) => new Date(`2026-12-0${s}T12:00:00Z`);
    const stats = computeOcsStats({
      students: [{ id: "a", published: true }, { id: "b", published: false }, { id: "c", published: true }],
      connectedStudentIds: ["a", "c", "zz"],
      startups: [{ id: "s1", name: "Sapien", verified: true }, { id: "s2", name: "Ledgerline", verified: false }],
      roles: [{ id: "r1", startupId: "s1", title: "FDE for Ada Quill", type: "full_time", status: "matched" }, { id: "r2", startupId: "s2", title: "Eng", type: "internship", status: "open" }, { id: "r3", startupId: "s2", title: "PM", type: "internship", status: "draft" }],
      runs: [
        { id: "old", roleId: "r1", status: "done", startedAt: d("1"), finishedAt: d("1"), shortlisted: 3 },
        { id: "new", roleId: "r1", status: "done", startedAt: d("2"), finishedAt: d("2"), shortlisted: 2 },
      ],
      shortlistedCandidates: [
        { matchRunId: "old", roleId: "r1", verdict: "shortlisted" },
        { matchRunId: "old", roleId: "r1", verdict: "shortlisted" },
        { matchRunId: "old", roleId: "r1", verdict: "shortlisted" },
        { matchRunId: "new", roleId: "r1", verdict: "shortlisted" },
        { matchRunId: "new", roleId: "r1", verdict: "withdrawn" },
      ],
      intros: [
        { id: "i1", roleId: "r1", startupId: "s1", status: "approved", stage: "interviewed", requestedAt: d("3"), respondedAt: d("4") },
        { id: "i2", roleId: "r1", startupId: "s1", status: "declined", stage: "none", requestedAt: d("3"), respondedAt: d("4") },
        { id: "i3", roleId: "r1", startupId: "s1", status: "closed", stage: "hired", requestedAt: d("3"), respondedAt: d("4") },
        { id: "i4", roleId: "r2", startupId: "s2", status: "requested", stage: "none", requestedAt: d("5"), respondedAt: null },
      ],
      checkIns: [
        { introId: "i1", side: "student", worthContinuing: true, createdAt: d("5") },
        { introId: "i1", side: "startup", worthContinuing: true, createdAt: d("5") },
        { introId: "i3", side: "startup", worthContinuing: false, createdAt: d("6") },
      ],
      outcomes: [{ introId: "i1", stage: "interviewed", at: d("6") }, { introId: "i3", stage: "hired", at: d("7") }],
    });
    expect(stats.students).toEqual({ signedUp: 3, connectedWork: 2, published: 2 });
    expect(stats.startups).toEqual({ active: 2, verified: 1 });
    expect(stats.roles).toEqual({ open: 1, matched: 1 });
    expect(stats.funnel).toEqual({ shortlisted: 2, introsRequested: 4, approved: 2, declined: 1, conversations: 2, interviews: 2, offers: 1, hires: 1 });
    expect(stats.worthContinuing).toEqual({ yes: 2, no: 1 });
    expect(stats.byStartup[0]).toEqual({ startupId: "s1", name: "Sapien", roles: 1, intros: 3, interviews: 2, hires: 1 });
    expect(stats.recent[0].text).toBe("Sapien hired a student met through Patron");
    expect(JSON.stringify(stats.recent)).not.toMatch(/\bstu_|@/);
    // Role titles are founder-written and could carry a name: the feed uses the role type instead.
    expect(JSON.stringify(stats.recent)).not.toMatch(/Ada Quill|FDE/);
    expect(stats.recent.some((e) => /for a full-time role$/.test(e.text))).toBe(true);
  });
});

describe("why lines describe the work in its own terms, not in the requirement's", () => {
  // The reported pair: a time-series modelling must, and evidence that is invoice anomaly detection.
  const tsSpec: RoleSpec = {
    summary: "A neurotech startup decoding movement intent from EEG.",
    outcomes: ["Ship a decoder"],
    requirements: [
      { id: "r1", text: "Has built and trained machine learning models on noisy time series data, debugging training stability and generalization choices", kind: "must", weight: 3, evidenceHint: "model training time series" },
      { id: "r2", text: "Has worked directly with biosignals or neural data", kind: "nice", weight: 1, evidenceHint: "EEG EMG biosignal" },
    ],
    greatLooksLike: [],
    notUsed: [],
  };
  const invoiceStudent = () =>
    student("stu_inv", "Rowan Tessaro", [
      evidence({ claim: "Built a service that flags unusual invoices before they are sent, tested on about 300K invoices", quote: "I built a service that flags unusual invoices before they're sent, tested on about 300K invoices", kind: "built" }),
      evidence({ claim: "Picked 9 per-merchant statistical detectors plus an ML catch-all by a bake-off on injected faults", quote: "9 per-merchant statistical detectors plus an ML catch-all, picked by a bake-off on 1,500 injected faults", kind: "measured_result" }),
    ]);
  const BAD = "Built and trained machine learning models to classify noisy time-series data, achieving stability across hundreds of thousands of records by debugging model behavior and training choices.";
  const GOOD = "Built a service that flags unusual invoices with per-merchant statistical detectors and an ML catch-all, picked by a bake-off on injected faults and tested on about 300K invoices.";

  function echoStub(log: string[], prompts: string[], fixText: string): Ai {
    const base = makeStub(log);
    let refs: string[] = [];
    return {
      embed: base.embed,
      async json<T>(o: JsonRequest<T>): Promise<T> {
        if (o.purpose === "match:explain") {
          log.push(o.purpose);
          prompts.push(o.prompt);
          refs = [...o.prompt.matchAll(/(E\d+) \[[^\]]*\]\nClaim: /g)].map((m) => m[1]);
          return o.schema.parse({ headline: "Built an invoice anomaly service tested on hundreds of thousands of invoices", why: [{ text: BAD, evidence: refs }], gaps: ["No sign yet of work with biosignals."], about: [] });
        }
        if (o.purpose === "match:explain-fix") {
          log.push(o.purpose);
          prompts.push(o.prompt);
          return o.schema.parse({ replacements: [{ index: 0, text: fixText, evidence: refs }] });
        }
        return base.json(o);
      },
    };
  }
  const ctx = () => ({
    runId: "run_echo",
    role: { id: "role_ts", title: "Research Intern", type: "internship" as const, spec: tsSpec, shortlistSize: 3 },
    startup: { id: "su_ts", name: "Neurolab", domain: "neurolab.example", website: null, stage: "pre_seed" as const, industry: "Neurotech", oneLiner: "EEG decoders" },
    pool: [invoiceStudent()],
    feedback: [],
    now: new Date("2026-12-09T00:00:00Z"),
  });

  it("rejects a line that borrows the requirement's words, and keeps the rewrite that says what the work is", async () => {
    const log: string[] = [];
    const prompts: string[] = [];
    const out = await runPipeline(ctx(), { ai: echoStub(log, prompts, GOOD), emit: async () => {} });
    const c = out.candidates.find((x) => x.studentId === "stu_inv")!;
    expect(EXPLAIN_SYSTEM).toMatch(/Never borrow the requirement's words/);
    expect(SUPPORT_SYSTEM).toMatch(/specifics/);
    expect(log).toContain("match:explain-fix");
    const fix = prompts.find((p) => p.includes("Some of your earlier text failed"))!;
    expect(fix).toMatch(/requirement's words, which the cited evidence never uses/);
    expect(fix).toMatch(/\("time"\)/);
    expect(fix).toMatch(/Rewrite toward the cited evidence, never toward the requirement/);
    expect(c.why.length).toBeGreaterThan(0);
    for (const w of c.why) expect(w.text).not.toMatch(/time[- ]series|time series/i);
    expect(c.why[0].text).toBe(GOOD);
    expect(c.debug?.explain?.echoFails).toBeGreaterThanOrEqual(1);
  });

  it("drops the line when every rewrite still restates the requirement, so nothing overstated reaches a founder", async () => {
    const log: string[] = [];
    const out = await runPipeline(ctx(), { ai: echoStub(log, [], BAD), emit: async () => {} });
    const c = out.candidates.find((x) => x.studentId === "stu_inv")!;
    const text = [c.headline ?? "", ...c.why.map((w) => w.text)].join(" ");
    expect(text).not.toMatch(/time[- ]series|time series/i);
    expect(c.verdict).not.toBe("shortlisted");
  });
});

describe("restated why lines", () => {
  it("drops a second line on the same evidence that repeats the first, and keeps a different fact from it", async () => {
    const log: string[] = [];
    const base = makeStub(log);
    const ai: Ai = {
      embed: base.embed,
      async json<T>(o: JsonRequest<T>): Promise<T> {
        if (o.purpose === "match:explain") {
          const blocks = [...o.prompt.matchAll(/(E\d+) \[[^\]]*\]\nClaim: ([^\n]*)/g)].map((m) => ({ ref: m[1], claim: m[2] }));
          const etl = blocks.find((b) => /ETL/.test(b.claim))!.ref;
          return o.schema.parse({
            headline: "Built the nightly jobs behind a budgeting app",
            why: [
              { text: "Wrote the nightly jobs that load the warehouse, which have run for months.", evidence: [etl] },
              { text: "Wrote nightly jobs that load the warehouse for users.", evidence: [etl] },
              { text: "Kept a backend codebase going with 200+ commits.", evidence: [etl] },
            ],
            gaps: [],
            about: [],
          });
        }
        return base.json(o);
      },
    };
    const out = await runPipeline(
      { runId: "run_dup", role: { id: "role_d", title: "Data Engineer", type: "full_time", spec, shortlistSize: 3 }, startup: { id: "su_d", name: "Ledgerline", domain: "ledgerline.com", website: null, stage: "seed", industry: "Fintech", oneLiner: "Bookkeeping" }, pool: pool(), feedback: [], now: new Date("2026-12-09T00:00:00Z") },
      { ai, emit: async () => {} },
    );
    const c = out.candidates.find((x) => x.studentId === "stu_strong")!;
    expect(c.why.map((w) => w.text)).toEqual(["Wrote the nightly jobs that load the warehouse, which have run for months.", "Kept a backend codebase going with 200+ commits."]);
  });
});

describe("what the judge reads", () => {
  const reqs = [
    { id: "r1", kind: "must" as const, weight: 3, text: "Has built an inference server", evidenceHint: "" },
    { id: "r2", kind: "nice" as const, weight: 1, text: "Has run experiments with metrics", evidenceHint: "" },
  ];
  const ctx = { role: { id: "role_1", title: "Research engineer", type: "internship" as const, shortlistSize: 3, spec: { summary: "Builds inference systems.", greatLooksLike: [], requirements: reqs } as unknown as RoleSpec }, feedback: [] };
  const hit = (e: PoolEvidence) => ({ evidenceId: e.id, similarity: 0.9 });

  it("adds the rest of the candidate's work after the closest rows, results first, the same accomplishment once", () => {
    const built = evidence({ claim: "Built a batching inference server in Rust", artifactId: "art_1", claimKey: "server" });
    const builtAgain = evidence({ claim: "Built the inference server (from the resume)", artifactId: "art_2", claimKey: "server" });
    const design = evidence({ claim: "Designed the request queue", artifactId: "art_1", kind: "designed" });
    const bench = evidence({ claim: "Benchmarked it against a reference server, reaching 78% of its throughput", artifactId: "art_1", kind: "measured_result" });
    const other = evidence({ claim: "Wrote a course essay on scheduling", artifactId: "art_2", kind: "wrote" });
    const otherResult = evidence({ claim: "Won second place at a hackathon", artifactId: "art_2", kind: "measured_result" });
    const s = student("stu_j", "Jo Reyes", [built, builtAgain, design, bench, other, otherResult]);
    const out = buildJudgeInput(ctx, s, { key: s.id, perRequirement: { r1: [hit(built)], r2: [] }, best: { r1: 0.9, r2: 0 }, coarse: 2.7 });
    // E1 is the retrieved row. Then: the result from the same work, the rest of that work, results elsewhere, the rest.
    expect(out.ordered.map((e) => e.id)).toEqual([built.id, bench.id, design.id, otherResult.id, other.id]);
    expect(out.retrieved).toEqual({ r1: ["E1"], r2: [] });
    expect(out.more).toEqual(["E2", "E3", "E4", "E5"]);
    expect(out.prompt).toContain("Closest evidence by wording: E1");
    expect(out.prompt).toContain("More of the candidate's work, not matched to one requirement. Read it for every requirement: E2, E3, E4, E5");
    expect(out.prompt).toContain("reaching 78% of its throughput");
    expect(out.prompt).not.toContain("from the resume");
    expect([...out.refs.keys()]).toEqual(["E1", "E2", "E3", "E4", "E5"]);
  });

  it("gives full detail up to the row limit and one line for each row past it, and adds nothing when no row was retrieved", () => {
    const first = evidence({ claim: "Built an inference server" });
    const many = Array.from({ length: 60 }, (_, i) => evidence({ claim: `Did separate thing number ${i}` }));
    const s = student("stu_k", "Kit Moss", [first, ...many]);
    const out = buildJudgeInput(ctx, s, { key: s.id, perRequirement: { r1: [hit(first)], r2: [] }, best: { r1: 0.9, r2: 0 }, coarse: 2.7 });
    expect(out.ordered).toHaveLength(JUDGE_MAX_EVIDENCE);
    // The rows past the limit are still there for the judge, as one line each without a quote, and can be cited.
    expect(out.brief).toHaveLength(61 - JUDGE_MAX_EVIDENCE);
    const last = `E${61}`;
    expect(out.refs.has(last)).toBe(true);
    expect(out.prompt).toContain("The rest of the candidate's evidence, one line each.");
    expect(out.prompt).toMatch(new RegExp(`\\n${last} \\[trust: [^\\]]+\\] Did separate thing number 59\\n`));
    expect(out.prompt.split("Quote:").length - 1).toBe(JUDGE_MAX_EVIDENCE);
    const none = buildJudgeInput(ctx, s, { key: s.id, perRequirement: { r1: [], r2: [] }, best: { r1: 0, r2: 0 }, coarse: 0 });
    expect(none.ordered).toHaveLength(0);
  });

  it("writes a full name as one 'the candidate', and never names a private term in the prompt", () => {
    const prev = process.env.PATRON_PRIVATE_TERMS;
    process.env.PATRON_PRIVATE_TERMS = "zzsecretproject";
    try {
      const e = evidence({ claim: "Built a scheduler", quote: "Written by Jo Reyes with a co-founder", context: "Written by Jo Reyes with a co-founder" });
      const s = student("stu_j", "Jo Reyes", [e], { identity: buildIdentityTerms({ name: "Jo Reyes", email: "jo@example.edu", handles: [], hosts: [], workLabels: ["Ledgerlite"], artifactTitles: [], extra: [], banned: ["zzsecretproject"] }) });
      expect(s.identity.phrases).toContain("zzsecretproject");
      const out = buildJudgeInput(ctx, s, { key: s.id, perRequirement: { r1: [hit(e)], r2: [] }, best: { r1: 0.9, r2: 0 }, coarse: 2.7 });
      expect(out.prompt).toContain("Written by the candidate with a co-founder");
      expect(out.prompt).not.toContain("the candidate the candidate");
      expect(out.prompt).not.toContain("zzsecretproject");
      expect(out.prompt).toContain('"Ledgerlite"');
    } finally {
      if (prev === undefined) delete process.env.PATRON_PRIVATE_TERMS;
      else process.env.PATRON_PRIVATE_TERMS = prev;
    }
  });
});

describe("a second look at near misses", () => {
  const designSpec: RoleSpec = {
    summary: "A design tools startup. This person designs screens and gets them into the product.",
    outcomes: ["Ship the new editor"],
    requirements: [
      { id: "d1", text: "Has designed product interfaces that shipped to real users", kind: "must", weight: 3, evidenceHint: "shipped screens" },
      { id: "d2", text: "Has contributed to a codebase to implement or modify design changes", kind: "must", weight: 2, evidenceHint: "merged code or config" },
      { id: "d3", text: "Has written about design decisions", kind: "nice", weight: 1, evidenceHint: "essay post" },
    ],
    greatLooksLike: [],
    notUsed: [],
  };
  const TOKENS_QUOTE = "I wrote the colour and spacing tokens as a Tailwind config that the engineers dropped into the codebase";
  const PASSAGE = "a Tailwind config that the engineers dropped into the codebase";
  const LOOK_NOTE = "Wrote the colour and spacing tokens as a config file that engineers dropped into the app.";

  /** A designer whose claims all carry `marker`, so the scripted judge can tell students apart. */
  const designer = (id: string, name: string, marker: string, tokens: Partial<PoolEvidence> = {}) =>
    student(id, name, [
      evidence({ claim: `Designed the ${marker} onboarding screens for a budgeting app that shipped`, quote: `I designed the ${marker} onboarding screens for our budgeting app, which shipped in March`, kind: "shipped" }),
      evidence({ claim: `Wrote the ${marker} colour and spacing tokens as a config file`, quote: TOKENS_QUOTE, kind: "built", trust: "document", ...tokens }),
      evidence({ claim: `Wrote a ${marker} post on why the signup form uses one column`, quote: `My ${marker} post explains why the signup form uses one column`, kind: "wrote" }),
    ]);

  type Script = Record<string, Record<string, [number, string]>>; // marker -> requirement -> [level, a word from the claim it cites]
  type LookAnswer = (refOf: (word: string) => string, prompt: string) => unknown;

  /** Every block the model reads, full or one line, as ref -> claim. */
  const blocksOf = (prompt: string) => {
    const full = [...prompt.matchAll(/^(E\d+) \[[^\]]*\]\nClaim: ([^\n]*)/gm)].map((m) => ({ ref: m[1], claim: m[2] }));
    const brief = [...prompt.matchAll(/^(E\d+) \[[^\]]*\] ([^\n]*)/gm)].map((m) => ({ ref: m[1], claim: m[2] }));
    return [...full, ...brief];
  };
  const fullBlocks = (prompt: string) => [...prompt.matchAll(/^E\d+ \[[^\n]*\]\nClaim: [^\n]*\nQuote: "[^\n]*"(?:\nAround the quote: "[^\n]*")?/gm)].map((m) => m[0]);

  function lookStub(script: Script, answer: LookAnswer | null) {
    const log: string[] = [];
    const judgePrompts: string[] = [];
    const lookPrompts: string[] = [];
    const base = makeStub([]);
    const ai: Ai = {
      embed: base.embed,
      async json<T>(o: JsonRequest<T>): Promise<T> {
        log.push(o.purpose);
        const blocks = blocksOf(o.prompt);
        const refOf = (word: string) => blocks.find((b) => b.claim.includes(word))?.ref ?? "E99";
        if (o.purpose === "match:judge") {
          judgePrompts.push(o.prompt);
          const marker = Object.keys(script).find((m) => o.prompt.includes(` ${m} `))!;
          return o.schema.parse({
            results: Object.entries(script[marker]).map(([requirementId, [level, word]]) => ({ requirementId, level, evidence: level ? [refOf(word)] : [], note: level === 1 ? "Mentions the work, but no sign it reached the codebase." : "Designed screens that shipped." })),
          });
        }
        if (o.purpose === "match:second-look") {
          lookPrompts.push(o.prompt);
          if (!answer) throw new Error("model busy");
          return o.schema.parse(answer(refOf, o.prompt));
        }
        if (o.purpose === "match:explain") {
          const first = blocks[0];
          return o.schema.parse({ headline: "Designed onboarding screens for a budgeting app", why: [{ text: `${first.claim}.`, evidence: [first.ref] }], gaps: [], about: [] });
        }
        if (o.purpose === "match:explain-fix") return o.schema.parse({ replacements: [] });
        return base.json(o);
      },
    };
    return { ai, log, judgePrompts, lookPrompts };
  }

  const ctxFor = (thePool: PoolStudent[]) => ({
    runId: "run_look",
    role: { id: "role_look", title: "Product Designer", type: "full_time" as const, spec: designSpec, shortlistSize: 3 },
    startup: { id: "su_look", name: "Canvasly", domain: "canvasly.example", website: null, stage: "seed" as const, industry: "Design tools", oneLiner: "Design tools" },
    pool: thePool,
    feedback: [],
    now: new Date("2026-12-09T00:00:00Z"),
  });
  // d1 at 2, d2 at 1, d3 at 1: work fit 50. Raising d2 to 2 makes it 61.1, which clears the bar.
  const nearMissScript = (marker: string): Script => ({ [marker]: { d1: [2, "onboarding"], d2: [1, "tokens"], d3: [1, "post"] } });
  const lookYes = (word: string, passage = PASSAGE): LookAnswer => (refOf) => ({ results: [{ requirementId: "d2", shown: true, evidence: [refOf(word)], passage, note: LOOK_NOTE }] });

  it("lifts a near miss on an exact passage, and the person is shortlisted", async () => {
    const { ai, log, judgePrompts, lookPrompts } = lookStub(nearMissScript("teal"), lookYes("tokens"));
    const events: Array<{ type: string; data: Record<string, unknown> }> = [];
    const saved: LiveJudgement[] = [];
    const out = await runPipeline(ctxFor([designer("stu_tok", "Tess Arden", "teal")]), {
      ai,
      emit: async (type, data) => void events.push({ type, data }),
      saveJudgement: async (j) => { saved.push(j); return "cand_live"; },
    });
    const c = out.candidates.find((x) => x.studentId === "stu_tok")!;
    const tokensRow = c.requirementResults.find((r) => r.requirementId === "d2")!;
    expect(log.filter((p) => p === "match:second-look")).toHaveLength(1);
    expect(c.verdict).toBe("shortlisted");
    expect(c.workFit).toBe(61.1);
    expect(tokensRow.level).toBe(2);
    expect(tokensRow.evidenceIds).toHaveLength(1);
    expect(tokensRow.note).toBe(LOOK_NOTE);
    expect(c.id).toBe("cand_live");
    expect(saved.map((j) => j.requirementResults.find((r) => r.requirementId === "d2")?.level)).toEqual([1, 2]);
    expect(saved[1].requirementResults.find((r) => r.requirementId === "d2")).toEqual(tokensRow);
    // The other requirements are untouched.
    expect(c.requirementResults.map((r) => r.level)).toEqual([2, 2, 1]);
    expect(out.secondLook).toEqual({ ran: 1, failed: 0, lifted: 1, qualified: 1 });
    expect(c.debug?.secondLook).toMatchObject({ lift: ["d2"], workFitBefore: 50, workFitAfter: 61.1, failed: null, looks: [{ requirementId: "d2", lifted: true, reason: null, passage: PASSAGE }] });
    expect(c.debug?.secondLook?.looks[0].evidenceIds).toEqual(tokensRow.evidenceIds);

    // The prompt carries only the requirement in question, with the judge's note, over the same rows under the same refs.
    const look = lookPrompts[0];
    expect(look).toContain("d2 (must-have): Has contributed to a codebase");
    expect(look).toContain("The judge gave 1. Judge's note: Mentions the work, but no sign it reached the codebase.");
    expect(look).not.toMatch(/^d1 |^d3 /m);
    expect(look).toContain("Answer for every requirement id: d2.");
    expect(fullBlocks(look)).toEqual(fullBlocks(judgePrompts[0]));
    expect(fullBlocks(look).length).toBe(3);
    expect(look).not.toContain("Tess");

    // Events: a second-look event, then the new numbers, all valid against the strict schema.
    for (const e of events) expect(validateMatchEvent(e.type, e.data).ok, e.type).toBe(true);
    expect(events.filter((e) => e.type === "candidate.second_look")).toEqual([{ type: "candidate.second_look", data: { alias: c.alias } }]);
    expect(events.filter((e) => e.type === "candidate.judged").map((e) => e.data.workFit)).toEqual([50, 61.1]);
  });

  it("does not lift when the passage is not in the cited evidence", async () => {
    // Copied from Patron's own claim, not from the quote or the text around it.
    const { ai, log } = lookStub(nearMissScript("teal"), lookYes("tokens", "Wrote the teal colour and spacing tokens as a config file"));
    const out = await runPipeline(ctxFor([designer("stu_tok", "Tess Arden", "teal")]), { ai, emit: async () => {} });
    const c = out.candidates.find((x) => x.studentId === "stu_tok")!;
    expect(log.filter((p) => p === "match:second-look")).toHaveLength(1);
    expect(c.verdict).toBe("below_bar");
    expect(c.workFit).toBe(50);
    expect(c.requirementResults.find((r) => r.requirementId === "d2")!.level).toBe(1);
    expect(c.debug?.secondLook?.looks[0]).toMatchObject({ lifted: false, reason: "the passage is not in the cited evidence" });
    expect(out.secondLook).toEqual({ ran: 1, failed: 0, lifted: 0, qualified: 0 });
  });

  it("does not lift on a self-described row, even with the exact words", async () => {
    const self = designer("stu_self", "Sam Oduya", "amber", { trust: "self_reported", claim: "Says they wrote the amber colour and spacing tokens as a config file" });
    const { ai, log } = lookStub(nearMissScript("amber"), lookYes("tokens"));
    const out = await runPipeline(ctxFor([self]), { ai, emit: async () => {} });
    const c = out.candidates.find((x) => x.studentId === "stu_self")!;
    expect(log.filter((p) => p === "match:second-look")).toHaveLength(1);
    expect(c.verdict).toBe("below_bar");
    expect(c.requirementResults.find((r) => r.requirementId === "d2")!.level).toBe(1);
    expect(c.debug?.secondLook?.looks[0]).toMatchObject({ lifted: false, reason: "self-described only", passage: PASSAGE });
  });

  it("makes no call for someone with a must-have at 0", async () => {
    const { ai, log } = lookStub({ teal: { d1: [2, "onboarding"], d2: [0, "tokens"], d3: [3, "post"] } }, lookYes("tokens"));
    const out = await runPipeline(ctxFor([designer("stu_tok", "Tess Arden", "teal")]), { ai, emit: async () => {} });
    expect(log).not.toContain("match:second-look");
    expect(out.secondLook.ran).toBe(0);
    expect(out.candidates.find((x) => x.studentId === "stu_tok")!.debug?.secondLook).toBeUndefined();
  });

  it("leaves the judge's result as it was when the call fails", async () => {
    const { ai, log } = lookStub(nearMissScript("teal"), null);
    const out = await runPipeline(ctxFor([designer("stu_tok", "Tess Arden", "teal")]), { ai, emit: async () => {} });
    const c = out.candidates.find((x) => x.studentId === "stu_tok")!;
    expect(log.filter((p) => p === "match:second-look")).toHaveLength(1);
    expect(c.verdict).toBe("below_bar");
    expect(c.requirementResults.map((r) => r.level)).toEqual([2, 1, 1]);
    expect(out.secondLook).toEqual({ ran: 1, failed: 1, lifted: 0, qualified: 0 });
    expect(c.debug?.secondLook?.failed).toBe("model busy");
  });

  it("stops at the limit per search, nearest to qualifying first", async () => {
    // violet needs two lifts; amber (55.6) is nearer than teal (50.0).
    const script: Script = {
      teal: { d1: [2, "onboarding"], d2: [1, "tokens"], d3: [1, "post"] },
      amber: { d1: [2, "onboarding"], d2: [1, "tokens"], d3: [2, "post"] },
      violet: { d1: [1, "onboarding"], d2: [1, "tokens"], d3: [1, "post"] },
    };
    const thePool = [designer("stu_teal", "Tess Arden", "teal"), designer("stu_amber", "Ama Boateng", "amber"), designer("stu_violet", "Vik Rao", "violet")];
    const run = async (secondLookMax?: number) => {
      const { ai, log, lookPrompts } = lookStub(script, (refOf, prompt) => ({ results: [...prompt.matchAll(/^(d\d) \(/gm)].map((m) => ({ requirementId: m[1], shown: false, evidence: [], passage: "", note: "" })) }));
      const out = await runPipeline(ctxFor(thePool), { ai, emit: async () => {}, secondLookMax });
      const looked = out.candidates.filter((c) => c.debug?.secondLook).map((c) => c.studentId).sort();
      return { log, lookPrompts, looked, out };
    };
    const two = await run(2);
    expect(two.log.filter((p) => p === "match:second-look")).toHaveLength(2);
    expect(two.looked).toEqual(["stu_amber", "stu_teal"]);
    expect(two.out.secondLook.ran).toBe(2);
    const all = await run();
    expect(all.log.filter((p) => p === "match:second-look")).toHaveLength(3);
    // The two-lift prompt asks about both requirements in one call.
    expect(all.lookPrompts.some((p) => p.includes("Answer for every requirement id: d1, d2."))).toBe(true);
    const off = await run(0);
    expect(off.log).not.toContain("match:second-look");
  });

  it("makes exactly today's calls when nobody is a near miss, or no near miss has a row that could stand at 2", async () => {
    // One qualifies (61.1) and one has a must-have at 0.
    const script: Script = { teal: { d1: [2, "onboarding"], d2: [2, "tokens"], d3: [1, "post"] }, amber: { d1: [2, "onboarding"], d2: [0, "tokens"], d3: [3, "post"] } };
    const thePool = () => [designer("stu_teal", "Tess Arden", "teal"), designer("stu_amber", "Ama Boateng", "amber")];
    const run = async (secondLookMax?: number) => {
      const { ai, log } = lookStub(script, lookYes("tokens"));
      const events: string[] = [];
      const out = await runPipeline(ctxFor(thePool()), { ai, emit: async (type) => void events.push(type), secondLookMax });
      return { log, events, verdicts: out.candidates.map((c) => [c.studentId, c.verdict, c.workFit]) };
    };
    const now = await run();
    const before = await run(0);
    expect(now.log).toEqual(before.log);
    expect(now.log).not.toContain("match:second-look");
    expect(now.events).toEqual(before.events);
    expect(now.verdicts).toEqual(before.verdicts);

    // The first test's pool has three students who miss by two levels of 1, but every row they have is self-described,
    // planned or a teammate's, so no answer could lift them. No call is made for them.
    const logNow: string[] = [];
    const logBefore: string[] = [];
    const ctx = { runId: "run_x", role: { id: "role_x", title: "Data Engineer", type: "full_time" as const, spec, shortlistSize: 3 }, startup: { id: "su_1", name: "Ledgerline", domain: "ledgerline.com", website: null, stage: "seed" as const, industry: "Fintech", oneLiner: "Bookkeeping" }, feedback: [], now: new Date("2026-12-09T00:00:00Z") };
    await runPipeline({ ...ctx, pool: pool() }, { ai: makeStub(logNow), emit: async () => {} });
    await runPipeline({ ...ctx, pool: pool() }, { ai: makeStub(logBefore), emit: async () => {}, secondLookMax: 0 });
    expect(logNow).toEqual(logBefore);
    expect(logNow).not.toContain("match:second-look");
  });
});

describe("the judge prompt is pinned", () => {
  // Model answers are cached by prompt, and re-judging every candidate costs about $8. These hashes were taken from the
  // code before the second look was added, so any change to what the judge reads shows up here first.
  const sha = (x: unknown) => createHash("sha256").update(typeof x === "string" ? x : JSON.stringify(x)).digest("hex");
  const pinReqs = [
    { id: "r1", kind: "must" as const, weight: 3, text: "Has built an inference server", evidenceHint: "a server with benchmarks" },
    { id: "r2", kind: "must" as const, weight: 2, text: "Has contributed to a codebase to implement design changes", evidenceHint: "" },
    { id: "r3", kind: "nice" as const, weight: 1, text: "Has written about technical work", evidenceHint: "an essay or blog" },
  ];
  const pinSpec = { summary: "Builds inference systems for small labs.", outcomes: [], requirements: pinReqs, greatLooksLike: [{ question: "What would they ship first?", answer: "A faster batching layer." }], notUsed: [] } as unknown as RoleSpec;
  const pinCtx = {
    role: { id: "role_pin", title: "Research engineer", type: "internship" as const, shortlistSize: 3, spec: pinSpec },
    feedback: [
      { requirementId: "r1", reason: "Wanted measured throughput, not a toy server" },
      { requirementId: null, reason: "Prefer people who wrote the code themselves" },
    ],
  };
  const pinStudent = () => {
    const ev = (id: string, p: Partial<PoolEvidence> & { claim: string }) => ({ ...evidence(p), id });
    const rows: PoolEvidence[] = [
      ev("pin_1", { claim: "Built a batching inference server in Rust", quote: "Pat Lowe built the batching server in Rust", context: "README: Pat Lowe built the batching server in Rust. Contact pat@example.edu", artifactId: "art_1", claimKey: "server" }),
      ev("pin_2", { claim: "Benchmarked it at 78% of a reference server's throughput", artifactId: "art_1", kind: "measured_result" }),
      ev("pin_3", { claim: "Wrote the colour and spacing tokens as a config file", quote: "I wrote the tokens file the engineers dropped into the app", artifactId: "art_2", trust: "document", kind: "designed" }),
      ev("pin_4", { claim: "Says they know Kubernetes", artifactId: "art_2", trust: "self_reported", kind: "other" }),
      ev("pin_5", { claim: "Plans to publish the benchmark write-up", artifactId: "art_2", status: "planned", kind: "wrote" }),
      ev("pin_6", { claim: "The team shipped the lab's dashboard", artifactId: "art_1", actor: "team", kind: "shipped" }),
      ...Array.from({ length: 32 }, (_, i) => ev(`pin_x${i}`, { claim: `Did separate thing number ${i}`, artifactId: i % 2 ? "art_1" : "art_2", kind: i % 5 === 0 ? "measured_result" : "built" })),
    ];
    const s = student("stu_pin", "Pat Lowe", rows);
    s.artifacts.art_1.meta = { commitShare: 0.82, studentCommits: 140, totalCommits: 171, languages: { Rust: 9000, Python: 1200, Shell: 40 } };
    s.artifacts.art_2 = { id: "art_2", kind: "document", title: "Design notes", url: null, trust: "document", meta: {}, words: 1400 };
    return s;
  };
  const pinRetrieval = (s: PoolStudent) => ({
    key: s.id,
    perRequirement: {
      r1: [{ evidenceId: "pin_1", similarity: 0.91 }, { evidenceId: "pin_6", similarity: 0.7 }],
      r2: [{ evidenceId: "pin_3", similarity: 0.88 }, { evidenceId: "pin_1", similarity: 0.5 }],
      r3: [],
    },
    best: { r1: 0.91, r2: 0.88, r3: 0 },
    coarse: 4.5,
  });

  it.skipIf(JUDGE_MAX_EVIDENCE !== 30 || JUDGE_MAX_BRIEF !== 300)("builds the same judge prompt, refs and system prompt, byte for byte", () => {
    const s = pinStudent();
    const out = buildJudgeInput(pinCtx, s, pinRetrieval(s));
    expect(out.brief.length).toBeGreaterThan(0);
    expect(out.prompt).not.toContain("Pat Lowe");
    expect(sha(out.prompt)).toBe("010cef6fc73c2023aed327892be51a055720112838badd7185f01f8ffc1fb306");
    expect(sha([...out.refs.entries()])).toBe("f060b335dc489e6e8617857ac185adba1cae8c682a416e087fe59fb834be36c4");
    expect(sha(JUDGE_SYSTEM)).toBe("8aca05617ea2a706db0e3ce9642cced660945eb6fceed7c3f757d5c84ebb60b2");
    expect(sha([EXPLAIN_SYSTEM, SUPPORT_SYSTEM])).toBe("a2782cf82bad012476f520a49ea199eb08035c73b73b669ef294328ad23d3935");
  });

  it.skipIf(JUDGE_MAX_EVIDENCE !== 30 || JUDGE_MAX_BRIEF !== 300)("sends the judge the same calls in a whole search", async () => {
    const base = makeStub([]);
    const calls: string[] = [];
    const ai: Ai = {
      embed: base.embed,
      async json<T>(o: JsonRequest<T>): Promise<T> {
        if (o.purpose === "match:judge") calls.push(sha([o.tier, o.system, o.prompt]));
        return base.json(o);
      },
    };
    await runPipeline(
      { runId: "run_pin", role: { id: "role_pin", title: "Data Engineer", type: "full_time", spec, shortlistSize: 3 }, startup: { id: "su_1", name: "Ledgerline", domain: "ledgerline.com", website: null, stage: "seed", industry: "Fintech", oneLiner: "Bookkeeping" }, pool: pool(), feedback: [], now: new Date("2026-12-09T00:00:00Z") },
      { ai, emit: async () => {} },
    );
    expect(calls).toHaveLength(4);
    expect(sha([...calls].sort())).toBe("6c835c195d185c68bc411bf9e09e54751fadf7303e712a97cd58875a65431e7c");
  });
});
