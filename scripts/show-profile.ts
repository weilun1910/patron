/** npx tsx scripts/show-profile.ts <studentId>  Prints a student's graph, evidence, summary and tips for review. */
import "../src/core/env";
import { closeDb } from "../src/db/client";
import { getAnonymizedPreview, getProfile, getStrengtheningTips } from "../src/profile/service";

async function main() {
  const sid = process.argv[2];
  if (!sid) throw new Error("usage: show-profile <studentId>");
  const p = await getProfile(sid);
  const ev = new Map(p.evidence.map((e) => [e.id, e]));
  const nodes = new Map(p.nodes.map((n) => [n.id, n]));
  console.log(`# ${p.student.name} (${p.student.major}, ${p.student.classYear})`);
  console.log(`sources: ${p.sources.map((s) => `${s.label} [${s.status}${s.error ? `: ${s.error}` : ""}]`).join(" | ")}`);
  for (const type of ["project", "experience", "writing", "course"]) {
    for (const n of p.nodes.filter((x) => x.type === type)) {
      const meta = n.meta as Record<string, unknown>;
      console.log(`\n## [${n.type}] ${n.label}  (${meta.trust}${meta.org ? `, org ${meta.org}` : ""}${meta.commitShare != null ? `, share ${meta.commitShare}` : ""})`);
      console.log(`   ${n.summary}`);
      for (const e of p.evidence.filter((x) => (meta.evidenceIds as string[] | undefined)?.includes(x.id))) {
        console.log(`   - ${e.claim}  [${e.kind}, ${e.trust}, ${e.status}/${e.actor}${e.claimKey ? `, ${e.claimKey.slice(3, 9)}` : ""}]`);
        console.log(`       "${e.quote.slice(0, 160).replace(/\n/g, " ")}"  @ ${e.locator}`);
      }
      const outs = p.edges.filter((x) => x.from === n.id).map((x) => `${nodes.get(x.to)?.label}(${x.strength})`);
      console.log(`   -> ${outs.join(", ")}`);
    }
  }
  for (const type of ["skill", "signal", "interest"]) {
    const list = p.nodes.filter((x) => x.type === type);
    console.log(`\n${type}s (${list.length}): ${list.map((n) => `${n.label}${(n.meta as Record<string, unknown>).unbacked ? "*" : ""}`).join(", ")}`);
  }
  const prev = await getAnonymizedPreview(sid);
  console.log(`\nHEADLINE: ${prev.headline}`);
  for (const b of prev.bullets) console.log(` * ${b}`);
  console.log("previews:");
  for (const e of prev.evidence) console.log(`   [${e.sourceType}] ${e.description}`);
  const tips = await getStrengtheningTips(sid);
  console.log("tips:");
  for (const t of tips) console.log(`   ${t.label}: ${t.reason} -> ${t.ask}`);
  console.log(`\ncounts: ${p.nodes.length} nodes, ${p.edges.length} edges, ${p.evidence.length} evidence; evidence by trust ${JSON.stringify(countBy(p.evidence.map((e) => e.trust)))}`);
  void ev;
  await closeDb();
}
function countBy(a: string[]) {
  return a.reduce<Record<string, number>>((m, k) => ((m[k] = (m[k] ?? 0) + 1), m), {});
}
main().catch(async (e) => {
  console.error(e);
  await closeDb();
  process.exitCode = 1;
});
