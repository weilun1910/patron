/**
 * Privacy rules for every founder read (shortlist cards, intro rows, the revealed profile), tested on pure builders
 * with hand-made student bundles. No database and no model.
 */
import { describe, expect, it } from "vitest";
import { citedEvidenceIds, NOT_AVAILABLE, studentAccess, visibleOnly } from "../../src/intros/access";
import { cardViewFor, consentProblem, guardCard, guardIntro, guardTermsFor, introViewFor, PAUSED, revealedProfile } from "../../src/intros/intros";
import { isStalled, STALL_MS } from "../../src/match/activity";
import { assertNoIdentity } from "../../src/match/views";
import type { StudentBundle } from "../../src/match/store";
import type { CandidateRecord } from "../../src/match/views";

const startup = { id: "su_1", name: "Ledgerline", domain: "ledgerline.com", website: null, stage: "seed" as const, industry: "Fintech", oneLiner: "Bookkeeping software" };
const role = { type: "internship" as const };

function bundle(over: { published?: boolean; prefs?: Record<string, unknown>; hideProject?: boolean; revokeSource?: boolean } = {}): StudentBundle {
  const now = new Date("2026-12-01T00:00:00Z");
  return {
    student: {
      id: "stu_q",
      name: "Quinn Zephyrine",
      email: "qz@example.edu",
      classYear: 2028,
      major: "Computer Science",
      isSample: true,
      published: over.published ?? true,
      autoApplyUpdates: true,
      preferences: { openTo: ["internship", "full_time"], roleKinds: [], stages: [], domains: [], blockedCompanies: ["Acme"], note: "Wants a small team", ...(over.prefs ?? {}) },
      anonymizedHeadline: null,
      anonymizedBullets: [],
      anonymizedEvidence: [],
      createdAt: now,
    },
    sources: [
      { id: "src_shown", studentId: "stu_q", kind: "github_repo", label: "github.com/quinnz/ledger", locator: "quinnz/ledger", readAllowed: true, status: "read", error: null, contentHash: "h1", lastReadAt: now },
      { id: "src_hidden", studentId: "stu_q", kind: "url", label: "Secret Tower site", locator: "https://secret-tower.example", readAllowed: !over.revokeSource, status: "read", error: null, contentHash: "h2", lastReadAt: now },
    ],
    artifacts: [
      { id: "art_shown", sourceId: "src_shown", studentId: "stu_q", kind: "repo", title: "ledger", url: "https://github.com/quinnz/ledger", text: "", trust: "verified", contentHash: "a1", meta: { commitShare: 0.9, internalScore: 7 } },
      { id: "art_hidden", sourceId: "src_hidden", studentId: "stu_q", kind: "page", title: "Secret Tower", url: "https://secret-tower.example", text: "", trust: "verified", contentHash: "a2", meta: {} },
    ],
    nodes: [
      { id: "n_shown", studentId: "stu_q", type: "project", label: "Ledger", summary: "A ledger app", visible: true, signalKey: null, key: "ledger", meta: { timeframe: "2026", evidenceIds: ["ev_shown"], trust: "verified" } },
      { id: "n_hidden", studentId: "stu_q", type: "project", label: "Secret Tower", summary: "A tower", visible: !over.hideProject, signalKey: null, key: "tower", meta: { url: "https://secret-tower.example" } },
    ],
    edges: [],
    evidence: [
      { id: "ev_shown", studentId: "stu_q", artifactId: "art_shown", claim: "Built the ledger sync", quote: "built the sync", context: "", locator: "README", kind: "built", trust: "verified", status: "done", actor: "student", claimKey: "k1", workNodeId: "n_shown", workLabel: "Ledger" },
      { id: "ev_hidden", studentId: "stu_q", artifactId: "art_hidden", claim: "Built Secret Tower", quote: "built secret tower", context: "", locator: "/", kind: "built", trust: "verified", status: "done", actor: "student", claimKey: "k2", workNodeId: "n_hidden", workLabel: "Secret Tower" },
    ],
  } as unknown as StudentBundle;
}

