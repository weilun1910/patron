/**
 * npm run seed:students [-- <fixtureId> ...] [--concurrency=2] [--yes]
 *
 * Loads every fixture student (fixtures/students/<id>/student.json), syncs their sources and runs the full
 * profile build. Student ids are "stu_<fixtureId>" (e.g. stu_felix). Re-running is cheap: model calls are cached.
 *
 * Before building, prints an upper-bound estimate of model calls per student (every call a cache miss) against
 * what is left of today's free-tier quota. If it doesn't fit, it builds students in order (felix first) until the
 * remaining budget would run out, then stops and says to run again after the quota resets (midnight Pacific).
 * --yes builds everyone anyway (the limiter waits or fails over; calls past the day cap fail cleanly).
 */
import "../src/core/env";
import fs from "node:fs";
import path from "node:path";
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db, ready, closeDb } from "../src/db/client";
import { artifacts, evidence, graphEdges, graphNodes, profileRuns, sources, students } from "../src/db/schema";
import { StudentPreferences, type SourceKind } from "../src/core/types";
import { id } from "../src/core/ids";
import { buildProfile } from "../src/profile/build";
import { CHAINS, quotaStatus, rpdFor, spendSoFar, nextPacificMidnight } from "../src/ai/gemini";
import { chunkText } from "../src/profile/extract";

const ROOT = process.cwd();
const FIX = path.join(ROOT, "fixtures/students");

interface FixtureStudent {
  id: string;
  name: string;
  email: string;
  classYear: number;
  major: string;
  isSample: boolean;
  preferences?: Partial<StudentPreferences>;
  /**
   * `access: "private"` marks a sample private repo (its pack has `private: true` in the front matter). `review` says
   * whether its items go straight in as approved, or wait as pending so the check screen can be seen.
   */
  sources: Array<{ kind: SourceKind; label: string; locator: string; access?: "private"; review?: "approved" | "pending" }>;
}

function loadFixtures(only: string[], fictionalOnly = false): FixtureStudent[] {
  return fs
    .readdirSync(FIX)
    .filter((d) => fs.existsSync(path.join(FIX, d, "student.json")))
    .filter((d) => !only.length || only.includes(d))
    .filter((d) => !fictionalOnly || (
      JSON.parse(fs.readFileSync(path.join(FIX, d, "student.json"), "utf8")).isSample === true
      && !fs.existsSync(path.join(FIX, d, "private", "identity.json"))
    ))
    .sort((a, b) => (a === "felix" ? -1 : b === "felix" ? 1 : a.localeCompare(b)))
    .map((d) => {
      const s = JSON.parse(fs.readFileSync(path.join(FIX, d, "student.json"), "utf8")) as FixtureStudent;
      // A real student's identity lives in a gitignored private/identity.json; student.json carries a placeholder.
      const idFile = path.join(FIX, d, "private", "identity.json");
      const identity = fs.existsSync(idFile) ? (JSON.parse(fs.readFileSync(idFile, "utf8")) as Partial<Pick<FixtureStudent, "name" | "email">>) : {};
      return { ...s, ...(identity.name ? { name: identity.name } : {}), ...(identity.email ? { email: identity.email } : {}), id: s.id || d };
    });
}

/** Fixture-relative file locators become repo-relative so the readers can find them from any process. */
function resolveLocator(fixtureId: string, kind: SourceKind, locator: string): string {
  if (kind === "sample_pack" || kind === "pdf") {
    if (path.isAbsolute(locator) || locator.startsWith("fixtures/")) return locator;
    return path.posix.join("fixtures/students", fixtureId, locator);
  }
  return locator;
}

