/**
 * npx tsx scripts/quota-backfill.ts model=count ...  One-off: records requests already made today (before the shared
 * limiter existed, or by tools outside Patron) as limiter slots, so the per-day budget starts from the true number.
 * Slots are dated two minutes ago so they count for the day but not the current minute. Also takes today's
 * non-cached llm_calls rows into account: for each model it adds max(0, count - slots already recorded today).
 * `model=exhausted` marks a model out of quota until the next midnight Pacific.
 */
import "../src/core/env";
import { and, gte, sql } from "drizzle-orm";
import { db, closeDb, ready } from "../src/db/client";
import { llmModelState, llmSlots } from "../src/db/schema";
import { bucketOf, nextPacificMidnight, pacificDayStart, quotaStatus } from "../src/ai/gemini";
import { id } from "../src/core/ids";

async function main() {
  await ready();
  const dayStart = pacificDayStart();
  const want = new Map<string, number>();
  const ledger = (await db.execute(
    sql`select model, count(*)::int as n from llm_calls where not cached and created_at >= ${dayStart.toISOString()}::timestamptz group by model`,
  )) as unknown as Array<{ model: string; n: number }>;
  for (const r of ledger) want.set(bucketOf(r.model), (want.get(bucketOf(r.model)) ?? 0) + Number(r.n));
  for (const arg of process.argv.slice(2)) {
    const [m, v] = arg.split("=");
    if (v === "exhausted") {
      const until = new Date(nextPacificMidnight().getTime() + 60_000);
      await db
        .insert(llmModelState)
        .values({ model: bucketOf(m), exhaustedUntil: until, reason: "marked by quota-backfill (AI Studio showed the day spent)" })
        .onConflictDoUpdate({ target: llmModelState.model, set: { exhaustedUntil: until, reason: "marked by quota-backfill", updatedAt: new Date() } });
      continue;
    }
    want.set(bucketOf(m), Math.max(want.get(bucketOf(m)) ?? 0, Number(v)));
  }
  const have = await db
    .select({ model: llmSlots.model, n: sql<number>`count(*)::int` })
    .from(llmSlots)
    .where(and(gte(llmSlots.at, dayStart)))
    .groupBy(llmSlots.model);
  const at = new Date(Math.max(dayStart.getTime(), Date.now() - 120_000));
  for (const [model, n] of want) {
    const add = n - Number(have.find((h) => h.model === model)?.n ?? 0);
    if (add <= 0) continue;
    await db.insert(llmSlots).values(Array.from({ length: add }, () => ({ id: id("slot"), model, at })));
    console.log(`backfilled ${add} slot(s) for ${model}`);
  }
  console.table(await quotaStatus());
  await closeDb();
}
main();
