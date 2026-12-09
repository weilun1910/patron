import { describe, expect, it } from "vitest";
import { buildGraph, edgeStrength, type ArtifactIn, type ConsolidateOutput, type EvidenceIn } from "../../src/profile/consolidate";
import { writeFounderText, structuredEvidenceDescription, type PreviewItem, type SummaryInput } from "../../src/profile/summary";
import { assertFounderClean, lintTerms } from "../../src/core/anon";
import type { Ai, JsonRequest } from "../../src/ai/gemini";

/* ---------------- consolidation merge logic ---------------- */

const art = (id: string, kind: string, trust: ArtifactIn["trust"], meta: Record<string, unknown> = {}): ArtifactIn => ({ id, title: id, kind, trust, url: null, meta });
const ev = (id: string, artifactId: string, workLabel: string, over: Partial<EvidenceIn> = {}): EvidenceIn => ({
  id,
  artifactId,
  claim: `Claim ${id} about building things.`,
  quote: `Quote ${id} from the text.`,
  kind: "built",
  trust: "verified",
  status: "done",
  actor: "student",
  skills: [],
  signals: [],
  domains: [],
  workLabel,
  workType: "project",
  ...over,
});

const artifacts = new Map<string, ArtifactIn>([
  ["repo", art("repo", "repo", "verified", { commitShare: 1, totalCommits: 120 })],
  ["resume", art("resume", "pdf", "self_reported", { resume: true })],
  ["doc", art("doc", "document", "document")],
  ["page", art("page", "page", "verified")],
]);

const evidence: EvidenceIn[] = [
  ev("e1", "repo", "Alpha", { skills: ["Swift"] }),
  ev("e2", "repo", "Alpha", { kind: "measured_result", skills: ["Swift"], claim: "Cut sync time by 40% in Swift.", quote: "Sync time fell 40% after the rewrite." }),
  ev("e3", "resume", "Alpha", { trust: "self_reported", skills: ["Swift"], claim: "Cut sync time by 40%.", quote: "Cut sync time by 40%" }),
  ev("e4", "doc", "Beta", { actor: "team", trust: "document", skills: ["Python"] }),
  ev("e5", "doc", "Beta", { trust: "document", skills: ["Python"] }),
  ev("e6", "page", "Gamma", { actor: "team", skills: ["Kotlin"] }),
  ev("e7", "repo", "Alpha", { claim: "Worked on stuff.", quote: "Various improvements." }),
  ev("e8", "page", "Delta", { skills: ["Go"] }),
  ev("e9", "page", "Epsilon", { skills: ["Go"] }),
];

const consolidation: ConsolidateOutput = {
  works: [
    { label: "Alpha", type: "project", summary: "A sync app.", org: null, role: null, timeframe: null, evidenceIds: ["e1", "e2", "e3", "e7"] },
    { label: "Beta", type: "writing", summary: "A team report.", org: null, role: null, timeframe: null, evidenceIds: ["e4", "e5"] },
    { label: "Gamma", type: "project", summary: "A team app.", org: null, role: null, timeframe: null, evidenceIds: ["e6"] },
    { label: "Delta", type: "project", summary: "A Go tool.", org: null, role: null, timeframe: null, evidenceIds: ["e8"] },
    // e9 is left unassigned: it must follow its extractor work label and become its own work.
  ],
  claimGroups: [{ evidenceIds: ["e2", "e3"] }],
  skills: [
    { name: "Swift", evidenceIds: ["e1", "e2", "e3"] },
    { name: "Python", evidenceIds: ["e4", "e5"] },
    { name: "Kotlin", evidenceIds: ["e6"] },
    { name: "Go", evidenceIds: ["e8", "e9"] },
  ],
  interests: [],
  drop: [{ id: "e7", reason: "generic" }],
};

