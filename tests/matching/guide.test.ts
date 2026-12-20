/** The first-conversation guide, with a stub model. No database, no real calls. */
import { describe, expect, it } from "vitest";
import type { Ai } from "../../src/ai/gemini";
import { guidePrompt, keepGood, questionProblem, writeGuide, type GuideInput } from "../../src/intros/guide";
import type { GuideKind } from "../../src/intros/guide-lines";

const input: GuideInput = {
  roleTitle: "Founding engineer",
  spec: { summary: "Build the first product with the founders.", outcomes: ["Ship the onboarding flow"], requirements: [{ id: "r1", text: "Has shipped a product real people used", kind: "must", weight: 3, evidenceHint: "" }] },
  why: ["Built and launched a booking app used by three clinics."],
  gaps: ["Whether they have worked with customers directly."],
};

const q = (kind: GuideKind, question: string) => ({ kind, question, listenFor: "A specific decision they made themselves." });
const good = [
  q("ownership", "Which part of the booking app did you decide on yourself, and what did the team decide?"),
  q("judgment", "If you had to cut half the features of the booking app, which would you keep and why?"),
  q("transfer", "What from launching the booking app would help you ship our onboarding flow, and what wouldn't?"),
];

function stub(answers: unknown[]): Ai & { prompts: string[] } {
  const prompts: string[] = [];
  return {
    prompts,
    json: async (o) => {
      prompts.push(o.prompt);
      return o.schema.parse(answers[Math.min(prompts.length - 1, answers.length - 1)]);
    },
    embed: async () => [],
  } as Ai & { prompts: string[] };
}

describe("the first-conversation guide", () => {
  it("checks each question in code", () => {
    expect(questionProblem(good[0])).toBeNull();
    expect(questionProblem(q("ownership", "Tell me about the booking app you built for the clinics."))).toMatch(/question mark/);
    expect(questionProblem(q("ownership", "Why?"))).toMatch(/6 to 40 words/);
    expect(questionProblem(q("ownership", "Which school did you go to before you built the booking app?"))).toMatch(/who someone is/);
    expect(questionProblem(q("ownership", "Do you have kids, and would that make the hours on this role hard?"))).toMatch(/who someone is/);
    expect(questionProblem(q("ownership", "What did you build — and what did the team build on the app?"))).toMatch(/plain hyphens/);
  });

  it("keeps one good question per kind, in a fixed order", () => {
    const { kept, problems } = keepGood([good[2], good[0], good[1]]);
    expect(kept.map((x) => x.kind)).toEqual(["ownership", "judgment", "transfer"]);
    expect(problems).toEqual([]);
  });

  it("asks once more naming the problem, keeps what was good, and drops what still fails", async () => {
    const ai = stub([{ questions: [good[0], q("judgment", "What school?"), good[2]] }, { questions: [q("judgment", "What is your GPA and why does it matter for this booking app?")] }]);
    const out = await writeGuide(ai, input);
    expect(out.map((x) => x.kind)).toEqual(["ownership", "transfer"]);
    expect(ai.prompts).toHaveLength(2);
    expect(ai.prompts[1]).toMatch(/judgment: A question has to be one sentence of 6 to 40 words/);
  });

  it("makes no call when there are no reasons to ask about", async () => {
    const ai = stub([{ questions: good }]);
    expect(await writeGuide(ai, { ...input, why: [] })).toEqual([]);
    expect(ai.prompts).toHaveLength(0);
  });

  it("reads only the role and the intro's own lines", () => {
    const p = guidePrompt(input);
    expect(p).toContain("Built and launched a booking app used by three clinics.");
    expect(p).toContain("Ship the onboarding flow");
    expect(p).toContain("Has shipped a product real people used (must have)");
    expect(p).not.toMatch(/@|https?:\/\//);
  });
});