function card(over: Partial<CandidateRecord> = {}): CandidateRecord {
  return {
    id: "cand_1",
    matchRunId: "run_1",
    roleId: "role_1",
    studentId: "stu_q",
    alias: "Candidate A",
    rank: 1,
    score: 80,
    workFit: 80,
    mutualFit: 70,
    verdict: "shortlisted",
    filterReason: null,
    headline: "Junior, engineering. Built a ledger app.",
    why: [{ text: "Built the sync for a ledger app.", evidenceIds: ["ev_shown"] }],
    gaps: ["No sign yet of customer work."],
    requirementResults: [
      { requirementId: "r1", level: 2, evidenceIds: ["ev_shown"], note: "Built a ledger app." },
      { requirementId: "r2", level: 2, evidenceIds: ["ev_hidden"], note: "Built a site." },
    ],
    previews: {
      ev_shown: { kind: "built", trust: "verified", description: "A repo for a ledger app", sourceType: "public repo" },
      ev_hidden: { kind: "built", trust: "verified", description: "A live site", sourceType: "live page" },
    },
    ...over,
  };
}

const intro = (status: string) => ({ id: "intro_1", status, stage: "intro", founderNote: null, requestedAt: new Date(), respondedAt: new Date() });
const json = (v: unknown) => JSON.stringify(v);

describe("student access", () => {
  it("bars withdrawals and blocks, and marks unpublishing or changed preferences as unavailable", () => {
    expect(studentAccess(bundle(), startup, role, new Set()).barred).toBeNull();
    expect(studentAccess(bundle(), startup, role, new Set(["su_1"])).barred).toMatch(/withdrew/);
    expect(studentAccess(bundle({ prefs: { blockedCompanies: ["ledgerline.com"] } }), startup, role, new Set()).barred).toMatch(/blocked/);
    expect(studentAccess(undefined, startup, role, new Set()).barred).toBeTruthy();
    expect(studentAccess(bundle({ published: false }), startup, role, new Set()).unavailable).toMatch(/unpublished/);
    expect(studentAccess(bundle({ prefs: { stages: ["series_a"] } }), startup, role, new Set()).unavailable).toMatch(/stage/);
    expect(studentAccess(bundle({ prefs: { domains: ["healthcare"] } }), startup, role, new Set()).unavailable).toMatch(/industry/);
    expect(studentAccess(bundle({ prefs: { openTo: ["full_time"] } }), startup, role, new Set()).unavailable).toMatch(/kind of role/);
    expect(studentAccess(bundle({ hideProject: true }), startup, role, new Set()).visible).toEqual(new Set(["ev_shown"]));
  });

  it("2b: a card drops when work cited only in a requirement result is hidden", () => {
    const c = card();
    expect(citedEvidenceIds(c)).toEqual(["ev_shown", "ev_hidden"]);
    expect(consentProblem(c, studentAccess(bundle(), startup, role, new Set()))).toBeNull();
    expect(consentProblem(c, studentAccess(bundle({ hideProject: true }), startup, role, new Set()))).toMatch(/hid or removed/);
    expect(consentProblem(c, studentAccess(bundle({ revokeSource: true }), startup, role, new Set()))).toMatch(/hid or removed/);
    expect(cardViewFor(c, studentAccess(bundle({ hideProject: true }), startup, role, new Set()), bundle(), null, null)).toBeNull();
  });

  it("2a: a card stops being shown when the student's stages or industries no longer fit", () => {
    const a = studentAccess(bundle({ prefs: { stages: ["growth"] } }), startup, role, new Set());
    expect(cardViewFor(card(), a, bundle(), null, null)).toBeNull();
    expect(cardViewFor(card(), a, bundle(), { id: "intro_1", status: "requested", stage: "intro" }, null)).toBeNull();
  });

  it("visibleOnly drops hidden lines, previews and requirement ids", () => {
    const c = card({ why: [{ text: "Built the sync for a ledger app.", evidenceIds: ["ev_shown"] }, { text: "Built a live site.", evidenceIds: ["ev_hidden"] }] });
    const v = visibleOnly(c, new Set(["ev_shown"]));
    expect(v.why.map((w) => w.text)).toEqual(["Built the sync for a ledger app."]);
    expect(Object.keys(v.previews)).toEqual(["ev_shown"]);
    expect(v.requirementResults[1].evidenceIds).toEqual([]);
  });

  it("11: a requirement whose cited work is all hidden loses its level and note", () => {
    const b = bundle({ hideProject: true });
    const v = cardViewFor(card(), studentAccess(b, startup, role, new Set()), b, intro("approved"), null)!;
    const r2 = v.requirementResults.find((r) => r.requirementId === "r2")!;
    expect(r2).toMatchObject({ level: 0, evidenceIds: [], note: "" });
    expect(v.requirementResults.find((r) => r.requirementId === "r1")!.level).toBe(2);
    expect(json(v)).not.toMatch(/Built a site/);
  });
  it("11: a requirement that cited two pieces of work, one now hidden, shows neither the level nor the note", () => {
    const b = bundle({ hideProject: true });
    const two = card({
      requirementResults: [
        { requirementId: "r1", level: 3, evidenceIds: ["ev_shown", "ev_hidden"], note: "Built a ledger sync and a live site with hundreds of users." },
        { requirementId: "r2", level: 2, evidenceIds: ["ev_shown"], note: "Built the sync." },
      ],
    });
    const v = cardViewFor(two, studentAccess(b, startup, role, new Set()), b, intro("approved"), null)!;
    expect(v.requirementResults.find((r) => r.requirementId === "r1")).toMatchObject({ level: 0, evidenceIds: [], note: "" });
    expect(v.requirementResults.find((r) => r.requirementId === "r2")).toMatchObject({ level: 2, note: "Built the sync." });
    expect(json(v)).not.toMatch(/live site|hundreds of users/);
  });
});