describe("buildGraph", () => {
  const plan = buildGraph({ evidence, artifacts, consolidation, hints: [], caps: { works: 3 } });
  const node = (key: string) => plan.nodes.find((n) => n.key === key);
  const workKey = (label: string) => plan.nodes.find((n) => n.label.toLowerCase() === label)?.key;

  it("attaches every grounded evidence item to a work node (no orphans)", () => {
    for (const e of evidence) expect(plan.evidenceWork.get(e.id), e.id).toBeTruthy();
    expect(plan.dropped.size).toBe(0);
    expect(workKey("epsilon")).toBeTruthy();
  });

  it("keeps works past the cap as hidden nodes", () => {
    const works = plan.nodes.filter((n) => ["project", "experience", "writing", "course"].includes(n.type));
    expect(works.length).toBe(5);
    expect(works.filter((n) => n.visible !== false).length).toBe(3);
    expect(works.filter((n) => n.visible === false).every((n) => n.meta.overflow === true)).toBe(true);
  });

  it("dedupes a repeated accomplishment by claimKey and counts it once", () => {
    expect(plan.claimKeys.get("e2")).toBe(plan.claimKeys.get("e3"));
    const swift = plan.edges.find((e) => e.fromKey === workKey("alpha") && e.toKey === "skill:swift")!;
    expect(swift).toBeTruthy();
    // e1 + e2 verified (e3 shares e2's claimKey): 1 - exp(-0.9 * 2) = 0.83
    expect(swift.strength).toBe(0.83);
    const byId = new Map(evidence.map((e) => [e.id, e]));
    expect(edgeStrength(["e1", "e2", "e3"], byId, plan.claimKeys, new Set())).toBe(0.83);
  });

  it("sets aside what the consolidator dropped: attached to its work, never in an edge", () => {
    expect(plan.setAside.get("e7")).toBe("generic");
    expect(plan.evidenceWork.get("e7")).toBe(workKey("alpha"));
    expect(plan.edges.some((e) => e.evidenceIds.includes("e7"))).toBe(false);
  });

  it("credits team work only where the student's own part is shown", () => {
    const py = plan.edges.find((e) => e.toKey === "skill:python")!;
    expect(py.evidenceIds.sort()).toEqual(["e4", "e5"]); // e5 shows the student's part, so team item e4 counts
    expect(plan.edges.some((e) => e.toKey === "skill:kotlin")).toBe(false); // Gamma is team-only
    const kotlin = node("skill:kotlin");
    expect(kotlin?.meta.unbacked).toBe(true);
  });
});

/* ---------------- founder text: model stubbed ---------------- */

function stubAi(replies: Record<string, unknown[]>): Ai & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async json<T>(o: JsonRequest<T>): Promise<T> {
      calls.push(o.purpose);
      const q = replies[o.purpose];
      if (!q || !q.length) throw new Error(`no stub reply for ${o.purpose}`);
      return o.schema.parse(q.length > 1 ? q.shift() : q[0]);
    },
    async embed(texts: string[]) {
      return texts.map(() => []);
    },
  };
}

const terms = lintTerms({ name: "Jordan Example", email: "jordan@yale.edu", githubHandles: [], sourceHosts: [], workLabels: ["dbrand E-Commerce Redesign", "TRAP Interactive Film"], orgs: ["dbrand"] });
const input: SummaryInput = {
  classYear: 2028,
  major: "Computer Science",
  skills: ["Figma", "User research"],
  signals: ["Led others"],
  works: [
    { label: "dbrand E-Commerce Redesign", type: "experience", summary: "Store redesign.", org: "dbrand", trust: "verified", skills: ["Figma", "User research"], evidence: [{ claim: "Led the redesign of dbrand's store.", trust: "verified", kind: "led" }] },
    { label: "TRAP Interactive Film", type: "project", summary: "A horror film.", org: null, trust: "verified", skills: [], evidence: [{ claim: "Directed a 30-person team on TRAP.", trust: "verified", kind: "led" }] },
  ],
};
const previews: PreviewItem[] = [
  { ref: "e1", evidenceId: "ev_1", claim: "Led the redesign of dbrand's store experience.", kind: "led", trust: "verified", skills: ["Figma"], artifact: { kind: "page", trust: "verified", meta: {} } },
  { ref: "e2", evidenceId: "ev_2", claim: "Directed a 30-person team on TRAP.", kind: "led", trust: "verified", skills: [], artifact: { kind: "repo", trust: "verified", meta: { languages: { Swift: 90 }, totalCommits: 235, commitShare: 1 } } },
];

