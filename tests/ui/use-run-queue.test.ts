import { describe, expect, it } from "vitest";
import type { RunEvent } from "@/core/types";
import { enqueue } from "@/components/use-run";
import { reduceMatch } from "@/components/startup/match-funnel";

let seq = 0;
const ev = (type: string, data: Record<string, unknown> = {}): RunEvent => ({ runId: "run_test", seq: ++seq, type, data, at: new Date(0).toISOString() }) as RunEvent;
const types = (q: RunEvent[]) => q.map((e) => e.type);

describe("the playback queue in useRun", () => {
  it("adds a batch after what is waiting, and ends on run.finished or run.failed", () => {
    const waiting = [ev("run.started")];
    const a = enqueue(waiting, [ev("source.reading"), ev("source.done")]);
    expect(types(a.queue)).toEqual(["run.started", "source.reading", "source.done"]);
    expect(a.ended).toBe(false);
    expect(enqueue(a.queue, [ev("run.finished")]).ended).toBe(true);
    expect(enqueue([], [ev("run.failed", { message: "x" })]).ended).toBe(true);
  });

  it("a run.resumed drops everything waiting from before it, from earlier batches and from the same batch", () => {
    const waiting = [ev("source.reading"), ev("artifact.read")];
    const { queue, ended } = enqueue(waiting, [ev("evidence.found"), ev("run.resumed", { attempt: 2 }), ev("run.started"), ev("source.reading")]);
    expect(types(queue)).toEqual(["run.resumed", "run.started", "source.reading"]);
    expect(queue[0].data).toEqual({ attempt: 2 });
    expect(ended).toBe(false);
  });

  it("with two restarts in one batch, only the pass after the last one is kept", () => {
    const { queue } = enqueue([], [ev("run.started"), ev("run.resumed", { attempt: 2 }), ev("run.started"), ev("run.resumed", { attempt: 3 }), ev("run.started")]);
    expect(types(queue)).toEqual(["run.resumed", "run.started"]);
    expect(queue[0].data).toEqual({ attempt: 3 });
  });

  it("an ending from before the restart doesn't end the run; one after it does", () => {
    expect(enqueue([], [ev("run.failed"), ev("run.resumed"), ev("run.started")]).ended).toBe(false);
    expect(enqueue([], [ev("run.resumed"), ev("run.started"), ev("run.finished")]).ended).toBe(true);
  });

  it("a restart still waiting to be played is kept when the next batch has none", () => {
    const first = enqueue([ev("source.reading")], [ev("run.resumed"), ev("run.started")]);
    const second = enqueue(first.queue, [ev("source.reading")]);
    expect(types(second.queue)).toEqual(["run.resumed", "run.started", "source.reading"]);
  });

  it("a fresh visit to a run that was picked up plays only the new pass", () => {
    // What the first poll of a page opened after the restart gets: both passes, from seq 1.
    const both = [ev("run.started", { pool: 12 }), ev("filter.applied", { eligible: 8, filteredBy: {} }), ev("candidate.judging", { alias: "Candidate A" }), ev("run.resumed", { attempt: 2 }), ev("run.started", { pool: 12 })];
    const { queue } = enqueue([], both);
    // The hook hands the screen everything after the marker, from an empty list.
    const shown = queue.slice(1);
    expect(reduceMatch(shown)).toEqual(reduceMatch([both[4]]));
    expect(reduceMatch(shown).reading).toEqual([]);
  });
});
