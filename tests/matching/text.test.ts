import { describe, expect, it } from "vitest";
import { anonymityIssues, buildIdentityTerms, distinctiveTokens, lintFounderText, numberIssues, readabilityIssues, styleIssues } from "../../src/match/lint";
import { cleanNotes, fallbackNote } from "../../src/match/pipeline";
import { checkIds, ungroundedNumbers } from "../../src/match/ground";
import { academicYearEnd, broadCommits, broadCount, broadField, broadShare, classLabel, describeEvidence, evidenceRef, headlinePrefix } from "../../src/match/preview";
import { detectRoleType, requirementIssues, stripBoilerplate } from "../../src/roles/clean";
import { patternVeto } from "../../src/roles/guard";
import { capMusts, normalizeRequirements, scaleQualifier } from "../../src/roles/parse";

// A made-up student. Tests are committed, so they never carry a real student's name, email, handles or projects.
const maya = buildIdentityTerms({
  name: "Maya Ines Ferreira",
  email: "maya.ferreira@example.edu",
  handles: ["mferreira-dev"],
  hosts: ["www.mayaferreira.example", "focus-coach-demo.vercel.app", "github.com"],
  workLabels: ["Quillnote", "Drift browser", "Forward deployed engineering at Brightfold", "Orvane PixelPad input project", "kloudcase", "Budget tracker"],
  artifactTitles: ["quillnote", "drift-browser", "ml-workshop-demo"],
  extra: [],
});

describe("anonymity lint", () => {
  it("catches names, handles, hosts, labels, URLs and emails", () => {
    const bad = [
      "Maya built a coaching app.",
      "FERREIRA shipped it.",
      "Built Quillnote, a macOS coach.",
      "Interned at Brightfold on billing.",
      "Worked with Orvane engineers on drivers.",
      "Led design work for kloudcase.",
      "See github.com/mferreira-dev for code.",
      "Built the drift-browser repo.",
      "Email maya.ferreira@example.edu",
      "Portfolio at mayaferreira.example",
      "Built a PixelPad feature",
      "Follow @mferreira on X",
      "Their site focus-coach-demo is live",
    ];
    for (const t of bad) expect(anonymityIssues(t, maya).length, t).toBeGreaterThan(0);
  });
  it("lets ordinary descriptions through", () => {
    const ok = [
      "Built a macOS browser with tab management and split view, nearly all commits their own.",
      "Built a budget tracker web app that hundreds of people use.",
      "Designed and shipped an SDK for a seed-stage billing startup, replacing four inconsistent versions.",
      "Led a 15-person student team through about 100 user interviews for a large PC maker.",
      "Wrote drift-sensor code? no: built an app that manages browser tabs and folds.",
    ];
    for (const t of ok) expect(anonymityIssues(t, maya), t).toEqual([]);
  });
  it("distinctive tokens: only names count, not ordinary words in a label", () => {
    expect(distinctiveTokens("Orvane PixelPad input project")).toEqual({ exact: ["Orvane"], loose: ["PixelPad"] });
    expect(distinctiveTokens("kloudcase")).toEqual({ exact: [], loose: ["kloudcase"] });
    expect(distinctiveTokens("Budget tracker")).toEqual({ exact: [], loose: [] });
    expect(distinctiveTokens("ledger-lite")).toEqual({ exact: [], loose: ["ledger-lite"] });
    expect(distinctiveTokens("HAZE Interactive Film")).toEqual({ exact: ["HAZE"], loose: [] });
    expect(distinctiveTokens("Store experience redesign")).toEqual({ exact: [], loose: [] });
    expect(distinctiveTokens("Interactive Film Redesign")).toEqual({ exact: [], loose: [] });
    expect(distinctiveTokens("kloudcase E-Commerce Redesign")).toEqual({ exact: [], loose: [] });
    expect(distinctiveTokens("Drift browser")).toEqual({ exact: ["Drift"], loose: [] });
    expect(distinctiveTokens("Forward deployed engineering at Brightfold")).toEqual({ exact: ["Brightfold"], loose: [] });
    expect(distinctiveTokens("Retrieved but Not Used - Where RAG Fails on Laboratory Protocol QA")).toEqual({ exact: [], loose: [] });
    expect(distinctiveTokens("Brightfold AI", "org")).toEqual({ exact: ["Brightfold"], loose: [] });
    expect(distinctiveTokens("kloudcase", "org")).toEqual({ exact: [], loose: ["kloudcase"] });
  });
  it("ordinary words from a work label are not identifying; the full label, coined names and orgs are", () => {
    const t = buildIdentityTerms({
      name: "Quinn Zephyrine",
      email: "qz@example.edu",
      handles: [],
      hosts: [],
      workLabels: ["HAZE Interactive Film", "Store experience redesign", "kloudcase E-Commerce Redesign"],
      artifactTitles: ["About - Quinn Zephyrine", "Adaptive AI tutors for all subjects"],
      extra: [],
      orgs: ["kloudcase"],
      banned: ["Snorkelwick"],
    });
    for (const ok of [
      "Directed an interactive film shot over two days.",
      "Redesigned the store experience for an e-commerce brand.",
      "Adaptive pricing for a retail redesign, cutting through the usual haze of discounting.",
    ])
      expect(anonymityIssues(ok, t), ok).toEqual([]);
    for (const bad of ["Directed HAZE, a branching film.", "Led the Store experience redesign.", "Shipped a redesign for kloudcase.", "Built Snorkelwick, an agent manager."])
      expect(anonymityIssues(bad, t).length, bad).toBeGreaterThan(0);
  });
});