describe("writeFounderText", () => {
  it("sends leaking sentences back with the offending words and keeps the fixed English", async () => {
    const ai = stubAi({
      summary: [
        {
          headlineTail: "Led a store redesign at dbrand and directed a film.",
          bullets: ["Led the redesign of dbrand's store experience.", "Directed a 30-person team to produce a 2-hour TRAP interactive horror film series.", "Ran 235 user tests."],
          evidence: [
            { ref: "e1", description: "Led the redesign of dbrand's store experience." },
            { ref: "e2", description: "Directed a 30-person team on an interactive horror film series." },
          ],
        },
      ],
      "summary:fix": [
        {
          fixes: [
            { ref: "headline", text: "Led an online store redesign and directed an interactive film." },
            { ref: "bullet:1", text: "Led the redesign of a consumer electronics brand's online store experience." },
            { ref: "bullet:2", text: "Directed a 30-person team to produce a 2-hour interactive horror film series." },
            { ref: "e1", text: "Led the redesign of a consumer electronics brand's online store experience." },
          ],
        },
      ],
    });
    const out = await writeFounderText(ai, input, previews, terms, { identifying: ["dbrand", "TRAP"] });
    expect(ai.calls).toEqual(["summary", "summary:fix"]);
    expect(out.headline.startsWith("Junior, engineering. ")).toBe(true);
    expect(out.bullets.join(" ")).toContain("store experience");
    expect(out.bullets.join(" ")).toContain("interactive horror film series");
    expect(out.bullets).toContain("Ran 200+ user tests."); // broadened, no fix round needed
    expect(out.evidence[1].description).toBe("Directed a 30-person team on an interactive horror film series (Swift repo, 200+ commits, all by the candidate).");
    for (const s of [out.headline, ...out.bullets, ...out.evidence.map((e) => e.description)]) assertFounderClean(s, terms);
    expect(out.report.fallbacks).toEqual([]);
  });

  it("falls back to structured, grammatical sentences when fixes keep leaking", async () => {
    const leak = {
      headlineTail: "Worked at dbrand.",
      bullets: ["Worked at dbrand.", "Made TRAP.", "Led the the team."],
      evidence: [
        { ref: "e1", description: "dbrand store." },
        { ref: "e2", description: "TRAP." },
      ],
    };
    const ai = stubAi({
      summary: [leak],
      "summary:fix": [{ fixes: [{ ref: "headline", text: "Still at dbrand." }, { ref: "e1", text: "the their project" }] }],
    });
    const out = await writeFounderText(ai, input, previews, terms, { identifying: ["dbrand", "TRAP"] });
    expect(ai.calls).toEqual(["summary", "summary:fix", "summary:fix"]);
    expect(out.report.fallbacks.length).toBeGreaterThan(0);
    expect(out.bullets.length).toBe(2); // nothing passed: structured lines fill in, up to two
    for (const s of [out.headline, ...out.bullets, ...out.evidence.map((e) => e.description)]) {
      assertFounderClean(s, terms);
      expect(s).not.toMatch(/their project/i);
      expect(s).toMatch(/[.!?]$/);
    }
    expect(out.evidence[0].description).toBe("Leading a team or project involving Figma, described on a live site.");
  });

  it("drops a failing bullet instead of padding when two good ones are left", async () => {
    const reply = {
      headlineTail: "Led an online store redesign and directed an interactive film.",
      bullets: ["Led the redesign of a consumer electronics brand's online store.", "Directed a 30-person team on an interactive horror film series.", "Made TRAP."],
      evidence: [
        { ref: "e1", description: "Led the redesign of a consumer electronics brand's online store experience." },
        { ref: "e2", description: "Directed a 30-person team on an interactive horror film series." },
      ],
    };
    const ai = stubAi({ summary: [reply], "summary:fix": [{ fixes: [{ ref: "bullet:3", text: "Made TRAP again." }] }] });
    const out = await writeFounderText(ai, input, previews, terms, { identifying: ["dbrand", "TRAP"] });
    expect(out.bullets).toEqual(["Led the redesign of a consumer electronics brand's online store.", "Directed a 30-person team on an interactive horror film series."]);
    expect(out.bullets.join(" ")).not.toMatch(/backed by|self-described|Worked in a role|Built a project/);
    expect(out.report.fallbacks).toContain("bullet:3");
  });

  it("fills in one structured bullet when only one good bullet is left", async () => {
    const reply = {
      headlineTail: "Led an online store redesign and directed an interactive film.",
      bullets: ["Led the redesign of a consumer electronics brand's online store.", "Made TRAP."],
      evidence: [
        { ref: "e1", description: "Led the redesign of a consumer electronics brand's online store experience." },
        { ref: "e2", description: "Directed a 30-person team on an interactive horror film series." },
      ],
    };
    const ai = stubAi({ summary: [reply], "summary:fix": [{ fixes: [{ ref: "bullet:2", text: "Made TRAP again." }] }] });
    const out = await writeFounderText(ai, input, previews, terms, { identifying: ["dbrand", "TRAP"] });
    expect(out.bullets.length).toBe(2);
    expect(out.bullets[0]).toBe("Led the redesign of a consumer electronics brand's online store.");
    for (const b of out.bullets) assertFounderClean(b, terms);
  });

  it("counts the same sentence returned for two refs once, then fills in", async () => {
    const reply = {
      headlineTail: "Led an online store redesign and directed an interactive film.",
      bullets: ["Led the redesign of a consumer electronics brand's online store.", "Led the redesign of a consumer electronics brand's online store!", "Made TRAP."],
      evidence: [
        { ref: "e1", description: "Led the redesign of a consumer electronics brand's online store experience." },
        { ref: "e2", description: "Directed a 30-person team on an interactive horror film series." },
      ],
    };
    const ai = stubAi({ summary: [reply], "summary:fix": [{ fixes: [{ ref: "bullet:3", text: "Made TRAP again." }] }] });
    const out = await writeFounderText(ai, input, previews, terms, { identifying: ["dbrand", "TRAP"] });
    expect(out.bullets.length).toBe(2);
    expect(out.bullets[0]).toBe("Led the redesign of a consumer electronics brand's online store.");
    expect(out.bullets[1]).not.toMatch(/online store/); // the duplicate did not count as a second good bullet
  });

  it("lints structured fallback sentences and skips one whose skill list spells a work's name", async () => {
    const t2 = lintTerms({ name: "Jordan Example", email: "jordan@yale.edu", githubHandles: [], sourceHosts: [], workLabels: ["Python and Rust", "Garden Planner"], orgs: [] });
    const in2: SummaryInput = {
      classYear: 2028,
      major: "Computer Science",
      skills: ["Python", "Rust"],
      signals: [],
      works: [
        { label: "Python and Rust", type: "project", summary: "A language bridge.", org: null, trust: "document", skills: ["Python", "Rust"], evidence: [{ claim: "Built a bridge between two languages.", trust: "document", kind: "built" }] },
        { label: "Garden Planner", type: "project", summary: "A planting app.", org: null, trust: "document", skills: ["Swift"], evidence: [{ claim: "Built a planting calendar app.", trust: "document", kind: "built" }] },
      ],
    };
    const pv: PreviewItem[] = [{ ref: "e1", evidenceId: "ev_1", claim: "Built a bridge between two languages.", kind: "built", trust: "document", skills: ["Python", "Rust"], artifact: { kind: "pdf", trust: "document", meta: {} } }];
    const leak = { headlineTail: "Built Python and Rust.", bullets: ["Built Python and Rust.", "Made Garden Planner."], evidence: [{ ref: "e1", description: "Python and Rust." }] };
    const ai = stubAi({ summary: [leak], "summary:fix": [{ fixes: [] }] });
    const out = await writeFounderText(ai, in2, pv, t2, { identifying: ["Python and Rust", "Garden Planner"] });
    for (const line of [out.headline, ...out.bullets, ...out.evidence.map((e) => e.description)]) {
      expect(line).not.toMatch(/Python and Rust/i);
      assertFounderClean(line, t2);
    }
    expect(out.bullets).toEqual(["Built a project using Swift, backed by a document."]);
  });

  it("builds structured descriptions from fields only", () => {
    expect(structuredEvidenceDescription({ kind: "measured_result", skills: ["dbrand", "R"], artifact: { kind: "page", trust: "verified", meta: {} } }, terms)).toBe(
      "A measured result involving R, described on a live site.",
    );
  });
});

