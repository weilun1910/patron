import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import Link from "next/link";
import { NotPublic, publicRecording } from "@/core/public-recording";
import type { Recording } from "@/core/recording";
import { ReplayTabs } from "@/components/home/replay-tabs";
import saved from "@/components/home/replay/sample-build.json";
import { Title } from "@/components/ui";
import { adminPage } from "@/server/admin-access";
import { recentRuns, recordRun } from "@/server/recorder";
import { GraphCheck } from "./graph-check";
import { sampleOnly } from "./sample-only";

export const dynamic = "force-dynamic";

/** Public search files made with `npm run record -- <run> --public --out`, read here only on a dev server. */
const FILES = path.join(process.cwd(), "tmp", "search-public");
const DEV = process.env.NODE_ENV !== "production";

async function publicFiles(): Promise<string[]> {
  if (!DEV) return [];
  try {
    return (await readdir(FILES)).filter((f) => /^run_\w+\.json$/.test(f)).map((f) => f.replace(/\.json$/, ""));
  } catch {
    return [];
  }
}

/**
 * A check page for the search graph the homepage uses, drawn by SearchGraph at band width and phone width, in the
 * public form a visitor's browser would get. Admin only.
 *
 * It plays the latest finished search by a sample startup, or the run in ?run=. Every search in the database so far
 * judged one real student, so that person is taken out first (sample-only.ts) and the page says whether the shortlist
 * still holds without them. On a dev server, ?file= plays a public file from tmp/search-public instead.
 */
export default async function AdminLiveGraph({ searchParams }: { searchParams: Promise<{ run?: string; file?: string }> }) {
  await adminPage();
  const q = await searchParams;
  const files = await publicFiles();
  let rec: Recording | null = null;
  let note = "";
  let problem = "";
  if (q.file && files.includes(q.file)) {
    try {
      rec = publicRecording(JSON.parse(await readFile(path.join(FILES, `${q.file}.json`), "utf8")));
      note = `From ${q.file}.json, a public file.`;
    } catch (e) {
      problem = e instanceof NotPublic ? e.message : "That file isn't a recording.";
    }
  } else {
    const runId = /^[\w-]{1,80}$/.test(q.run ?? "") ? q.run! : (await recentRuns(120)).find((r) => r.kind === "search" && r.status === "done" && r.startup?.isSample && !r.startup.copy)?.runId;
    const raw = runId ? await recordRun(runId) : null;
    if (raw?.kind === "search") {
      const made = sampleOnly(raw);
      try {
        rec = publicRecording(made.rec);
        note = made.removed ? `${made.removed === 1 ? "One real student was" : `${made.removed} real students were`} taken out of this search, so only sample students show.` : "";
        if (!made.honest) note += " The one taken out was shortlisted, and a sample student who also cleared the bar was left off, so this shortlist isn't what a sample-only search would give.";
      } catch (e) {
        problem = e instanceof NotPublic ? e.message : "This search can't be shown.";
      }
    }
  }
  return (
    <>
      <Title>The search graph</Title>
      <p className="mt-1.5 max-w-[680px] text-ink-2">How a sample search looks as a graph on the homepage, in the form a visitor&apos;s browser gets. {note}</p>
      {files.length ? (
        <p className="mt-3 flex max-w-[860px] flex-wrap gap-x-3 gap-y-1 text-small text-ink-3">
          <span>Public files:</span>
          {files.map((f) => (
            <Link key={f} href={`?file=${f}`} className={f === q.file ? "font-medium text-ink" : "hover:text-ink"}>
              {f.replace(/^run_/, "")}
            </Link>
          ))}
        </p>
      ) : null}
      <div className="mt-8">
        {rec ? <GraphCheck key={q.file ?? q.run ?? "latest"} recording={rec} /> : <p className="text-ink-3">{problem || `There's no finished sample search to play${q.run ? " for that run" : ""}.`}</p>}
      </div>
      {rec ? (
        <section className="mt-14 max-w-[1200px] border-t border-hairline pt-8" data-graph-tabs>
          <h2 className="text-small font-medium text-ink-3">As the homepage band, with the profile beside it</h2>
          <div className="mt-4">
            <ReplayTabs key={q.file ?? q.run ?? "latest"} profile={publicRecording(saved)} search={rec} initial="search" />
          </div>
        </section>
      ) : null}
    </>
  );
}