describe("broad numbers and style", () => {
  it("flags exact rare figures, allows broad ones", () => {
    expect(numberIssues("212 commits").length).toBe(1);
    expect(numberIssues("2,090 injected faults").length).toBe(1);
    expect(numberIssues("235 commits").length).toBe(1);
    expect(numberIssues("45 users").length).toBe(1);
    expect(numberIssues("raised accuracy to 93.8%").length).toBe(1);
    expect(numberIssues("200+ commits, about 450K invoices, 400 users, 15 people, 20 interviews, 25% faster, 37% fewer errors, in 2026, 10M devices, hundreds of users, 45+ users")).toEqual([]);
  });
  it("flags hype and first person", () => {
    expect(styleIssues("An exceptional, passionate engineer").map((i) => i.term)).toEqual(["exceptional", "passionate"]);
    expect(styleIssues("I built my app").length).toBe(1);
    expect(styleIssues("Built a working app").length).toBe(0);
  });
  it("flags filler second sentences and lines that start with a subject", () => {
    expect(styleIssues("Built a voice agent for maintenance calls. This demonstrates technical proficiency in building complex systems.").map((i) => i.kind)).toEqual(["filler"]);
    expect(styleIssues("Built a dashboard, showcasing end-to-end skills.")[0]?.kind).toBe("filler");
    expect(styleIssues("They developed autonomous agents for code review.")[0]).toEqual({ kind: "filler", term: "They" });
    expect(styleIssues("Built a GitHub app that reviewed pull requests and suggested missing tests; it won 1st place.")).toEqual([]);
  });
  it("evidence markers fail the lint and are stripped from saved text", async () => {
    const { lintFounderText, stripEvidenceMarkers, buildIdentityTerms } = await import("../../src/match/lint");
    const terms = buildIdentityTerms({ name: "Maya Ines Ferreira", email: "maya.ferreira@example.edu", handles: [], hosts: [], workLabels: [], artifactTitles: [], extra: [] });
    const bad = "Built agents for code review and maintenance scheduling (E1, E4, E7).";
    expect(lintFounderText(bad, terms).map((i) => i.kind)).toContain("marker");
    for (const t of [bad, "Managed frontend charts and backend logic (E5, E6). Shipped it.", "[E3] Built a parser.", "E2: Built a parser.", "Built a parser (see E2) for invoices.", "Built a parser, per E1 and E3."]) {
      const out = stripEvidenceMarkers(t);
      expect(out).not.toMatch(/\bE\d+\b/);
      expect(out).not.toMatch(/\(\s*\)|\s[.,]|^\s|\s$/);
    }
    expect(stripEvidenceMarkers(bad)).toBe("Built agents for code review and maintenance scheduling.");
    expect(stripEvidenceMarkers("Built an E2E test suite.")).toBe("Built an E2E test suite.");
  });
  it("long dashes in saved text become plain punctuation", async () => {
    const { stripEvidenceMarkers, proseDashes } = await import("../../src/match/lint");
    expect(proseDashes("Led university teams\u2014including a 15-person project\u2014handing over tested software.")).toBe(
      "Led university teams, including a 15-person project, handing over tested software.",
    );
    expect(proseDashes("Ran the lab from 2019\u20132021 \u2013 a two-year stint.")).toBe("Ran the lab from 2019-2021, a two-year stint.");
    expect(proseDashes("Wrote a cross\u2011platform client.")).toBe("Wrote a cross-platform client.");
    expect(proseDashes("Built a parser - and shipped it.")).toBe("Built a parser - and shipped it.");
    expect(stripEvidenceMarkers("Built agents \u2014 for code review (E1).")).toBe("Built agents, for code review.");
    expect(stripEvidenceMarkers("Shipped it\u2014fast.")).not.toMatch(/[\u2010-\u2015\u2212]/);
  });
  it("readability: doubled determiners, leftover placeholders, repeated words", () => {
    for (const bad of [
      "Led the their project of a major store experience.",
      "Produced a 2-hour the project project.",
      "Built a a parser for invoices.",
      "Built the [project] backend.",
      "Wrote their project in Swift.",
      "Shipped the the app to users.",
    ])
      expect(readabilityIssues(bad).length, bad).toBeGreaterThan(0);
    for (const ok of ["Built the backend that their team still runs.", "Wrote a parser and a test suite for it.", "Ran 20 interviews and a pilot with a client."])
      expect(readabilityIssues(ok), ok).toEqual([]);
    expect(lintFounderText("Led the their project of a major store.", maya).map((i) => i.kind)).toContain("readability");
  });
  it("structured fallback notes are complete sentences and replace leaky notes", () => {
    const q = { id: "r1", text: "Has written low-level firmware for physical boards", kind: "must" as const, weight: 3, evidenceHint: "" };
    expect(fallbackNote(q, 2)).toBe("Their work shows they have written low-level firmware for physical boards.");
    expect(fallbackNote(q, 3)).toBe("Their work shows they have written low-level firmware for physical boards, with a concrete result.");
    expect(fallbackNote(q, 1)).toBe("Their work mentions this, but Patron could not confirm they have written low-level firmware for physical boards.");
    expect(fallbackNote(q, 0)).toBe("No work Patron read shows they have written low-level firmware for physical boards.");
    const out = cleanNotes([q], [{ requirementId: "r1", level: 2, evidenceIds: ["e"], note: "Wrote the Quillnote firmware." }], maya);
    expect(out[0].note).toBe(fallbackNote(q, 2));
    const kept = cleanNotes([q], [{ requirementId: "r1", level: 2, evidenceIds: ["e"], note: "Wrote interrupt-driven firmware for a sensor board." }], maya);
    expect(kept[0].note).toBe("Wrote interrupt-driven firmware for a sensor board.");
    for (const l of [0, 1, 2, 3]) expect(lintFounderText(fallbackNote(q, l), maya)).toEqual([]);
  });
  it("full lint combines all three", () => {
    expect(lintFounderText("Maya wrote 212 rockstar commits", maya).map((i) => i.kind).sort()).toEqual(["hype", "identity", "number"]);
  });
});

