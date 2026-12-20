import { afterEach, describe, expect, it, vi } from "vitest";
import type { Ai, JsonRequest } from "../../src/ai/gemini";
import { companyCard } from "../../src/core/company-card";
import { NOT_FOR_OPTIONS, PRACTICES, PRACTICE_SHORT, brokenDeal, cleanPicks, cleanWorkStyle, topicOf } from "../../src/core/practices";
import { sharedGraph } from "../../src/core/shared-profile";
import { Practice, StudentPreferences, type ProfileGraph, type WorkStyle } from "../../src/core/types";
import { studentAccess } from "../../src/intros/access";
import { FILTER_REASONS, eligibility, inBlockedDomain } from "../../src/match/eligibility";
import { mutualFit } from "../../src/match/score";
import { checkWorkStyle } from "../../src/roles/work-style";

const prefs = (p: Partial<StudentPreferences> = {}): StudentPreferences => ({ openTo: ["internship", "full_time"], roleKinds: [], stages: [], domains: [], blockedCompanies: [], note: "", ...p });
const style = (practices: Array<[Practice, "now" | "intended", string?]>, notFor = ""): WorkStyle => ({ practices: practices.map(([id, status, example = ""]) => ({ id, status, example })), notFor });
const startup = { id: "su_1", name: "Ledgerline", domain: "ledgerline.com", website: null, stage: "seed" as const, industry: "Fintech", oneLiner: "AI bookkeeping for small shops" };
const student = (p: Partial<StudentPreferences>) => ({ published: true, preferences: prefs(p), activeIntros: 0, declinedStartupIds: [], founderPassedOnRole: false, introducedForRole: false, visibleEvidence: 5 });

describe("the shared list of practices", () => {
  it("puts every practice in exactly one topic, with a label in the plain style", () => {
    expect([...PRACTICES].sort()).toEqual([...Practice.options].sort());
    expect(new Set(PRACTICES).size).toBe(PRACTICES.length);
    for (const p of PRACTICES) {
      expect(topicOf(p).options).toContain(p);
      expect(PRACTICE_SHORT[p]).not.toMatch(/[·–—]/);
    }
  });

  it("keeps one practice per topic, three at most, and no example for something only intended", () => {
    const out = cleanWorkStyle(style([["remote", "now", " Everyone  was\nremote last week. "], ["in_person", "now"], ["own_projects", "intended", "Soon"], ["regular_hours", "now"], ["customer_contact", "now"]]));
    expect(out.practices).toEqual([
      { id: "remote", status: "now", example: "Everyone was remote last week." },
      { id: "own_projects", status: "intended", example: "" },
      { id: "regular_hours", status: "now", example: "" },
    ]);
    expect(cleanWorkStyle(null)).toEqual({ practices: [], notFor: "" });
  });

  it("never keeps the same practice as both a priority and a dealbreaker", () => {
    expect(cleanPicks(["remote", "own_projects"], ["remote"])).toEqual({ priorities: ["own_projects"], dealbreakers: ["remote"] });
  });

  it("still reads preferences saved before these fields existed", () => {
    expect(StudentPreferences.parse({})).not.toHaveProperty("dealbreakers");
    expect(() => StudentPreferences.parse({ priorities: ["culture_fit"] })).toThrow();
  });
});

