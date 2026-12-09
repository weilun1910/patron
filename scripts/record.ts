/**
 * npm run record -- <studentId, roleId or runId> --out <file> [--public] [--allow-real]
 *
 * Writes one run's recording (src/core/recording.ts) as a JSON file that RunPlayer can play with no database. A
 * student id records their latest finished profile build; a role id its latest finished search; a run id that run.
 *
 * Two forms:
 * - The admin form (default): a finished profile build or re-check, as the admin page plays it, names and masking
 *   words included. A search is refused here, because it holds evidence about students who weren't shortlisted.
 * - The public form (--public), for the homepage: run through publicRecording (src/core/public-recording.ts), which
 *   keeps only what the band shows and throws with a plain reason when the run can't be public. A profile build must
 *   be a sample student's; --allow-real lets a real student's through on purpose, and says so. A search must be a
 *   sample startup's (not a visitor's copy) with only sample students in its pool and nothing from a private repo,
 *   which is also checked against the database first (publicSearchProblems). There is no --allow-real for a search.
 *
 * Words from a private repo are never in a recording at all: the recorder keeps them out and checks before it
 * returns (src/server/recorder.ts).
 *
 * Reads the database in DATABASE_URL and writes only the file you name. No model calls.
 */
import "../src/core/env";
import fs from "node:fs/promises";
import path from "node:path";
import { NotPublic, publicRecording } from "../src/core/public-recording";
import { Recording, andList, count } from "../src/core/recording";
import { publicSearchProblems, recordRun, resolveRun } from "../src/server/recorder";

const USAGE = "Usage: npm run record -- <studentId, roleId or runId> --out <file> [--public] [--allow-real]";

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

function parseArgs(argv: string[]): { id: string; out: string; pub: boolean; allowReal: boolean } {
  let id: string | undefined;
  let out: string | undefined;
  let pub = false;
  let allowReal = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--out") out = argv[++i];
    else if (a.startsWith("--out=")) out = a.slice("--out=".length);
    else if (a === "--public") pub = true;
    else if (a === "--allow-real") allowReal = true;
    else if (!a.startsWith("--") && !id) id = a;
    else stop(`I don't know "${a}".\n${USAGE}`);
  }
  if (!id || !out) stop(USAGE);
  if (!/^[\w-]{1,80}$/.test(id)) stop(`"${id}" isn't a student id, a role id or a run id.`);
  if (allowReal && !pub) stop("--allow-real only means something with --public.");
  return { id, out, pub, allowReal };
}

async function main() {
  const { id, out, pub, allowReal } = parseArgs(process.argv.slice(2));
  const runId = await resolveRun(id);
  const rec = runId ? await recordRun(runId) : null;
  if (!rec) stop(`There's no finished profile build, search or run for ${id}.`);
  if (rec.status !== "done") stop(`That run is ${rec.status === "running" ? "still going" : "one that failed"}. Record a finished one.`);
  if (rec.kind === "search" && !pub) stop("That's a search. A search recording holds evidence about students who weren't shortlisted, so it stays on the admin page. Add --public to write its public form, if it can have one.");
  if (rec.kind === "search" && allowReal) stop("There is no --allow-real for a search. A search with any real student in it can never be public.");

  let recording: Recording;
  if (pub) {
    if (rec.kind === "search") {
      const problems = await publicSearchProblems(rec.runId);
      if (problems.length) stop(`That search can't be public:\n${problems.map((p) => `- ${p}`).join("\n")}`);
    }
    try {
      recording = publicRecording(rec, { allowReal });
    } catch (e) {
      if (e instanceof NotPublic) stop(`That run can't be public: ${e.message}`);
      throw e;
    }
  } else recording = Recording.parse(rec);

  const file = path.resolve(out);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, `${JSON.stringify(recording, null, 2)}\n`);

  const form = pub ? "public form" : "admin form";
  if (recording.kind === "search") {
    const levels = recording.steps.filter((s) => s.kind === "level").length;
    const quotes = recording.steps.reduce((n, s) => n + (s.kind === "level" ? s.cited.length : 0), 0);
    const short = recording.steps.find((s) => s.kind === "shortlist");
    console.log(`Wrote the ${form} of the search for ${recording.role?.title} at ${recording.startup?.name} (${rec.runId}) to ${file}.`);
    console.log(`Pool of ${recording.pool}. Judged ${rec.people.length}, all sample students: ${andList(rec.people.map((p) => `${p.name} as ${p.alias}`)) || "nobody"}.`);
    console.log(`Shortlisted: ${short?.kind === "shortlist" && short.aliases.length ? andList(short.aliases) : "nobody"}. ${count(levels, "level")}, ${count(quotes, "cited quote")}, ${count(recording.steps.length, "step")}.`);
    console.log("The file holds aliases only: no names, masking words or student ids.");
    return;
  }
  const quotes = recording.steps.filter((s) => s.kind === "quote").length;
  const hidden = recording.steps.filter((s) => s.kind === "quote" && !s.quote.quote).length;
  const what = recording.kind === "recheck" ? "re-check" : "profile build";
  console.log(`Wrote the ${form} of ${rec.student?.name ?? "a student"}'s ${what} (${rec.runId}) to ${file}.`);
  console.log(`${recording.sources.length} sources, ${quotes} quotes${hidden ? ` (${hidden} from a private repo, shown without their words)` : ""}, ${recording.steps.length} steps.`);
  if (pub && !rec.student?.isSample) console.log(`This file holds a real student's work and name: ${rec.student?.name}. Only publish it with their OK.`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => stop(`[record] failed: ${e instanceof Error ? e.message : String(e)}`));