describe("2: an approved card or intro after the student unpublishes", () => {
  it("keeps the consented contact details but drops project titles, links, quotes and the profile button", () => {
    const live = bundle();
    const before = cardViewFor(card(), studentAccess(live, startup, role, new Set()), live, intro("approved"), null)!;
    expect(before.canViewProfile).toBe(true);
    expect(json(before)).toMatch(/"quote":"built the sync"/);
    const paused = bundle({ published: false });
    const a = studentAccess(paused, startup, role, new Set());
    const c = cardViewFor(card(), a, paused, intro("approved"), null)!;
    expect(c.revealed?.email).toBe("qz@example.edu");
    expect(c.canViewProfile).toBe(false);
    expect(c.unavailable).toBe(PAUSED);
    expect(c.why[0].evidence[0].revealed).toBeNull();
    expect(json(c)).not.toMatch(/"quote"|github\.com\/quinnz|"title":"ledger"/);
    const i = introViewFor(intro("approved"), card(), { id: "role_1", title: "Engineer" }, [], a, paused);
    expect(i.revealed?.email).toBe("qz@example.edu");
    expect(i.canViewProfile).toBe(false);
    expect(json(i)).not.toMatch(/"quote"|github\.com\/quinnz|"title":"ledger"/);
  });
});

describe("founder intro rows", () => {
  const roleRef = { id: "role_1", title: "Engineer" };

  it("1: after a withdrawal, a closed intro shows no name, email, links, quotes or source labels", () => {
    const b = bundle();
    const before = introViewFor(intro("closed"), card(), roleRef, [], studentAccess(b, startup, role, new Set()), b);
    expect(before.revealed?.name).toBe("Quinn Zephyrine");
    const after = introViewFor(intro("closed"), card(), roleRef, [], studentAccess(b, startup, role, new Set(["su_1"])), b);
    expect(after.revealed).toBeNull();
    expect(after.canViewProfile).toBe(false);
    expect(after.unavailable).toBe(NOT_AVAILABLE);
    expect(after.candidate.why).toEqual([]);
    expect(json(after)).not.toMatch(/Quinn|Zephyrine|qz@example|quinnz|github\.com|built the sync|Ledger/i);
  });

  it("3: a barred founder's own notes are left out, and the leak check catches a bare project title", () => {
    const b = bundle();
    const checks = [{ side: "startup" as const, worthContinuing: true, note: "Great chat about Secret Tower" }];
    const open = introViewFor({ ...intro("approved"), founderNote: "Loved the Ledger repo" }, card(), { id: "role_1", title: "Engineer" }, checks, studentAccess(b, startup, role, new Set()), b);
    expect(open.checkIns.startup?.note).toBe("Great chat about Secret Tower");
    const closed = introViewFor({ ...intro("closed"), founderNote: "Loved the Ledger repo" }, card(), { id: "role_1", title: "Engineer" }, checks, studentAccess(b, startup, role, new Set(["su_1"])), b);
    expect(closed.checkIns.startup).toEqual({ worthContinuing: true, note: "" });
    expect(closed.founderNote).toBeNull();
    expect(json(closed)).not.toMatch(/Secret Tower|Ledger/);
    const terms = guardTermsFor(b);
    expect(() => assertNoIdentity({ note: "We talked about Secret Tower" }, terms)).toThrow();
    expect(() => assertNoIdentity({ note: "Their ledger repo" }, terms)).toThrow();
    expect(() => assertNoIdentity({ note: "Built the sync for a bookkeeping app" }, terms)).not.toThrow();
  });

  it("2d: an approved intro stops revealing once the student blocks the startup", () => {
    const b = bundle({ prefs: { blockedCompanies: ["Ledgerline"] } });
    const v = introViewFor(intro("approved"), card(), roleRef, [], studentAccess(b, startup, role, new Set()), b);
    expect(v.revealed).toBeNull();
    expect(v.canViewProfile).toBe(false);
    expect(json(v)).not.toMatch(/Quinn|qz@example|quinnz/i);
  });

  it("2c: a pending intro stops serving its saved reasons after the student unpublishes", () => {
    const b = bundle({ published: false });
    const v = introViewFor(intro("requested"), card(), roleRef, [], studentAccess(b, startup, role, new Set()), b);
    expect(v.candidate.why).toEqual([]);
    expect(v.candidate.gaps).toEqual([]);
    expect(v.candidate.headline).toBe("");
    expect(v.unavailable).toBe(NOT_AVAILABLE);
    expect(v.revealed).toBeNull();
  });

  it("an approved intro keeps consented contact details but hides lines about hidden work", () => {
    const b = bundle({ hideProject: true });
    const c = card({ why: [{ text: "Built the sync for a ledger app.", evidenceIds: ["ev_shown"] }, { text: "Built a live site.", evidenceIds: ["ev_hidden"] }] });
    const v = introViewFor(intro("approved"), c, roleRef, [], studentAccess(b, startup, role, new Set()), b);
    expect(v.revealed?.email).toBe("qz@example.edu");
    expect(v.candidate.why.map((w) => w.text)).toEqual(["Built the sync for a ledger app."]);
    expect(json(v)).not.toMatch(/Secret Tower|secret-tower/i);
  });
});