/* ---------------- split works and labels ---------------- */
import { fixWorkLabel, mergeSplitWorks, preferStudentNames, sentenceCaseLabel, sourceName } from "../../src/profile/consolidate";

describe("mergeSplitWorks", () => {
  it("joins a project page to the work its source label names, and role-prefixed duplicates", () => {
    const arts = new Map<string, ArtifactIn>([
      ["hack", { ...art("hack", "page", "verified"), sourceLabel: "Adaptive NPCs (Gemini 4 NYC Hackathon, 1st place)" }],
      ["cv", { ...art("cv", "pdf", "self_reported"), sourceLabel: "Resume.pdf" }],
      ["film", { ...art("film", "page", "verified"), sourceLabel: "Motion portfolio" }],
    ]);
    const evs = [ev("h1", "hack", "Adaptive AI enemies for all games"), ev("h2", "hack", "Adaptive AI enemies for all games"), ev("c1", "cv", "Adaptive NPCs"), ev("f1", "film", "TRAP"), ev("f2", "cv", "Lead on TRAP"), ev("l1", "cv", "Product Lead, Lenovo"), ev("l2", "cv", "Lenovo product project")];
    const byId = new Map(evs.map((e) => [e.id, e]));
    const works = new Map<string, { key: string; label: string; ids: string[]; summary: string }>();
    const evidenceWork = new Map<string, string>();
    for (const e of evs) {
      const key = `work:${e.workLabel}`;
      const w = works.get(key) ?? { key, label: e.workLabel, ids: [], summary: "" };
      w.ids.push(e.id);
      works.set(key, w);
      evidenceWork.set(e.id, key);
    }
    mergeSplitWorks(works, evidenceWork, byId, arts);
    const labels = [...works.values()].map((w) => w.label).sort();
    expect(labels).toHaveLength(3);
    expect(labels).toContain("Adaptive NPCs");
    expect(evidenceWork.get("h1")).toBe("work:Adaptive NPCs");
    expect(new Set(["f1", "f2"].map((id) => evidenceWork.get(id))).size).toBe(1);
    expect(new Set(["l1", "l2"].map((id) => evidenceWork.get(id))).size).toBe(1);
  });
});

