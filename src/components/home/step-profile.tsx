"use client";

/**
 * Step 3. The student's own view of what Patron found, using the same three-column profile the app shows.
 * The switches work here: turning off a project or a source takes it out, and the lines to what it showed pull back.
 * Playing it again draws the profile in from the start, with the switches as the visitor left them.
 */
import { useMemo, useRef, useState } from "react";
import { EvidenceDrawer } from "../student/evidence-drawer";
import { type FlowTarget, ProfileFlow } from "../student/profile-flow";
import { useCalm, useReplay, useSeen, useSettled } from "./motion";
import { Chapter, Panel, Reset } from "./parts";
import { FULL_SAMPLE_PROFILE, sampleHidden, sampleProfile } from "./sample-profile-model";

/** How many pieces of work Maya would publish with these switches. */
export function shownWork(off: Set<string>, hiddenWork: Set<string>): number {
  const hidden = sampleHidden(off, hiddenWork);
  return FULL_SAMPLE_PROFILE.work.filter((n) => !hidden.has(n.id)).length;
}

/** The profile draws itself in, then traces one piece of work for a moment (profile-flow.tsx). This is how long both take. */
const DRAWN = 3800;

/** The switches live in the journey, so the handoff under this step can say what Maya publishes. */
type SetUpdate = (next: Set<string> | ((prev: Set<string>) => Set<string>)) => void;

export function StepProfile({ off, hiddenWork, onOff, onHiddenWork }: { off: Set<string>; hiddenWork: Set<string>; onOff: SetUpdate; onHiddenWork: SetUpdate }) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useSeen(ref);
  const calm = useCalm();
  const replay = useReplay();
  const drawn = useSettled(seen, DRAWN, calm, replay.run);
  const [target, setTarget] = useState<FlowTarget | null>(null);

  const hidden = useMemo(() => sampleHidden(off, hiddenWork), [hiddenWork, off]);

  const model = useMemo(() => sampleProfile(off, hidden), [off, hidden]);

  const flip = (set: Set<string>, id: string, on: boolean) => {
    const out = new Set(set);
    if (on) out.delete(id);
    else out.add(id);
    return out;
  };
  const changed = off.size > 0 || hiddenWork.size > 0;
  const shown = model.work.filter((n) => !hidden.has(n.id)).length;

  return (
    <Chapter
      n={3}
      who="student"
      title="You see what it found and decide what counts."
      lead="A source is a place you linked, like your site or a resume. Work is what Patron found there. One source can hold several projects, and one project can show up in several sources."
    >
      <div ref={ref}>
        <Panel
          caption="Maya's profile"
          info="Try a switch, or open any card to read the quotes."
          replay={{ ...replay, done: drawn }}
          action={
            changed ? (
              <Reset
                label="Reset the switches"
                onClick={() => {
                  onOff(new Set());
                  onHiddenWork(new Set());
                }}
              />
            ) : null
          }
        >
          <div className="no-scrollbar -mx-4 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:overflow-visible lg:px-0">
            <div className="min-h-[1240px] md:min-h-[430px]">
              {seen ? (
                <ProfileFlow
                  model={model}
                  hidden={hidden}
                  onOpen={setTarget}
                  onToggleWork={(id, visible) => onHiddenWork((prev) => flip(prev, id, visible))}
                  onToggleSource={(id, allowed) => onOff((prev) => flip(prev, id, allowed))}
                />
              ) : null}
            </div>
          </div>
          {shown === 0 ? <p className="mt-5 border-t border-hairline pt-3.5 text-small text-ink-2">With everything switched off there is nothing to match on, so Maya can&apos;t be published.</p> : null}
        </Panel>
      </div>
      <EvidenceDrawer readOnly target={target} model={model} hidden={hidden} onClose={() => setTarget(null)} />
    </Chapter>
  );
}
