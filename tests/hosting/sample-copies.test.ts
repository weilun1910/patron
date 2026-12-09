/**
 * The rules for visitors' own copies of sample startups (src/core/sample-copies.ts), with no database.
 */
import { describe, expect, it } from "vitest";
import {
  copyOfRole,
  copyOfStartup,
  introSeenBy,
  introsSeenBy,
  isCopy,
  isPrefetch,
  mayAnswerAsSample,
  openPath,
  roleWithTitle,
  sampleIdOf,
  startupLink,
} from "../../src/core/sample-copies";
import { computeOcsStats, withoutOthersCopies, type OcsRows } from "../../src/server/ocs";

describe("copies of sample startups", () => {
  it("knows a copy, and the sample anything stands for", () => {
    expect(isCopy({ sampleOf: "su_sola" })).toBe(true);
    expect(isCopy({ sampleOf: null })).toBe(false);
    expect(isCopy({})).toBe(false);
    expect(isCopy(undefined)).toBe(false);
    expect(sampleIdOf({ id: "su_sola", isSample: true })).toBe("su_sola");
    expect(sampleIdOf({ id: "su_copy", isSample: false, sampleOf: "su_sola" })).toBe("su_sola");
    expect(sampleIdOf({ id: "su_mine", isSample: false, sampleOf: null })).toBeNull();
  });

  it("copies the startup's public facts, verified, not a sample, with no fixture key", () => {
    const sample = { id: "su_sola", name: "Sola", domain: "sola.ai", website: "https://sola.ai", oneLiner: "Agents for ops", stage: "seed", headcount: 12, industry: "AI", sourceNote: "From their site" };
    expect(copyOfStartup(sample, "su_copy")).toEqual({ ...sample, id: "su_copy", verified: true, isSample: false, fixtureKey: null, sampleOf: "su_sola" });
  });

  it("copies a role's posting and requirements, open and unsearched, with a spec of its own", () => {
    const spec = { summary: "s", requirements: [{ id: "r1", text: "Has shipped", kind: "must", weight: 3, evidenceHint: "" }] };
    const role = { id: "role_a", title: "Forward Deployed Engineer", type: "full_time", location: "SF", sourceUrl: null, rawText: "posting", spec, shortlistSize: 3, foldedHash: "abc", createdAt: new Date("2026-12-09T18:00:00Z") };
    const copy = copyOfRole(role, "role_b", "su_copy");
    expect(copy).toMatchObject({ id: "role_b", startupId: "su_copy", title: role.title, type: role.type, rawText: "posting", shortlistSize: 3, status: "open", foldedHash: "abc", fixtureKey: null, createdAt: role.createdAt });
    expect(copy.spec).toEqual(spec);
    expect(copy.spec).not.toBe(spec);
  });

  it("a sample student's intro from a copy is its owner's alone; everything else is shared", () => {
    const fromCopy = { startupId: "su_copyA", fromCopy: true };
    const shared = { startupId: "su_sola", fromCopy: false };
    const mine = new Set(["su_copyA"]);
    const nobody = new Set<string>();
    expect(introSeenBy(fromCopy, true, mine)).toBe(true);
    expect(introSeenBy(fromCopy, true, nobody)).toBe(false);
    expect(introSeenBy(fromCopy, true, new Set(["su_copyB"]))).toBe(false);
    expect(introSeenBy(shared, true, nobody)).toBe(true);
    // A real student's intros are real, wherever they came from.
    expect(introSeenBy(fromCopy, false, nobody)).toBe(true);
  });

  it("only the copy's owner may answer for the sample student, and never for a real one", () => {
    expect(mayAnswerAsSample({ startupId: "su_copyA", fromCopy: true }, true, new Set(["su_copyA"]))).toBe(true);
    expect(mayAnswerAsSample({ startupId: "su_copyA", fromCopy: true }, true, new Set(["su_copyB"]))).toBe(false);
    expect(mayAnswerAsSample({ startupId: "su_sola", fromCopy: false }, true, new Set(["su_sola"]))).toBe(false);
    expect(mayAnswerAsSample({ startupId: "su_copyA", fromCopy: true }, false, new Set(["su_copyA"]))).toBe(false);
  });

  it("filters a list of intros for one visitor, keeping its order", () => {
    const rows = [
      { id: 1, studentId: "stu_kai", startupId: "su_copyB" },
      { id: 2, studentId: "stu_kai", startupId: "su_sola" },
      { id: 3, studentId: "stu_real", startupId: "su_copyB" },
      { id: 4, studentId: "stu_kai", startupId: "su_copyA" },
    ];
    const seen = introsSeenBy(rows, new Set(["stu_kai"]), new Set(["su_copyA", "su_copyB"]), new Set(["su_copyA"]));
    expect(seen.map((r) => r.id)).toEqual([2, 3, 4]);
  });

  it("matches a role in the copy by its exact title, and only when one role has it", () => {
    const roles = [
      { id: "r1", title: "Product Engineer" },
      { id: "r2", title: "Product Designer" },
      { id: "r3", title: "Intern" },
      { id: "r4", title: "Intern" },
    ];
    expect(roleWithTitle("Product Designer", roles)).toBe("r2");
    expect(roleWithTitle(" Product Designer ", roles)).toBe("r2");
    expect(roleWithTitle("Intern", roles)).toBeNull();
    expect(roleWithTitle("Chief of Staff", roles)).toBeNull();
    expect(roleWithTitle(null, roles)).toBeNull();
  });

  it("links a sample to this browser's copy, or to the route that makes one, and leaves everything else alone", () => {
    expect(openPath("su_sola")).toBe("/startup/su_sola/open");
    expect(openPath("su_sola", "role_a")).toBe("/startup/su_sola/open?role=role_a");
    const copies = new Map([["su_sola", "su_copyA"]]);
    expect(startupLink({ id: "su_sola", isSample: true }, copies, true)).toEqual({ href: "/startup/su_copyA", fullLoad: false, copyId: "su_copyA" });
    expect(startupLink({ id: "su_letta", isSample: true }, copies, true)).toEqual({ href: "/startup/su_letta/open", fullLoad: true, copyId: null });
    expect(startupLink({ id: "su_mine", isSample: false }, copies, true)).toEqual({ href: "/startup/su_mine", fullLoad: false, copyId: null });
    // Check off: as before.
    expect(startupLink({ id: "su_sola", isSample: true }, copies, false)).toEqual({ href: "/startup/su_sola", fullLoad: false, copyId: null });
  });

  it("tells a prefetch from a real visit", () => {
    expect(isPrefetch(new Headers({ "next-router-prefetch": "1" }))).toBe(true);
    expect(isPrefetch(new Headers({ "next-router-segment-prefetch": "/_tree" }))).toBe(true);
    expect(isPrefetch(new Headers({ "sec-purpose": "prefetch;prerender" }))).toBe(true);
    expect(isPrefetch(new Headers({ purpose: "prefetch" }))).toBe(true);
    expect(isPrefetch(new Headers({ rsc: "1" }))).toBe(false);
    expect(isPrefetch(new Headers({ accept: "text/html" }))).toBe(false);
  });
});

