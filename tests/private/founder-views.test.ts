/**
 * A private repo stays closed on every founder view, before and after an intro, and work the student takes back
 * leaves the views it was on, approved intros included, with a plain line saying so. Pure builders, hand-made
 * bundles: no database and no model.
 */
import { describe, expect, it } from "vitest";
import { studentAccess } from "../../src/intros/access";
import { cardViewFor, dropRemovedPrivate, guardPrivate, introViewFor, PRIVATE_REMOVED, PRIVATE_UNREADABLE, revealedEvidenceFor, revealedProfile } from "../../src/intros/intros";
import type { StudentBundle } from "../../src/match/store";
import type { CandidateRecord } from "../../src/match/views";

const startup = { id: "su_1", name: "Ledgerline", domain: "ledgerline.com", website: null, stage: "seed" as const, industry: "Fintech", oneLiner: "Bookkeeping software" };
const role = { type: "internship" as const };
const now = new Date("2026-12-01T00:00:00Z");

// Built at runtime so no fixed string in this file is the canary.
const REPO = ["vorn", "quill", "ledger"].join("");
const FILE = `src/${["glim", "mer"].join("")}Payouts.ts`;
const QUOTE = `function retryPayout(job) { // ${REPO} keeps every failed payout in a queue and retries it with backoff`;

type Over = { review?: "approved" | "pending" | "hidden"; status?: string; drop?: boolean };
function bundle(o: Over = {}): StudentBundle {
  const priv = !o.drop;
  return {
    student: {
      id: "stu_p",
      name: "Sam Rivera",
      email: "sam-dev@example.edu",
      classYear: 2028,
      major: "Computer Science",
      isSample: false,
      published: true,
      autoApplyUpdates: false,
      preferences: { openTo: ["internship", "full_time"], roleKinds: [], stages: [], domains: [], blockedCompanies: [], note: "" },
      anonymizedHeadline: null,
      anonymizedBullets: [],
      anonymizedEvidence: [],
      createdAt: now,
    },
    sources: [
      { id: "src_pub", studentId: "stu_p", kind: "github_repo", label: "github.com/sam-dev/habit-loop", locator: "sam-dev/habit-loop", readAllowed: true, status: "read", error: null, contentHash: "h1", lastReadAt: now, access: "public", repoId: null },
      ...(priv
        ? [{ id: "src_priv", studentId: "stu_p", kind: "github_repo", label: `sam-dev/${REPO}`, locator: `sam-dev/${REPO}`, readAllowed: true, status: o.status ?? "read", error: null, contentHash: "h2", lastReadAt: now, access: "private", repoId: "4242" }]
        : []),
    ],
    artifacts: [
      { id: "art_pub", sourceId: "src_pub", studentId: "stu_p", kind: "repo", title: "habit-loop", url: "https://github.com/sam-dev/habit-loop", text: "", trust: "verified", contentHash: "a1", meta: {}, isPrivate: false },
      ...(priv
        ? [{ id: "art_priv", sourceId: "src_priv", studentId: "stu_p", kind: "repo", title: REPO, url: null, text: "", trust: "verified", contentHash: "a2", meta: { private: true, filesRead: ["README.md", FILE], languages: { TypeScript: 100 } }, isPrivate: true }]
        : []),
    ],
    nodes: [
      { id: "n_pub", studentId: "stu_p", type: "project", label: "A habit tracker", summary: "", visible: true, signalKey: null, key: "habit", meta: { url: "https://github.com/sam-dev/habit-loop" } },
      { id: "n_priv", studentId: "stu_p", type: "project", label: "A payments backend", summary: "", visible: true, signalKey: null, key: "pay", meta: { url: `https://github.com/sam-dev/${REPO}`, org: "Marlowe", timeframe: "2026" } },
    ],
    edges: [],
    evidence: [
      { id: "ev_pub", studentId: "stu_p", artifactId: "art_pub", claim: "Built a habit tracker in Swift", quote: "built the streak view", locator: "README", kind: "built", trust: "verified", status: "done", actor: "student", claimKey: "k1", workNodeId: "n_pub", workLabel: null, isPrivate: false, review: "approved", createdAt: now },
      ...(priv
        ? [{ id: "ev_priv", studentId: "stu_p", artifactId: "art_priv", claim: "Wrote retry logic for failed payouts in a payments backend", quote: QUOTE, locator: FILE, kind: "built", trust: "verified", status: "done", actor: "student", claimKey: "k2", workNodeId: "n_priv", workLabel: null, isPrivate: true, review: o.review ?? "approved", createdAt: now }]
        : []),
    ],
  } as unknown as StudentBundle;
}

