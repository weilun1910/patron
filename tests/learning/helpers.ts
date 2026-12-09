/**
 * Shared fixtures for the learning tests. Copied from tests/matching/pipeline.test.ts (which keeps them local), so these
 * tests never edit that file. The pins below depend on these producing the same prompts, so keep them as they are.
 */
import type { Ai, JsonRequest } from "../../src/ai/gemini";
import type { RoleSpec } from "../../src/core/types";
import { buildIdentityTerms } from "../../src/match/lint";
import type { PoolEvidence, PoolStudent } from "../../src/match/pipeline";

/* ---------- a stub model: bag-of-words embeddings and scripted JSON answers ---------- */

export const DIM = 64;
export function embedText(t: string): number[] {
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

export function refsIn(prompt: string): string[] {
  return [...new Set(prompt.match(/\bE\d+\b/g) ?? [])];
}

export function makeStub(log: string[]): Ai {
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

export const spec: RoleSpec = {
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
export function evidence(p: Partial<PoolEvidence> & { claim: string }): PoolEvidence {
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

export function student(id: string, name: string, ev: PoolEvidence[], extra: Partial<PoolStudent> = {}, meta: Record<string, unknown> = { commitShare: 0.9, studentCommits: 212, totalCommits: 235 }): PoolStudent {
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

export function pool(): PoolStudent[] {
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

/* ---------- the second look, on a near miss ---------- */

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
export const designer = (id: string, name: string, marker: string) =>
  student(id, name, [
    evidence({ claim: `Designed the ${marker} onboarding screens for a budgeting app that shipped`, quote: `I designed the ${marker} onboarding screens for our budgeting app, which shipped in March`, kind: "shipped" }),
    evidence({ claim: `Wrote the ${marker} colour and spacing tokens as a config file`, quote: TOKENS_QUOTE, kind: "built", trust: "document" }),
    evidence({ claim: `Wrote a ${marker} post on why the signup form uses one column`, quote: `My ${marker} post explains why the signup form uses one column`, kind: "wrote" }),
  ]);
const blocksOf = (prompt: string) => {
  const full = [...prompt.matchAll(/^(E\d+) \[[^\]]*\]\nClaim: ([^\n]*)/gm)].map((m) => ({ ref: m[1], claim: m[2] }));
  const brief = [...prompt.matchAll(/^(E\d+) \[[^\]]*\] ([^\n]*)/gm)].map((m) => ({ ref: m[1], claim: m[2] }));
  return [...full, ...brief];
};

/** A model that puts the designer one requirement short of the bar, and records what the second look is sent. */
export function lookStub() {
  const looks: Array<{ system: string; prompt: string; tier: string }> = [];
  const judgePrompts: string[] = [];
  const base = makeStub([]);
  const ai: Ai = {
    embed: base.embed,
    async json<T>(o: JsonRequest<T>): Promise<T> {
      const blocks = blocksOf(o.prompt);
      const refOf = (word: string) => blocks.find((b) => b.claim.includes(word))?.ref ?? "E99";
      if (o.purpose === "match:judge") {
        judgePrompts.push(o.prompt);
        const script: Record<string, [number, string]> = { d1: [2, "onboarding"], d2: [1, "tokens"], d3: [1, "post"] };
        return o.schema.parse({ results: Object.entries(script).map(([requirementId, [level, word]]) => ({ requirementId, level, evidence: [refOf(word)], note: level === 1 ? "Mentions the work, but no sign it reached the codebase." : "Designed screens that shipped." })) });
      }
      if (o.purpose === "match:second-look") {
        looks.push({ system: o.system ?? "", prompt: o.prompt, tier: String(o.tier) });
        return o.schema.parse({ results: [{ requirementId: "d2", shown: false, evidence: [], passage: "", note: "" }] });
      }
      if (o.purpose === "match:explain") {
        const first = blocks[0];
        return o.schema.parse({ headline: "Designed onboarding screens for a budgeting app", why: [{ text: `${first.claim}.`, evidence: [first.ref] }], gaps: [], about: [] });
      }
      if (o.purpose === "match:explain-fix") return o.schema.parse({ replacements: [] });
      return base.json(o);
    },
  };
  return { ai, looks, judgePrompts };
}
export const lookCtx = (thePool: PoolStudent[], extra: Record<string, unknown> = {}) => ({
  runId: "run_look",
  role: { id: "role_look", title: "Product Designer", type: "full_time" as const, spec: designSpec, shortlistSize: 3 },
  startup: { id: "su_look", name: "Canvasly", domain: "canvasly.example", website: null, stage: "seed" as const, industry: "Design tools", oneLiner: "Design tools" },
  pool: thePool,
  feedback: [] as Array<{ requirementId: string | null; reason: string }>,
  now: new Date("2026-12-09T00:00:00Z"),
  ...extra,
});


/* ---------- the judge pin fixture, from tests/matching/pipeline.test.ts ---------- */

export const pinReqs = [
  { id: "r1", kind: "must" as const, weight: 3, text: "Has built an inference server", evidenceHint: "a server with benchmarks" },
  { id: "r2", kind: "must" as const, weight: 2, text: "Has contributed to a codebase to implement design changes", evidenceHint: "" },
  { id: "r3", kind: "nice" as const, weight: 1, text: "Has written about technical work", evidenceHint: "an essay or blog" },
];
export const pinSpec = { summary: "Builds inference systems for small labs.", outcomes: [], requirements: pinReqs, greatLooksLike: [{ question: "What would they ship first?", answer: "A faster batching layer." }], notUsed: [] } as unknown as RoleSpec;
export const pinCtx = {
  role: { id: "role_pin", title: "Research engineer", type: "internship" as const, shortlistSize: 3, spec: pinSpec },
  feedback: [
    { requirementId: "r1", reason: "Wanted measured throughput, not a toy server" },
    { requirementId: null, reason: "Prefer people who wrote the code themselves" },
  ],
};
export const pinStudent = () => {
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
export const pinRetrieval = (s: PoolStudent) => ({
  key: s.id,
  perRequirement: {
    r1: [{ evidenceId: "pin_1", similarity: 0.91 }, { evidenceId: "pin_6", similarity: 0.7 }],
    r2: [{ evidenceId: "pin_3", similarity: 0.88 }, { evidenceId: "pin_1", similarity: 0.5 }],
    r3: [],
  },
  best: { r1: 0.91, r2: 0.88, r3: 0 },
  coarse: 4.5,
});

/* ---------- a stub model for learning: a guard and a note writer ---------- */

export type NoteAnswer = { vague: boolean; notes: Array<Record<string, unknown>> };

/**
 * The founder text guard and the note writer, stubbed. The guard refuses anything about women and keeps the work part
 * of "<work>, and <not work>"; the pattern check in guardFounderText still runs on top, as it does for real. The writer
 * answers with `write`, or says the reason is too vague.
 */
export function learnStub(write?: (prompt: string, n: number) => NoteAnswer) {
  const calls: Array<{ purpose: string; prompt: string; system?: string }> = [];
  const ai = {
    async embed(texts: string[]) {
      return texts.map(embedText);
    },
    async json<T>(o: JsonRequest<T>): Promise<T> {
      calls.push({ purpose: o.purpose, prompt: o.prompt, system: o.system });
      if (o.purpose.startsWith("guard:")) {
        const items = [...o.prompt.matchAll(/^(\d+)\. (".*")$/gm)].map((mm) => JSON.parse(mm[2]) as string);
        return {
          items: items.map((t, index) => {
            if (/\bwomen\b/i.test(t)) return { index, usable: false, workCriterion: "", why: "Gender is not a job requirement, so Patron does not match on it." };
            const mixed = /^(.*?), and (.*)$/.exec(t);
            if (mixed && /young|old|fit in/i.test(mixed[2])) return { index, usable: false, workCriterion: mixed[1], why: "Age is not a job requirement, so Patron does not match on it." };
            return { index, usable: true, workCriterion: t, why: "" };
          }),
        } as T;
      }
      if (o.purpose === "learn:note") return (write ? write(o.prompt, calls.filter((c) => c.purpose === "learn:note").length) : { vague: true, notes: [] }) as T;
      throw new Error(`unexpected model call: ${o.purpose}`);
    },
  } as unknown as Ai;
  return { ai, calls, count: (p: string) => calls.filter((c) => c.purpose === p).length };
}

/** One note as the writer returns it. */
export function draft(p: Partial<{ kind: string; direction: string; requirementId: string | null; text: string; appliesTo: string; repeats: string | null; suggestion: { action: string; text: string | null } | null }>) {
  return { kind: "reading", direction: "stricter", requirementId: null, text: "", appliesTo: "work like this", repeats: null, suggestion: null, ...p };
}
