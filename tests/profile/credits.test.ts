import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { creditLines, nameForms, studentHeader } from "../../src/profile/credits";
import { EXTRACT_SYSTEM, EXTRACT_SYSTEM_V1, extractArtifact, extractPrompt, groundExtraction, type ArtifactForExtract, type ExtractOutput } from "../../src/profile/extract";
import { parseSamplePack } from "../../src/ingest/samplePack";
import type { Ai, JsonRequest } from "../../src/ai/gemini";

const fixture = (rel: string) => parseSamplePack(fs.readFileSync(path.join(__dirname, "../../fixtures/students", rel), "utf8")).body;
const LENA_PAPER = fixture("lena-fischbach/artifacts/rag-lab-protocols-paper.md");
const SYLLABOT = fixture("omar-haddad/artifacts/syllabot.md");
const SLED = fixture("tobias-wren/artifacts/forearm-sled.md");

describe("nameForms", () => {
  it("gives the full name, first, last and the initials of first plus last", () => {
    const f = nameForms("Lena Fischbach");
    expect(f.full).toBe("Lena Fischbach");
    expect(f.first).toBe("Lena");
    expect(f.last).toBe("Fischbach");
    expect(f.initials).toEqual(expect.arrayContaining(["L.F.", "L. F.", "LF"]));
    expect(f.variants).toEqual(expect.arrayContaining(["L. Fischbach", "Lena F."]));
    expect(f.handles).toEqual(expect.arrayContaining(["lfischbach", "lenafischbach", "lena-fischbach"]));
  });

  it("gives first-plus-last and all-part initials for a longer name", () => {
    const f = nameForms("Felix  Wei Lun Lee ");
    expect(f.full).toBe("Felix Wei Lun Lee");
    expect(f.first).toBe("Felix");
    expect(f.last).toBe("Lee");
    expect(f.initials).toEqual(expect.arrayContaining(["F.L.", "FL", "F.W.L.L.", "F. W. L. L.", "FWLL"]));
    expect(f.variants).toContain("Felix Lee");
    expect(f.handles).not.toContain("flee"); // too short to be a safe handle guess
  });

  it("handles hyphens, apostrophes, accents, suffixes, nicknames and one-word or empty names without throwing", () => {
    expect(nameForms("Jean-Luc Picard").initials).toEqual(expect.arrayContaining(["J.P.", "J.L.P.", "J.-L.P."]));
    const ob = nameForms("Liam O'Brien");
    expect(ob.last).toBe("O'Brien");
    expect(ob.initials).toContain("L.O.");
    const z = nameForms("Zoë Ångström");
    expect(z.initials).toEqual(expect.arrayContaining(["Z.Å.", "Z.A."]));
    expect(z.handles).toContain("zangstrom");
    expect(nameForms("Martin Luther King Jr.").last).toBe("King");
    const bob = nameForms("Robert (Bob) Smith");
    expect(bob.full).toBe("Robert Smith");
    expect(bob.nicknames).toEqual(["Bob"]);
    const one = nameForms("Madonna");
    expect(one).toMatchObject({ full: "Madonna", first: "Madonna", last: "", initials: [] });
    for (const n of ["", "   ", "-", "'", "..."]) expect(nameForms(n).full).toBe("");
    expect(nameForms(undefined as unknown as string).full).toBe("");
  });
});

describe("creditLines on the sample artifacts", () => {
  it("finds the author-contributions note in Lena's paper, not the author list", () => {
    const lines = creditLines(LENA_PAPER, "Lena Fischbach");
    expect(lines).toEqual([
      "L.F. designed and built the evaluation harness (retrieval, generation, judging and error-attribution pipeline), ran all experiments, performed the error analysis, and wrote Sections 3 to 5. T.V. and I.A. wrote the questions, marked the gold spans and validated the judge labels.",
    ]);
    expect(lines[0].length).toBeLessThanOrEqual(300);
  });

  it("finds Omar's line in syllabot's credits by his handle, and none of his teammates' lines", () => {
    expect(creditLines(SYLLABOT, "Omar Haddad")).toEqual([
      "@ohaddad - extraction pipeline, Gemini prompt and schema, calendar sync, deployment, everything since the hackathon (61 commits)",
    ]);
  });

  it("finds nothing in forearm-sled, which never names Tobias (Priya's line is about Priya)", () => {
    expect(creditLines(SLED, "Tobias Wren")).toEqual([]);
  });
});

