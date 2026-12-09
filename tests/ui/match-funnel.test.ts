import { describe, expect, it } from "vitest";
import type { RunEvent } from "@/core/types";
import { reduceMatch, settledFunnel } from "@/components/startup/match-funnel";

let seq = 0;
const ev = (type: string, data: Record<string, unknown> = {}): RunEvent => ({ runId: "run_test", seq: ++seq, type, data, at: new Date(0).toISOString() }) as RunEvent;

const full = () => [
  ev("run.started", { pool: 12 }),
  ev("filter.applied", { eligible: 8, filteredBy: { role_type: 3, stage: 1 } }),
  ev("retrieval.done", { kept: 5 }),
  ev("candidate.judging", { alias: "Candidate A" }),
  ev("candidate.judging", { alias: "Candidate B" }),
  ev("candidate.judged", { alias: "Candidate A", workFit: 3 }),
  ev("candidate.judged", { alias: "Candidate B", workFit: 1 }),
  ev("explain.writing", { alias: "Candidate A" }),
  ev("shortlist.ready", { shortlisted: 1 }),
  ev("run.finished", { shortlisted: 1 }),
];

describe("reduceMatch", () => {
  it("walks a whole search and ends on who was sent", () => {
    const s = reduceMatch(full());
    expect(s.phase).toBe("done");
    expect(s.pool).toBe(12);
    expect(s.eligible).toBe(8);
    expect(s.kept).toBe(5);
    expect(s.sent).toEqual(["Candidate A"]);
    expect(s.shortlisted).toBe(1);
    expect(s.reading).toEqual([]);
    expect(s.writing).toBeNull();
  });

  it("never steps backwards when an earlier step's event arrives late", () => {
    const s = reduceMatch([ev("run.started", { pool: 4 }), ev("retrieval.done", { kept: 2 }), ev("explain.writing", { alias: "Candidate A" }), ev("filter.applied", { eligible: 3, filteredBy: {} })]);
    expect(s.phase).toBe("writing");
    expect(s.eligible).toBe(3);
  });

  it("treats finished as final", () => {
    const s = reduceMatch([...full(), ev("run.failed", { message: "late" }), ev("candidate.judging", { alias: "Candidate C" })]);
    expect(s.phase).toBe("done");
    expect(s.message).toBeFalsy();
    expect(s.aliases).not.toContain("Candidate C");
  });

  it("clears the people in flight when a search fails", () => {
    const s = reduceMatch([ev("run.started", { pool: 4 }), ev("retrieval.done", { kept: 2 }), ev("candidate.judging", { alias: "Candidate A" }), ev("run.failed", { message: "Model busy" })]);
    expect(s.phase).toBe("failed");
    expect(s.reading).toEqual([]);
    expect(s.message).toBe("Model busy");
  });

  it("knows nobody was sent when the shortlist is empty", () => {
    const s = reduceMatch([ev("run.started", { pool: 4 }), ev("filter.applied", { eligible: 0, filteredBy: { role_type: 4 } }), ev("shortlist.ready", { shortlisted: 0 }), ev("run.finished", { shortlisted: 0 })]);
    expect(s.phase).toBe("done");
    expect(s.sent).toEqual([]);
    expect(s.eligible).toBe(0);
  });

  it("does not guess who was sent when the counts disagree", () => {
    const s = reduceMatch([ev("run.started", { pool: 4 }), ev("explain.writing", { alias: "Candidate A" }), ev("explain.writing", { alias: "Candidate B" }), ev("shortlist.ready", { shortlisted: 1 }), ev("run.finished", { shortlisted: 1 })]);
    expect(s.sent).toBeNull();
    expect(s.shortlisted).toBe(1);
  });
});

describe("settledFunnel", () => {
  it("rebuilds a finished search from its saved counts", () => {
    const s = settledFunnel({ pool: 12, eligible: 8, judged: 5, filteredBy: { stage: 4 } }, ["Candidate A", "Candidate B"]);
    expect(s.phase).toBe("done");
    expect(s.kept).toBe(5);
    expect(s.shortlisted).toBe(2);
    expect(s.sent).toEqual(["Candidate A", "Candidate B"]);
  });

  it("keeps what the search sent when someone has since withdrawn", () => {
    const s = settledFunnel({ pool: 12, eligible: 8, judged: 5, shortlisted: 2, filteredBy: {} }, ["Candidate B"]);
    expect(s.shortlisted).toBe(2);
    expect(s.sent).toEqual(["Candidate B"]);
    const none = settledFunnel({ pool: 12, eligible: 8, judged: 5, shortlisted: 1, filteredBy: {} }, []);
    expect(none.shortlisted).toBe(1);
    expect(none.sent).toEqual([]);
  });
});