describe("grounding", () => {
  it("drops unknown ids", () => {
    expect(checkIds(["E1", "E9", "E1"], new Set(["E1", "E2"]))).toEqual({ valid: ["E1"], invalid: ["E9"] });
  });
  it("every figure must be backed by the cited evidence, with broad rounding allowed", () => {
    const src = ["Ran it on 452,471 invoices", "212 of 240 commits by the candidate", "four models were compared", "cut task time by 25%"];
    expect(ungroundedNumbers("Ran it on about 450K invoices", src)).toEqual([]);
    expect(ungroundedNumbers("200+ commits", src)).toEqual([]);
    expect(ungroundedNumbers("compared 4 models", src)).toEqual([]);
    expect(ungroundedNumbers("cut task time by about 25%", src)).toEqual([]);
    expect(ungroundedNumbers("used by 10,000 people", src)).toEqual(["10,000"]);
    expect(ungroundedNumbers("compared 6 models", src)).toEqual(["6"]);
    expect(ungroundedNumbers("since 2024", src)).toEqual([]);
  });
});

describe("evidence previews", () => {
  it("broad quantities", () => {
    expect(broadCommits(212)).toBe("200+");
    expect(broadCommits(6)).toBe("a handful of");
    expect(broadShare(0.88)).toBe("most of the repo's total");
    expect(broadShare(0.95)).toBe("nearly all of the repo's total");
    expect(broadShare(0.5)).toBe("about half of the repo's total");
    expect(broadShare(0.1)).toBe("a small share of the repo's total");
    expect(broadShare(1)).toBe("all of the repo's commits");
    expect(broadCount(400, "people")).toBe("hundreds of people");
  });
  it("describes work without identifying it", () => {
    const repo = { kind: "repo" as const, title: "quillnote", url: "https://github.com/mferreira-dev/quillnote", trust: "verified" as const, meta: { languages: { Swift: 90, Python: 10 }, studentCommits: 212, totalCommits: 240, commitShare: 0.88 }, words: 3000 };
    expect(describeEvidence("built", "verified", repo, null)).toBe("A Swift repo, where the candidate wrote 200+ commits, most of the repo's total");
    const essay = { kind: "writing" as const, title: "On stablecoins", url: "https://x.substack.com/p/a", trust: "verified" as const, meta: {}, words: 4200 };
    expect(describeEvidence("wrote", "verified", essay, "stablecoin rules")).toBe("A long essay on stablecoin rules, published on their own newsletter");
    expect(describeEvidence("other", "self_reported", { ...essay, kind: "note" }, "billing work at an internship")).toMatch(/^Described by the candidate/);
    for (const d of [describeEvidence("built", "verified", repo, null)]) expect(anonymityIssues(d, maya)).toEqual([]);
  });
  it("role-scoped refs cannot be linked across roles", () => {
    expect(evidenceRef("role_a", "ev_1")).not.toBe(evidenceRef("role_b", "ev_1"));
    expect(evidenceRef("role_a", "ev_1")).toBe(evidenceRef("role_a", "ev_1"));
    expect(evidenceRef("role_a", "ev_1")).not.toContain("ev_1");
  });
  it("headline prefix uses class year and a broad field, never a double major", () => {
    const dec2026 = new Date("2026-12-09T00:00:00Z");
    expect(academicYearEnd(dec2026)).toBe(2027);
    expect(classLabel(2028, dec2026)).toBe("Junior");
    expect(classLabel(2027, dec2026)).toBe("Senior");
    expect(broadField("Computer Science and Economics")).toBe("engineering");
    expect(broadField("Physics")).toBe("sciences");
    expect(broadField("English")).toBe("humanities");
    expect(headlinePrefix(2028, "Computer Science and Economics", dec2026)).toBe("Junior, engineering");
  });
});

