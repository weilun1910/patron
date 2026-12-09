import { describe, expect, it } from "vitest";
import {
  EXTRACT_SYSTEM,
  EXTRACT_SYSTEM_V1,
  ExtractOutput,
  ExtractOutputSent,
  REASK_MAX_ITEMS,
  REASK_MIN_CHARS,
  extractArtifact,
  groundExtraction,
  reaskLine,
  reaskNote,
  type ArtifactForExtract,
} from "../../src/profile/extract";
import type { Ai, JsonRequest } from "../../src/ai/gemini";

type Out = ExtractOutput;
type Answer = (o: JsonRequest<unknown>, n: number) => Out;

/** A fake model: records every request and answers from the script (which may throw). */
function fakeAi(answer: Answer) {
  const asked: JsonRequest<unknown>[] = [];
  const ai: Ai = {
    json: async <T,>(o: JsonRequest<T>) => {
      asked.push(o as JsonRequest<unknown>);
      return answer(o as JsonRequest<unknown>, asked.length - 1) as T;
    },
    embed: async () => [],
  };
  return { ai, asked };
}

const Q1 = "I designed the four-layer board in KiCad and routed the antenna feed by hand.";
const Q2 = "I retuned the pi matching network and the range went from 4 m to 19 m.";
const Q3 = "I wrote the firmware power manager, which cut idle draw to 9 uA.";
const FILLER = Array.from({ length: 40 }, (_, i) => `Build log entry ${i + 1}: reflowed the board and checked the rails again.`).join("\n");
const LONG = `# beacon\n\nA small BLE beacon board for the lab.\n\n## Hardware\n\n${Q1}\n\n## Results\n\n| metric | before | after |\n| range | 4 m | 19 m |\n\n${Q2}\n\n## Build log\n\n${FILLER}\n\n## Closing\n\n${Q3}\n`;
const SHORT = `# renamer\n\nI built a small command line tool that renames photos by the date they were taken.\n`;

const work = { key: "beacon", label: "beacon", type: "project" as const, summary: "A BLE beacon board.", org: null, role: null, timeframe: null, teamSize: null };
const ev = (quote: string, claim: string, actor: "student" | "team" | "unclear" = "student") => ({
  workKey: "beacon", claim, anonClaim: claim, quote, locator: "README", kind: "built" as const, status: "done" as const, actor, skills: [], signals: [], domains: [],
});
const E1 = (actor: "student" | "team" = "student") => ev(Q1, "Designed a four-layer board and routed the antenna feed.", actor);
const E2 = ev(Q2, "Retuned the matching network and raised range from 4 m to 19 m.");
const E3 = ev(Q3, "Wrote a firmware power manager that cut idle draw to 9 uA.");
const out = (...evidence: Out["evidence"]): Out => ({ works: [work], evidence });
const EMPTY: Out = { works: [], evidence: [] };

const art = (text: string, title = "beacon"): ArtifactForExtract => ({ title, kind: "repo", trust: "verified", url: null, text, meta: {} });

/** The request every chunk sent before the guard existed, for an artifact that never names the student. */
function expectTodaysRequest(o: JsonRequest<unknown>, prompt: string, tier: "fast" | "smart") {
  expect(Object.keys(o).sort()).toEqual(["acceptCachedFrom", "cacheSchema", "prompt", "purpose", "schema", "system", "temperature", "tier"]);
  expect(o.purpose).toBe("extract");
  expect(o.tier).toBe(tier);
  expect(o.system).toBe(EXTRACT_SYSTEM);
  expect(o.acceptCachedFrom).toEqual([EXTRACT_SYSTEM_V1]);
  expect(o.prompt).toBe(prompt);
  expect(o.schema).toBe(ExtractOutputSent);
  expect(o.cacheSchema).toBe(ExtractOutput);
  expect(o.temperature).toBe(0.2);
}