describe("3: revealed profile", () => {
  it("lists only sources and artifacts behind visible evidence, without internal metadata or matching settings", () => {
    const p = revealedProfile(bundle({ hideProject: true }));
    expect(p.sources.map((s) => s.id)).toEqual(["src_shown"]);
    expect(p.artifacts.map((a) => a.id)).toEqual(["art_shown"]);
    expect(p.artifacts[0].meta).toEqual({});
    expect(p.evidence.map((e) => e.id)).toEqual(["ev_shown"]);
    expect(p.evidence[0].claimKey).toBeNull();
    expect(p.sources[0].contentHash).toBeNull();
    expect(p.student.preferences.blockedCompanies).toEqual([]);
    expect(p.nodes.find((n) => n.id === "n_shown")?.meta).toEqual({ timeframe: "2026" });
    expect(json(p)).not.toMatch(/Secret Tower|secret-tower|Acme|internalScore/i);
  });
  it("4: a project whose only source was turned off is gone even before the graph rebuild hides its node", () => {
    const b = bundle({ revokeSource: true });
    expect(b.nodes.find((n) => n.id === "n_hidden")?.visible).toBe(true);
    const p = revealedProfile(b);
    expect(p.nodes.map((n) => n.id)).toEqual(["n_shown"]);
    expect(json(p)).not.toMatch(/Secret Tower|secret-tower|A tower/i);
  });
});

