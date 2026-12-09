/**
 * Keeps a job going after the request that started it has answered.
 *
 * A profile build or a search outlives the click that starts it. On a laptop the Node process simply keeps
 * running it. On Vercel a function can be frozen or stopped once its response is sent, so the job is handed
 * to Next's `after()`, which tells the platform to wait for it (up to the page's `maxDuration`).
 *
 * Outside a request (scripts, tests) `after()` throws, and there is nothing to register with: the held promise
 * keeps the process busy until the job finishes, as before. Resolves once the job is registered, not when it
 * ends, so callers can await it before they return.
 */
export async function keepAlive(job: Promise<unknown>): Promise<void> {
  try {
    const { after } = await import("next/server");
    after(() => job.then(
      () => undefined,
      () => undefined,
    ));
  } catch {
    // Not inside a request scope.
  }
}
