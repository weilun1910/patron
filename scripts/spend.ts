/** npm run spend  Prints Gemini spend so far by purpose and model, and per-model quota use (last minute, today). */
import "../src/core/env";
import { sql } from "drizzle-orm";
import { db, closeDb, ready } from "../src/db/client";
import { nextPacificMidnight, quotaStatus, spendSoFar } from "../src/ai/gemini";

async function main() {
  await ready();
  const rows = await db.execute(sql`
    select split_part(purpose, ':', 1) as purpose, model, count(*)::int as calls,
           sum(case when cached then 1 else 0 end)::int as cached,
           sum(case when ok then 0 else 1 end)::int as failed,
           round(sum(cost_usd)::numeric, 4)::float8 as usd
    from llm_calls group by 1, 2 order by usd desc`);
  console.table(rows);
  console.log(`[spend] total $${(await spendSoFar()).toFixed(4)} of cap $${process.env.GEMINI_SPEND_CAP_USD} (worked out from token counts at list prices; Google's billing page has the real charge)`);
  const q = await quotaStatus();
  console.log(`\nQuota (per quota bucket; the day resets ${nextPacificMidnight().toISOString()}):`);
  console.table(
    q.map((r) => ({
      model: r.model,
      "calls last minute": `${r.lastMinute} / ${r.rpm}`,
      "calls today": `${r.today} / ${r.rpd}`,
      exhausted: r.exhaustedUntil ? `until ${r.exhaustedUntil}` : r.today >= r.rpd ? "day budget spent" : "no",
    })),
  );
  await closeDb();
}
main();
