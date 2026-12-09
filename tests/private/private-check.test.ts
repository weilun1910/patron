/** The private check after extraction, with a stub model. No model is called. */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Ai, JsonRequest } from "../../src/ai/gemini";
import { privateIdentity } from "../../src/core/private-evidence";
import { EXTRACT_SYSTEM, PRIVATE_EXTRACT_RULES, extractArtifact, type ExtractResult, type GroundedItem } from "../../src/profile/extract";
import { PRIVATE_WORK_LABEL, checkPrivateExtraction } from "../../src/profile/private-check";

const REPO = "Zarnwick";
const id = privateIdentity({ owner: "sam-dev", repo: REPO, paths: ["src/payouts/settlement-runner.ts"] });

const item = (claim: string, quote: string, workLabel = "A payments backend"): GroundedItem => ({
  workKey: "w1", claim, anonClaim: `anon ${claim}`, quote, locator: "README.md", kind: "built", status: "done", actor: "student", skills: ["TypeScript"], signals: [], domains: [], workLabel, workType: "project",
});
const result = (items: GroundedItem[]): ExtractResult => ({
  works: [{ key: "w1", label: `${REPO} payouts`, type: "project", summary: `The ${REPO} payouts service.`, org: "Acme", role: "Backend engineer", timeframe: null, teamSize: null }],
  items, proposed: items.length, grounded: items.length, dropped: [],
});

function stubAi(answer: (prompt: string) => Array<{ i: number; supported: boolean; namesSomething: boolean }>) {
  const calls: JsonRequest<unknown>[] = [];
  const ai: Ai = {
    embed: async () => [],
    async json<T>(o: JsonRequest<T>): Promise<T> {
      calls.push(o as JsonRequest<unknown>);
      return { items: answer(o.prompt) } as T;
    },
  };
  return { ai, calls };
}
afterEach(() => vi.unstubAllEnvs());

describe("checkPrivateExtraction", () => {
  it("drops a claim naming the repo, the owner, a path segment or a private term before asking the model", async () => {
    vi.stubEnv("PATRON_PRIVATE_TERMS", "Quillfeather");
    const { ai, calls } = stubAi(() => [{ i: 1, supported: true, namesSomething: false }]);
    const items = [
      item(`Built the ${REPO} payout scheduler`, "q1"),
      item("Fixed bugs reported by sam-dev's team", "q2"),
      item("Rewrote the settlement-runner job", "q3"),
      item("Integrated Quillfeather webhooks", "q4"),
      item("Wrote integration tests for a payments backend", "the tests cover every payout path"),
    ];
    const out = await checkPrivateExtraction(ai, result(items), { identity: id, cacheOwner: "src_1" });
    expect(out.items.map((i) => i.claim)).toEqual(["Wrote integration tests for a payments backend"]);
    expect(calls).toHaveLength(1);
    expect(calls[0].purpose).toBe("private:check");
    expect(calls[0].cacheOwner).toBe("src_1");
    expect(calls[0].prompt).not.toContain(REPO);
    expect(calls[0].prompt).not.toContain("Quillfeather");
    expect(calls[0].prompt).toContain("the tests cover every payout path"); // the quote is checked here, and only here
  });

  it("drops what the model says isn't backed by its quote or names something", async () => {
    const { ai } = stubAi(() => [
      { i: 1, supported: true, namesSomething: false },
      { i: 2, supported: false, namesSomething: false },
      { i: 3, supported: true, namesSomething: true },
    ]);
    const out = await checkPrivateExtraction(ai, result([item("Wrote tests", "a"), item("Cut latency by 40%", "b"), item("Built the billing tool for a bank client", "c"), item("Left out of the answer", "d")]), { identity: id });
    expect(out.items.map((i) => i.claim)).toEqual(["Wrote tests"]);
    expect(out.dropped.map((d) => d.reason)).toEqual(["unsupported", "names_something", "unchecked"]);
    // Dropped claims aren't kept as text, so nothing logs them.
    expect(out.dropped.every((d) => d.claim === "")).toBe(true);
  });

  it("makes work labels general, clears the organisation and uses the claim as the anonymous claim", async () => {
    const { ai } = stubAi(() => [{ i: 1, supported: true, namesSomething: false }]);
    const out = await checkPrivateExtraction(ai, result([item("Wrote tests", "a", `${REPO} payouts`)]), { identity: id });
    expect(out.works[0]).toMatchObject({ label: PRIVATE_WORK_LABEL, summary: "", org: null, role: "Backend engineer" });
    expect(out.items[0]).toMatchObject({ workLabel: PRIVATE_WORK_LABEL, anonClaim: "Wrote tests" });
  });

  it("asks nothing when plain code dropped every item", async () => {
    const { ai, calls } = stubAi(() => []);
    const out = await checkPrivateExtraction(ai, result([item(`Built ${REPO}`, "a")]), { identity: id });
    expect(out.items).toEqual([]);
    expect(calls).toHaveLength(0);
  });
});

describe("extractArtifact in private mode", () => {
  const text = "# Private repository Zarnwick\n\n## README.md\nThe tests cover every payout path and run on each push to the main branch.";
  function extractAi() {
    const calls: JsonRequest<unknown>[] = [];
    const ai: Ai = {
      embed: async () => [],
      async json<T>(o: JsonRequest<T>): Promise<T> {
        calls.push(o as JsonRequest<unknown>);
        if (o.purpose === "private:check") return { items: [{ i: 1, supported: true, namesSomething: false }] } as T;
        return {
          works: [{ key: "w1", label: "A payments backend", type: "project", summary: "A payments backend.", org: null, role: null, timeframe: null, teamSize: null }],
          evidence: [{ workKey: "w1", claim: "Wrote tests that cover every payout path", anonClaim: "x", quote: "The tests cover every payout path and run on each push to the main branch.", locator: "README.md", kind: "built", status: "done", actor: "student", skills: ["Testing"], signals: [], domains: [] }],
        } as T;
      },
    };
    return { ai, calls };
  }
  it("adds the private rules and tags the cache, and leaves a public read's request as it was", async () => {
    const priv = extractAi();
    const out = await extractArtifact(priv.ai, { title: "Zarnwick", kind: "repo", trust: "verified", url: null, text, meta: {}, cacheOwner: "src_1", privateRepo: { identity: id } });
    expect(priv.calls[0].system).toBe(EXTRACT_SYSTEM + PRIVATE_EXTRACT_RULES);
    expect(priv.calls[0].cacheOwner).toBe("src_1");
    expect(priv.calls[0].acceptCachedFrom).toBeUndefined();
    expect(priv.calls.map((c) => c.purpose)).toEqual(["extract", "private:check"]);
    expect(out.items).toHaveLength(1);

    const pub = extractAi();
    await extractArtifact(pub.ai, { title: "Zarnwick", kind: "repo", trust: "verified", url: null, text, meta: {} });
    expect(pub.calls[0].system).toBe(EXTRACT_SYSTEM);
    expect(pub.calls[0]).not.toHaveProperty("cacheOwner");
    expect(pub.calls.map((c) => c.purpose)).toEqual(["extract"]);
  });
});
