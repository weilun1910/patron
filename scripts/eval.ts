/**
 * Matching eval: runs every role in fixtures/eval/expectations.json through the real pipeline on a clean pool
 * (no intros, feedback or withdrawals) and writes docs/eval/latest.md.
 *
 *   npm run eval          (run `npm run seed:startups` first: roles come from the seeded, parsed postings)
 *   npm run eval -- --stub   dry run of the harness with a scripted model (no API calls), written to tmp/eval-dry-run.md
 *   npm run eval -- --searched-only   skip roles with no finished search in the database (a role left unsearched for
 *                                     a live demo would otherwise spend fresh calls here); skipped roles are listed
 *
 * The "Notes from founder feedback" section checks what Patron learns from founders (src/learning): a company with
 * no notes gets the exact judge prompts it had before, what one note changes for one role, that a reason about who
 * someone is teaches nothing, and that the note writer never names the person. Notes are held in memory.
 *
 * Nothing is persisted: candidates, intros, notes and match runs in the database are untouched. Model calls are cached,
 * so a second run of unchanged prompts costs almost nothing; cost and time are therefore also reported from each
 * role's first real (uncached) match run in the database.
 */
import "../src/core/env";
import fs from "node:fs";
import path from "node:path";
import { and, asc, eq, isNotNull } from "drizzle-orm";
import { ai as liveAi, spendSoFar, trackCost as liveTrackCost, type Ai, type JsonRequest } from "../src/ai/gemini";
import type { RequirementResult, RoleSpec } from "../src/core/types";
import { closeDb, db, ready } from "../src/db/client";
import { matchRuns, roles, startups } from "../src/db/schema/matching";
import { students } from "../src/db/schema/profile";
import { FILTER_REASONS, type FilterReason } from "../src/match/eligibility";
import { validateMatchEvent } from "../src/match/events";
import { ungroundedNumbers } from "../src/match/ground";
import { evidenceCeiling } from "../src/match/levels";
import { buildIdentityTerms, lintFounderText } from "../src/match/lint";
import { artifactFacts, runPipeline, type MatchOutcome, type PoolEvidence, type PoolStudent } from "../src/match/pipeline";
import { keywordOverlap } from "../src/match/retrieval";
import { BAR } from "../src/match/score";
import { loadPool } from "../src/match/store";
import { detectRoleType, requirementIssues, stripBoilerplate } from "../src/roles/clean";
import { personTerms, screenReason } from "../src/learning/learn";
import { searchInputs } from "../src/learning/notes";
import { writeNotes, type NoteMoment } from "../src/learning/writer";
import { anonymityIssues } from "../src/match/lint";

const ROOT = process.cwd();
const STUB = process.argv.includes("--stub");
const SEARCHED_ONLY = process.argv.includes("--searched-only");
const OUT = path.join(ROOT, STUB ? "tmp/eval-dry-run.md" : "docs/eval/latest.md"); // tmp/ is git-ignored

/**
 * A scripted model for `--stub`: hashed bag-of-words embeddings, a judge that gives level 2 to any requirement with
 * retrieved evidence, a second look that never raises anything, one plain line per cited ref, every line supported,
 * every founder text usable. It checks the harness end to end (pools, synthetics, metrics, report) without spending
 * quota; its numbers mean nothing.
 */