describe("the under-read guard", () => {
  it("reads like the other limits", () => {
    expect(REASK_MIN_CHARS).toBe(3000);
    expect(REASK_MAX_ITEMS).toBe(2);
    expect(LONG.length).toBeGreaterThanOrEqual(REASK_MIN_CHARS);
  });

  it("asks a thin first read once more, and merges both answers through grounding and dedupe", async () => {
    const { ai, asked } = fakeAi((_, n) => (n === 0 ? out(E1("team")) : out(E1("student"), E2, E3)));
    const r = await extractArtifact(ai, art(LONG));
    expect(asked).toHaveLength(2);
    // The second ask is the first prompt plus one line, and nothing else about the request changes.
    const added = asked[1].prompt.slice(asked[0].prompt.length);
    expect(asked[1].prompt.startsWith(asked[0].prompt)).toBe(true);
    expect(added.startsWith("\n")).toBe(true);
    expect(added.slice(1)).not.toContain("\n");
    expect(added).toContain(`kept only 1 item: "${Q1}". Do not repeat it.`);
    expect(added).toContain("including results, tables and closing lines");
    expect(added).toContain("If there is nothing more, an empty list is fine; do not invent items.");
    expect(added).toContain("(beacon)");
    for (const k of ["purpose", "tier", "system", "schema", "cacheSchema", "temperature"] as const) expect(asked[1][k]).toBe(asked[0][k]);
    expect(asked[1].acceptCachedFrom).toBeUndefined();
    // The repeated quote is kept once, as the student's own.
    expect(r.items.map((i) => i.quote)).toEqual([Q1, Q2, Q3]);
    expect(r.items[0].actor).toBe("student");
    expect(r.dropped).toEqual([{ reason: "duplicate", claim: E1("team").claim }]);
    expect(r.proposed).toBe(4);
    expect(r.grounded).toBe(4);
    expect(r.works.map((w) => w.key)).toEqual(["beacon"]);
    expect(r.reasks).toEqual([{ chunk: 0, kept: 1 }]);
  });

  it("counts what survives grounding, not what the model proposed", async () => {
    const made = ev("A sentence this README never says about the board.", "Claimed a result the text does not contain.");
    const { ai, asked } = fakeAi((_, n) => (n === 0 ? out(E1(), E2, made) : out(E3)));
    const r = await extractArtifact(ai, art(LONG));
    expect(asked).toHaveLength(2);
    expect(asked[1].prompt).toContain(`kept only 2 items: "${Q1}"; "${Q2}". Do not repeat them.`);
    expect(r.items.map((i) => i.quote)).toEqual([Q1, Q2, Q3]);
    expect(r.reasks).toEqual([{ chunk: 0, kept: 2 }]);
  });

  it("never asks again about a short text, and sends today's request byte for byte", async () => {
    const { ai, asked } = fakeAi(() => EMPTY);
    const r = await extractArtifact(ai, art(SHORT, "renamer"));
    expect(asked).toHaveLength(1);
    expectTodaysRequest(
      asked[0],
      `ARTIFACT\ntitle: renamer\nkind: repo\ntrust: verified\nfacts: GitHub repository.\n---- TEXT START ----\n${SHORT}\n---- TEXT END ----\n\n\nReturn the works and evidence items for this artifact.`,
      "fast",
    );
    expect(r.reasks).toEqual([]);
  });

  it("starts at exactly the limit", async () => {
    const at = "x".repeat(REASK_MIN_CHARS);
    const below = fakeAi(() => EMPTY);
    await extractArtifact(below.ai, art(at.slice(1)));
    expect(below.asked).toHaveLength(1);
    const on = fakeAi(() => EMPTY);
    await extractArtifact(on.ai, art(at));
    expect(on.asked).toHaveLength(2);
    expect(on.asked[1].prompt).toContain("A first read of this text kept no items. Go section by section");
  });

  it("never asks again after a rich first read, and sends today's request byte for byte", async () => {
    const { ai, asked } = fakeAi(() => out(E1(), E2, E3));
    const r = await extractArtifact(ai, art(LONG));
    expect(asked).toHaveLength(1);
    const hint = `This text is about ${Math.round(LONG.length / 1000)}K characters. Go section by section and record every distinct accomplishment with its own exact quote; a page this long usually supports 8 or more items when it describes real work. Do not invent or repeat items to reach a number.`;
    expectTodaysRequest(
      asked[0],
      `ARTIFACT\ntitle: beacon\nkind: repo\ntrust: verified\nfacts: GitHub repository.\n---- TEXT START ----\n${LONG}\n---- TEXT END ----\n\n${hint}\nReturn the works and evidence items for this artifact.`,
      "smart",
    );
    expect(r.items).toHaveLength(3);
    expect(r.reasks).toEqual([]);
  });

  it("keeps the first answer when the re-ask fails", async () => {
    const { ai, asked } = fakeAi((_, n) => {
      if (n === 1) throw new Error("smart model is out of quota");
      return out(E1());
    });
    const r = await extractArtifact(ai, art(LONG));
    expect(asked).toHaveLength(2);
    expect(r.items.map((i) => i.quote)).toEqual([Q1]);
    expect(r.proposed).toBe(1);
    expect(r.reasks).toEqual([{ chunk: 0, kept: 1, error: "smart model is out of quota" }]);
    expect(reaskNote(r.reasks)).toBe(", re-asked: first read kept 1; the re-ask failed, the first read stands (smart model is out of quota)");
  });

  it("still fails the artifact when the first ask fails, as before", async () => {
    const { ai, asked } = fakeAi(() => {
      throw new Error("down");
    });
    await expect(extractArtifact(ai, art(LONG))).rejects.toThrow("down");
    expect(asked).toHaveLength(1);
  });

  it("never asks a chunk more than once, however thin the second answer is", async () => {
    const { ai, asked } = fakeAi(() => EMPTY);
    const r = await extractArtifact(ai, art(LONG));
    expect(asked).toHaveLength(2);
    expect(r.items).toEqual([]);
    expect(r.reasks).toEqual([{ chunk: 0, kept: 0 }]);
  });

  it("decides chunk by chunk: only the thin part of a long artifact is asked again, once", async () => {
    const part1 = `${Q1}\n${Q2}\n${Q3}\n${"Notes on the board bring-up and the test fixture.\n".repeat(600)}`;
    const part2 = `${"Appendix: the full parts list and the order history.\n".repeat(600)}`;
    const text = `${part1}\n\n${part2}`;
    const { ai, asked } = fakeAi((o) => (o.prompt.includes("part 1 of 2") ? out(E1(), E2, E3) : EMPTY));
    const r = await extractArtifact(ai, art(text));
    expect(asked.map((o) => (o.prompt.includes("part 1 of 2") ? 1 : 2))).toEqual([1, 2, 2]);
    expect(asked[2].prompt.startsWith(`${asked[1].prompt}\n`)).toBe(true);
    expect(r.items).toHaveLength(3);
    expect(r.reasks).toEqual([{ chunk: 1, kept: 0 }]);

    const thin = fakeAi(() => EMPTY);
    await extractArtifact(thin.ai, art(text));
    expect(thin.asked).toHaveLength(4);
  });
});

