/**
 * The Live room's choices that don't need a browser (src/components/admin/live-follow.ts): when the player starts
 * fresh, and which run to open after a poll. The room itself, its timers and a real search finishing while someone
 * watches are not exercised here.
 */
import { describe, expect, it } from "vitest";
import { playerKey, runToOpen } from "../../src/components/admin/live-follow";
import type { RunListItem } from "../../src/server/recorder";

const run = (runId: string, status: RunListItem["status"], startedAt: string): RunListItem => ({ runId, kind: "search", status, startedAt, finishedAt: status === "running" ? null : startedAt, student: null, startup: { id: "su_1", name: "Letta", isSample: true, copy: false }, role: { id: "role_1", title: "Data Engineer" } });

describe("playerKey", () => {
  it("changes when a run it is following finishes, so a fresh player replays it from the start", () => {
    const live = playerKey({ runId: "run_1", status: "running" }, 3);
    expect(playerKey({ runId: "run_1", status: "running" }, 3)).toBe(live);
    expect(playerKey({ runId: "run_1", status: "done" }, 3)).not.toBe(live);
    expect(playerKey({ runId: "run_1", status: "failed" }, 3)).not.toBe(live);
  });

  it("changes for a new run or a replay asked for again, and not for a finished run that is polled again", () => {
    const a = playerKey({ runId: "run_1", status: "done" }, 1);
    expect(playerKey({ runId: "run_1", status: "done" }, 1)).toBe(a);
    expect(playerKey({ runId: "run_2", status: "done" }, 1)).not.toBe(a);
    expect(playerKey({ runId: "run_1", status: "done" }, 2)).not.toBe(a);
  });
});

describe("runToOpen", () => {
  const old = run("run_old", "done", "2026-12-09T10:00:00Z");

  it("opens a run going now, unless it is already playing or the admin picked one", () => {
    const next = [run("run_live", "running", "2026-12-09T11:00:00Z"), old];
    expect(runToOpen([old], next, { runId: "run_old", running: false }, false)).toBe("run_live");
    expect(runToOpen([old], next, { runId: "run_live", running: true }, false)).toBeNull();
    expect(runToOpen([old], next, { runId: "run_old", running: false }, true)).toBeNull();
  });

  it("opens a search that started and finished between two polls", () => {
    const quick = run("run_quick", "done", "2026-12-09T11:00:00Z");
    expect(runToOpen([old], [quick, old], { runId: "run_old", running: false }, false)).toBe("run_quick");
    // Not again on the next poll, once it is in the list.
    expect(runToOpen([quick, old], [quick, old], { runId: "run_quick", running: false }, false)).toBeNull();
    expect(runToOpen([quick, old], [quick, old], { runId: "run_old", running: false }, false)).toBeNull();
  });

  it("opens a run that was going at the last poll and is done now, newest first", () => {
    const a = run("run_a", "running", "2026-12-09T11:00:00Z");
    const b = run("run_b", "running", "2026-12-09T11:01:00Z");
    expect(runToOpen([b, a, old], [{ ...b, status: "done" }, { ...a, status: "done" }, old], { runId: "run_old", running: false }, false)).toBe("run_b");
  });

  it("doesn't leave a run that is still being followed, or open a failed one", () => {
    const quick = run("run_quick", "done", "2026-12-09T11:00:00Z");
    expect(runToOpen([old], [quick, old], { runId: "run_following", running: true }, false)).toBeNull();
    expect(runToOpen([old], [run("run_bad", "failed", "2026-12-09T11:00:00Z"), old], { runId: "run_old", running: false }, false)).toBeNull();
  });

  it("opens a finished run when nothing is playing yet", () => {
    const quick = run("run_quick", "done", "2026-12-09T11:00:00Z");
    expect(runToOpen([], [quick], null, false)).toBe("run_quick");
  });
});