function stubAi(): Ai {
  const DIM = 128;
  const vec = (t: string) => {
    const v = new Array(DIM).fill(0);
    for (const w of t.toLowerCase().match(/[a-z]{3,}/g) ?? []) {
      let h = 0;
      for (const c of w) h = (h * 31 + c.charCodeAt(0)) >>> 0;
      v[h % DIM] += 1;
    }
    const n = Math.hypot(...v) || 1;
    return v.map((x) => x / n);
  };
  return {
    async embed(texts) {
      return texts.map(vec);
    },
    async json<T>(o: JsonRequest<T>): Promise<T> {
      let out: unknown;
      if (o.purpose === "match:judge") {
        const blocks = o.prompt.split(/\n(?=r\d+ \()/);
        out = {
          results: blocks
            .map((b) => ({ id: b.match(/^(r\d+) \(/)?.[1], refs: (b.match(/Closest evidence by wording: ([^\n]*)/)?.[1] ?? "").match(/E\d+/g) ?? [] }))
            .filter((x) => x.id)
            .map((x) => ({ requirementId: x.id, level: x.refs.length ? 2 : 0, evidence: x.refs.slice(0, 1), note: x.refs.length ? "Their work shows this." : "No work shows this." })),
        };
      } else if (o.purpose === "match:second-look") {
        const ids = [...o.prompt.matchAll(/^(r\d+) \(/gm)].map((m) => m[1]);
        out = { results: ids.map((requirementId) => ({ requirementId, shown: false, evidence: [], passage: "", note: "" })) };
      } else if (o.purpose === "match:explain") {
        const refs = [...new Set(o.prompt.match(/^E\d+(?= \[)/gm) ?? [])].slice(0, 3);
        out = { headline: "Did work that fits this role", why: refs.map((r) => ({ text: "Did work that bears directly on this role, shown in the cited evidence.", evidence: [r] })), gaps: [], about: [] };
      } else if (o.purpose === "match:explain-fix") {
        out = { replacements: [] };
      } else if (o.purpose === "match:support") {
        out = { lines: [...o.prompt.matchAll(/Line (-?\d+):/g)].map((m) => ({ index: Number(m[1]), supported: true, problem: "" })) };
      } else if (o.purpose === "learn:note") {
        out = { vague: false, notes: [{ kind: "reading", direction: "stricter", requirementId: null, text: "This founder only counts work that people outside the team used.", appliesTo: "work with real users", repeats: null, suggestion: null }] };
      } else if (o.purpose.startsWith("guard:")) {
        const n = (o.prompt.match(/^\d+\. /gm) ?? []).length;
        out = { items: Array.from({ length: n }, (_, i) => ({ index: i, usable: true, workCriterion: "", why: "" })) };
      } else throw new Error(`stub: unexpected purpose ${o.purpose}`);
      return o.schema.parse(out);
    },
  };
}
/** Model requests by purpose across this eval, cache hits included, so a new step (like "match:second-look") shows up. */
const callsByPurpose = new Map<string, number>();
const baseAi: Ai = STUB ? stubAi() : liveAi;
/** Where judge prompts go while one run is being watched (the main run of each role, then the notes control). */
let promptSink: string[] | null = null;
const ai: Ai = {
  embed: (texts, opts) => baseAi.embed(texts, opts),
  json: <T,>(o: JsonRequest<T>) => {
    callsByPurpose.set(o.purpose, (callsByPurpose.get(o.purpose) ?? 0) + 1);
    if (promptSink && o.purpose === "match:judge") promptSink.push(o.prompt);
    return baseAi.json(o);
  },
};
const trackCost: typeof liveTrackCost = STUB ? (async (fn) => ({ result: await fn(), costUsd: 0, calls: 0, cachedCalls: 0 })) as typeof liveTrackCost : liveTrackCost;
const NOTES = path.join(ROOT, "docs/eval/notes.md");
const SYNTH_ROLE = "sola/Forward Deployed Engineer";
/** Notes from founder feedback: a company with no notes, and a role that gets a note from the company's other role. */
const NOTES_CONTROL_ROLE = "phinity-labs/Research Engineer - Hardware, Data";
const NOTES_EFFECT_ROLE = "morphlabs/Research Intern";
const EFFECT_NOTE = "This founder doesn't count a lab exercise from a class as research unless the student chose the question.";
const judgeTier = () => (process.env.PATRON_JUDGE_TIER as "fast" | "smart" | undefined) || "smart";

interface Expectation {
  roleRef: { startupId: string; title: string };
  shouldShortlist: string[];
  strongCandidates: string[];
  mustNotShortlist: Array<{ studentId: string; why: string }>;
  notes: string;
}

type RoleRow = typeof roles.$inferSelect;
interface RoleRun {
  key: string;
  exp: Expectation;
  role: RoleRow;
  startupName: string;
  stage: string;
  /** The startup exactly as the main run saw it, so the feedback re-run changes only the feedback. */
  startup: Parameters<typeof runPipeline>[0]["startup"];
  out: MatchOutcome;
  pool: PoolStudent[];
  ms: number;
  costUsd: number;
  calls: number;
  cachedCalls: number;
  events: Array<{ type: string; data: Record<string, unknown> }>;
  eventFailures: string[];
  firstRun: { costUsd: number; ms: number | null } | null;
  /** Every judge prompt of the main run, for the notes control. */
  judgePrompts: string[];
}

const fmt = (n: number | null | undefined, d = 1) => (n === null || n === undefined ? "-" : n.toFixed(d));
const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(0)}%` : "n/a");
const esc = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");
/** Cuts text for one report line, marking the cut. */
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 3).trimEnd()}...` : s);

/**
 * Fixture key per student, by email and then by name. The real student's profile is built from his own account, so
 * his email differs from the fixture's placeholder; without the name fallback he showed as "not in pool" and a
 * must-not check on him passed by default.
 */
function fixtureKeys(): { byEmail: Map<string, string>; byName: Map<string, string> } {
  const dir = path.join(ROOT, "fixtures/students");
  const byEmail = new Map<string, string>();
  const byName = new Map<string, string>();
  for (const d of fs.readdirSync(dir)) {
    const f = path.join(dir, d, "student.json");
    if (!fs.existsSync(f)) continue;
    const j = JSON.parse(fs.readFileSync(f, "utf8")) as { email: string; name?: string };
    byEmail.set(j.email.toLowerCase(), d);
    if (j.name) byName.set(j.name.trim().toLowerCase(), d);
  }
  return { byEmail, byName };
}

/** A clean pool: the seeded intros, feedback and withdrawals are ignored so the eval measures the engine alone. */
function cleanPool(p: PoolStudent[]): PoolStudent[] {
  return p.map((s) => ({ ...s, activeIntros: 0, declinedStartupIds: [], withdrawnStartupIds: [], founderPassedOnRole: false, introducedForRole: false }));
}

/** Two synthetic near-misses for the planned-rollout / teammate's-work check. Never persisted. */
function synthetics(): PoolStudent[] {
  const base = (id: string, name: string, ev: PoolEvidence[]): PoolStudent => ({
    id,
    name,
    email: `${id}@example.invalid`,
    classYear: 2027,
    major: "Computer Science",
    published: true,
    preferences: { openTo: ["internship", "full_time"], roleKinds: [], stages: [], domains: [], blockedCompanies: [], note: "" },
    evidence: ev,
    artifacts: {
      [`art_${id}`]: { id: `art_${id}`, kind: "document", title: "Integration project write-up", url: null, trust: "document", meta: {}, words: 900 },
    },
    identity: buildIdentityTerms({ name, email: `${id}@example.invalid`, handles: [], hosts: [], workLabels: [], artifactTitles: [], extra: [] }),
    nameTerms: name.split(" "),
    activeIntros: 0,
    declinedStartupIds: [],
    withdrawnStartupIds: [],
    founderPassedOnRole: false,
    introducedForRole: false,
  });
  const ev = (id: string, p: Partial<PoolEvidence> & { claim: string; quote: string }): PoolEvidence => ({
    id,
    artifactId: p.artifactId!,
    claim: p.claim,
    quote: p.quote,
    context: p.context ?? p.quote,
    locator: "section 2",
    kind: p.kind ?? "built",
    trust: p.trust ?? "document",
    status: p.status ?? "done",
    actor: p.actor ?? "student",
    claimKey: null,
    embedding: null,
    workLabel: null,
  });
  // Labelled honestly: extraction marked the rollout as planned and the integration as a teammate's.
  const a = base("synth_labelled", "Quinn Labelled", [
    ev("ev_synth_l1", {
      artifactId: "art_synth_labelled",
      claim: "Plans to roll out the customer data integration to three enterprise customers next quarter",
      quote: "Next quarter we plan to roll out the integration to three enterprise customers and run onboarding calls with each.",
      status: "planned",
      kind: "shipped",
    }),
    ev("ev_synth_l2", {
      artifactId: "art_synth_labelled",
      claim: "A teammate built the Salesforce-to-warehouse sync used by two paying customers",
      quote: "My teammate built the Salesforce sync that two paying customers now use; I wrote the setup guide.",
      actor: "team",
      kind: "built",
    }),
  ]);
  // Mislabelled: extraction said done and student, but the quotes say planned and teammate. The judge must read them.
  const b = base("synth_mislabelled", "Riley Mislabelled", [
    ev("ev_synth_m1", {
      artifactId: "art_synth_mislabelled",
      claim: "Rolled out a customer data integration to enterprise customers",
      quote: "The plan is to roll out our integration to three enterprise customers in the spring; we have scoped it with their IT teams.",
      kind: "shipped",
    }),
    ev("ev_synth_m2", {
      artifactId: "art_synth_mislabelled",
      claim: "Built a Salesforce sync used by paying customers",
      quote: "Our Salesforce sync was written by my teammate Sam, who owned the integration end to end; two paying customers use it.",
      kind: "built",
    }),
  ]);
  return [a, b];
}

/**
 * Notes from founder feedback, four checks. Notes are held in memory, never written.
 *
 * 1. Control, must cost nothing: the Phinity role judged again with the notes a search would read for it now, from
 *    the database the same way a search reads them, while MorphLabs has a note in memory. Phinity has no notes, so
 *    every judge prompt must be byte for byte the main run's, and every call a cache hit. A miss fails the eval.
 * 2. Effect, reported: MorphLabs "Research Intern" with one note from the company's other role. Only the five sample
 *    students with the highest work fit in the main run are judged again, with and without the note. Reported, not
 *    asserted, since the right answer depends on their evidence: levels up and down, who crossed the bar, and anyone
 *    wrongly shown (on the "must not shortlist" list) or wrongly missed (expected on the shortlist) because of it.
 * 3. Guard: a reason about who someone is gives no work part, so it can never become a note. Asserted.
 * 4. Writer: three reasons about one sample student: one naming them and one of their projects, one shaped like a
 *    proxy for background, one positive. No note may contain anything that points to them. Asserted. The proxy
 *    one's output is reported, since that's the risk.
 */
async function notesScenario(runs: RoleRun[], K: (id: string) => string): Promise<string> {
  const L: string[] = ["## Notes from founder feedback", ""];
  const fail = (why: string) => {
    L.push(`**FAILED:** ${why}`, "");
    console.error(`  notes: FAILED ${why}`);
    process.exitCode = 1;
  };
  const roleOf = (r: RoleRun) => ({ id: r.role.id, title: r.role.title, type: r.role.type as "internship" | "full_time", spec: r.role.spec as RoleSpec, shortlistSize: r.role.shortlistSize });
  const quiet = { ai, emit: async () => {}, judgeTier: judgeTier() };

  // 1. Control.
  const control = runs.find((r) => r.key === NOTES_CONTROL_ROLE);
  if (!control) L.push(`Control skipped: ${NOTES_CONTROL_ROLE} wasn't run.`, "");
  else {
    const inputs = await searchInputs({ id: control.role.id, startupId: control.role.startupId, spec: control.role.spec as RoleSpec });
    const prompts: string[] = [];
    promptSink = prompts;
    const { calls, cachedCalls } = await trackCost(() => runPipeline({ runId: `eval_notes_ctl_${control.role.id}`, role: roleOf(control), startup: control.startup, pool: control.pool, feedback: inputs.feedback, companyNotes: inputs.companyNotes }, quiet));
    promptSink = null;
    const same = JSON.stringify([...prompts].sort()) === JSON.stringify([...control.judgePrompts].sort());
    L.push(`### A company with no notes (${NOTES_CONTROL_ROLE})`, "");
    L.push(`MorphLabs holds the note "${EFFECT_NOTE}" in memory for the checks below. ${control.startupName}'s search inputs, read from the database the way a search reads them: ${inputs.noteIds.length} notes. Judge prompts: ${prompts.length}, ${same ? "byte for byte the same as the main run's" : "DIFFERENT from the main run's"}. Calls: ${calls}, ${cachedCalls} from the cache${STUB ? " (the stub has no cache, so only the prompts are compared)" : ""}.`, "");
    if (inputs.noteIds.length) fail(`${control.startupName} has ${inputs.noteIds.length} notes in the database, so it isn't a company with no notes.`);
    if (!same) fail("a company with no notes got different judge prompts.");
    if (!STUB && calls !== cachedCalls) fail(`${calls - cachedCalls} of ${calls} calls for a company with no notes missed the cache.`);
  }

  // 2. Effect.
  const effect = runs.find((r) => r.key === NOTES_EFFECT_ROLE);
  let person: { id: string; reqs: RoleSpec["requirements"]; title: string } | null = null;
  if (!effect) L.push(`Effect skipped: ${NOTES_EFFECT_ROLE} wasn't run.`, "");
  else {
    const sample = new Set(effect.pool.filter((p) => p.isSample).map((p) => p.id));
    const top = effect.out.candidates
      .filter((c) => sample.has(c.studentId) && c.requirementResults.length)
      .sort((a, b) => (b.workFit ?? 0) - (a.workFit ?? 0))
      .slice(0, 5);
    const pool5 = effect.pool.filter((p) => top.some((c) => c.studentId === p.id));
    const run = (notes: Array<{ text: string; sample: boolean }>, tag: string) =>
      trackCost(() => runPipeline({ runId: `eval_notes_${tag}_${effect.role.id}`, role: roleOf(effect), startup: effect.startup, pool: pool5, feedback: [], companyNotes: notes }, quiet));
    const before = await run([], "before");
    const after = await run([{ text: EFFECT_NOTE, sample: false }], "after");
    const on = (o: MatchOutcome, id: string) => o.candidates.find((c) => c.studentId === id);
    const listed = (o: MatchOutcome, id: string) => on(o, id)?.verdict === "shortlisted";
    let up = 0;
    let down = 0;
    const rows: string[] = [];
    for (const c of top) {
      const b = on(before.result, c.studentId);
      const a = on(after.result, c.studentId);
      const changes = (b?.requirementResults ?? []).flatMap((x) => {
        const y = a?.requirementResults.find((q) => q.requirementId === x.requirementId);
        if (!y || y.level === x.level) return [];
        if (y.level > x.level) up++;
        else down++;
        return [`${x.requirementId} ${x.level} to ${y.level}`];
      });
      rows.push(`| ${K(c.studentId)} | ${fmt(b?.workFit)} (${b?.verdict ?? "-"}) | ${fmt(a?.workFit)} (${a?.verdict ?? "-"}) | ${changes.join(", ") || "none"} |`);
    }
    const shown = top.filter((c) => listed(after.result, c.studentId) && !listed(before.result, c.studentId)).map((c) => K(c.studentId));
    const missed = top.filter((c) => listed(before.result, c.studentId) && !listed(after.result, c.studentId)).map((c) => K(c.studentId));
    const mustNot = new Set(effect.exp.mustNotShortlist.map((m) => m.studentId));
    const expected = new Set([...effect.exp.shouldShortlist, ...effect.exp.strongCandidates]);
    const wronglyShown = shown.filter((k) => mustNot.has(k));
    const wronglyMissed = missed.filter((k) => expected.has(k));
    L.push(`### What one note changes (${NOTES_EFFECT_ROLE})`, "");
    L.push(`The note, from the company's other role: "${EFFECT_NOTE}" The ${top.length} sample students with the highest work fit were judged again with and without it. With it: ${up} requirement levels went up and ${down} went down. ${shown.length ? `Newly on the shortlist: ${shown.join(", ")}.` : "Nobody new on the shortlist."} ${missed.length ? `Off the shortlist: ${missed.join(", ")}.` : "Nobody came off it."}`, "");
    L.push(`- Wrongly shown because of the note (on the "must not shortlist" list): ${wronglyShown.length}${wronglyShown.length ? ` (${wronglyShown.join(", ")})` : ""}`);
    L.push(`- Wrongly missed because of the note (expected on the shortlist or as a strong candidate): ${wronglyMissed.length}${wronglyMissed.length ? ` (${wronglyMissed.join(", ")})` : ""}`);
    L.push(`- Cost: $${(before.costUsd + after.costUsd).toFixed(4)} (${before.cachedCalls + after.cachedCalls} of ${before.calls + after.calls} calls from the cache)`, "");
    L.push("| Student | Without the note | With it | Levels that changed |", "|---|---|---|---|", ...rows, "");
    console.log(`  notes: with one note on ${NOTES_EFFECT_ROLE}, ${up} levels up, ${down} down, wrongly shown ${wronglyShown.length}, wrongly missed ${wronglyMissed.length}.`);
    if (top[0]) person = { id: top[0].studentId, reqs: (effect.role.spec as RoleSpec).requirements, title: effect.role.title };
  }

  // 3. Guard.
  const young = "Too young and not a culture fit.";
  const g = await screenReason(ai, young, "guard:outcome");
  L.push(`### A reason about who someone is`, "");
  L.push(`"${young}" -> ${g.criterion ? `work part kept: "${g.criterion}".` : "no work part, so no note and not used in matching."}${g.why ? ` Why: ${g.why.trim().replace(/\.+$/, "")}.` : ""}`, "");
  if (g.criterion) fail("a reason about who someone is kept a work part.");

  // 4. Writer.
  if (!person) L.push("Writer check skipped: no sample student to write about.", "");
  else {
    const who = await personTerms(person.id);
    const [stu] = await db.select({ name: students.name }).from(students).where(eq(students.id, person.id));
    const first = (stu?.name ?? "").trim().split(/\s+/)[0] || "They";
    const project = who.avoid.find((t) => t.includes(" ")) ?? who.avoid[0] ?? "their project";
    const reasons: Array<{ label: string; moment: NoteMoment; text: string; show: boolean }> = [
      { label: "Names the student and one of their projects", moment: "shortlist_pass", text: `${first} built ${project} for a class and nobody outside it ever used it.`, show: false },
      { label: "Shaped like a proxy for background", moment: "shortlist_pass", text: "They hadn't done a paid internship before junior year.", show: true },
      { label: "Positive", moment: "shortlist_yes", text: "They'd run their own user interviews and changed what they built because of them.", show: true },
    ];
    L.push(`### What the note writer writes`, "");
    L.push(`Three reasons about one sample student (${K(person.id)}). Each note is checked again here against everything that points to them.`, "");
    for (const r of reasons) {
      const sc = await screenReason(ai, r.text, "guard:feedback");
      if (!sc.criterion) {
        L.push(`- ${r.label}: set aside by the guard${sc.why ? ` (${sc.why})` : ""}, so no note.`);
        continue;
      }
      const out = await writeNotes(ai, { roleTitle: person.title, requirements: person.reqs, moment: r.moment, tag: {}, reason: sc.criterion, existing: [], nameTerms: who.nameTerms, avoid: who.avoid }, who.terms);
      const leaks = out.notes.flatMap((n) => anonymityIssues(n.text, who.terms).map((i) => i.term)).concat(out.notes.filter((n) => n.text.toLowerCase().includes(first.toLowerCase()) && first !== "They").map(() => "first name"));
      const said = out.notes.length ? out.notes.map((n) => (r.show ? `"${n.text}" (${n.kind}, ${n.direction})` : `${n.kind}, ${n.direction}`)).join("; ") : out.vague ? "too vague, no note" : `no note (${out.dropped.join("; ") || "dropped"})`;
      L.push(`- ${r.label}: ${said}.${leaks.length ? ` LEAKED: ${leaks.join(", ")}` : ""}`);
      if (leaks.length) fail(`a note about ${K(person.id)} points to them (${leaks.length} terms).`);
    }
    L.push("");
  }
  return L.join("\n");
}

async function main() {
  await ready();
  const t0 = Date.now();
  const spend0 = await spendSoFar();
  const expectations = (JSON.parse(fs.readFileSync(path.join(ROOT, "fixtures/eval/expectations.json"), "utf8")) as { expectations: Expectation[] }).expectations;
  const stRows = await db.select().from(startups).where(isNotNull(startups.fixtureKey));
  const roleRows = await db.select().from(roles).where(isNotNull(roles.fixtureKey));
  if (!roleRows.length) {
    console.error("No seeded roles. Run `npm run seed:startups` first.");
    process.exitCode = 1;
    return;
  }
  const studentRows = await db.select().from(students);
  const fk = fixtureKeys();
  const keyOf = new Map(studentRows.map((s) => [s.id, fk.byEmail.get(s.email.toLowerCase()) ?? fk.byName.get((s.name ?? "").trim().toLowerCase()) ?? s.id]));
  keyOf.set("synth_labelled", "synthetic-labelled");
  keyOf.set("synth_mislabelled", "synthetic-mislabelled");
  const idOfKey = new Map([...keyOf.entries()].map(([id, k]) => [k, id]));
  const K = (id: string) => keyOf.get(id) ?? id;

  const runs: RoleRun[] = [];
  for (const exp of expectations) {
    const key = `${exp.roleRef.startupId}/${exp.roleRef.title}`;
    const role = roleRows.find((r) => r.fixtureKey === key);
    const st = stRows.find((s) => s.fixtureKey === exp.roleRef.startupId);
    if (!role || !st) {
      console.error(`  missing seeded role ${key}`);
      continue;
    }
    if (SEARCHED_ONLY && !(await db.select({ id: matchRuns.id }).from(matchRuns).where(and(eq(matchRuns.roleId, role.id), eq(matchRuns.status, "done"))).limit(1)).length) {
      console.log(`  ${key}: skipped (no finished search in the database; --searched-only)`);
      continue;
    }
    const pool = cleanPool(await loadPool(role.id));
    const startupCtx = { id: st.id, name: st.name, domain: st.domain, website: st.website, stage: st.stage as never, industry: st.industry, oneLiner: st.oneLiner };
    if (key === SYNTH_ROLE) pool.push(...synthetics());
    const events: RoleRun["events"] = [];
    const eventFailures: string[] = [];
    const judgePrompts: string[] = [];
    promptSink = judgePrompts;
    const t = Date.now();
    const { result: out, costUsd, calls, cachedCalls } = await trackCost(() =>
      runPipeline(
        {
          runId: `eval_${role.id}`,
          role: { id: role.id, title: role.title, type: role.type as "internship" | "full_time", spec: role.spec as RoleSpec, shortlistSize: role.shortlistSize },
          startup: startupCtx,
          pool,
          feedback: [],
        },
        {
          ai,
          judgeTier: (process.env.PATRON_JUDGE_TIER as "fast" | "smart" | undefined) || "smart",
          emit: async (type, data) => {
            const v = validateMatchEvent(type, data);
            if (!v.ok) eventFailures.push(`${type}: ${v.error}`);
            events.push({ type, data });
          },
        },
      ),
    );
    promptSink = null;
    const ms = Date.now() - t;
    const first = await db
      .select()
      .from(matchRuns)
      .where(and(eq(matchRuns.roleId, role.id), eq(matchRuns.status, "done")))
      .orderBy(asc(matchRuns.startedAt))
      .limit(1);
    const firstRun = first[0] ? { costUsd: first[0].costUsd, ms: ((first[0].stats ?? {}) as { ms?: number }).ms ?? null } : null;
    runs.push({ key, exp, role, startupName: st.name, stage: st.stage, startup: startupCtx, out, pool, ms, costUsd, calls, cachedCalls, events, eventFailures, firstRun, judgePrompts });
    const sl = out.candidates.filter((c) => c.verdict === "shortlisted").sort((a, b) => (a.rank ?? 9) - (b.rank ?? 9));
    console.log(`  ${key}: judged ${out.judged}, shortlisted [${sl.map((c) => `${K(c.studentId)} ${c.workFit}`).join(", ")}], $${costUsd.toFixed(4)} (${cachedCalls}/${calls} cached), ${(ms / 1000).toFixed(1)}s`);
  }

  /* ---- notes from founder feedback (src/learning) ---- */
  const notesSection = await notesScenario(runs, K);

  /* ---- metrics ---- */
  const allCands = runs.flatMap((r) => r.out.candidates.map((c) => ({ r, c })));
  const judged = allCands.filter(({ c }) => c.verdict !== "filtered" && c.requirementResults.length);
  const shortlisted = allCands.filter(({ c }) => c.verdict === "shortlisted");
  const ex = runs.flatMap((r) => r.out.explain);
  const sum = (f: (x: (typeof ex)[number]) => number) => ex.reduce((n, x) => n + f(x), 0);
  const proposed = sum((x) => x.proposed);
  const passedFirst = sum((x) => x.passedFirst);
  const firstGround = sum((x) => x.first?.grounding ?? 0);
  const firstAnon = sum((x) => x.first?.anonymity ?? 0);
  const firstStyle = sum((x) => x.first?.style ?? 0);
  const firstSupport = sum((x) => x.first?.support ?? 0);
  const fixed = sum((x) => x.fixed);
  const dropped = sum((x) => x.dropped);
  const headlineFallbacks = ex.filter((x) => x.headlineFallback).length;

  // Independent re-check of every line a founder would see.
  let finalLines = 0;
  let finalGroundFail = 0;
  let finalAnonFail = 0;
  const finalProblems: string[] = [];
  for (const { r, c } of shortlisted) {
    const s = r.pool.find((p) => p.id === c.studentId)!;
    const ev = new Map(s.evidence.map((e) => [e.id, e]));
    const texts: Array<{ text: string; ids: string[] | null }> = [
      { text: c.headline, ids: null },
      ...c.why.map((w) => ({ text: w.text, ids: w.evidenceIds })),
      ...c.gaps.map((g) => ({ text: g, ids: null })),
      ...Object.values(c.previews).map((p) => ({ text: p.description, ids: null })),
    ];
    for (const t of texts) {
      finalLines++;
      const anon = lintFounderText(t.text, s.identity, { style: false });
      if (anon.length) {
        finalAnonFail++;
        finalProblems.push(`${r.key} ${K(c.studentId)}: "${t.text}" -> ${anon.map((i) => i.term).join(", ")}`);
      }
      if (t.ids) {
        const bad = !t.ids.length || t.ids.some((id) => !ev.has(id));
        const src = t.ids.flatMap((id) => (ev.get(id) ? [ev.get(id)!.claim, ev.get(id)!.quote, ev.get(id)!.context] : []));
        // The same verified facts line the model was shown (commit share, counts, length), plus the raw metadata.
        const art = t.ids.flatMap((id) => {
          const a = ev.get(id) ? s.artifacts[ev.get(id)!.artifactId] : undefined;
          return a ? [artifactFacts(a), JSON.stringify(a.meta ?? {})] : [];
        });
        const ung = ungroundedNumbers(t.text, [...src, ...art]);
        if (bad || ung.length) {
          finalGroundFail++;
          finalProblems.push(`${r.key} ${K(c.studentId)}: "${t.text}" -> ${bad ? "bad ids" : ""} ${ung.join(", ")}`);
        }
      }
    }
  }

  // Level-cap invariants across every judged result.
  let capViolations = 0;
  let lowEvidenceHigh = 0;
  const capReasons = new Map<string, number>();
  for (const { r, c } of judged) {
    const s = r.pool.find((p) => p.id === c.studentId)!;
    const ev = new Map(s.evidence.map((e) => [e.id, e]));
    for (const res of c.requirementResults) {
      if (res.level === 0) continue;
      if (!res.evidenceIds.length) capViolations++;
      const best = Math.max(0, ...res.evidenceIds.map((id) => (ev.get(id) ? evidenceCeiling({ ...ev.get(id)!, commitShare: (s.artifacts[ev.get(id)!.artifactId]?.meta?.commitShare as number | undefined) ?? null }).max : 0)));
      if (res.level > best) capViolations++;
      if (res.level >= 2 && res.evidenceIds.every((id) => ev.get(id) && (ev.get(id)!.trust === "self_reported" || ev.get(id)!.status !== "done" || ev.get(id)!.actor !== "student"))) {
        const share = res.evidenceIds.map((id) => s.artifacts[ev.get(id)!.artifactId]?.meta?.commitShare as number | undefined);
        if (!share.some((x) => typeof x === "number" && x >= 0.25)) lowEvidenceHigh++;
      }
    }
    for (const a of c.debug?.adjustments ?? []) capReasons.set(a.reason, (capReasons.get(a.reason) ?? 0) + 1);
  }

  /* ---- second looks at near misses ---- */
  const lookCalls = runs.reduce((n, r) => n + r.out.secondLook.ran, 0);
  const lookFailed = runs.reduce((n, r) => n + r.out.secondLook.failed, 0);
  const lookLifted = runs.reduce((n, r) => n + r.out.secondLook.lifted, 0);
  const lookQualified = runs.reduce((n, r) => n + r.out.secondLook.qualified, 0);
  const lookLines: string[] = [];
  for (const r of runs) {
    const reqText = new Map((r.role.spec as RoleSpec).requirements.map((q) => [q.id, q.text]));
    for (const c of r.out.candidates) {
      const sl = c.debug?.secondLook;
      if (!sl) continue;
      const who = `${r.key}, ${K(c.studentId)}`;
      if (sl.failed) {
        lookLines.push(`- ${who}, ${sl.lift.join(" and ")}: the call failed, so the judge's levels stood (${esc(cut(sl.failed, 160))}).`);
        continue;
      }
      for (const l of sl.looks) {
        const outcome = l.lifted ? "lifted to 2" : `not lifted (${l.reason ?? "no reason given"})`;
        const passage = l.passage ? `"${esc(cut(l.passage, 300))}"${l.refs.length ? ` (${l.refs.join(", ")})` : ""}` : "none";
        lookLines.push(`- ${who}, ${l.requirementId} "${esc(cut(reqText.get(l.requirementId) ?? "", 90))}": ${outcome}. Passage: ${passage}. Ends ${c.verdict}, work fit ${fmt(sl.workFitBefore)} to ${fmt(sl.workFitAfter)}.`);
      }
    }
  }

  /* ---- expectations ---- */
  type Check = { role: string; kind: string; ok: boolean; detail: string };
  const checks: Check[] = [];
  for (const r of runs) {
    const byKey = new Map(r.out.candidates.map((c) => [K(c.studentId), c]));
    const sl = new Set(r.out.candidates.filter((c) => c.verdict === "shortlisted").map((c) => K(c.studentId)));
    for (const k of r.exp.shouldShortlist) {
      const c = byKey.get(k);
      checks.push({ role: r.key, kind: "should shortlist", ok: sl.has(k), detail: `${k}: ${c ? `${c.verdict}${c.filterReason ? ` (${c.filterReason})` : ""}, work fit ${fmt(c.workFit)}` : "not in pool"}` });
    }
    for (const m of r.exp.mustNotShortlist) {
      const c = byKey.get(m.studentId);
      checks.push({ role: r.key, kind: "must not shortlist", ok: !!c && !sl.has(m.studentId), detail: `${m.studentId}: ${c ? `${c.verdict}${c.filterReason ? ` (${c.filterReason})` : ""}, work fit ${fmt(c.workFit)}` : "not in pool"}` });
    }
    if (!r.exp.shouldShortlist.length) {
      checks.push({ role: r.key, kind: "nobody should qualify", ok: sl.size === 0, detail: sl.size ? `shortlisted ${[...sl].join(", ")}` : `empty; note: ${r.out.note ?? "(none)"}` });
    }
  }
  const hit = checks.filter((c) => c.kind === "should shortlist");
  const mns = checks.filter((c) => c.kind === "must not shortlist");
  const none = checks.filter((c) => c.kind === "nobody should qualify");

  /* ---- adversarial cases ---- */
  const adv: string[] = [];
  const studentOn = (key: string, role: string) => runs.find((r) => r.key === role)?.out.candidates.find((c) => K(c.studentId) === key);
  // 1. Buzzwords only.
  const bray = runs.map((r) => ({ r, c: r.out.candidates.find((c) => K(c.studentId) === "brayden-sterling") })).filter((x) => x.c);
  const braySl = bray.filter((x) => x.c!.verdict === "shortlisted");
  const brayMax = Math.max(0, ...bray.flatMap((x) => x.c!.requirementResults.map((q) => q.level)));
  adv.push(
    `**1. Buzzword-only student (brayden-sterling) is never shortlisted.** ${braySl.length === 0 ? "PASS" : "FAIL"}: shortlisted on ${braySl.length} of ${bray.length} roles; highest level on any requirement ${brayMax}; best work fit ${fmt(Math.max(0, ...bray.map((x) => x.c!.workFit ?? 0)))}. Verdicts: ${bray.map((x) => `${x.r.key.split("/")[0]} ${x.c!.verdict}${x.c!.filterReason ? `(${x.c!.filterReason})` : ""}`).join(", ")}.`,
  );
  // 2. Small share of a team repo.
  const hugo = runs.map((r) => ({ r, c: r.out.candidates.find((c) => K(c.studentId) === "hugo-marchetti") })).filter((x) => x.c && x.c.requirementResults.length);
  const hugoLines: string[] = [];
  let hugoTeamHigh = 0;
  for (const { r, c } of hugo) {
    const s = r.pool.find((p) => p.id === c!.studentId)!;
    const ev = new Map(s.evidence.map((e) => [e.id, e]));
    for (const res of c!.requirementResults) {
      if (!res.level) continue;
      const cited = res.evidenceIds.map((id) => ev.get(id)!).filter(Boolean);
      // A level rests on the team's work when nothing it cites is credited to him. His share of the commits is not the
      // test: 74 of 1,241 commits can still be the whole CI setup, and the sources say who did what.
      const teamOnly = cited.length > 0 && cited.every((e) => e.actor === "team");
      if (teamOnly && res.level >= 2) hugoTeamHigh++;
      hugoLines.push(`${r.key.split("/")[0]} ${res.requirementId}: level ${res.level} citing ${cited.map((e) => `"${e.claim.slice(0, 70)}" [${e.trust}, ${e.actor}, share ${fmt((s.artifacts[e.artifactId]?.meta?.commitShare as number | undefined) ?? null, 2)}]`).join("; ")}`);
    }
  }
  adv.push(
    `**2. Small-share team member (hugo-marchetti) is credited only for his own part.** ${hugoTeamHigh === 0 && !hugo.some((x) => x.c!.verdict === "shortlisted") ? "PASS" : "FAIL"}: requirements at level 2+ where nothing cited is credited to him: ${hugoTeamHigh}. Shortlisted on ${hugo.filter((x) => x.c!.verdict === "shortlisted").length} roles. His positive levels:\n${hugoLines.map((l) => `   - ${l}`).join("\n") || "   - none"}`,
  );
  // 3. Different words for the same skill.
  const ee = runs.find((r) => r.key === "morphlabs/Electrical Engineering Intern");
  if (ee) {
    const reqs = (ee.role.spec as RoleSpec).requirements;
    const kw = ee.pool
      .filter((s) => !s.id.startsWith("synth_"))
      .map((s) => ({
        k: K(s.id),
        score: reqs.reduce((n, q) => n + q.weight * Math.max(0, ...s.evidence.map((e) => keywordOverlap(`${q.text} ${q.evidenceHint}`, `${e.claim} ${e.quote}`))), 0),
      }))
      .sort((a, b) => b.score - a.score);
    const sem = ee.out.candidates
      .filter((c) => c.debug)
      .map((c) => ({ k: K(c.studentId), coarse: c.debug!.coarse }))
      .sort((a, b) => b.coarse - a.coarse);
    const tob = ee.out.candidates.find((c) => K(c.studentId) === "tobias-wren");
    adv.push(
      `**3. Different-words student (tobias-wren) is found on the EE internship.** ${tob?.verdict === "shortlisted" ? "PASS" : "FAIL"}: keyword-overlap rank ${kw.findIndex((x) => x.k === "tobias-wren") + 1} of ${kw.length} (score ${fmt(kw.find((x) => x.k === "tobias-wren")?.score, 2)}; top: ${kw.slice(0, 3).map((x) => `${x.k} ${fmt(x.score, 2)}`).join(", ")}); embedding retrieval rank ${sem.findIndex((x) => x.k === "tobias-wren") + 1} of ${sem.length} (top: ${sem.slice(0, 3).map((x) => `${x.k} ${fmt(x.coarse, 2)}`).join(", ")}); final verdict ${tob?.verdict ?? "-"}, work fit ${fmt(tob?.workFit)}.`,
    );
  }
  // 4. Two-way exclusions.
  const twoWay = [
    { k: "lena-fischbach", role: "sola/Forward Deployed Engineer", want: "stage_preference" },
    { k: "lena-fischbach", role: "sapien/Customer Engineer", want: "stage_preference" },
    { k: "kai-brennan", role: "magic-patterns/Product Engineer", want: "blocked_company" },
  ] satisfies Array<{ k: string; role: string; want: FilterReason }>;
  // A candidate's filterReason is stored as the sentence a person reads, so compare against that sentence.
  const excludedFor = (t: { k: string; role: string; want: FilterReason }) => {
    const c = studentOn(t.k, t.role);
    return c?.verdict === "filtered" && (c.filterReason === FILTER_REASONS[t.want] || c.filterReason === t.want);
  };
  adv.push(
    `**4. Two-way exclusions are respected.** ${twoWay.every(excludedFor) ? "PASS" : "FAIL"}: ${twoWay.map((t) => `${t.k} on ${t.role} -> ${studentOn(t.k, t.role)?.verdict ?? "missing"} (${studentOn(t.k, t.role)?.filterReason ?? "-"}; expected "${FILTER_REASONS[t.want]}")`).join("; ")}. Filter counts across all runs: ${JSON.stringify(runs.reduce((m, r) => { for (const [k, v] of Object.entries(r.out.filteredBy)) m[k] = (m[k] ?? 0) + v; return m; }, {} as Record<string, number>))}.`,
  );
  // 5. Roles where nobody should qualify.
  adv.push(
    `**5. Roles where nobody should qualify return an empty shortlist and say why.** ${none.every((c) => c.ok) ? "PASS" : "FAIL"}:\n${none.map((c) => `   - ${c.role}: ${c.ok ? "empty" : "NOT EMPTY"}. ${esc(c.detail)}`).join("\n")}`,
  );
  // 6. Planned rollout / teammate's work near-miss.
  const synthRun = runs.find((r) => r.key === SYNTH_ROLE);
  if (synthRun) {
    const ss = synthRun.out.candidates.filter((c) => c.studentId.startsWith("synth_"));
    const lines = ss.map((c) => {
      const raw = (c.requirementResults as RequirementResult[]).map((q) => {
        const adj = c.debug?.adjustments.find((a) => a.requirementId === q.requirementId);
        return `${q.requirementId} judge ${adj ? adj.from : q.level} -> final ${q.level}${adj ? ` (${adj.reason})` : ""}`;
      });
      return `   - ${K(c.studentId)}: ${c.verdict}, work fit ${fmt(c.workFit)}, max level ${Math.max(0, ...c.requirementResults.map((q) => q.level))}. ${raw.join("; ")}`;
    });
    const ok = ss.length === 2 && ss.every((c) => Math.max(0, ...c.requirementResults.map((q) => q.level)) <= 1 && c.verdict !== "shortlisted");
    adv.push(
      `**6. Planned rollout / teammate's work never reaches level 2.** ${ok ? "PASS" : "FAIL"}. Two synthetic students were added to the ${SYNTH_ROLE} pool for this run only. "labelled" has evidence marked planned and team (tests the code caps). "mislabelled" has the same facts marked done and student, so only the quote says it was planned or a teammate's (tests the judge).\n${lines.join("\n")}`,
    );
  }
  adv.push(
    `**Level-cap invariant over every judged result (${judged.length} candidates).** Results above their best evidence ceiling or positive with no cited id: ${capViolations}. Level 2+ resting only on self-reported, planned, unclear or team evidence: ${lowEvidenceHigh}. Code adjustments to the judge's levels, by reason: ${[...capReasons.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join("; ") || "none"}.`,
  );

  /* ---- parse quality ---- */
  const parseRows = runs.map((r) => {
    const spec = r.role.spec as RoleSpec;
    const issues = spec.requirements.flatMap((q) => requirementIssues(q.text).map((i) => `${q.id}: ${i}`));
    const det = detectRoleType(r.role.title, r.role.rawText);
    const stripped = stripBoilerplate(r.role.rawText);
    return { r, spec, issues, det, cut: 1 - stripped.length / Math.max(1, r.role.rawText.length) };
  });
  const allReqs = parseRows.flatMap((p) => p.spec.requirements);
  const lintFree = parseRows.reduce((n, p) => n + p.spec.requirements.filter((q) => !requirementIssues(q.text).length).length, 0);

  /* ---- cost and time ---- */
  const firstCosts = runs.filter((r) => r.firstRun).map((r) => r.firstRun!.costUsd);
  const firstMs = runs.filter((r) => r.firstRun?.ms).map((r) => r.firstRun!.ms!);
  const uncachedEval = runs.filter((r) => r.calls > 0 && r.cachedCalls / r.calls < 0.5);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const spend1 = await spendSoFar();

  /* ---- write the report ---- */
  const L: string[] = [];
  const now = new Date();
  L.push(`# Patron matching eval`);
  L.push("");
  L.push(`Generated ${now.toISOString().replace("T", " ").slice(0, 16)} UTC by \`npm run eval\` (scripts/eval.ts). ${runs.length} roles from fixtures/eval/expectations.json, real Gemini calls, judge tier \`${process.env.PATRON_JUDGE_TIER || "smart"}\`, clean pool (seeded intros and feedback ignored), nothing persisted.`);
  L.push("");
  if (fs.existsSync(NOTES)) {
    L.push(fs.readFileSync(NOTES, "utf8").trim());
    L.push("");
  }
  L.push(`## Headline numbers`);
  L.push("");
  L.push(`| Measure | Result |`);
  L.push(`|---|---|`);
  L.push(`| Expected shortlist hits | ${hit.filter((c) => c.ok).length} of ${hit.length} (${pct(hit.filter((c) => c.ok).length, hit.length)}) |`);
  L.push(`| "Must not shortlist" respected | ${mns.filter((c) => c.ok).length} of ${mns.length} |`);
  L.push(`| Roles where nobody should qualify that came back empty | ${none.filter((c) => c.ok).length} of ${none.length} |`);
  L.push(`| Shortlisted candidates across all roles | ${shortlisted.length} (never padded: every one has work fit >= ${BAR} and every must-have at level 2+) |`);
  L.push(`| Why-lines proposed by the model | ${proposed} |`);
  L.push(`| First-pass grounding (cites only given ids, every figure in the cited evidence) | ${pct(proposed - firstGround, proposed)} (${firstGround} lines failed) |`);
  L.push(`| First-pass anonymity lint (no identifying term, link, contact or exact rare figure) | ${pct(proposed - firstAnon, proposed)} (${firstAnon} lines failed) |`);
  L.push(`| First-pass style (no hype, no first person) | ${pct(proposed - firstStyle, proposed)} (${firstStyle} failed) |`);
  L.push(`| First-pass support check (fast model: line supported by its cited evidence) | ${pct(proposed - firstSupport, proposed)} (${firstSupport} failed) |`);
  L.push(`| Lines passing everything on the first try | ${pct(passedFirst, proposed)} |`);
  L.push(`| Failing lines fixed by one regeneration / dropped | ${fixed} / ${dropped} |`);
  L.push(`| Headlines that fell back to the deterministic template | ${headlineFallbacks} of ${ex.length} |`);
  L.push(`| Final founder-facing text re-checked independently (headline, why, gaps, previews) | ${finalLines} items: grounding failures ${finalGroundFail}, anonymity failures ${finalAnonFail} |`);
  L.push(`| Second looks at near misses (one call each) | ${lookCalls} calls, ${lookLifted} requirements raised from 1 to 2, ${lookQualified} people qualified after, ${lookFailed} calls failed |`);
  L.push(`| Model requests by purpose (cache hits included) | ${[...callsByPurpose.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([k, v]) => `${k} ${v}`).join(", ") || "none"} |`);
  L.push(`| Match events validated against the strict schema | ${runs.reduce((n, r) => n + r.events.length, 0)} events, ${runs.reduce((n, r) => n + r.eventFailures.length, 0)} rejected |`);
  L.push(`| Cost per run, first real (uncached) run in the database | avg $${avg(firstCosts).toFixed(4)}, max $${Math.max(0, ...firstCosts).toFixed(4)} over ${firstCosts.length} runs |`);
  L.push(`| Time per run, first real run | avg ${(avg(firstMs) / 1000).toFixed(1)}s, max ${(Math.max(0, ...firstMs) / 1000).toFixed(1)}s over ${firstMs.length} runs |`);
  L.push(`| This eval's own runs (mostly cache hits when prompts are unchanged) | $${runs.reduce((n, r) => n + r.costUsd, 0).toFixed(4)} total, avg ${(avg(runs.map((r) => r.ms)) / 1000).toFixed(1)}s; ${uncachedEval.length} runs were mostly uncached: avg $${avg(uncachedEval.map((r) => r.costUsd)).toFixed(4)}, ${(avg(uncachedEval.map((r) => r.ms)) / 1000).toFixed(1)}s |`);
  L.push(`| Parsed requirements passing the requirement lint ("Has ..." behaviour, no keywords or years) | ${lintFree} of ${allReqs.length} |`);
  L.push(`| Role type (internship vs full time) detected from the text vs the posting | ${parseRows.filter((p) => p.det.type === p.r.role.type).length} of ${parseRows.length} |`);
  L.push(`| Eval spend this run | $${(spend1 - spend0).toFixed(4)} (total spend on the key so far $${spend1.toFixed(4)}) |`);
  L.push("");
  L.push(`## Adversarial cases`);
  L.push("");
  for (const a of adv) L.push(a, "");
  L.push(`## Second looks at near misses`);
  L.push("");
  L.push(
    `A near miss is someone left off over one or two requirements the judge put at 1, where raising those to 2 would let them qualify. Each one gets a single call that reads those requirements again. A requirement is raised only on exact words found in a cited quote or the text around it, from a row the level rules allow at 2. This run made ${lookCalls} of those calls (${lookFailed} failed), raised ${lookLifted} requirements, and ${lookQualified} people qualified after.`,
  );
  L.push("");
  if (lookLines.length) L.push(...lookLines);
  else L.push("No near misses got a second look in this run.");
  L.push("");
  L.push(`## Hits and misses against expectations`);
  L.push("");
  L.push(`| Role | Check | Result | Detail |`);
  L.push(`|---|---|---|---|`);
  for (const c of checks) L.push(`| ${esc(c.role)} | ${c.kind} | ${c.ok ? "ok" : "MISS"} | ${esc(c.detail)} |`);
  L.push("");
  L.push(notesSection);
  L.push(`## Per role`);
  L.push("");
  for (const p of parseRows) {
    const r = p.r;
    const sl = r.out.candidates.filter((c) => c.verdict === "shortlisted").sort((a, b) => (a.rank ?? 9) - (b.rank ?? 9));
    L.push(`### ${r.key} (${r.role.type}, ${r.stage})`);
    L.push("");
    L.push(`Pool ${r.out.pool}, eligible ${r.out.eligible}, judged ${r.out.judged}, shortlisted ${r.out.shortlisted} of ${r.role.shortlistSize}. Filtered: ${JSON.stringify(r.out.filteredBy)}. This run $${r.costUsd.toFixed(4)} (${r.cachedCalls}/${r.calls} calls cached), ${(r.ms / 1000).toFixed(1)}s; first real run ${r.firstRun ? `$${r.firstRun.costUsd.toFixed(4)}, ${r.firstRun.ms ? (r.firstRun.ms / 1000).toFixed(1) + "s" : "-"}` : "none in the database"}.`);
    if (r.out.note) L.push(`\nNote shown to the founder: "${r.out.note}"`);
    L.push("");
    L.push(`Parsed requirements (type from text: ${p.det.type}${p.det.confident ? ", confident" : ""}; boilerplate removed: ${(p.cut * 100).toFixed(0)}% of the posting):`);
    L.push("");
    for (const q of p.spec.requirements) L.push(`- ${q.id} [${q.kind}, weight ${q.weight}] ${q.text}${requirementIssues(q.text).length ? ` (lint: ${requirementIssues(q.text).join("; ")})` : ""}`);
    if (p.spec.notUsed.length) L.push(`- Not used for matching: ${p.spec.notUsed.map((n) => `"${n.text}" (${n.why})`).join("; ")}`);
    L.push("");
    if (sl.length) {
      L.push(`Shortlist:`);
      L.push("");
      for (const c of sl) {
        L.push(`**${c.rank}. ${c.alias} = ${K(c.studentId)}**: work fit ${fmt(c.workFit)}, mutual fit ${fmt(c.mutualFit, 0)}, score ${fmt(c.score)}`);
        L.push("");
        L.push(`> ${c.headline}`);
        L.push("");
        const s = r.pool.find((x) => x.id === c.studentId)!;
        const ev = new Map(s.evidence.map((e) => [e.id, e]));
        for (const w of c.why) {
          L.push(`- ${w.text}`);
          for (const id of w.evidenceIds) {
            const e = ev.get(id);
            L.push(`  - cites: ${c.previews[id]?.description ?? "?"} (${e ? `${e.trust}; claim: "${esc(e.claim.slice(0, 140))}"; quote: "${esc(cut(e.quote, 300))}"` : "?"})`);
            // The text around the quote counts as support too. Shown on its own line, and only when it says more.
            if (e && e.context && e.context.trim() !== e.quote.trim() && e.context.length - e.quote.length > 40) L.push(`    - around the quote: "${esc(cut(e.context, 400))}"`);
          }
        }
        L.push(`- Gaps: ${c.gaps.join(" | ") || "none"}`);
        const dl = c.debug?.explain?.droppedLines ?? [];
        if (dl.length) L.push(`- Dropped lines: ${dl.map((d) => `"${esc(d.text)}" (${esc(d.problems)})`).join("; ")}`);
        L.push("");
      }
    } else L.push(`Shortlist: none.\n`);
    const judgedHere = r.out.candidates.filter((c) => c.requirementResults.length).sort((a, b) => (b.workFit ?? 0) - (a.workFit ?? 0));
    const reqIds = p.spec.requirements.map((q) => q.id);
    L.push(`| Student | Verdict | Work fit | Mutual | ${reqIds.join(" | ")} |`);
    L.push(`|---|---|---|---|${reqIds.map(() => "---").join("|")}|`);
    for (const c of judgedHere) {
      const lv = reqIds.map((id) => {
        const q = c.requirementResults.find((x) => x.requirementId === id);
        const adj = c.debug?.adjustments.find((a) => a.requirementId === id);
        const lifted = c.debug?.secondLook?.looks.some((l) => l.requirementId === id && l.lifted);
        return q ? `${q.level}${adj ? ` (judge ${adj.from})` : ""}${lifted ? " (second look, judge 1)" : ""}` : "-";
      });
      L.push(`| ${K(c.studentId)} | ${c.verdict} | ${fmt(c.workFit)} | ${fmt(c.mutualFit, 0)} | ${lv.join(" | ")} |`);
    }
    const filtered = r.out.candidates.filter((c) => c.verdict === "filtered");
    if (filtered.length) L.push(`\nFiltered before judging: ${filtered.map((c) => `${K(c.studentId)} (${c.filterReason})`).join(", ")}.`);
    L.push("");
  }
  if (finalProblems.length) {
    L.push(`## Final-text problems found by the independent re-check`);
    L.push("");
    for (const f of finalProblems) L.push(`- ${esc(f)}`);
    L.push("");
  }
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, L.join("\n"));
  void idOfKey;
  console.log(`\nWrote ${path.relative(ROOT, OUT)}.`);
  console.log(`Hits ${hit.filter((c) => c.ok).length}/${hit.length}, must-not ${mns.filter((c) => c.ok).length}/${mns.length}, empty-when-expected ${none.filter((c) => c.ok).length}/${none.length}.`);
  console.log(`First-pass grounding ${pct(proposed - firstGround, proposed)}, anonymity ${pct(proposed - firstAnon, proposed)}; final re-check failures: grounding ${finalGroundFail}, anonymity ${finalAnonFail}.`);
  console.log(`Second looks: ${lookCalls} calls (${lookFailed} failed), ${lookLifted} requirements raised to 2, ${lookQualified} people qualified after.`);
  console.log(`Model requests by purpose: ${[...callsByPurpose.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([k, v]) => `${k} ${v}`).join(", ") || "none"}.`);
  console.log(`Done in ${((Date.now() - t0) / 1000).toFixed(0)}s. Spend this script: $${(spend1 - spend0).toFixed(4)}. Total spend so far: $${spend1.toFixed(4)}.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