describe("creditLines rules", () => {
  const one = (text: string, name = "Lena Fischbach", handles: string[] = []) => creditLines(text, name, handles);

  it("counts the full name, standalone dotted initials, and a line led by the first name", () => {
    expect(one("The harness was designed by Lena Fischbach over the summer of 2026.")).toHaveLength(1);
    expect(one("Retrieval: hybrid BM25 and dense. Built by L. F. with help from the lab.")).toHaveLength(1);
    expect(one("Lena wrote the retrieval service and deployed it on Fly.")).toHaveLength(1);
    expect(one("- Lena: backend and deployment")).toEqual(["Lena: backend and deployment"]);
    expect(one("* **Lena** - eval harness, CI")).toHaveLength(1);
    expect(one("Lena (retrieval and evals) and Tomas (frontend) split the work.")).toHaveLength(1);
    expect(one("Lena and Tomas built the frontend together over two weekends.")).toHaveLength(1);
  });

  it("counts bare initials only with a credit verb after them, or leading a line in a credits section", () => {
    expect(one("LF built the scraper and ran the nightly evaluation job.")).toHaveLength(1);
    expect(one("## Team\n\nLF: retrieval, evals and the error analysis\nTV: questions and gold spans")).toEqual(["LF: retrieval, evals and the error analysis"]);
    expect(one("LF: line feed endings are enforced by the pre-commit hook on every file.")).toEqual([]);
    expect(one("We compared the LF and HF bands to measure noise in all runs.")).toEqual([]);
    expect(one("LF-band filters were tuned by the lab for several weeks.")).toEqual([]);
  });

  it("never takes a common word, acronym or unit for undotted initials", () => {
    expect(creditLines("AI wrote the first draft and I edited every page of it.", "Anna Ivanova")).toEqual([]);
    expect(creditLines("IT handled the laptop setup for the whole lab this year.", "Ian Tan")).toEqual([]);
    expect(creditLines("ML designed the feature pipeline for the fraud model in 2025.", "Mia Lopez")).toEqual([]);
    expect(creditLines("PR merged after review by the team lead on Friday afternoon.", "Paul Reyes")).toEqual([]);
    expect(creditLines("UI designed in Figma by the design team over two weeks.", "Uma Ito")).toEqual([]);
    expect(creditLines("## Credits\n\nUI: the whole settings screen and onboarding flow", "Uma Ito")).toEqual([]);
    // Dotted, the same letters are a name.
    expect(creditLines("A.I. wrote the evaluation scripts and ran every experiment.", "Anna Ivanova")).toHaveLength(1);
    expect(creditLines("Idle current is 38 uA and streaming is 2.6 mA on rev C.", "Mark Anders")).toEqual([]);
  });

  it("does not match initials inside a longer run, or a first name mid-sentence or before a year", () => {
    expect(one("A.L.F. designed the tokenizer and wrote the training loop.")).toEqual([]);
    expect(one("L.F.G. designed the tokenizer and wrote the training loop.")).toEqual([]);
    expect(one("Thanks to Lena for the coffee and the long chats about evals.")).toEqual([]);
    expect(one("Lena (2024) showed that retrieval beats long context on these tasks.")).toEqual([]);
    expect(one("Lenart built the frontend and the workload chart for the app.")).toEqual([]);
  });

  it("skips bylines, author lists, headers, footers, contact and affiliation lines", () => {
    for (const line of [
      "Lena Fischbach",
      "By Lena Fischbach",
      "By Lena Fischbach | 5 min read | posted on March 3, updated later",
      "Lena Fischbach, Tomas Varga, Ifeoma Adeyemi, Harriet Lindqvist",
      "Authors: Lena Fischbach, Tomas Varga and the rest of the lab group",
      "Lena Fischbach, Department of Computer Science, Yale University",
      "Lena Fischbach, undergraduate researcher, Department of Computer Science, Yale University",
      "Lena Fischbach | [email removed] | github.com/lfischbach | portfolio site and more",
      "(c) 2026 Lena Fischbach. Built with care in New Haven.",
      "Lena Fischbach, Grasp Lab internal report, 18 September 2026",
      "Lena Fischbach is a junior studying computer science and math at Yale.",
      "# Lena Fischbach's projects and the things she has shipped so far",
    ])
      expect(one(line), line).toEqual([]);
  });

  it("keeps a byline that goes on to say who did what", () => {
    expect(creditLines("Written by Daniel Oyelaran with a co-founder who ran 4 of the interviews. I ran the other 27.", "Daniel Oyelaran")).toHaveLength(1);
  });

  it("reads handles: given ones with or without @, guessed ones only with @", () => {
    expect(creditLines("- weilun1910: backend, sync engine and the release pipeline", "Felix Wei Lun Lee", ["weilun1910"])).toHaveLength(1);
    expect(creditLines("- [@weilun1910](https://github.com/weilun1910) - backend and the release pipeline", "Felix Wei Lun Lee", ["weilun1910"])).toHaveLength(1);
    expect(creditLines("clean: removes build artifacts and caches from every package", "Craig Lean")).toEqual([]);
    expect(creditLines("Thanks to @clean for the review of the parser and the docs.", "Craig Lean")).toHaveLength(1);
  });

  it("returns at most four lines, explicit credits first, in document order, each about 300 characters", () => {
    const text = [
      "On the lab blog, Lena Fischbach wrote the intro post last spring.",
      "At the group meeting in May, the results were presented by Lena Fischbach.",
      `Lena Fischbach also ${"tuned the chunker and ".repeat(30)}shipped it.`,
      "## Contributions",
      "",
      "- Lena: retrieval service and evals",
      "- L.F. ran every experiment in Section 4 and wrote the analysis",
      "- Lena: the deployment scripts and the on-call runbook",
    ].join("\n");
    const lines = creditLines(text, "Lena Fischbach");
    expect(lines).toHaveLength(4);
    expect(lines.slice(1)).toEqual(["Lena: retrieval service and evals", "L.F. ran every experiment in Section 4 and wrote the analysis", "Lena: the deployment scripts and the on-call runbook"]);
    expect(lines[0]).toContain("wrote the intro post");
    const long = creditLines(`Lena Fischbach also ${"tuned the chunker and ".repeat(30)}shipped it.`, "Lena Fischbach")[0];
    expect(long.length).toBeLessThanOrEqual(300);
    expect(long.endsWith("...")).toBe(true);
  });

  it("joins a hard-wrapped PDF sentence and skips code blocks", () => {
    const wrapped = "L.F. designed and built the evaluation harness (retrieval, generation and\njudging), ran all experiments and wrote Sections 3 to 5.\nT.V. and I.A. wrote the questions.";
    expect(one(wrapped)).toEqual(["L.F. designed and built the evaluation harness (retrieval, generation and judging), ran all experiments and wrote Sections 3 to 5."]);
    expect(one("```\nLena: built this config by hand for the lab cluster\n```")).toEqual([]);
  });

  it("returns nothing for an empty name or text", () => {
    expect(creditLines("Lena: backend and deployment", "")).toEqual([]);
    expect(creditLines("", "Lena Fischbach")).toEqual([]);
  });
});

