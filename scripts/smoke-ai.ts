/** npm run smoke:ai [fast|smart]  One real ai.json call, one ai.embed call, run events written and read back. */
import "../src/core/env";
import { z } from "zod";
import { ai, spendSoFar, trackCost, MODELS, cosine } from "../src/ai/gemini";
import { emit, eventsSince, flushEvents } from "../src/server/events";
import { id } from "../src/core/ids";
import { closeDb, ready } from "../src/db/client";

async function main() {
  await ready();
  const tier = (process.argv[2] as "fast" | "smart") || "fast";
  const t0 = Date.now();
  const { result, costUsd } = await trackCost(async () => {
    const out = await ai.json({
      purpose: "smoke",
      tier,
      system: "You extract facts. Reply in JSON.",
      prompt: "Text: 'I built a Swift app that matches calendars; 400 people use it.'\nReturn the skill and the user count.",
      schema: z.object({ skill: z.string(), users: z.number() }),
    });
    const vecs = await ai.embed(["built a calendar matching app in Swift", "Swift iOS calendar app", "wrote a poem about autumn"]);
    return { out, dims: vecs.map((v) => v.length), simClose: cosine(vecs[0], vecs[1]), simFar: cosine(vecs[0], vecs[2]) };
  });
  const runId = id("run");
  await emit(runId, "run.started", { kind: "smoke" });
  await emit(runId, "run.finished", { ok: true });
  await flushEvents(runId);
  const evs = await eventsSince(runId, 0);
  console.log(JSON.stringify({ tier, models: MODELS, result, costUsd, ms: Date.now() - t0, events: evs.map((e) => `${e.seq}:${e.type}`) }, null, 2));
  console.log(`[spend] total so far $${(await spendSoFar()).toFixed(4)}`);
  await closeDb();
}

main().catch(async (e) => {
  console.error(e);
  await closeDb();
  process.exitCode = 1;
});