describe("role parsing helpers", () => {
  it("strips benefits and EEO boilerplate, keeps requirements", () => {
    const raw = `About the role
You will build our billing engine.

Requirements:
- 3+ years of React
- Shipped production code

Benefits:
- Health, dental and vision
- Unlimited PTO

Equal Opportunity
We are an equal opportunity employer and do not discriminate on the basis of race, color, religion, sex, national origin, veteran status.`;
    const out = stripBoilerplate(raw);
    expect(out).toContain("billing engine");
    expect(out).toContain("3+ years of React");
    expect(out).not.toMatch(/dental|PTO|equal opportunity|veteran/i);
  });
  it("detects internships", () => {
    expect(detectRoleType("Software Engineering Intern (Summer 2027)", "")).toEqual({ type: "internship", confident: true });
    expect(detectRoleType("Founding Engineer", "This is a full-time role")).toEqual({ type: "full_time", confident: false });
    expect(detectRoleType("Product Engineer", "This is a paid summer internship in NYC").type).toBe("internship");
  });
  it("requirement lint rejects keywords and years", () => {
    expect(requirementIssues("Has built and shipped a real web interface people used")).toEqual([]);
    expect(requirementIssues("Proficiency in React").length).toBeGreaterThan(0);
    expect(requirementIssues("Has 3+ years of experience with React").length).toBeGreaterThan(0);
    expect(requirementIssues("Has experience with Python").length).toBeGreaterThan(0);
  });
  it("at most three musts: the heaviest stay must, the rest become nice", () => {
    const r = (kind: "must" | "nice", weight: number, text: string) => ({ kind, weight, text: `Has ${text}`, evidenceHint: "" });
    const out = normalizeRequirements([r("must", 2, "built a web app"), r("must", 3, "shipped to users"), r("must", 1, "written docs"), r("must", 3, "run a pilot"), r("nice", 2, "used Figma daily")]);
    expect(out.filter((x) => x.kind === "must").map((x) => x.text)).toEqual(["Has built a web app", "Has shipped to users", "Has run a pilot"]);
    expect(out.find((x) => x.text === "Has written docs")?.kind).toBe("nice");
    expect(capMusts([r("must", 3, "a"), r("nice", 1, "b")])).toEqual([r("must", 3, "a"), r("nice", 1, "b")]);
  });
  it("flags scale and tenure qualifiers for the model to rewrite", () => {
    expect(scaleQualifier("Has built or significantly contributed to a component library or design system used across multiple products")).toBe("across multiple products");
    expect(scaleQualifier("Has run backend services at scale")).toBe("at scale");
    expect(scaleQualifier("Has sold software for enterprise customers")).toBe("for enterprise customers");
    expect(scaleQualifier("Has built a component library that other people used")).toBeNull();
    expect(scaleQualifier("Has scaled a side project to its first users")).toBeNull();
  });
  it("founder text guard pattern veto catches identity criteria but not job words", () => {
    expect(patternVeto("Looking for a young team player")).toBe("age");
    expect(patternVeto("native English speaker")).toBe("national origin or citizenship");
    expect(patternVeto("should be in a fraternity")).toBe("club or social affiliation");
    expect(patternVeto("never shipped anything to production")).toBeNull();
    expect(patternVeto("built a white-label Visa card integration")).toBeNull();
    expect(patternVeto("wanted more depth in black-box testing")).toBeNull();
  });
});