describe("reaskLine", () => {
  it("lists nothing to skip after an empty first read, and asks for what the text shows", () => {
    const line = reaskLine([], []);
    expect(line).toBe(
      "A first read of this text kept no items. Go section by section, including results, tables and closing lines, and record what the text shows the student doing, each with its own exact quote. If there is nothing more, an empty list is fine; do not invent items.",
    );
  });

  it("puts a long or wrapped quote on one line and cuts it", () => {
    const long = `${"word ".repeat(30)}\n${"more ".repeat(40)}`.trim();
    const a = art(`${long}\n${FILLER}`);
    const kept = groundExtraction(a, [out(ev(long, "Wrote a long passage about the board."))]).items;
    expect(kept).toHaveLength(1);
    const line = reaskLine(kept, ["beacon"]);
    expect(line).not.toContain("\n");
    expect(line).toMatch(/kept only 1 item: "word word .*\.\.\."\. Do not repeat it\./);
    expect(line.length).toBeLessThan(600);
  });
});

describe("reaskNote", () => {
  it("adds nothing to the build log line when no chunk was re-asked", () => {
    expect(reaskNote(undefined)).toBe("");
    expect(reaskNote([])).toBe("");
  });

  it("says when a source was re-asked and what its first read kept", () => {
    expect(reaskNote([{ chunk: 0, kept: 1 }])).toBe(", re-asked: first read kept 1");
    expect(reaskNote([{ chunk: 0, kept: 2 }, { chunk: 2, kept: 0, error: "busy" }])).toBe(
      ", re-asked 2 parts: first reads kept 2, 0; 1 of 2 re-asks failed, its first read stands (busy)",
    );
  });
});