function card(over: Partial<CandidateRecord> = {}): CandidateRecord {
  return {
    id: "cand_p",
    matchRunId: "run_1",
    roleId: "role_1",
    studentId: "stu_p",
    alias: "Candidate B",
    rank: 1,
    score: 80,
    workFit: 80,
    mutualFit: 70,
    verdict: "shortlisted",
    filterReason: null,
    headline: "Sophomore, engineering. Wrote payout retries for a payments backend.",
    why: [
      { text: "Wrote retry logic for failed payouts.", evidenceIds: ["ev_priv"] },
      { text: "Built a habit tracker in Swift.", evidenceIds: ["ev_pub"] },
    ],
    gaps: [],
    requirementResults: [
      { requirementId: "r1", level: 2, evidenceIds: ["ev_priv"], note: "Wrote payout retries." },
      { requirementId: "r2", level: 2, evidenceIds: ["ev_pub"], note: "Built an app." },
    ],
    previews: {
      ev_priv: { kind: "built", trust: "verified", description: "A private TypeScript repo where the candidate wrote 50+ commits. Patron read the code and checked this line against it.", sourceType: "Private repo", privateSource: true },
      ev_pub: { kind: "built", trust: "verified", description: "A Swift repo", sourceType: "GitHub repo" },
    },
    ...over,
  };
}

const approvedIntro = { id: "int_1", status: "approved", stage: "introduced" } as const;
const access = (b: StudentBundle) => studentAccess(b, startup, role, new Set());
const leaks = (v: unknown) => {
  const json = JSON.stringify(v);
  return [REPO, FILE, "glimmerPayouts", "retryPayout", "keeps every failed payout in a queue"].filter((s) => json.toLowerCase().includes(s.toLowerCase()));
};

describe("a private repo after an intro", () => {
  it("opens nothing: the claim, Private repo, no link, file or quote", () => {
    const m = revealedEvidenceFor(bundle());
    expect(m.get("ev_priv")).toEqual({ title: "Private repo", url: null, locator: "", quote: "", claim: "Wrote retry logic for failed payouts in a payments backend", privateSource: true });
    expect(m.get("ev_pub")).toMatchObject({ url: "https://github.com/sam-dev/habit-loop", quote: "built the streak view" });
  });

  it("keeps the approved card closed and marked private", () => {
    const b = bundle();
    const v = cardViewFor(card(), access(b), b, approvedIntro, null)!;
    expect(v.revealed?.name).toBe("Sam Rivera");
    const ev = v.why.flatMap((w) => w.evidence).find((e) => e.sourceType === "Private repo")!;
    expect(ev.privateSource).toBe(true);
    expect(ev.revealed).toMatchObject({ url: null, quote: "", locator: "" });
    expect(v.sourceNote).toBeNull();
    expect(leaks(v)).toEqual([]);
  });

  it("shows Private repo on the full profile with no address, and a private-only work loses its link", () => {
    const g = revealedProfile(bundle());
    expect(g.sources.find((s) => s.id === "src_priv")).toMatchObject({ label: "Private repo", locator: "", access: "private" });
    expect(g.artifacts.find((a) => a.id === "art_priv")).toMatchObject({ title: "Private repo", url: null, meta: { private: true } });
    expect(g.evidence.find((e) => e.id === "ev_priv")).toMatchObject({ quote: "", locator: "", private: true });
    const n = g.nodes.find((x) => x.id === "n_priv")!;
    expect(n.meta).toEqual({ timeframe: "2026", privateOnly: true });
    expect(g.nodes.find((x) => x.id === "n_pub")!.meta).toEqual({ url: "https://github.com/sam-dev/habit-loop" });
    expect(leaks(g)).toEqual([]);
  });
});