describe("small-model robustness", () => {
  it("model schemas convert to plain JSON Schema and accept plain-JSON drift", async () => {
    const { __schemas } = await import("../../src/match/pipeline");
    const { toGeminiSchema } = await import("../../src/ai/gemini");
    for (const sch of Object.values(__schemas)) expect(JSON.stringify(toGeminiSchema(sch))).not.toMatch(/"default"|"minimum"|"enum"/);
    expect(__schemas.JudgeOut.parse({ results: [{ requirementId: "r1", level: "2", evidence: "E1, E2" }] }).results[0]).toEqual({ requirementId: "r1", level: 2, evidence: ["E1", "E2"], note: "" });
    expect(__schemas.SupportOut.parse({ lines: [{ index: "0", supported: "false" }] }).lines[0]).toEqual({ index: 0, supported: false, problem: "" });
    expect(__schemas.ExplainOut.parse({ headline: "x", why: [{ text: "t", evidence: ["E1"] }], gaps: "One gap." })).toMatchObject({ gaps: ["One gap."], about: [] });
  });
  it("guard: a busy model surfaces to the founder; other failures fall back to the pattern check, marked unchecked", async () => {
    const { guardFounderText } = await import("../../src/roles/guard");
    const { ModelBusyError } = await import("../../src/ai/gemini");
    const busy = { embed: async () => [], json: async () => { throw new ModelBusyError(); } } as never;
    await expect(guardFounderText(busy, ["Wanted more backend depth"], "guard:feedback", { interactive: true })).rejects.toThrow(/busy/i);
    const broken = { embed: async () => [], json: async () => { throw new Error("500"); } } as never;
    const [g] = await guardFounderText(broken, ["Wanted more backend depth"], "guard:feedback");
    expect(g).toMatchObject({ usable: true, checked: false });
    let seen: unknown;
    const spy = { embed: async () => [], json: async (o: { interactive?: boolean; schema: { parse: (x: unknown) => unknown } }) => ((seen = o.interactive), o.schema.parse({ items: [{ index: "0", usable: "true", workCriterion: "Wanted more backend depth" }] })) } as never;
    const [h] = await guardFounderText(spy, ["Wanted more backend depth"], "guard:feedback", { interactive: true });
    expect(seen).toBe(true);
    expect(h).toMatchObject({ usable: true, checked: true });
  });
  it("structured gaps stay grammatical for requirements that do not start with Has", async () => {
    const { defaultGaps } = await import("../../src/match/pipeline");
    const reqs = [
      { id: "r1", text: "Has run outbound campaigns", kind: "must" as const, weight: 3, evidenceHint: "" },
      { id: "r2", text: "Comfortable with ambiguity", kind: "must" as const, weight: 2, evidenceHint: "" },
    ];
    expect(defaultGaps(reqs, [])).toEqual([
      "Patron could not verify that they have run outbound campaigns.",
      'Patron could not verify that they meet the requirement "comfortable with ambiguity".',
    ]);
  });
});

