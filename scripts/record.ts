/**
 * npm run record -- <studentId or runId> --out <file>
 *
 * Writes one run's recording (src/core/recording.ts) as a JSON file that RunPlayer can play with no database, for
 * example a band on the homepage. A student id records their latest finished profile build; a run id records that run.
 *
 * Files made here may end up public, so:
 * - Only profile builds and re-checks. A search recording holds evidence about students who weren't shortlisted, so
 *   it stays on the admin page and is never written to a file.
 * - Only finished runs, so the file is the whole story.
 * - Words from a private repo are never in a recording at all: the recorder keeps them out and checks before it
 *   returns (src/server/recorder.ts).
 * - The recording keeps the student's name. Whether the player shows it is the caller's choice (hideNames).
 *
 * Reads the database in DATABASE_URL and writes only the file you name. No model calls.
 */
import "../src/core/env";
import fs from "node:fs/promises";
import path from "node:path";
import { Recording } from "../src/core/recording";
import { recordRun, resolveRun } from "../src/server/recorder";

const USAGE = "Usage: npm run record -- <studentId or runId> --out <file>";

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

function parseArgs(argv: string[]): { id: string; out: string } {
  let id: string | undefined;
  let out: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--out") out = argv[++i];
    else if (a.startsWith("--out=")) out = a.slice("--out=".length);
    else if (!a.startsWith("--") && !id) id = a;
    else stop(`I don't know "${a}".\n${USAGE}`);
  }
  if (!id || !out) stop(USAGE);
  if (!/^[\w-]{1,80}$/.test(id)) stop(`"${id}" isn't a student id or a run id.`);
  return { id, out };
}

async function main() {
  const { id, out } = parseArgs(process.argv.slice(2));
  const runId = await resolveRun(id);
  const rec = runId ? await recordRun(runId) : null;
  if (!rec) stop(`There's no finished profile build or run for ${id}.`);
  if (rec.kind === "search") stop("That's a search. A search recording holds evidence about students who weren't shortlisted, so it stays on the admin page.");
  if (rec.status !== "done") stop(`That run is ${rec.status === "running" ? "still going" : "one that failed"}. Record a finished one.`);

  const recording = Recording.parse(rec);
  const file = path.resolve(out);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, `${JSON.stringify(recording, null, 2)}\n`);

  const quotes = recording.steps.filter((s) => s.kind === "quote").length;
  const hidden = recording.steps.filter((s) => s.kind === "quote" && !s.quote.quote).length;
  const what = recording.kind === "recheck" ? "re-check" : "profile build";
  console.log(`Wrote ${recording.student?.name ?? "a student"}'s ${what} (${recording.runId}) to ${file}.`);
  console.log(`${recording.sources.length} sources, ${quotes} quotes${hidden ? ` (${hidden} from a private repo, shown without their words)` : ""}, ${recording.steps.length} steps.`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => stop(`[record] failed: ${e instanceof Error ? e.message : String(e)}`));