describe("work the student takes back", () => {
  it("leaves an approved card, with a plain line and a headline that no longer leans on it", () => {
    for (const b of [bundle({ drop: true }), bundle({ review: "hidden" })]) {
      const v = cardViewFor(card(), access(b), b, approvedIntro, null)!;
      expect(v.why.map((w) => w.text)).toEqual(["Built a habit tracker in Swift."]);
      expect(v.headline).toBe("Sophomore, engineering.");
      expect(v.requirementResults.find((r) => r.requirementId === "r1")).toMatchObject({ level: 0, note: "" });
      expect(v.sourceNote).toBe(PRIVATE_REMOVED);
      expect(JSON.stringify(v)).not.toContain("payout");
    }
  });

  it("leaves an approved intro the same way", () => {
    const b = bundle({ drop: true });
    const r = { ...approvedIntro, founderNote: "Loved the habit tracker", requestedAt: now, respondedAt: now };
    const v = introViewFor(r, card(), { id: "role_1", title: "Backend intern" }, [], access(b), b);
    expect(v.candidate.why.map((w) => w.text)).toEqual(["Built a habit tracker in Swift."]);
    expect(v.candidate.headline).toBe("Sophomore, engineering.");
    expect(v.sourceNote).toBe(PRIVATE_REMOVED);
    expect(v.revealed?.email).toBe("sam-dev@example.edu");
  });

  it("says the source can't be opened right now when Patron lost access, not that the student removed it", () => {
    const b = bundle({ status: "no_access" });
    const v = cardViewFor(card(), access(b), b, approvedIntro, null)!;
    expect(v.sourceNote).toBe(PRIVATE_UNREADABLE);
    expect(v.why).toHaveLength(1);
  });

  it("changes nothing on a card that never cited private work", () => {
    const c = card({ why: [{ text: "Built a habit tracker in Swift.", evidenceIds: ["ev_pub"] }], requirementResults: [{ requirementId: "r2", level: 2, evidenceIds: ["ev_pub"], note: "Built an app." }], previews: { ev_pub: card().previews.ev_pub } });
    expect(dropRemovedPrivate(c, new Set(["ev_pub"]), bundle({ drop: true }))).toEqual({ record: c, note: null });
  });
});

describe("the last guard on every founder view", () => {
  it("clears a line that names the repo or copies the code, even on an approved view, and keeps consented details", () => {
    const b = bundle();
    const v = cardViewFor(card({ why: [{ text: `Built ${REPO}, a payments backend.`, evidenceIds: ["ev_priv"] }, { text: "Built a habit tracker in Swift.", evidenceIds: ["ev_pub"] }] }), access(b), b, approvedIntro, null)!;
    const g = guardPrivate(v, b);
    expect(g.why[0].text).toBe("Patron read this work in a private repo.");
    expect(g.why[1].text).toBe("Built a habit tracker in Swift.");
    expect(g.revealed?.email).toBe("sam-dev@example.edu");
    expect(leaks(g)).toEqual([]);
  });

  it("lets the approved claim's own words through", () => {
    const b = bundle();
    const v = cardViewFor(card({ why: [{ text: "Wrote retry logic for failed payouts in a payments backend.", evidenceIds: ["ev_priv"] }] }), access(b), b, approvedIntro, null)!;
    expect(guardPrivate(v, b)).toBe(v);
  });
});
