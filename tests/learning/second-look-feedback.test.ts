/** The second look reads the same founder feedback as the judge, so it can't lift past the way a founder reads work. */
import { describe, expect, it } from "vitest";
import { runPipeline } from "../../src/match/pipeline";
import { secondLookPrompt } from "../../src/match/prompts";
import { designer, lookCtx, lookStub } from "./helpers";

describe("the second look reads the founder's feedback", () => {
  it("puts a requirement's lines under it and the role's general lines in one block", async () => {
    const { ai, looks, judgePrompts } = lookStub();
    const feedback = [
      { requirementId: "d2", reason: "A config file nobody merged doesn't count as changing the codebase" },
      { requirementId: null, reason: "Wants people who shipped their own work" },
      { requirementId: "d1", reason: "Screens must have shipped to paying users" },
      { requirementId: "r9", reason: "A line for a requirement the role no longer has" },
    ];
    await runPipeline(lookCtx([designer("stu_tok", "Tess Arden", "teal")], { feedback }), { ai, emit: async () => {} });
    expect(looks).toHaveLength(1);
    const p = looks[0].prompt;
    // d2 is the requirement read again: its line sits under it.
    expect(p).toMatch(/^d2 \(must-have\)[^\n]*\n(?:   [^\n]*\n)*   Founder feedback on earlier candidates for this requirement: A config file nobody merged/m);
    // d1 isn't read again, so its line stays out.
    expect(p).not.toContain("paying users");
    // Untagged lines and lines for a requirement the role no longer has go in the general block.
    expect(p).toContain("A requirement only counts as shown if it is shown the way this feedback reads it:\n- Wants people who shipped their own work\n- A line for a requirement the role no longer has");
    // The judge read the same lines.
    expect(judgePrompts[0]).toContain("A config file nobody merged");
  });

  it("adds nothing when there is no feedback", () => {
    const base = { requirements: [{ requirement: { id: "d2", kind: "must" as const, weight: 2, text: "Has shipped", evidenceHint: "" }, note: "n", cited: ["E1"] }], evidence: [] };
    expect(secondLookPrompt({ ...base, feedback: [] })).toBe(secondLookPrompt(base));
  });
});