describe("extractPrompt with the student's name", () => {
  const short: ArtifactForExtract = { title: "T", kind: "page", trust: "verified", url: "https://example.test/", text: "I built a route planner for the delivery team in Go.", meta: {} };

  it("is byte-for-byte the old prompt when nothing names the student", () => {
    const today = [
      "ARTIFACT",
      "title: T",
      "kind: page",
      "trust: verified",
      "url: https://example.test/",
      "facts: A live page Patron read.",
      "---- TEXT START ----",
      "I built a route planner for the delivery team in Go.",
      "---- TEXT END ----",
      "",
      "",
      "Return the works and evidence items for this artifact.",
    ].join("\n");
    expect(extractPrompt(short, short.text, { i: 0, n: 1 })).toBe(today);
    expect(extractPrompt({ ...short, studentName: "Lena Fischbach", studentHandles: ["lfischbach"] }, short.text, { i: 0, n: 1 })).toBe(today);
    const sled: ArtifactForExtract = { title: "forearm-sled", kind: "repo", trust: "verified", url: null, text: SLED, meta: { studentCommits: 341, totalCommits: 374, commitShare: 0.91, contributors: 3 } };
    expect(extractPrompt({ ...sled, studentName: "Tobias Wren" }, SLED, { i: 0, n: 1 })).toBe(extractPrompt(sled, SLED, { i: 0, n: 1 }));
  });

  it("adds the student and their credit lines after facts, on every chunk", () => {
    const paper: ArtifactForExtract = { title: "Paper", kind: "document", trust: "document", url: null, text: LENA_PAPER, meta: {}, studentName: "Lena Fischbach" };
    const p = extractPrompt(paper, LENA_PAPER, { i: 0, n: 1 });
    expect(p.split("\n").slice(0, 8)).toEqual([
      "ARTIFACT",
      "title: Paper",
      "kind: document",
      "trust: document",
      "facts: none",
      'student: Lena Fischbach (may appear as "Lena", "L.F.")',
      "lines in this artifact that name the student:",
      `"${creditLines(LENA_PAPER, "Lena Fischbach")[0]}"`,
    ]);
    // A long artifact: the credit note sits in the last chunk, and the first chunk still gets the header.
    const long = `${"Results paragraph with numbers and tables. ".repeat(1200)}\n\nAuthor contributions\n\nL.F. designed and built the evaluation harness and ran all experiments.`;
    const first = extractPrompt({ ...paper, text: long }, long.slice(0, 45_000), { i: 0, n: 2 });
    expect(first).toContain('student: Lena Fischbach (may appear as "Lena", "L.F.")\nlines in this artifact that name the student:\n"L.F. designed and built the evaluation harness and ran all experiments."\npart 1 of 2');
  });

  it("names Omar's handle in the header", () => {
    expect(studentHeader(SYLLABOT, "Omar Haddad")[0]).toBe('student: Omar Haddad (may appear as "Omar", "O.H.", "@ohaddad")');
  });
});