describe("dealbreakers", () => {
  const role = { type: "internship" as const };
  it("leave a company out only for what it says is true now", () => {
    const s = student({ dealbreakers: ["in_person"] });
    expect(eligibility(s, role, { ...startup, workStyle: style([["in_person", "now"]]) }).ok).toBe(false);
    expect(eligibility(s, role, { ...startup, workStyle: style([["in_person", "intended"]]) }).ok).toBe(true);
    expect(eligibility(s, role, { ...startup, workStyle: style([["remote", "now"]]) }).ok).toBe(true);
    expect(eligibility(s, role, startup).ok).toBe(true);
    expect(brokenDeal(undefined, style([["in_person", "now"]]))).toBeNull();
  });

  it("count under the same reason as a blocked company, so a founder can't tell them apart", () => {
    const deal = eligibility(student({ dealbreakers: ["in_person"] }), role, { ...startup, workStyle: style([["in_person", "now"]]) });
    expect(deal).toEqual(eligibility(student({ blockedCompanies: ["Ledgerline"] }), role, startup));
    expect(eligibility(student({ blockedDomains: ["fintech"] }), role, startup)).toEqual(deal);
    expect(Object.keys(FILTER_REASONS).join()).not.toMatch(/deal|practice|priorit/);
  });

  it("match a ruled-out industry on its own words only", () => {
    expect(inBlockedDomain(["Fintech"], startup)).toBe(true);
    expect(inBlockedDomain(["payments", "shop", "", " "], startup)).toBe(false);
    expect(inBlockedDomain(undefined, startup)).toBe(false);
  });

  it("don't make a card vanish when a founder edits what it's like, which would reveal them", () => {
    const b = (p: Partial<StudentPreferences>) => ({ student: { published: true, preferences: prefs(p) }, evidence: [], nodes: [], sources: [], artifacts: [], edges: [] }) as never;
    const now = { ...startup, workStyle: style([["in_person", "now"]]) };
    expect(studentAccess(b({ dealbreakers: ["in_person"] }), now, role, new Set()).unavailable).toBeNull();
    expect(studentAccess(b({ blockedDomains: ["fintech"] }), now, role, new Set()).unavailable).not.toBeNull();
  });

  it("and priorities never reach mutual fit or a shared profile", () => {
    const picks = { priorities: ["remote" as const], dealbreakers: ["in_person" as const], blockedDomains: ["gambling"] };
    const fit = (p: StudentPreferences) => mutualFit({ prefs: p, roleTitle: "Data engineer", roleActivities: ["data"], kindSimilarity: null, noteSimilarity: null });
    expect(fit(prefs(picks))).toBeNull();
    expect(fit(prefs({ activities: ["data"], ...picks }))).toBe(fit(prefs({ activities: ["data"] })));
    const graph = { student: { id: "s", preferences: prefs(picks) }, sources: [], nodes: [], edges: [], evidence: [], artifacts: [] } as unknown as ProfileGraph;
    expect(JSON.stringify(sharedGraph(graph))).not.toMatch(/remote|in_person|gambling/);
  });
});

describe("the company card", () => {
  it("sets what the student picked beside what the company says", () => {
    const card = companyCard({
      preferences: prefs({ activities: ["customers", "data"], priorities: ["remote", "own_projects", "regular_mentoring"], dealbreakers: ["extended_hours"] }),
      workStyle: style([["in_person", "now"], ["own_projects", "now"], ["regular_mentoring", "intended"]], "Plans change fast."),
      roleActivities: ["customers", "building"],
      industries: ["fintech"],
    });
    expect(card.interest).toEqual([
      "The role involves work you want more of: talking to customers.",
      "An industry you picked: fintech.",
      "Projects: One person owns each project, which you want.",
    ]);
    expect(card.mismatches).toEqual([
      "Work environment: you want Virtual, they say In person.",
      "Mentoring: you want Weekly one-on-ones, but it’s only intended.",
    ]);
    // The topic they ruled something out on comes first.
    expect(card.unknown).toEqual(["typical hours", "how often priorities change", "how much contact there is with customers"]);
    expect(card.notFor).toBe("Plans change fast.");
  });

  it("says when something they ruled out is true or intended", () => {
    const at = (status: "now" | "intended") => companyCard({ preferences: prefs({ dealbreakers: ["in_person"] }), workStyle: style([["in_person", status]]), roleActivities: ["data"], industries: [] }).mismatches;
    expect(at("now")).toEqual(["Work environment: they say In person, which you ruled out."]);
    expect(at("intended")).toEqual(["Work environment: they intend In person, which you ruled out."]);
  });

  it("claims nothing when nobody has said anything, and lists what is unknown", () => {
    const card = companyCard({ preferences: undefined, workStyle: null, roleActivities: undefined, industries: [] });
    expect(card).toMatchObject({ practices: [], notFor: "", interest: [], mismatches: [] });
    expect(card.unknown).toHaveLength(3);
  });
});

