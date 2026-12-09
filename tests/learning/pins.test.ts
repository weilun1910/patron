/**
 * With no founder feedback and no notes, the judge and the second look must send the model exactly what main sent
 * before learning from feedback existed. Model answers are cached by prompt, so any change here costs a re-judge.
 * The judge hashes are the ones pinned in tests/matching/pipeline.test.ts. The second-look hashes were taken from main
 * at be1faaa, before the second look read any feedback.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { Ai, JsonRequest } from "../../src/ai/gemini";
import { buildJudgeInput, runPipeline } from "../../src/match/pipeline";
import { EXPLAIN_SYSTEM, JUDGE_SYSTEM, SECOND_LOOK_SYSTEM, SUPPORT_SYSTEM } from "../../src/match/prompts";
import { JUDGE_MAX_BRIEF, JUDGE_MAX_EVIDENCE } from "../../src/match/retrieval";
import { designer, lookCtx, lookStub, makeStub, pinCtx, pinRetrieval, pinStudent, pool, spec } from "./helpers";

const sha = (x: unknown) => createHash("sha256").update(typeof x === "string" ? x : JSON.stringify(x)).digest("hex");
const PINNED = JUDGE_MAX_EVIDENCE === 30 && JUDGE_MAX_BRIEF === 300;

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

  it.skipIf(!PINNED)("builds the same judge prompt with an empty list of company notes", () => {
    const s = pinStudent();
    expect(sha(buildJudgeInput({ ...pinCtx, companyNotes: [] }, s, pinRetrieval(s)).prompt)).toBe(JUDGE_PROMPT);
    expect(sha(buildJudgeInput({ ...pinCtx, companyNotes: [] }, { ...s, isSample: true }, pinRetrieval(s)).prompt)).toBe(JUDGE_PROMPT);
  });

  it.skipIf(!PINNED)("sends the judge the same calls in a whole search, with or without an empty list of notes", async () => {
    for (const extra of [{}, { companyNotes: [] }]) {
      const calls = await judgeCalls(extra);
      expect(calls).toHaveLength(4);
      expect(sha([...calls].sort())).toBe("6c835c195d185c68bc411bf9e09e54751fadf7303e712a97cd58875a65431e7c");
    }
  });

  it.skipIf(!PINNED)("sends the second look the same system text and prompt", async () => {
    const { ai, looks } = lookStub();
    await runPipeline(lookCtx([designer("stu_tok", "Tess Arden", "teal")], { companyNotes: [] }), { ai, emit: async () => {} });
    expect(looks).toHaveLength(1);
    expect(sha(SECOND_LOOK_SYSTEM)).toBe(SECOND_LOOK_SYSTEM_SHA);
    expect(sha([looks[0].tier, looks[0].system, looks[0].prompt])).toBe(SECOND_LOOK_CALL);
  });
});
