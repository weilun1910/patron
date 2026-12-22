"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useMediaQuery } from "../home/motion";
import { Raised } from "../kit";
import { Head } from "../kit/tool";
import { useReduce } from "../live/use-reduce";
import { EvidenceDrawer } from "../student/evidence-drawer";
import { ProfileExplorer } from "../student/profile-explorer";
import type { FlowTarget } from "../student/profile-flow";
import { Button, Pill } from "../ui";
import { demoGraph } from "./graph";
import { demoHref } from "./links";
import { TextLink } from "./parts";
import type { DemoState } from "./state";
import { buildFrame, readableItems } from "./student-rehearsal";

interface BuildProps {
  state: DemoState;
  back: () => void;
  publish: () => void;
  changeWork: (id: string, on: boolean) => void;
  changeSource: (id: string, on: boolean) => void;
}

export function StudentBuild({ state, back, publish, changeWork, changeSource }: BuildProps) {
  const router = useRouter();
  const reduce = useReduce();
  const desktop = useMediaQuery("(min-width: 64rem)"); // Match the replay's lg breakpoint.
  const [index, setIndex] = useState<number | null>(() => reduce ? null : 0);
  const [target, setTarget] = useState<FlowTarget | null>(null);
  const { model, hidden } = useMemo(() => demoGraph("maya", new Set(state.off.maya), new Set(state.excluded.maya)), [state.off.maya, state.excluded.maya]);
  const total = readableItems(model).length;
  const reading = index !== null && index < total;
  const current = useMemo(() => reading ? buildFrame(model, index) : null, [model, reading, index]);
  const unavailable = new Set(model.work.filter((work) => !model.workSources.get(work.id)?.size).map((work) => work.id));
  const visible = model.work.filter((work) => !hidden.has(work.id));

  // Pause on inspection. With reduced motion, open on review and let Replay step by hand.
  useEffect(() => {
    if (reduce || !reading || target) return;
    const timer = window.setTimeout(() => setIndex(index + 1 < total ? index + 1 : null), 3200);
    return () => window.clearTimeout(timer);
  }, [reduce, reading, index, total, target]);

  return (
    <>
      <Head title={current ? "Reading your work" : "Check your profile"} tag={<Pill>Private draft</Pill>}
        line={current ? "Follow a quote from each item to the work it supports." :
          "Publishing updates Maya’s sample profile in this browser. A startup only gets her name if she approves its intro."}
        aside={<TextLink href={demoHref("student", "work", "maya")}>View saved profile</TextLink>}
      />
      <div className="flex flex-wrap items-center gap-2 pb-3">
        <Button className="min-h-11" onClick={back}>Back to sources</Button>
        {reading ? <>
          {reduce && <Button className="min-h-11" onClick={() => setIndex(index + 1 < total ? index + 1 : null)}>Next</Button>}
          <Button variant="primary" className="min-h-11" onClick={() => setIndex(null)}>Skip to profile</Button>
        </> : <>
          <Button variant="primary" className="min-h-11" disabled={!visible.length} onClick={() => {
            publish();
            router.push(demoHref("student", "preview", "maya"));
          }}>Publish to startups</Button>
          <Button variant="quiet" className="min-h-11" disabled={!total} onClick={() => setIndex(0)}>Replay build</Button>
        </>}
      </div>
      {current && reading ? (
        <>
          <Raised className="grid min-w-0 gap-3 p-4 sm:grid-cols-2 sm:gap-6 sm:p-5">
            <div role="status" className="min-w-0">
              <p className="text-small text-ink-3">{index + 1} of {total} | {current.active.label}</p>
              <blockquote className="mt-2 text-body text-ink">“{current.example?.quote}”</blockquote>
            </div>
            <div>
              <p className="text-small font-medium text-moss-ink">{current.work?.label} | {current.shows?.label}</p>
              <p className="mt-2 text-body text-ink">{current.example?.claim}</p>
              <Button className="mt-2 min-h-11" onClick={() => current.work && setTarget({ kind: "work", id: current.work.id })}>
                Inspect evidence
              </Button>
            </div>
          </Raised>
          <div className="hidden lg:block">
            <ProfileExplorer showGraph building readOnly model={current.frame} hidden={hidden} live={current.live} onOpen={setTarget} />
          </div>
          <ol className="mt-4 divide-y divide-hairline border-y border-hairline lg:hidden">
            {current.frame.work.map((work) => (
              <li key={work.id} className="py-3">
                <button className="text-left font-medium text-ember underline underline-offset-2" type="button"
                  onClick={() => setTarget({ kind: "work", id: work.id })}>{work.label}</button>
                <p className="mt-1 text-small text-ink-2">{current.frame.outOf.get(work.id)?.map((edge) => current.frame.nodes.get(edge.to)?.label).join(", ")}</p>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <>
          <p role="status" className="border-y border-hairline py-3 text-small text-ink-2">
            {visible.length
              ? `Patron found ${model.evidenceCount} ${model.evidenceCount === 1 ? "quote" : "quotes"}. You’ve included ${visible.length} of ${model.work.length} pieces of work in matching.`
              : "Turn on a source and include at least one piece of work before publishing."}
          </p>
          <ProfileExplorer defaultExpanded={desktop} model={model} hidden={hidden} unavailableWork={unavailable}
            onOpen={setTarget} onToggleWork={changeWork} onToggleSource={changeSource} />
        </>
      )}
      <EvidenceDrawer readOnly target={target} model={current?.frame ?? model} hidden={hidden} onClose={() => setTarget(null)} />
    </>
  );
}
