/**
 * Two recordings of Patron at work, played as a band on the homepage behind two tabs: a sample student's profile
 * build, and a sample startup's search. Each recording is a plain file made with `npm run record -- <id> --public`
 * (see scripts/record.ts), so this section reads no database. Everyone in them is a made-up sample student, and the
 * search file names nobody.
 */
import { publicRecording } from "@/core/public-recording";
import { IconPlay } from "../icons";
import { forGraph } from "../live/search-graph-layout";
import { ReplayTabs } from "./replay-tabs";
import savedBuild from "./replay/sample-build.json";
import savedSearch from "./replay/sample-search.json";

// Checked here, at import, so a file that isn't in its public form fails the build, not the visitor.
const build = publicRecording(savedBuild);
// The graph reads out two or three sentences. Nothing else the judge cited is sent to the browser.
const search = forGraph(publicRecording(savedSearch));
if (build.kind === "search" || search.kind !== "search") throw new Error("The replay band needs a profile build and a search, in that order.");

export function Replay() {
  return (
    <section className="mt-24 border-t border-hairline pt-14 md:mt-28">
      <span className="inline-flex items-center gap-1.5 text-small font-medium text-ink-3">
        <IconPlay className="size-4 shrink-0" />
        Recorded from real runs
      </span>
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-x-16 gap-y-3 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <h2 className="max-w-[24ch] text-balance text-[1.625rem] font-semibold leading-[2rem] tracking-[-0.012em] text-ink sm:text-title">Watch Patron do the reading.</h2>
        <p className="max-w-[54ch] text-body text-ink-2 lg:pt-1.5">
          The first recording builds a sample student&apos;s profile from what they linked. The second runs a sample startup&apos;s search, from the job post to the students it shortlists.
        </p>
      </div>
      <div className="mt-8">
        <ReplayTabs profile={build} search={search} />
      </div>
    </section>
  );
}
