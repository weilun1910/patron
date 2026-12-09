import { afterEach, describe, expect, it, vi } from "vitest";

// What `after()` was handed, so the tests can run it the way a host would once the response is sent.
const registered: Array<() => unknown> = [];

afterEach(() => {
  registered.length = 0;
  vi.doUnmock("next/server");
  vi.resetModules();
});

describe("keepAlive", () => {
  it("hands the job to after() inside a request, and the callback waits for the job", async () => {
    vi.doMock("next/server", () => ({ after: (cb: () => unknown) => void registered.push(cb) }));
    const { keepAlive } = await import("../../src/core/keep-alive");
    let finish!: () => void;
    const job = new Promise<void>((r) => (finish = r));
    await keepAlive(job);
    expect(registered).toHaveLength(1);

    let waited = false;
    const callback = Promise.resolve(registered[0]()).then(() => (waited = true));
    await new Promise((r) => setTimeout(r, 5));
    expect(waited).toBe(false);
    finish();
    await callback;
    expect(waited).toBe(true);
  });

  it("a job that fails does not make the after() callback throw", async () => {
    vi.doMock("next/server", () => ({ after: (cb: () => unknown) => void registered.push(cb) }));
    const { keepAlive } = await import("../../src/core/keep-alive");
    const job = Promise.reject(new Error("boom"));
    job.catch(() => {});
    await keepAlive(job);
    await expect(Promise.resolve(registered[0]())).resolves.toBeUndefined();
  });

  it("outside a request it resolves quietly and the job still runs", async () => {
    vi.doMock("next/server", () => ({
      after: () => {
        throw new Error("`after` was called outside a request scope.");
      },
    }));
    const { keepAlive } = await import("../../src/core/keep-alive");
    let ran = false;
    const job = Promise.resolve().then(() => (ran = true));
    await expect(keepAlive(job)).resolves.toBeUndefined();
    await job;
    expect(ran).toBe(true);
  });
});