describe("fixWorkLabel", () => {
  it("turns a role title used as a project into an experience", () => {
    expect(fixWorkLabel({ label: "Product Lead, Lenovo", type: "project", summary: "", org: "Lenovo", role: null })).toMatchObject({ label: "Product Lead, Lenovo", type: "experience", role: "Product Lead" });
    expect(fixWorkLabel({ label: "Participant in CapCut Designathon", type: "project", summary: "", org: null, role: null }).type).toBe("experience");
    expect(fixWorkLabel({ label: "Kestrel scheduler", type: "project", summary: "", org: null, role: null }).type).toBe("project");
  });
  it("keeps real one-word names", () => {
    expect(fixWorkLabel({ label: "Syllabot", type: "project", summary: "A tool that parses syllabus PDFs into calendar events.", org: null, role: null }).label).toBe("Syllabot");
    expect(fixWorkLabel({ label: "Wrench", type: "project", summary: "A voice agent for apartment maintenance calls.", org: null, role: null }).label).toBe("Wrench");
    expect(fixWorkLabel({ label: "Studio", type: "project", summary: "A studio app.", org: null, role: null }, ["Studio"]).label).toBe("Studio");
  });
  it("adds context to generic labels and never ends on a dangling word", () => {
    expect(fixWorkLabel({ label: "Consulting", type: "experience", summary: "", org: "A tech consultancy", role: null }).label).toBe("Consulting for a tech consultancy");
    expect(fixWorkLabel({ label: "Lecture", type: "project", summary: "", org: "Yale", role: null }).label).toBe("Lecture at Yale");
    expect(fixWorkLabel({ label: "Keynote", type: "project", summary: "Lead-authored a keynote on AI strategy for policymakers at a summit.", org: null, role: null }).label).toBe("Keynote on AI strategy for policymakers at a summit");
    expect(fixWorkLabel({ label: "Keynote", type: "project", summary: "Wrote a keynote for the", org: null, role: null }).label).toBe("Keynote");
    expect(fixWorkLabel({ label: "Curriculum", type: "project", summary: "Designed it.", org: null, role: null }).label).toBe("Curriculum");
    for (const l of ["Keynote on AI strategy for policymakers at a summit", "Consulting for a tech consultancy", "Lecture at Yale"]) expect(l).not.toMatch(/\b(a|an|the|of|for|to|in|on|at|with|and|into)$/i);
  });
});