describe("checking what a founder writes about the workplace", () => {
  afterEach(() => vi.unstubAllEnvs());
  function model(usable: boolean | "down") {
    const calls: string[] = [];
    const ai = {
      embed: async () => [],
      async json<T>(r: JsonRequest<T>): Promise<T> {
        calls.push(`${r.system}\n${r.prompt}`);
        if (usable === "down") throw new Error("offline");
        const n = r.prompt.split("\n").filter((l) => /^\d+\. /.test(l)).length;
        return r.schema.parse({ items: Array.from({ length: n }, (_, index) => ({ index, usable, workCriterion: "", why: "" })) });
      },
    } as Ai;
    return { ai, calls };
  }
  const line = "We change direction often. Someone who likes long projects might find that hard.";

  it("saves a line about the work, and doesn't pay to check the same line twice", async () => {
    const { ai, calls } = model(true);
    const first = await checkWorkStyle(ai, style([["changing_priorities", "now", "Last week, after a customer call."]], line), null);
    expect(first.notFor).toBe(line);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("not hiring criteria");
    await checkWorkStyle(ai, style([["changing_priorities", "now", "Last week, after a customer call."]], line), first);
    expect(calls).toHaveLength(1);
  });

  it.each(["Not for people with kids.", "Hard if you have a family.", "Best for young people with energy.", "Not for anyone religious."])("refuses %j before any model call", async (text) => {
    const { ai, calls } = model(true);
    await expect(checkWorkStyle(ai, style([], text), null)).rejects.toThrow("Describe the work");
    expect(calls).toHaveLength(0);
  });

  it("lets an example say who the customers are", async () => {
    const out = await checkWorkStyle(model(true).ai, style([["customer_contact", "now", "Three parents told us the calendar was confusing, so we rebuilt it."]]), null);
    expect(out.practices[0].example).toContain("Three parents");
  });

  it("refuses what the model turns down, and anything it couldn't check", async () => {
    await expect(checkWorkStyle(model(false).ai, style([], line), null)).rejects.toThrow("Describe the work");
    await expect(checkWorkStyle(model("down").ai, style([], line), null)).rejects.toThrow("couldn’t check");
  });

  it("saves the choices alone with no model call", async () => {
    const { ai, calls } = model("down");
    expect((await checkWorkStyle(ai, style([["remote", "now"]]), null)).practices).toHaveLength(1);
    for (const line of NOT_FOR_OPTIONS) expect((await checkWorkStyle(ai, style([], line), null)).notFor).toBe(line);
    // A ready answer saved before the list used curly apostrophes still skips the model check.
    const saved = "There isn't much structure. You often work out the next step yourself.";
    expect((await checkWorkStyle(ai, style([], saved), null)).notFor).toBe(saved);
    expect(calls).toHaveLength(0);
  });

  it("refuses a private term, a long line and a practice off the list", async () => {
    vi.stubEnv("PATRON_PRIVATE_TERMS", "Zebrafish Club");
    await expect(checkWorkStyle(model(true).ai, style([], "Like the zebrafish club."), null)).rejects.toThrow("never shows");
    await expect(checkWorkStyle(model(true).ai, style([], "a".repeat(201)), null)).rejects.toThrow("200 characters");
    await expect(checkWorkStyle(model(true).ai, { practices: [{ id: "great_culture", status: "now" }], notFor: "" }, null)).rejects.toThrow("from the list");
  });
});
