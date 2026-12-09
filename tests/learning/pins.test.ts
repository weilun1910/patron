/**
 * With no founder feedback and no notes, the judge and the second look must send the model exactly what main sent
 * before learning from feedback existed. Model answers are cached by prompt, so any change here costs a re-judge.
 * The judge hashes are the ones pinned in tests/matching/pipeline.test.ts. The second-look hashes were taken from main
 * at be1faaa, before the second look read any feedback.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { Ai, JsonRequest } from "../../src/ai/gemini";
import type { RoleSpec } from "../../src/core/types";
import { buildJudgeInput, runPipeline, type PoolEvidence, type PoolStudent } from "../../src/match/pipeline";
import { EXPLAIN_SYSTEM, JUDGE_SYSTEM, SECOND_LOOK_SYSTEM, SUPPORT_SYSTEM } from "../../src/match/prompts";
import { JUDGE_MAX_BRIEF, JUDGE_MAX_EVIDENCE } from "../../src/match/retrieval";
import { designer, evidence, lookCtx, lookStub, makeStub, pool, spec, student } from "./helpers";

const sha = (x: unknown) => createHash("sha256").update(typeof x === "string" ? x : JSON.stringify(x)).digest("hex");
const PINNED = JUDGE_MAX_EVIDENCE === 30 && JUDGE_MAX_BRIEF === 300;

const pinReqs = [
  { id: "r1", kind: "must" as const, weight: 3, text: "Has built an inference server", evidenceHint: "a server with benchmarks" },
  { id: "r2", kind: "must" as const, weight: 2, text: "Has contributed to a codebase to implement design changes", evidenceHint: "" },
  { id: "r3", kind: "nice" as const, weight: 1, text: "Has written about technical work", evidenceHint: "an essay or blog" },
];
const pinSpec = { summary: "Builds inference systems for small labs.", outcomes: [], requirements: pinReqs, greatLooksLike: [{ question: "What would they ship first?", answer: "A faster batching layer." }], notUsed: [] } as unknown as RoleSpec;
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
const SECOND_LOOK_SYSTEM_SHA = "1f44386c7df84776b1e6267f7144adedd0473e4e0391a59a09a6c268bea74dc1";
const SECOND_LOOK_CALL = "68a8c3fd4ea60965b4231ea346899fa4f66545a7c00d18649f49f9d733021f97";
const JUDGE_PROMPT = "010cef6fc73c2023aed327892be51a055720112838badd7185f01f8ffc1fb306";

/** Runs a whole search and returns a hash of every judge call (tier, system, prompt), sorted. */
async function judgeCalls(extra: Record<string, unknown>) {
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
    { runId: "run_pin", role: { id: "role_pin", title: "Data Engineer", type: "full_time", spec, shortlistSize: 3 }, startup: { id: "su_1", name: "Ledgerline", domain: "ledgerline.com", website: null, stage: "seed", industry: "Fintech", oneLiner: "Bookkeeping" }, pool: pool(), feedback: [], now: new Date("2026-12-09T00:00:00Z"), ...extra },
    { ai, emit: async () => {} },
  );
  return calls;
}

describe("with no feedback and no notes, the model gets exactly what main sent", () => {
  it.skipIf(!PINNED)("builds the same judge prompt, refs and system prompts", () => {
    const s = pinStudent();
    const out = buildJudgeInput(pinCtx, s, pinRetrieval(s));
    expect(sha(out.prompt)).toBe(JUDGE_PROMPT);
    expect(sha([...out.refs.entries()])).toBe("f060b335dc489e6e8617857ac185adba1cae8c682a416e087fe59fb834be36c4");
    expect(sha(JUDGE_SYSTEM)).toBe("8aca05617ea2a706db0e3ce9642cced660945eb6fceed7c3f757d5c84ebb60b2");
    expect(sha([EXPLAIN_SYSTEM, SUPPORT_SYSTEM])).toBe("a2782cf82bad012476f520a49ea199eb08035c73b73b669ef294328ad23d3935");
  });

  it.skipIf(!PINNED)("sends the judge the same calls in a whole search", async () => {
    const calls = await judgeCalls({});
    expect(calls).toHaveLength(4);
    expect(sha([...calls].sort())).toBe("6c835c195d185c68bc411bf9e09e54751fadf7303e712a97cd58875a65431e7c");
  });

  it.skipIf(!PINNED)("sends the second look the same system text and prompt", async () => {
    const { ai, looks } = lookStub();
    await runPipeline(lookCtx([designer("stu_tok", "Tess Arden", "teal")]), { ai, emit: async () => {} });
    expect(looks).toHaveLength(1);
    expect(sha(SECOND_LOOK_SYSTEM)).toBe(SECOND_LOOK_SYSTEM_SHA);
    expect(sha([looks[0].tier, looks[0].system, looks[0].prompt])).toBe(SECOND_LOOK_CALL);
  });
});