describe("visible works always have something behind them", () => {
  it("every visible work has evidence and at least one edge carrying evidence ids; edgeless works start hidden", () => {
    const plan = buildGraph({ evidence, artifacts, consolidation, hints: [] });
    const works = plan.nodes.filter((n) => ["project", "experience", "writing", "course"].includes(n.type));
    for (const w of works.filter((n) => n.visible !== false)) {
      expect([...plan.evidenceWork.values()].filter((k) => k === w.key).length, w.key).toBeGreaterThan(0);
      expect(plan.edges.some((e) => e.fromKey === w.key && e.evidenceIds.length > 0), w.key).toBe(true);
    }
    const gamma = works.find((n) => n.label.toLowerCase() === "gamma")!; // team-only: no part of the student's shown
    expect(gamma.visible).toBe(false);
    expect(gamma.meta.noEdges).toBe(true);
  });
  it("keeps the student's own claim when the consolidator sets aside every item of a work", () => {
    const evs = [ev("t1", "page", "Hack", { actor: "team", skills: ["Go"], signals: ["ai_fluency"], claim: "We built an AI agent." }), ev("t2", "resume", "Hack", { trust: "self_reported", kind: "measured_result", skills: ["Go"], claim: "Won 1st prize for an AI agent.", quote: "1st prize" })];
    const c: ConsolidateOutput = { works: [{ label: "Hack", type: "project", summary: "", org: null, role: null, timeframe: null, evidenceIds: ["t1", "t2"] }], claimGroups: [], skills: [{ name: "Go", evidenceIds: ["t1", "t2"] }], interests: [], drop: [{ id: "t1", reason: "team" }, { id: "t2", reason: "generic" }] };
    const plan = buildGraph({ evidence: evs, artifacts, consolidation: c, hints: [] });
    expect(plan.setAside.has("t2")).toBe(false);
    expect(plan.setAside.has("t1")).toBe(true);
    expect(plan.nodes.find((n) => n.label === "Hack")?.visible).toBe(true);
  });
});

describe("work keys are stable", () => {
  it("keys a work by its anchor evidence, so a rename keeps the node id", () => {
    const a = buildGraph({ evidence, artifacts, consolidation, hints: [], caps: { works: 3 } });
    const renamed: ConsolidateOutput = { ...consolidation, works: consolidation.works.map((w) => (w.label.toLowerCase() === "alpha" ? { ...w, label: "Alpha renamed by a better model" } : w)) };
    const b = buildGraph({ evidence, artifacts, consolidation: renamed, hints: [], caps: { works: 3 } });
    const keyA = a.nodes.find((n) => n.label.toLowerCase() === "alpha")!.key;
    const keyB = b.nodes.find((n) => n.label === "Alpha renamed by a better model")!.key;
    expect(keyA).toBe("work:e1");
    expect(keyB).toBe(keyA);
    expect(a.nodes.map((n) => n.key)).toEqual(buildGraph({ evidence, artifacts, consolidation, hints: [], caps: { works: 3 } }).nodes.map((n) => n.key));
  });
});