describe("7: one stall rule", () => {
  it("a run is stalled after STALL_MS without a sign of life", () => {
    const now = Date.parse("2026-12-09T06:00:00Z");
    expect(isStalled(new Date(now - STALL_MS + 1000), now)).toBe(false);
    expect(isStalled(new Date(now - STALL_MS - 1000), now)).toBe(true);
  });

  it("guard: a Patron-written field that would identify the student is blanked, and the row is still returned", () => {
    const b = bundle();
    const terms = guardTermsFor(b);
    const leaky = card({
      headline: "Junior, engineering. Quinn built the sync for a bookkeeping app.",
      why: [{ text: "Built the sync for a bookkeeping app.", evidenceIds: ["ev_shown"] }, { text: "Built the sync for the Ledger app.", evidenceIds: ["ev_shown"] }],
      previews: { ev_shown: { kind: "built", trust: "verified", description: "A repo for a bookkeeping app", sourceType: "public repo" } },
    });
    const view = cardViewFor(leaky, studentAccess(b, startup, role, new Set()), b, null, null)!;
    const g = guardCard(view, terms);
    expect(g.id).toBe(view.id);
    expect(g.alias).toBe("Candidate A");
    expect(g.headline).toBe("");
    expect(g.why.map((w) => w.text)).toEqual(["Built the sync for a bookkeeping app."]); // the clean line survives, the leaky one goes
    expect(() => assertNoIdentity({ headline: g.headline, why: g.why, gaps: g.gaps, notes: g.requirementResults.map((r) => r.note) }, terms)).not.toThrow();
    // Intro view: same blanking, and the founder's own note is never checked or changed.
    const iv = introViewFor({ ...intro("requested"), founderNote: "Would love a quick rundown of your Ledger work" }, leaky, { id: "role_1", title: "Engineer" }, [], studentAccess(b, startup, role, new Set()), b);
    const gi = guardIntro(iv, terms);
    expect(gi.id).toBe(iv.id);
    expect(gi.candidate.headline).toBe("");
    expect(gi.founderNote).toBe("Would love a quick rundown of your Ledger work");
  });

  it("doesn't drop a line because Patron's own source label matches an identifying word", () => {
    const b = bundle();
    const terms = guardTermsFor(b);
    // "Ledger" identifies this student. Patron's fixed label for where evidence came from isn't the student's words.
    const labelled = card({
      why: [{ text: "Built the sync for a bookkeeping app.", evidenceIds: ["ev_shown"] }],
      previews: { ev_shown: { kind: "built", trust: "verified", description: "A repo for a bookkeeping app", sourceType: "Ledger repo" } },
    });
    const view = cardViewFor(labelled, studentAccess(b, startup, role, new Set()), b, null, null)!;
    expect(guardCard(view, terms).why.map((w) => w.text)).toEqual(["Built the sync for a bookkeeping app."]);
    // The same word in the description, which a model wrote from the student's work, still drops the line.
    const described = card({
      why: [{ text: "Built the sync for a bookkeeping app.", evidenceIds: ["ev_shown"] }],
      previews: { ev_shown: { kind: "built", trust: "verified", description: "A repo for the Ledger app", sourceType: "GitHub repo" } },
    });
    const view2 = cardViewFor(described, studentAccess(b, startup, role, new Set()), b, null, null)!;
    expect(guardCard(view2, terms).why).toEqual([]);
  });
});

describe("what they want to do more of, on a founder's card", () => {
  const picks = { prefs: { activities: ["customers", "data", "writing"] } };
  const saved = card({ sharedActivities: ["customers"] });
  const wants = (b: StudentBundle, c: CandidateRecord, role_: Parameters<typeof cardViewFor>[5]) => cardViewFor(c, studentAccess(b, startup, role, new Set()), b, null, null, role_)!.wants;

  it("names only what the search saved, with no count of the rest", () => {
    const b = bundle(picks);
    const v = cardViewFor(saved, studentAccess(b, startup, role, new Set()), b, null, null, ["customers", "building"])!;
    expect(v.wants).toEqual(["customers"]);
    expect(JSON.stringify(v)).not.toMatch(/writing|wanted|sharedActivities|asked/);
  });

  it("shows nothing new when the founder edits the role after the search", () => {
    expect(wants(bundle(picks), saved, ["customers", "data", "writing"])).toEqual(["customers"]);
    expect(wants(bundle(picks), saved, ["data", "writing"])).toBeNull();
  });

  it("drops a pick as soon as the student does", () => {
    expect(wants(bundle({ prefs: { activities: ["data"] } }), saved, ["customers"])).toBeNull();
  });

  it("looks the same whether the student picked nothing or picked other things", () => {
    expect(wants(bundle(), card(), ["data"])).toBeNull();
    expect(wants(bundle(picks), card({ sharedActivities: [] }), ["building"])).toBeNull();
  });

  it("goes with the reasons when the student can no longer be shown", () => {
    const paused = bundle({ published: false, ...picks });
    const v = cardViewFor(saved, studentAccess(paused, startup, role, new Set()), paused, { id: "intro_1", status: "approved", stage: "none" }, null, ["customers"])!;
    expect(v.wants).toBeNull();
  });
});
