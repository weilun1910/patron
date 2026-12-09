import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { scrubContacts } from "../../src/ingest/scrub";
import { parseSamplePack, packToArtifact } from "../../src/ingest/samplePack";
import { bannedPatterns, isBanned, privateTerms, privateTermsRule } from "../../src/ingest/types";
import { groundQuote, normalizeForMatch } from "../../src/profile/ground";
import { capExtract, ExtractOutput, ExtractOutputSent, groundExtraction } from "../../src/profile/extract";
import { toGeminiSchema } from "../../src/ai/gemini";
import { diffEvidence } from "../../src/profile/recheck";

const saved = process.env.PATRON_PRIVATE_TERMS;
afterEach(() => {
  process.env.PATRON_PRIVATE_TERMS = saved;
});

describe("private terms", () => {
  it("come only from PATRON_PRIVATE_TERMS, trimmed and case-insensitive", () => {
    process.env.PATRON_PRIVATE_TERMS = " zzprivate , Other Thing ,";
    expect(privateTerms()).toEqual(["zzprivate", "Other Thing"]);
    expect(isBanned("all about ZZPRIVATE here")).toBe(true);
    expect(isBanned("nothing to see")).toBe(false);
    expect(bannedPatterns()).toHaveLength(2);
    expect(privateTermsRule()).toContain("zzprivate");
    process.env.PATRON_PRIVATE_TERMS = "";
    expect(privateTerms()).toEqual([]);
    expect(privateTermsRule()).toBe("");
  });
});

describe("scrubContacts", () => {
  it("removes emails, phones, street addresses and lines with private terms", () => {
    process.env.PATRON_PRIVATE_TERMS = "zzprivate";
    const r = scrubContacts(
      ["Jane Doe | jane.doe@example.com | (203) 555-0142 | +44 20 7946 0958", "12 Elm Street, New Haven, CT 06511", "Working on zzprivate this week.", "Built a Swift app."].join("\n"),
    );
    expect(r.text).not.toMatch(/jane\.doe@example\.com|555-0142|7946|Elm Street|zzprivate/i);
    expect(r.text).toContain("Built a Swift app.");
    expect(r.removed.emails).toBe(1);
    expect(r.removed.phones).toBeGreaterThanOrEqual(2);
    expect(r.removed.bannedLines).toBe(1);
  });
});

describe("groundQuote", () => {
  const text = "## Results\n\nWe watched “about 40 people” try to buy a skin — from novices to enthusiasts.\n\n- I wrote the **contract** myself.";
  it("finds quotes across typographic quotes, dashes, emphasis and whitespace, returning the exact original span", () => {
    const g = groundQuote(text, 'We watched "about 40 people" try to buy a skin - from novices to enthusiasts.');
    expect(g.ok).toBe(true);
    expect(text.includes(g.quote!)).toBe(true);
    const g2 = groundQuote(text, "I wrote the contract myself.");
    expect(g2.ok).toBe(true);
    expect(text.includes(g2.quote!)).toBe(true);
  });
  it("rejects paraphrases", () => {
    expect(groundQuote(text, "We observed roughly forty shoppers buying skins.").ok).toBe(false);
  });
  it("matches a sentence split across markdown heading lines (slide pages)", () => {
    expect(normalizeForMatch("## We built this\n\n## into an API")).toBe("We built this into an API");
  });
});

describe("hackathon slide page regression (0 evidence before the fix)", () => {
  const page = fs.readFileSync(path.join(__dirname, "fixtures/hackathon-slides-page.txt"), "utf8");
  const artifact = { title: "Adaptive AI enemies for all games", kind: "page", trust: "verified" as const, url: "https://example.test/", text: page, meta: {} };
  const out: ExtractOutput = {
    works: [{ key: "adaptive", label: "Adaptive AI enemies for all games", type: "project", summary: "An API for adaptive game opponents.", org: null, role: null, timeframe: null, teamSize: 4 }],
    evidence: [
      { workKey: "adaptive", claim: "Built an API that integrates adaptive AI enemies into games using Gemini 4.", anonClaim: "Built an API for adaptive game opponents.", quote: "We built this into an API that any game dev can plug into their game, instantly.", locator: "Proof it Works", kind: "built", status: "done", actor: "team", skills: ["API design"], signals: ["ai_fluency"], domains: ["games"] },
      { workKey: "adaptive", claim: "Integrated the API into a first-person shooter game.", anonClaim: "Integrated the API into a shooter game.", quote: "We downloaded a CS:GO game and plugged our API in, one shot.", locator: "Plug and play", kind: "built", status: "done", actor: "team", skills: ["Game development"], signals: [], domains: ["games"] },
    ],
  };
  it("grounds both quotes that span '## ' heading lines", () => {
    const res = groundExtraction(artifact, [out]);
    expect(res.proposed).toBe(2);
    expect(res.grounded).toBe(2);
    expect(res.items).toHaveLength(2);
    for (const it of res.items) expect(page.includes(it.quote)).toBe(true);
  });
});