describe("the career office page and copies", () => {
  const at = new Date("2026-12-09T19:00:00Z");
  const rows: OcsRows = {
    students: [{ id: "stu_kai", published: true }],
    connectedStudentIds: ["stu_kai"],
    startups: [
      { id: "su_sola", name: "Sola", verified: true },
      { id: "su_copyA", name: "Sola", verified: true },
      { id: "su_copyB", name: "Sola", verified: true },
    ],
    roles: [
      { id: "ro_s", startupId: "su_sola", type: "full_time", status: "matched" },
      { id: "ro_a", startupId: "su_copyA", type: "full_time", status: "matched" },
      { id: "ro_b", startupId: "su_copyB", type: "full_time", status: "matched" },
    ],
    runs: ["s", "a", "b"].map((k) => ({ id: `run_${k}`, roleId: `ro_${k}`, status: "done", startedAt: at, finishedAt: at, shortlisted: 1 })),
    shortlistedCandidates: ["s", "a", "b"].map((k) => ({ matchRunId: `run_${k}`, roleId: `ro_${k}`, verdict: "shortlisted" })),
    intros: ["s", "a", "b"].map((k) => ({ id: `in_${k}`, roleId: `ro_${k}`, startupId: k === "s" ? "su_sola" : `su_copy${k.toUpperCase()}`, status: "approved", stage: "conversation", requestedAt: at, respondedAt: at })),
    checkIns: ["s", "a", "b"].map((k) => ({ introId: `in_${k}`, side: "student", worthContinuing: true, createdAt: at })),
    outcomes: ["s", "a", "b"].map((k) => ({ introId: `in_${k}`, stage: "conversation", at })),
    ended: ["s", "a", "b"].map((k) => ({ introId: `in_${k}`, stage: "conversation" })),
  };
  const copies = new Map([
    ["su_copyA", "su_sola"],
    ["su_copyB", "su_sola"],
  ]);

  it("leaves out other visitors' copies with everything under them, and names the visitor's own", () => {
    const r = withoutOthersCopies(rows, copies, new Set(["su_copyA"]));
    expect(r.startups.map((s) => s.name)).toEqual(["Sola", "Your copy of Sola"]);
    expect(r.roles.map((x) => x.id)).toEqual(["ro_s", "ro_a"]);
    expect(r.runs.map((x) => x.id)).toEqual(["run_s", "run_a"]);
    expect(r.shortlistedCandidates).toHaveLength(2);
    expect(r.intros.map((x) => x.id)).toEqual(["in_s", "in_a"]);
    expect(r.checkIns.map((x) => x.introId)).toEqual(["in_s", "in_a"]);
    expect(r.outcomes.map((x) => x.introId)).toEqual(["in_s", "in_a"]);
    expect(r.ended?.map((x) => x.introId)).toEqual(["in_s", "in_a"]);
  });

  it("someone with no copies sees only the shared rows, with no copy's endings in the numbers", () => {
    const r = withoutOthersCopies(rows, copies, new Set());
    expect(r.startups.map((s) => s.id)).toEqual(["su_sola"]);
    expect(r.intros.map((x) => x.id)).toEqual(["in_s"]);
    const stats = computeOcsStats(r);
    expect(stats.ended.conversation).toBe(1);
    expect(stats.funnel.conversations).toBe(1);
  });

  it("leaves out every copy with the check off, and changes nothing when there are no copies", () => {
    const r = withoutOthersCopies(rows, copies, null);
    expect(r.startups.map((s) => s.id)).toEqual(["su_sola"]);
    expect(r.ended?.map((x) => x.introId)).toEqual(["in_s"]);
    expect(withoutOthersCopies(rows, new Map(), null)).toBe(rows);
  });
});
