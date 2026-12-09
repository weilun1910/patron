"use client";

/**
 * Step 3. The student's own view of what Patron found, using the same three-column profile the app shows.
 * The switches work here: turning off a project or a source takes it out, and the lines to what it showed pull back.
 */
import { useMemo, useRef, useState } from "react";
import { EvidenceDrawer } from "../student/evidence-drawer";
import { type FlowTarget, ProfileFlow } from "../student/profile-flow";
import { buildModel } from "../student/profile-model";
import { useSeen } from "./motion";
import { Chapter, Panel, PlayAgain } from "./parts";
import { ARTIFACTS, EDGES, EVIDENCE, NODES, SOURCES } from "./sample";

/** Which sources each piece of work rests on when everything is switched on. */
const FULL = buildModel({ sources: SOURCES, nodes: NODES, edges: EDGES, evidence: EVIDENCE, artifacts: ARTIFACTS });

export function StepProfile() {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useSeen(ref);
  const [target, setTarget] = useState<FlowTarget | null>(null);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [hiddenWork, setHiddenWork] = useState<Set<string>>(new Set());

  // A piece of work goes dark when it is switched off, or when every source behind it is.
  const hidden = useMemo(() => {
    const out = new Set(hiddenWork);
    for (const [workId, sources] of FULL.workSources) if ([...sources].every((s) => off.has(s))) out.add(workId);
    return out;
  }, [hiddenWork, off]);

  // Switching a source off also takes away the quotes Patron found in it.
  const model = useMemo(() => {
    const gone = new Set(ARTIFACTS.filter((a) => off.has(a.sourceId)).map((a) => a.id));
    const evidence = EVIDENCE.filter((e) => !gone.has(e.artifactId));
    const kept = new Set(evidence.map((e) => e.id));
    const edges = EDGES.map((e) => ({ ...e, evidenceIds: e.evidenceIds.filter((id) => kept.has(id)) })).filter((e) => e.evidenceIds.length > 0 || hidden.has(e.from));
    return buildModel({ sources: SOURCES.map((s) => ({ ...s, readAllowed: !off.has(s.id) })), nodes: NODES, edges, evidence, artifacts: ARTIFACTS });
  }, [off, hidden]);

  const flip = (set: Set<string>, id: string, on: boolean) => {
    const out = new Set(set);
    if (on) out.delete(id);
    else out.add(id);
    return out;
  };
  const changed = off.size > 0 || hiddenWork.size > 0;
  const shownWork = model.work.filter((n) => !hidden.has(n.id)).length;

  return (
    <Chapter
      n={3}
      who="student"
      title="You see what it found and decide what counts."
      lead="A source is a place you linked, like your site or a resume. Work is what Patron found there. One source can hold several projects, and one project can show up in several sources. Switch off a project and it stops counting, and startups can't see it. Nothing is matched until you publish."
    >
      <div ref={ref}>
        <Panel
          caption="Maya's profile"
          action={
            changed ? (
              <PlayAgain
                label="Reset the switches"
                onClick={() => {
                  setOff(new Set());
                  setHiddenWork(new Set());
                }}
              />
            ) : (
              <span className="hidden text-label text-ink-3 sm:inline">Try a switch, or open any card to read the quotes</span>
            )
          }
        >
          <div className="no-scrollbar -mx-4 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:overflow-visible lg:px-0">
            <div className="min-h-[1240px] md:min-h-[430px]">
              {seen ? (
                <ProfileFlow
                  model={model}
                  hidden={hidden}
                  onOpen={setTarget}
                  onToggleWork={(id, visible) => setHiddenWork((prev) => flip(prev, id, visible))}
                  onToggleSource={(id, allowed) => setOff((prev) => flip(prev, id, allowed))}
                />
              ) : null}
            </div>
          </div>
          <p className="mt-5 border-t border-hairline pt-3.5 text-small text-ink-2">
            {shownWork === 0 ? "With everything switched off there is nothing to match on, so Maya can't be published." : `Startups would be matched on ${shownWork} of Maya's ${model.work.length} pieces of work. Her name isn't on any of it.`}
          </p>
        </Panel>
      </div>
      <EvidenceDrawer readOnly target={target} model={model} hidden={hidden} onClose={() => setTarget(null)} />
    </Chapter>
  );
}
