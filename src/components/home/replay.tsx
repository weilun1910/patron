/**
 * A recording of Patron building one profile, played as a band on the homepage. The recording is a plain file made
 * with `npm run record` (see scripts/record.ts), so this section reads no database. The student in it is one of the
 * made-up sample students, written in its public form (`npm run record -- <id> --public`).
 */
import { publicRecording } from "@/core/public-recording";
import { IconPlay } from "../icons";
import { RunPlayer } from "../live/run-player";
import { Panel } from "./parts";
import saved from "./replay/sample-build.json";

// Checked here, at import, so a file that isn't a sample's finished public build fails the build, not the visitor.
const recording = publicRecording(saved);

export function Replay() {
  const quotes = recording.steps.filter((s) => s.kind === "quote").length;
  const sources = recording.sources.length;
  return (
    <section className="mt-24 border-t border-hairline pt-14 md:mt-28">
      <span className="inline-flex items-center gap-1.5 text-small font-medium text-ink-3">
        <IconPlay className="size-4 shrink-0" />
        Recorded from a real run
      </span>
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-x-16 gap-y-3 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <h2 className="max-w-[24ch] text-balance text-[1.625rem] font-semibold leading-[2rem] tracking-[-0.012em] text-ink sm:text-title">Watch Patron read a student&apos;s work.</h2>
        <p className="max-w-[54ch] text-body text-ink-2 lg:pt-1.5">
          Here it builds a sample student&apos;s profile. Each dot is a sentence it kept from what they linked, and each line shows which piece of work that sentence backs up. At the end it follows one sentence all the way through.
        </p>
      </div>
      <div className="mt-8">
        <Panel caption={`${sources} ${sources === 1 ? "source" : "sources"}, ${quotes} sentences kept`}>
          <RunPlayer recording={recording} hideNames={false} autoplay loop compact />
        </Panel>
      </div>
    </section>
  );
}