async function upsertStudent(f: FixtureStudent): Promise<string> {
  const sid = `stu_${f.id}`;
  const prefs = StudentPreferences.parse(f.preferences ?? {});
  await db
    .insert(students)
    .values({ id: sid, name: f.name, email: f.email, classYear: f.classYear, major: f.major, isSample: f.isSample !== false, published: true, autoApplyUpdates: false, preferences: prefs })
    .onConflictDoUpdate({ target: students.id, set: { name: f.name, email: f.email, classYear: f.classYear, major: f.major, isSample: f.isSample !== false, preferences: prefs } });

  const existing = await db.select().from(sources).where(eq(sources.studentId, sid));
  const want = f.sources.map((s) => ({ ...s, locator: resolveLocator(f.id, s.kind, s.locator) }));
  const keep: string[] = [];
  for (const s of want) {
    const match = existing.find((e) => e.kind === s.kind && e.locator === s.locator);
    const access = s.access === "private" ? "private" : "public";
    if (match) {
      keep.push(match.id);
      if (match.label !== s.label || match.access !== access) await db.update(sources).set({ label: s.label, access }).where(eq(sources.id, match.id));
    } else {
      const nid = id("src");
      await db.insert(sources).values({ id: nid, studentId: sid, kind: s.kind, label: s.label, locator: s.locator, readAllowed: true, status: "pending", access });
      keep.push(nid);
    }
  }
  const stale = existing.filter((e) => !keep.includes(e.id)).map((e) => e.id);
  if (stale.length) {
    const arts = await db.select({ id: artifacts.id }).from(artifacts).where(inArray(artifacts.sourceId, stale));
    if (arts.length) await db.delete(evidence).where(inArray(evidence.artifactId, arts.map((a) => a.id)));
    await db.delete(artifacts).where(inArray(artifacts.sourceId, stale));
    await db.delete(sources).where(inArray(sources.id, stale));
  }
  return sid;
}

