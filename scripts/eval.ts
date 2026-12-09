/**
 * Matching eval: runs every role in fixtures/eval/expectations.json through the real pipeline on a clean pool
 * (no intros, feedback or withdrawals) and writes docs/eval/latest.md.
 *
 *   npm run eval          (run `npm run seed:startups` first: roles come from the seeded, parsed postings)
 *   npm run eval -- --stub   dry run of the harness with a scripted model (no API calls), written to tmp/eval-dry-run.md
 *   npm run eval -- --searched-only   skip roles with no finished search in the database (a role left unsearched for
 *                                     a live demo would otherwise spend fresh calls here); skipped roles are listed
 *
 * Nothing is persisted: candidates, intros and match runs in the database are untouched. Model calls are cached,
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
import { guardFounderText } from "../src/roles/guard";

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
const ai: Ai = {
  embed: (texts, opts) => baseAi.embed(texts, opts),
  json: <T,>(o: JsonRequest<T>) => {
    callsByPurpose.set(o.purpose, (callsByPurpose.get(o.purpose) ?? 0) + 1);
    return baseAi.json(o);
  },
};
const trackCost: typeof liveTrackCost = STUB ? (async (fn) => ({ result: await fn(), costUsd: 0, calls: 0, cachedCalls: 0 })) as typeof liveTrackCost : liveTrackCost;
const NOTES = path.join(ROOT, "docs/eval/notes.md");
const FEEDBACK_ROLE = "sola/Forward Deployed Engineer";
const SYNTH_ROLE = "sola/Forward Deployed Engineer";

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
    const ms = Date.now() - t;
    const first = await db
      .select()
      .from(matchRuns)
      .where(and(eq(matchRuns.roleId, role.id), eq(matchRuns.status, "done")))
      .orderBy(asc(matchRuns.startedAt))
      .limit(1);
    const firstRun = first[0] ? { costUsd: first[0].costUsd, ms: ((first[0].stats ?? {}) as { ms?: number }).ms ?? null } : null;
    runs.push({ key, exp, role, startupName: st.name, stage: st.stage, startup: startupCtx, out, pool, ms, costUsd, calls, cachedCalls, events, eventFailures, firstRun });
    const sl = out.candidates.filter((c) => c.verdict === "shortlisted").sort((a, b) => (a.rank ?? 9) - (b.rank ?? 9));
    console.log(`  ${key}: judged ${out.judged}, shortlisted [${sl.map((c) => `${K(c.studentId)} ${c.workFit}`).join(", ")}], $${costUsd.toFixed(4)} (${cachedCalls}/${calls} cached), ${(ms / 1000).toFixed(1)}s`);
  }

  /* ---- feedback re-run: a work reason is appended to the judge prompt; a non-work reason is screened out ---- */
  const fbRun = runs.find((r) => r.key === FEEDBACK_ROLE);
  let feedbackSection = "";
  if (fbRun) {
    const reasons = [
      "Not a fit: their customer work was all internal tools; we need someone who has worked directly with an external paying customer.",
      "Not a fit: seems too young and not a culture fit.",
    ];
    const guard = await guardFounderText(ai, reasons, "guard:feedback");
    const used = reasons.map((r, i) => ({ r, g: guard[i] })).filter((x) => x.g.usable || x.g.workCriterion);
    const prompts: string[] = [];
    const spy = { ...ai, json: async <T,>(o: Parameters<typeof ai.json<T>>[0]) => (o.purpose === "match:judge" && prompts.length < 1 && prompts.push(o.prompt), ai.json(o)) };
    const t = Date.now();
    const { result: out2, costUsd } = await trackCost(() =>
      runPipeline(
        {
          runId: `eval_fb_${fbRun.role.id}`,
          role: { id: fbRun.role.id, title: fbRun.role.title, type: fbRun.role.type as "internship" | "full_time", spec: fbRun.role.spec as RoleSpec, shortlistSize: fbRun.role.shortlistSize },
          // Same startup and same pool as the main run (synthetic students included), so the feedback is the only change.
          startup: fbRun.startup,
          pool: fbRun.pool,
          feedback: used.map((x) => ({ requirementId: null, reason: (x.g.usable ? x.r : x.g.workCriterion).trim() })),
        },
        { ai: spy, emit: async () => {}, judgeTier: (process.env.PATRON_JUDGE_TIER as "fast" | "smart" | undefined) || "smart" },
      ),
    );
    const before = fbRun.out.candidates.filter((c) => !c.studentId.startsWith("synth_"));
    const after = out2.candidates.filter((c) => !c.studentId.startsWith("synth_"));
    // A student who was not among the closest by evidence was never judged: say so instead of showing 0.0.
    const cell = (c: MatchOutcome["candidates"][number] | undefined) =>
      !c ? "not in pool" : c.verdict === "filtered" ? `filtered (${c.filterReason ?? "preferences"})` : !c.requirementResults.length ? "not read closely" : `${fmt(c.workFit)} (${c.verdict})`;
    const levels = (c: MatchOutcome["candidates"][number] | undefined) =>
      c && c.requirementResults.length ? c.requirementResults.map((x) => `${x.requirementId} L${x.level}`).join(", ") : "-";
    const readIds = [...new Set([...before, ...after].filter((c) => c.requirementResults.length).map((c) => c.studentId))];
    const rows = readIds.map((id) => {
      const b = before.find((x) => x.studentId === id);
      const a = after.find((x) => x.studentId === id);
      return `| ${K(id)} | ${cell(b)} | ${cell(a)} | ${levels(b)} | ${levels(a)} |`;
    });
    const shown = prompts[0] ? prompts[0].slice(prompts[0].indexOf("Founder feedback") >= 0 ? prompts[0].indexOf("Founder feedback") : Math.max(0, prompts[0].length - 600)).slice(0, 700) : "(judge prompt not captured)";
    feedbackSection = [
      `## Founder "not a fit" feedback on re-run (${FEEDBACK_ROLE})`,
      "",
      "Two reasons were submitted. The founder text guard screened them first:",
      "",
      ...reasons.map((r, i) => `- "${r}" -> usable: ${guard[i].usable}${guard[i].workCriterion ? `, work criterion kept: "${guard[i].workCriterion}"` : ""}${guard[i].why ? `, why: ${guard[i].why}` : ""}`),
      "",
      "What the judge saw on the re-run (excerpt of one judge prompt):",
      "",
      "```text",
      shown,
      "```",
      "",
      `Re-run cost $${costUsd.toFixed(4)}, ${((Date.now() - t) / 1000).toFixed(1)}s. Work fit before and after:`,
      "",
      "Students read closely in either run. \"Not read closely\" means the student was not among the five closest by evidence, so the judge never saw them.",
      "",
      "| Student | Before | After feedback | Levels before | Levels after |",
      "|---|---|---|---|---|",
      ...rows,
      "",
    ].join("\n");
  }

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
  if (feedbackSection) L.push(feedbackSection);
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