describe("requirementEcho", () => {
  const req = ["Has built and trained machine learning models on noisy time series data, debugging training stability and generalization choices"];
  const ev = ["Built a service that flags unusual invoices before they are sent, tested on about 300K invoices", "9 per-merchant statistical detectors plus an ML catch-all, picked by a bake-off on 1,500 injected faults"];
  it("names the requirement words a line uses that the cited evidence never says", async () => {
    const { requirementEcho } = await import("../../src/match/ground");
    const words = requirementEcho("Built and trained machine learning models to classify noisy time-series data, debugging training choices.", req, ev);
    expect(words).toEqual(expect.arrayContaining(["noisy", "time", "series", "debugging"]));
    expect(words).not.toContain("machine"); // "ML" in the evidence covers machine learning
  });
  it("passes a line in the work's own terms, and words the evidence itself uses", async () => {
    const { requirementEcho } = await import("../../src/match/ground");
    expect(requirementEcho("Built a service that flags unusual invoices with statistical detectors and an ML catch-all.", req, ev)).toEqual([]);
    expect(requirementEcho("Wrote the nightly ETL jobs that load the warehouse.", ["Has built data pipelines that ran on a schedule"], ["I wrote the nightly ETL jobs that load the warehouse"])).toEqual([]);
    expect(requirementEcho("Built data pipelines for a warehouse.", ["Has built data pipelines that ran on a schedule"], ["I wrote the nightly ETL jobs that load the warehouse"])).toEqual([]);
  });
});

describe("verbFirst", () => {
  it("drops a leading subject before a past-tense verb and leaves everything else alone", async () => {
    const { verbFirst } = await import("../../src/match/lint");
    expect(verbFirst("The candidate has shipped a data extraction tool used weekly.")).toBe("Shipped a data extraction tool used weekly.");
    expect(verbFirst("The candidate led a 15-person team.")).toBe("Led a 15-person team.");
    expect(verbFirst("They built a parser.")).toBe("Built a parser.");
    expect(verbFirst("The candidate's repo has 200+ commits.")).toBe("The candidate's repo has 200+ commits.");
    expect(verbFirst("They are strong in Swift.")).toBe("They are strong in Swift.");
    expect(verbFirst("No evidence shows customer work.")).toBe("No evidence shows customer work.");
  });
});

describe("a double major identifies a student, a single major does not", () => {
  it("bans the two halves joined with and, in either order, and leaves single words alone", async () => {
    const { majorPhrases, buildIdentityTerms, lintFounderText } = await import("../../src/match/lint");
    expect(majorPhrases("Physics and Philosophy")).toEqual(expect.arrayContaining(["Physics and Philosophy", "Philosophy and Physics"]));
    expect(majorPhrases("Economics and Statistics & Data Science")).toEqual(expect.arrayContaining(["Statistics & Data Science and Economics"]));
    expect(majorPhrases("Statistics & Data Science")).toEqual([]);
    expect(majorPhrases("Economics")).toEqual([]);
    const t = buildIdentityTerms({ name: "Quinn Zephyrine", email: "quinn@example.edu", handles: [], hosts: [], workLabels: [], artifactTitles: [], extra: [], major: "Physics and Philosophy" });
    expect(lintFounderText("Completed a thesis for a double major in Physics and Philosophy.", t, { style: false }).map((i) => i.kind)).toContain("identity");
    expect(lintFounderText("Senior, sciences. Wrote a philosophy essay and a physics lab report.", t, { style: false })).toEqual([]);
    const econ = buildIdentityTerms({ name: "Quinn Zephyrine", email: "quinn@example.edu", handles: [], hosts: [], workLabels: [], artifactTitles: [], extra: [], major: "Economics" });
    expect(lintFounderText("Senior, economics. Built a pricing model.", econ, { style: false })).toEqual([]);
  });
});

describe("an empty evidence hint is left out of the judge prompt", () => {
  it("prints the proof line only when the hint has text", async () => {
    const { judgePrompt } = await import("../../src/match/prompts");
    const req = (id: string, hint: string) => ({ id, text: "Has built data pipelines that ran on a schedule", kind: "must" as const, weight: 3, evidenceHint: hint });
    const p = judgePrompt({
      roleTitle: "Data Engineer",
      spec: { summary: "Builds bookkeeping software.", outcomes: [], requirements: [], greatLooksLike: [], notUsed: [] } as never,
      requirements: [req("r1", "a repo with scheduled jobs"), req("r2", ""), req("r3", "   ")],
      retrieved: {},
      evidence: [],
      feedback: [],
    });
    expect(p).toContain("Proof would look like: a repo with scheduled jobs");
    expect(p.match(/Proof would look like/g)?.length).toBe(1);
    expect(p).not.toMatch(/Proof would look like:\s*\n/);
  });
});
