"use client";

/**
 * The promise in one card: a founder sees the reasons and the evidence first, and the person second.
 * The switch plays the moment a student says yes.
 */
import { useState } from "react";
import { IconCheck, IconLock } from "./icons";
import { LevelBar, Pill, SampleTag, TrustChip } from "./ui";
import { Reveal, Segmented } from "./ui-client";

export function LandingCard() {
  const [side, setSide] = useState<"before" | "after">("before");
  const locked = side === "before";
  return (
    <div>
      <div className="mb-3 flex justify-center">
        <Segmented
          size="sm"
          value={side}
          onChange={setSide}
          options={[
            { value: "before", label: "What a founder sees first" },
            { value: "after", label: "After the student says yes" },
          ]}
        />
      </div>
      <div className="rounded-card border border-hairline bg-surface p-5">
        <div className="flex items-center justify-between gap-3">
          <p className="text-label font-medium text-ink-3">Candidate A</p>
          <SampleTag />
        </div>
        <div className="mt-1 text-heading font-semibold text-ink">
          <Reveal locked={locked} width={150}>
            Maya Ferreira
          </Reveal>
        </div>
        <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-small text-ink-2">
          <Reveal locked={locked} width={132} delay={0.07}>
            maya.ferreira@yale.edu
          </Reveal>
          <Reveal locked={locked} width={96} delay={0.14}>
            Computer Science, class of 2027
          </Reveal>
        </div>
        <p className="mt-4 font-medium text-ink">Built a scheduling tool that student clinics now run on, and kept it running for a year.</p>
        <div className="mt-4 flex gap-2.5">
          <span className="mt-[3px] grid size-4 shrink-0 place-items-center rounded-full bg-moss-soft text-moss-ink">
            <IconCheck className="size-2.5" strokeWidth={2.6} />
          </span>
          <p className="text-small text-ink">Has shipped something real people depend on, and fixed it when it broke.</p>
        </div>
        <div className="ml-[26px] mt-2 rounded-control bg-sunken/70 px-3 py-2">
          <div className="flex items-center gap-2.5">
            <TrustChip trust="verified" short />
            <span className="text-label text-ink-3">GitHub repo</span>
            <span className="flex-1" />
            <span className="text-label">
              <Reveal locked={locked} width={70} delay={0.24}>
                <span className="font-medium text-ink-2 underline decoration-line underline-offset-2">clinic-scheduler</span>
              </Reveal>
            </span>
          </div>
          <p className="mt-1.5 text-small text-ink-2">A TypeScript repo with 300+ commits over a year, most of them the candidate&apos;s.</p>
        </div>
        <div className="mt-4 flex items-center justify-between gap-3 border-t border-hairline pt-3.5">
          <span className="flex items-center gap-2.5">
            <LevelBar level={3} />
            <span className="text-label font-medium text-moss-ink">Strong on your top requirement</span>
          </span>
          {locked ? (
            <Pill>
              <IconLock className="-ml-0.5 size-3.5" />
              Name hidden
            </Pill>
          ) : (
            <Pill tone="moss">
              <IconCheck className="-ml-0.5 size-3.5" />
              They said yes
            </Pill>
          )}
        </div>
      </div>
    </div>
  );
}