describe("EXTRACT_SYSTEM", () => {
  it("changes only the actor rule, by adding the named-student rule to it", () => {
    const now = EXTRACT_SYSTEM.split("\n");
    const before = EXTRACT_SYSTEM_V1.split("\n");
    expect(now.length).toBe(before.length);
    const changed = now.map((l, i) => (l === before[i] ? null : i)).filter((i) => i !== null);
    expect(changed).toHaveLength(1);
    const i = changed[0]!;
    expect(before[i].startsWith("- actor:")).toBe(true);
    expect(now[i].startsWith(before[i])).toBe(true);
    expect(now[i]).toMatch(/When the header has a student line/);
    expect(now[i]).toMatch(/actor team at most, never claimed as theirs/);
    expect(now[i]).toMatch(/name and initials never appear in claim or anonClaim/);
  });
});

describe("extractArtifact cache keys", () => {
  it("lets an artifact that never names the student reuse answers cached under the old prompt, and no other", async () => {
    const asked: JsonRequest<unknown>[] = [];
    const ai: Ai = {
      json: async <T,>(o: JsonRequest<T>) => {
        asked.push(o as JsonRequest<unknown>);
        return { works: [], evidence: [] } as T;
      },
      embed: async () => [],
    };
    // Both texts are long and the fake answers are empty, so each is also re-asked once; the first ask is the one
    // that can match an old cached answer.
    await extractArtifact(ai, { title: "forearm-sled", kind: "repo", trust: "verified", url: null, text: SLED, meta: {}, studentName: "Tobias Wren" });
    expect(asked[0].system).toBe(EXTRACT_SYSTEM);
    expect(asked[0].acceptCachedFrom).toEqual([EXTRACT_SYSTEM_V1]);
    const lena = asked.length;
    await extractArtifact(ai, { title: "Paper", kind: "document", trust: "document", url: null, text: LENA_PAPER, meta: {}, studentName: "Lena Fischbach" });
    expect(asked[lena].acceptCachedFrom).toBeUndefined();
    expect(asked[lena].prompt).toContain("student: Lena Fischbach");
  });
});

describe("groundExtraction keeps the student's reading of a repeated quote", () => {
  const text = "L.F. designed and built the evaluation harness and ran all experiments.";
  const work = { key: "w", label: "Paper", type: "writing" as const, summary: "", org: null, role: null, timeframe: null, teamSize: null };
  const ev = (actor: "student" | "team" | "unclear", claim: string) => ({
    workKey: "w", claim, anonClaim: claim, quote: text, locator: "Author contributions", kind: "built" as const, status: "done" as const, actor, skills: [], signals: [], domains: [],
  });
  const a: ArtifactForExtract = { title: "Paper", kind: "document", trust: "document", url: null, text, meta: {} };
  it("whichever chunk said it first", () => {
    const team: ExtractOutput = { works: [work], evidence: [ev("team", "Built the evaluation harness for the paper.")] };
    const own: ExtractOutput = { works: [work], evidence: [ev("student", "Designed and built the evaluation harness.")] };
    for (const outs of [[team, own], [own, team]]) {
      const r = groundExtraction(a, outs);
      expect(r.items).toHaveLength(1);
      expect(r.items[0].actor).toBe("student");
      expect(r.items[0].claim).toBe("Designed and built the evaluation harness.");
      expect(r.dropped).toEqual([{ reason: "duplicate", claim: "Built the evaluation harness for the paper." }]);
    }
  });
});
