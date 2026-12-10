/** The career office numbers leave out what the admin page removed, with everything hanging off it. No database. */
import { describe, expect, it } from "vitest";
import { computeOcsStats, withoutRemoved } from "../../src/server/ocs";

const t = (m: number) => new Date(Date.UTC(2026, 11, 9, 12, m));

function rows(removed: { student?: boolean; startup?: boolean }) {
  return {
    st: [
      { id: "stu_a", published: true, removedAt: removed.student ? t(50) : null },
      { id: "stu_b", published: true, removedAt: null },
    ],
    src: [
      { studentId: "stu_a", status: "read", readAllowed: true },
      { studentId: "stu_b", status: "read", readAllowed: true },
    ],
    ev: [{ studentId: "stu_a" }],
    su: [
      { id: "su_x", name: "Tallyloft", verified: true, removedAt: removed.startup ? t(50) : null },
      { id: "su_y", name: "Brightwell", verified: false, removedAt: null },
    ],
    ro: [
      { id: "ro_x", startupId: "su_x", type: "internship", status: "matched" },
      { id: "ro_y", startupId: "su_y", type: "full_time", status: "matched" },
    ],
    runs: [
      { id: "run_x", roleId: "ro_x", status: "done", startedAt: t(1), finishedAt: t(2), shortlisted: 2 },
      { id: "run_y", roleId: "ro_y", status: "done", startedAt: t(3), finishedAt: t(4), shortlisted: 1 },
    ],
    cands: [
      { matchRunId: "run_x", roleId: "ro_x", studentId: "stu_a", verdict: "shortlisted" },
      { matchRunId: "run_x", roleId: "ro_x", studentId: "stu_b", verdict: "shortlisted" },
      { matchRunId: "run_y", roleId: "ro_y", studentId: "stu_a", verdict: "shortlisted" },
    ],
    ins: [
      { id: "in_1", roleId: "ro_x", startupId: "su_x", studentId: "stu_b", status: "approved", stage: "conversation", requestedAt: t(5), respondedAt: t(6) },
      { id: "in_2", roleId: "ro_y", startupId: "su_y", studentId: "stu_a", status: "requested", stage: "none", requestedAt: t(7), respondedAt: null },
    ],
    chk: [{ introId: "in_1", side: "student", worthContinuing: true, createdAt: t(8) }],
    outs: [{ introId: "in_1", stage: "conversation", at: t(8) }],
  };
}

describe("career office numbers without removed rows", () => {
  it("counts everything when nothing is removed", () => {
    const s = computeOcsStats(withoutRemoved(rows({})));
    expect(s.students.signedUp).toBe(2);
    expect(s.startups.verified).toBe(1);
    expect(s.funnel.shortlisted).toBe(3);
    expect(s.funnel.introsRequested).toBe(2);
    expect(s.byStartup.map((b) => b.name).sort()).toEqual(["Brightwell", "Tallyloft"]);
  });

  it("leaves out a removed student, their cards and their intros", () => {
    const s = computeOcsStats(withoutRemoved(rows({ student: true })));
    expect(s.students.signedUp).toBe(1);
    expect(s.students.connectedWork).toBe(1);
    expect(s.funnel.shortlisted).toBe(1);
    expect(s.funnel.introsRequested).toBe(1);
  });

  it("takes a closed role out of the live counts and keeps its approved intro in the funnel", () => {
    const data = rows({});
    data.ro[0].status = "closed";
    const stats = computeOcsStats(withoutRemoved(data));
    expect(stats.roles).toEqual({ open: 0, matched: 1 });
    expect(stats.startups.active).toBe(1);
    expect(stats.funnel.approved).toBe(1);
  });

  it("leaves out a removed startup, its roles, searches, cards, intros, check-ins and outcomes", () => {
    const s = computeOcsStats(withoutRemoved(rows({ startup: true })));
    expect(s.startups.verified).toBe(0);
    expect(s.byStartup.map((b) => b.name)).toEqual(["Brightwell"]);
    expect(s.funnel.shortlisted).toBe(1);
    expect(s.funnel.introsRequested).toBe(1);
    expect(s.worthContinuing.yes).toBe(0);
    expect(s.recent.some((r) => r.text.includes("Tallyloft"))).toBe(false);
  });
});