/** Upper bound on model calls for one student: extraction per chunk, consolidation, summary + 2 fixes; embeddings separately. */
async function estimateCalls(f: FixtureStudent): Promise<{ text: number; embed: number }> {
  const sid = `stu_${f.id}`;
  const arts = await db.select({ text: artifacts.text }).from(artifacts).where(eq(artifacts.studentId, sid));
  let extract = 0;
  if (arts.length) for (const a of arts) extract += a.text.length >= 60 ? chunkText(a.text).length : 0;
  else extract = f.sources.reduce((n, s) => n + (s.kind === "url" ? 4 : 1), 0); // a hub page may link a few pages
  const evidenceGuess = Math.max(20, extract * 8);
  return { text: extract + 1 + 3, embed: Math.ceil(evidenceGuess / 100) + 1 };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--fictional-only") && !process.env.GEMINI_API_KEY) {
    throw new Error("Set GEMINI_API_KEY to build fictional profiles with the existing profile pipeline.");
  }
  await ready();
  const only = args.filter((a) => !a.startsWith("--"));
  const conc = Number(args.find((a) => a.startsWith("--concurrency="))?.split("=")[1] ?? 2);
  const force = args.includes("--yes");
  const t0 = Date.now();
  const spend0 = await spendSoFar();
  // A profile removed on the admin page stays removed: the seed neither rebuilds it nor brings it back.
  const removed = new Set((await db.select({ id: students.id }).from(students).where(isNotNull(students.removedAt))).map((r) => r.id));
  const loaded = loadFixtures(only, args.includes("--fictional-only"));
  const nonSampleIds = args.includes("--fictional-only")
    ? new Set((await db.select({ id: students.id }).from(students).where(eq(students.isSample, false))).map((s) => s.id))
    : new Set<string>();
  const all = loaded.filter((f) => !removed.has(`stu_${f.id}`) && !nonSampleIds.has(`stu_${f.id}`));
  const skipped = loaded.filter((f) => removed.has(`stu_${f.id}`)).map((f) => f.id);
  if (skipped.length) console.log(`[seed:students] skipping ${skipped.join(", ")}: removed on the admin page. Put them back there to seed them again.`);
  console.log(`[seed:students] ${all.length} fixture students: ${all.map((f) => f.id).join(", ")}`);

  // Budget: text calls draw on the fast chain's models (batch calls skip models with a daily cap under 100).
  const quota = await quotaStatus();
  const textModels = [...new Set([...CHAINS.fast, ...CHAINS.smart])].filter((m) => rpdFor(m) >= 100 && !m.startsWith("gemma"));
  const left = (m: string) => {
    const q = quota.find((x) => x.model === m);
    return q?.exhaustedUntil ? 0 : Math.max(0, rpdFor(m) - (q?.today ?? 0));
  };
  const textLeft = textModels.reduce((n, m) => n + left(m), 0);
  const embedModel = quota.find((q) => q.model.includes("embedding"))?.model;
  const embedLeft = embedModel ? left(embedModel) : Infinity;
  const est = await Promise.all(all.map(async (f) => ({ f, ...(await estimateCalls(f)) })));
  const totText = est.reduce((n, e) => n + e.text, 0);
  const totEmbed = est.reduce((n, e) => n + e.embed, 0);
  console.log(`[budget] estimated calls (upper bound, all cache misses): ${est.map((e) => `${e.f.id} ${e.text}+${e.embed}e`).join(", ")}`);
  console.log(`[budget] total ${totText} text calls + ${totEmbed} embedding calls; left today: ${textLeft} text (${textModels.map((m) => `${m} ${left(m)}`).join(", ")}), ${embedLeft} embedding. Quota resets ${nextPacificMidnight().toISOString()}.`);
  let fixtures = all;
  if (!force && (totText > textLeft || totEmbed > embedLeft)) {
    let t = 0;
    let e = 0;
    fixtures = [];
    for (const x of est) {
      if (t + x.text > textLeft || e + x.embed > embedLeft) break;
      t += x.text;
      e += x.embed;
      fixtures.push(x.f);
    }
    console.log(`[budget] does not fit today: building ${fixtures.map((f) => f.id).join(", ") || "nobody"} now; run again after the reset for the rest.`);
  } else console.log("[budget] fits in today's quota.");

  const results: Array<{ id: string; ok: boolean; stats?: Record<string, unknown>; error?: string }> = [];
  const queue = [...fixtures];
  await Promise.all(
    Array.from({ length: Math.min(conc, queue.length) }, async () => {
      while (queue.length) {
        const f = queue.shift()!;
        const sid = await upsertStudent(f);
        const runId = id("run");
        const lines: string[] = [];
        try {
          // Sample private repos marked "approved" skip the check screen (sample profiles can't be changed online).
          const approve = f.sources.filter((s) => s.access === "private" && s.review === "approved").map((s) => resolveLocator(f.id, s.kind, s.locator));
          const approvePrivate = approve.length ? (await db.select({ id: sources.id, locator: sources.locator }).from(sources).where(eq(sources.studentId, sid))).filter((r) => approve.includes(r.locator)).map((r) => r.id) : [];
          const stats = await buildProfile(sid, runId, { log: (s) => lines.push(s), allowFixtures: true, approvePrivate });
          if (args.includes("--fictional-only")) {
            await db.update(students).set({ published: true }).where(and(eq(students.id, sid), eq(students.isSample, true)));
          }
          console.log(`\n[${f.id}] done: ${stats.nodes} nodes, ${stats.edges} edges, ${stats.evidence} evidence, grounding ${(stats.groundingRate * 100).toFixed(1)}%, $${stats.costUsd}, ${(stats.ms / 1000).toFixed(0)}s\n${lines.join("\n")}`);
          results.push({ id: f.id, ok: true, stats });
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          console.log(`\n[${f.id}] FAILED: ${msg}\n${lines.join("\n")}`);
          results.push({ id: f.id, ok: false, error: msg });
        }
      }
    }),
  );

  // Totals across every seeded student.
  const sids = fixtures.map((f) => `stu_${f.id}`);
  const count = async (q: Promise<Array<{ n: number }>>) => Number((await q)[0]?.n ?? 0);
  const nArtifacts = await count(db.select({ n: sql<number>`count(*)::int` }).from(artifacts).where(inArray(artifacts.studentId, sids)));
  const nEvidence = await count(db.select({ n: sql<number>`count(*)::int` }).from(evidence).where(and(inArray(evidence.studentId, sids), isNotNull(evidence.workNodeId))));
  const nNodes = await count(db.select({ n: sql<number>`count(*)::int` }).from(graphNodes).where(inArray(graphNodes.studentId, sids)));
  const nEdges = await count(db.select({ n: sql<number>`count(*)::int` }).from(graphEdges).where(inArray(graphEdges.studentId, sids)));
  const proposed = results.reduce((a, r) => a + Number(r.stats?.proposed ?? 0), 0);
  const grounded = results.reduce((a, r) => a + Number(r.stats?.grounded ?? 0), 0);
  const spend = await spendSoFar();
  const summary = {
    students: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok).map((r) => `${r.id}: ${r.error}`),
    artifacts: nArtifacts,
    evidence: nEvidence,
    nodes: nNodes,
    edges: nEdges,
    groundingRate: proposed ? Math.round((grounded / proposed) * 1000) / 10 : null,
    spendThisRunUsd: Math.round((spend - spend0) * 10000) / 10000,
    spendTotalUsd: Math.round(spend * 10000) / 10000,
    minutes: Math.round((Date.now() - t0) / 600) / 100,
  };
  console.log(`\n[seed:students] ${JSON.stringify(summary, null, 2)}`);
  console.log(`[spend] total so far $${spend.toFixed(4)} (this run $${(spend - spend0).toFixed(4)})`);
  void profileRuns;
  await closeDb();
}

main().catch(async (e) => {
  console.error(e);
  await closeDb();
  process.exitCode = 1;
});
