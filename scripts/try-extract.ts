/** npx tsx scripts/try-extract.ts <studentId> <title substring> [--name "Full Name"]  Re-runs extraction on stored artifacts and prints the items. */
import "../src/core/env";
import { and, eq, ilike } from "drizzle-orm";
import { db, closeDb } from "../src/db/client";
import { artifacts } from "../src/db/schema";
import { ai, spendSoFar } from "../src/ai/gemini";
import { extractArtifact } from "../src/profile/extract";

async function main() {
  const [sid, q] = process.argv.slice(2);
  const rows = await db.select().from(artifacts).where(and(eq(artifacts.studentId, sid), ilike(artifacts.title, `%${q}%`)));
  for (const a of rows) {
    const studentName = process.argv.includes("--name") ? process.argv[process.argv.indexOf("--name") + 1] : undefined;
    const art = { title: a.title, kind: a.kind, trust: a.trust, url: a.url, text: a.text, meta: a.meta ?? {}, studentName } as Parameters<typeof extractArtifact>[1];
    const res = await extractArtifact(ai, art);
    console.log(`\n=== ${a.title}: ${res.items.length} items, grounded ${res.grounded}/${res.proposed}`);
    for (const w of res.works) console.log(`  work: ${w.label} (${w.type}${w.org ? ", " + w.org : ""})`);
    for (const it of res.items) console.log(`  - [${it.kind} ${it.status}/${it.actor}] ${it.claim}\n      anon: ${it.anonClaim}\n      "${it.quote.slice(0, 140)}"  skills=${it.skills.join(",")} signals=${it.signals.join(",")}`);
    for (const d of res.dropped) console.log(`  x ${d.reason}: ${d.claim}`);
  }
  console.log(`[spend] $${(await spendSoFar()).toFixed(4)}`);
  await closeDb();
}
main();
