"use client";

/**
 * The homepage's replay band with two recordings behind tabs: a sample student's profile build, and a sample
 * startup's search drawn as a graph (SearchGraph). Both recordings come in already public (publicRecording), so
 * nothing here reaches past what a visitor may see.
 *
 * Only the tab in front is mounted, so only it plays, and switching tabs starts that replay from the beginning.
 */
import { useId, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import type { Recording } from "@/core/recording";
import { cx } from "../ui";
import { RunPlayer } from "../live/run-player";
import { SearchGraph } from "../live/search-graph";
import { paceSearchGraph, searchGraphStages } from "../live/search-graph-layout";
import { Panel } from "./parts";

type Tab = "profile" | "search";

const TABS: Array<{ id: Tab; label: string; line: string }> = [
  {
    id: "profile",
    label: "A student's profile",
    line: "Each dot is a sentence Patron kept from what a sample student linked, and each line shows which piece of work that sentence backs up. At the end it follows one sentence all the way through.",
  },
  {
    id: "search",
    label: "A startup's search",
    line: "Each line runs from one of the startup's requirements, through a piece of work that backs it up, to a student shown without a name. The sentence it stops on is one the student wrote.",
  },
];

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The numbers of the run in front, for the panel's top line. */
function captionOf(rec: Recording): string {
  if (rec.kind !== "search") return `${count(rec.sources.length, "source", "sources")}, ${count(rec.steps.filter((s) => s.kind === "quote").length, "sentence kept", "sentences kept")}`;
  const read = rec.steps.filter((s) => s.kind === "judged").length;
  const shortlist = rec.steps.find((s) => s.kind === "shortlist");
  const picked = shortlist && shortlist.kind === "shortlist" ? shortlist.aliases.length : 0;
  return `${count(read, "student read closely", "students read closely")}, ${picked} shortlisted`;
}

export function ReplayTabs({ profile, search, initial = "profile" }: { profile: Recording; search: Recording; initial?: Tab }) {
  const reduce = useReducedMotion() ?? false;
  const [tab, setTab] = useState<Tab>(initial);
  // Each visit to a tab is a fresh mount, so its replay starts again from the top.
  const [visit, setVisit] = useState(0);
  const id = useId();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const stages = useMemo(() => searchGraphStages(search), [search]);
  const at = TABS.findIndex((t) => t.id === tab);
  const now = TABS[at];

  const choose = (next: Tab) => {
    if (next === tab) return;
    setTab(next);
    setVisit((v) => v + 1);
  };
  // Arrow keys move along the tabs and pick the one they land on, as tabs do everywhere.
  const onKey = (e: React.KeyboardEvent) => {
    const to = e.key === "ArrowRight" ? (at + 1) % TABS.length : e.key === "ArrowLeft" ? (at - 1 + TABS.length) % TABS.length : e.key === "Home" ? 0 : e.key === "End" ? TABS.length - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    choose(TABS[to].id);
    refs.current[to]?.focus();
  };

  return (
    <div>
      <div role="tablist" aria-label="What to watch" onKeyDown={onKey} className="inline-flex h-9 max-w-full rounded-full bg-sunken p-0.5">
        {TABS.map((t, i) => {
          const active = t.id === tab;
          return (
            <button
              key={t.id}
              ref={(el) => {
                refs.current[i] = el;
              }}
              id={`${id}-tab-${t.id}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`${id}-panel`}
              tabIndex={active ? 0 : -1}
              onClick={() => choose(t.id)}
              className={cx("relative whitespace-nowrap rounded-full px-3.5 text-small font-medium outline-offset-2 transition-colors", active ? "text-ink" : "text-ink-3 hover:text-ink-2")}
            >
              {active ? <motion.span layoutId={`replay-tab-${id}`} className="absolute inset-0 rounded-full bg-raised shadow-lift" transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 36 }} /> : null}
              <span className="relative">{t.label}</span>
            </button>
          );
        })}
      </div>
      <p className="mt-3 max-w-[66ch] text-small text-ink-3">{now.line}</p>
      <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${tab}`} className="mt-4">
        <Panel caption={captionOf(tab === "profile" ? profile : search)}>
          {tab === "profile" ? (
            <RunPlayer key={`profile-${visit}`} recording={profile} hideNames={false} autoplay={!reduce} loop compact />
          ) : (
            <RunPlayer key={`search-${visit}`} recording={search} hideNames autoplay={!reduce} loop compact searchView={SearchGraph} searchStage={stages} searchPace={paceSearchGraph} />
          )}
        </Panel>
      </div>
    </div>
  );
}