describe("label rules", () => {
  it("names the event instead of a participation role, keeps the role", () => {
    const r = fixWorkLabel({ label: "Participant in CapCut Designathon", type: "experience", summary: "Placed in the top 5.", org: "CapCut", role: null });
    expect(r).toMatchObject({ label: "CapCut Designathon", role: "Participant", weak: true });
    expect(fixWorkLabel({ label: "Freelance Product Designer at Aliquot", type: "experience", summary: "", org: "Aliquot", role: null }).label).toBe("Freelance Product Designer at Aliquot");
  });
  it("cuts a long summary phrase at a clause or preposition, and builds from what was made", () => {
    expect(fixWorkLabel({ label: "Keynote", type: "project", summary: "Lead-authored a keynote on AI strategy for policymakers and tech leaders, building a live demo.", org: null, role: null }).label).toBe("Keynote on AI strategy for policymakers and tech leaders");
    const c = fixWorkLabel({ label: "Consulting", type: "experience", summary: "Built an automation MVP in Python to cut report assembly time.", org: "A tech consultancy", role: null });
    expect(c).toMatchObject({ label: "Automation MVP for a tech consultancy", weak: true });
  });
  it("reads the student's own name from a source label, never from slugs or document labels", () => {
    expect(sourceName("Adaptive NPCs (Gemini 4 NYC Hackathon, 1st place)")).toBe("Adaptive NPCs");
    for (const l of ["Portfolio: Tabs AI case study", "Resume.pdf", "ohaddad/syllabot (GitHub)", "Coachmark live demo", "Lenovo product project", "Forward deployed engineering at Tabs", "streaky (GitHub)", "Devpost: Wrench (Elm City AI Buildathon)"])
      expect(sourceName(l), l).toBeNull();
  });
  it("renames a work to the student's name when most of its items come from that source", () => {
    const arts = new Map<string, ArtifactIn>([
      ["p", { id: "p", title: "Adaptive AI enemies for all games", kind: "page", trust: "verified", url: null, meta: {}, sourceLabel: "Adaptive NPCs (Gemini 4 NYC Hackathon, 1st place)" }],
      ["r", { id: "r", title: "Resume", kind: "pdf", trust: "self_reported", url: null, meta: {}, sourceLabel: "Resume.pdf" }],
    ]);
    const evs = [ev("a1", "p", "x"), ev("a2", "p", "x"), ev("a3", "r", "x")];
    const byId = new Map(evs.map((e) => [e.id, e]));
    const w = { label: "Adaptive AI enemies game modification", ids: ["a1", "a2", "a3"] };
    preferStudentNames([w], byId, arts);
    expect(w.label).toBe("Adaptive NPCs");
    const w2 = { label: "Resume work", ids: ["a3"] };
    preferStudentNames([w2], byId, arts);
    expect(w2.label).toBe("Resume work");
  });
});

describe("which works lead", () => {
  it("a role with several accomplishments outranks a one-line participation entry with a result", () => {
    const evs = [
      ev("r1", "page", "Studio Director at World Studios", { claim: "Directed a horror film series.", kind: "led", skills: ["Directing"], signals: ["led_others"] }),
      ev("r2", "page", "Studio Director at World Studios", { claim: "Ran a team of twelve on set.", kind: "led", skills: ["Leadership"], signals: ["led_others"] }),
      ev("r3", "page", "Studio Director at World Studios", { claim: "Edited three short films.", skills: ["Editing"] }),
      ev("p1", "page", "Participant in X Designathon", { claim: "Placed in the top 5 at a designathon.", kind: "measured_result", skills: ["Design"] }),
      ...["a", "b", "c", "d", "e", "f", "g", "h"].map((k) => ev(`w${k}`, "repo", `Work ${k}`, { claim: `Built work ${k}.`, skills: ["Go"] })),
    ];
    const c: ConsolidateOutput = {
      works: [
        { label: "Studio Director at World Studios", type: "experience", summary: "", org: "World Studios", role: null, timeframe: null, evidenceIds: ["r1", "r2", "r3"] },
        { label: "Participant in X Designathon", type: "experience", summary: "", org: null, role: null, timeframe: null, evidenceIds: ["p1"] },
      ],
      claimGroups: [],
      skills: [{ name: "Directing", evidenceIds: ["r1"] }, { name: "Leadership", evidenceIds: ["r2"] }, { name: "Editing", evidenceIds: ["r3"] }, { name: "Design", evidenceIds: ["p1"] }, { name: "Go", evidenceIds: ["wa", "wb", "wc", "wd", "we", "wf", "wg", "wh"] }],
      interests: [],
      drop: [],
    };
    const plan = buildGraph({ evidence: evs, artifacts, consolidation: c, hints: [], caps: { works: 9 } });
    const studio = plan.nodes.find((n) => n.label === "Studio Director at World Studios")!;
    const capcut = plan.nodes.find((n) => n.label === "X Designathon")!;
    expect(studio.visible).toBe(true);
    expect(capcut.visible).toBe(false);
    expect(Number(studio.meta.weight)).toBeGreaterThan(Number(capcut.meta.weight));
  });
  it("merges two jobs whose names nest, whichever has more items", () => {
    const works = new Map<string, { key: string; label: string; ids: string[]; type: string; summary: string }>([
      ["a", { key: "a", label: "Co-founder at World Studios", ids: ["x1", "x2", "x3"], type: "experience", summary: "" }],
      ["b", { key: "b", label: "Executive Studio Director at World Studios Yale", ids: ["y1", "y2"], type: "experience", summary: "" }],
    ]);
    const evidenceWork = new Map<string, string>([["x1", "a"], ["x2", "a"], ["x3", "a"], ["y1", "b"], ["y2", "b"]]);
    mergeSplitWorks(works, evidenceWork, new Map(), new Map());
    expect([...works.keys()]).toEqual(["b"]);
    expect(works.get("b")!.ids.length).toBe(5);
  });
});