describe("parseSamplePack", () => {
  it("reads front matter with one-line JSON meta and the body", () => {
    const p = parseSamplePack('---\nkind: repo\ntitle: crucible\nurl: null\ntrust: verified\nmeta: { "studentCommits": 74, "totalCommits": 1241, "commitShare": 0.06 }\n---\n\n# crucible\n\nFast evals.');
    expect(p.front.kind).toBe("repo");
    expect(p.front.title).toBe("crucible");
    expect(p.front.url).toBeNull();
    expect((p.front.meta as Record<string, number>).commitShare).toBe(0.06);
    expect(p.body.startsWith("# crucible")).toBe(true);
    const a = packToArtifact(p, "fallback");
    expect(a.kind).toBe("repo");
    expect(a.trust).toBe("verified");
    expect(a.meta.samplePack).toBe(true);
  });
  it("treats a file without front matter as body only", () => {
    expect(parseSamplePack("just text").body).toBe("just text");
  });
});

describe("diffEvidence (recheck)", () => {
  it("separates added, kept and removed items", () => {
    const existing = [
      { claim: "Built the scheduler in Rust.", quote: "I wrote the scheduler in Rust over the summer." },
      { claim: "Wrote the docs.", quote: "Docs live in the wiki." },
    ];
    const incoming = [
      { claim: "Built the scheduler in Rust.", quote: "I wrote the scheduler in Rust over the summer." },
      { claim: "Shipped a mobile client to 300 users.", quote: "The mobile client now has 300 users." },
    ];
    const d = diffEvidence(existing, incoming);
    expect(d.kept.map((x) => x.claim)).toEqual(["Built the scheduler in Rust."]);
    expect(d.added.map((x) => x.claim)).toEqual(["Shipped a mobile client to 300 users."]);
    expect(d.removed.map((x) => x.claim)).toEqual(["Wrote the docs."]);
  });
});

describe("extract schema", () => {
  it("sends no array length limits, keeps them in the cache-key schema, and cuts extra items in code", () => {
    expect(JSON.stringify(toGeminiSchema(ExtractOutputSent))).not.toMatch(/maxItems|minItems/);
    expect((JSON.stringify(toGeminiSchema(ExtractOutput)).match(/maxItems/g) ?? []).length).toBe(5);
    const ev = { workKey: "w", claim: "Built it.", anonClaim: "Built it.", quote: "built it", locator: "", kind: "built" as const, status: "done" as const, actor: "student" as const, skills: ["a", "b", "c", "d", "e"], signals: ["self_started" as const, "led_others" as const, "ai_fluency" as const, "measured_impact" as const], domains: ["x", "y", "z"] };
    const work = { key: "w", label: "W", type: "project" as const, summary: "", org: null, role: null, timeframe: null, teamSize: null };
    const out = capExtract({ works: Array.from({ length: 20 }, (_, i) => ({ ...work, key: `w${i}` })), evidence: Array.from({ length: 30 }, () => ev) });
    expect(out.works.length).toBe(16); // works no kept item cites fill up to 16
    expect(out.evidence.length).toBe(24);
    expect(out.evidence[0].skills.length).toBe(4);
    expect(out.evidence[0].signals.length).toBe(3);
    expect(out.evidence[0].domains.length).toBe(2);
  });

  it("keeps the work a kept item cites, so its quote is never filed under another work", () => {
    const text = "Kept the shop's books for two years. Built a route planner for the delivery team.";
    const works = Array.from({ length: 9 }, (_, i) => ({ key: `w${i + 1}`, label: `Work ${i + 1}`, type: "project" as const, summary: "", org: null, role: null, timeframe: null, teamSize: null }));
    const base = { anonClaim: "", locator: "", kind: "built" as const, status: "done" as const, actor: "student" as const, skills: [], signals: [], domains: [] };
    const evidence = [
      { ...base, workKey: "w1", claim: "Kept the shop's books for two years.", anonClaim: "Kept a shop's books for two years.", quote: "Kept the shop's books for two years." },
      { ...base, workKey: "w9", claim: "Built a route planner for the delivery team.", anonClaim: "Built a route planner for a delivery team.", quote: "Built a route planner for the delivery team." },
    ];
    expect(capExtract({ works, evidence }).works.map((w) => w.key)).toContain("w9");
    const r = groundExtraction({ title: "Resume", kind: "pdf", trust: "document", url: null, text, meta: {} }, [{ works, evidence }]);
    expect(r.items.find((i) => i.claim.startsWith("Built a route planner"))?.workLabel).toBe("Work 9");
    // With more works than places, a cited ninth work still beats uncited ones.
    const many = [...works, ...Array.from({ length: 20 }, (_, i) => ({ ...works[0], key: `u${i}`, label: `Uncited ${i}` }))];
    const kept = capExtract({ works: [...many.slice(9), ...works], evidence }).works.map((w) => w.key);
    expect(kept).toContain("w9");
    expect(kept).toContain("w1");
    expect(kept.length).toBe(16);
  });
});