describe("generic labels never merge by name", () => {
  it("keeps 'Consulting' apart from 'Engagement Director at Yale Undergraduate Consulting Group'", () => {
    const works = new Map<string, { key: string; label: string; ids: string[]; type: string; summary: string; org?: string }>([
      ["a", { key: "a", label: "Consulting", ids: ["x1", "x2"], type: "experience", summary: "", org: "A tech consultancy" }],
      ["b", { key: "b", label: "Engagement Director at Yale Undergraduate Consulting Group", ids: ["y1"], type: "experience", summary: "" }],
    ]);
    mergeSplitWorks(works, new Map(), new Map(), new Map());
    expect(works.size).toBe(2);
  });
});

describe("a generic label joins the work that names its organisation", () => {
  it("merges 'Studio' at World Studios into the World Studios role", () => {
    const works = new Map<string, { key: string; label: string; ids: string[]; type: string; summary: string; org?: string }>([
      ["s", { key: "s", label: "Studio", ids: ["s1"], type: "experience", summary: "", org: "World Studios" }],
      ["d", { key: "d", label: "Executive Studio Director at World Studios Yale", ids: ["d1", "d2"], type: "experience", summary: "", org: "World Studios Yale" }],
    ]);
    mergeSplitWorks(works, new Map(), new Map(), new Map());
    expect([...works.keys()]).toEqual(["d"]);
  });
});

describe("work labels in sentence case", () => {
  it("lowers title case the model wrote, keeping names, acronyms and the organisation", () => {
    expect(sentenceCaseLabel("Customer Service AI Agent for Maxis", "Maxis", "Rebuilt a customer service agent.", [])).toBe("Customer service AI agent for Maxis");
    expect(sentenceCaseLabel("E-Commerce Purchase Flow Redesign for dbrand", "dbrand", "Redesigned the purchase flow.", [])).toBe("E-commerce purchase flow redesign for dbrand");
    expect(sentenceCaseLabel("ThinkPad Input Features for Lenovo", "Lenovo", "", [])).toBe("ThinkPad input features for Lenovo");
    expect(sentenceCaseLabel("Invoice-Checking Service for Tabs AI", "Tabs AI", "", [])).toBe("Invoice-checking service for Tabs AI");
    expect(sentenceCaseLabel("Data Pipeline Integration With Salesforce for Acme", "Acme", "Built an integration with Salesforce for the sales team.", [])).toBe("Data pipeline integration with Salesforce for Acme");
  });
  it("leaves job titles, creative titles, short names and the student's own names alone", () => {
    expect(sentenceCaseLabel("Executive Studio Director at World Studios Yale", "World Studios Yale", "", [])).toBe("Executive Studio Director at World Studios Yale");
    expect(sentenceCaseLabel("Taste of Home: Chinese Restaurants in the US", null, "", [])).toBe("Taste of Home: Chinese Restaurants in the US");
    expect(sentenceCaseLabel("Rain Browser", null, "", [])).toBe("Rain Browser");
    expect(sentenceCaseLabel("Marvel Student Portal Concept Video", null, "", ["Marvel Student Portal Concept Video (YouTube)"])).toBe("Marvel Student Portal Concept Video");
    expect(sentenceCaseLabel("Crucible evaluation framework for LLMs", null, "", [])).toBe("Crucible evaluation framework for LLMs");
    expect(sentenceCaseLabel("A-Level Prom 2023 Teaser", null, "", [])).toBe("A-Level Prom 2023 Teaser");
    expect(sentenceCaseLabel("Software QA Intern, Harborline Mutual", "Harborline Mutual", "", [])).toBe("Software QA Intern, Harborline Mutual");
    expect(sentenceCaseLabel("Coachmark AI Tool Recommender", null, "", [])).toBe("Coachmark AI Tool Recommender");
  });
});
