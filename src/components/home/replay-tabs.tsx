"use client";

/**
 * The homepage's replay band with two recordings behind tabs: a sample student's profile build, and a sample
 * startup's search drawn as a graph (SearchGraph). Both recordings come in already public (publicRecording), so
 * nothing here reaches past what a visitor may see.
 *
 * The tab in front plays by itself, once, when the band is on screen, and rests on the finished picture. Picking a
 * tab plays its recording from the top. Under reduced motion nothing starts by itself: each tab waits at rest on its
 * finished picture, with a button to watch it being made.
 */
import { useId, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import { spokenDuration, type Recording } from "@/core/recording";
import { cx } from "../ui";
import { useReduce } from "../live/use-reduce";
import { RunPlayer } from "../live/run-player";
import { SearchGraph } from "../live/search-graph";
import { paceSearchGraph, searchGraphStage } from "../live/search-graph-layout";
import { Panel } from "./parts";

type Tab = "profile" | "search";

const TABS: Array<{ id: Tab; label: string; line: string }> = [
  {
    id: "profile",
    label: "A student's profile",
    line: "This is a sample student's profile. Every piece of work on it traces back to a quote from something they linked.",
  },
  {
    id: "search",
    label: "A startup's search",
    line: "This is a sample startup's search. A student makes the shortlist when their own work backs up what the role asks for.",
  },
];

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The numbers of the run in front, for the panel's top line. */
function captionOf(rec: Recording): string {
  if (rec.kind !== "search") return `${count(rec.sources.length, "source", "sources")}, ${count(rec.steps.filter((s) => s.kind === "quote").length, "quote", "quotes")}`;
  const read = rec.steps.filter((s) => s.kind === "judged").length;
  const shortlist = rec.steps.find((s) => s.kind === "shortlist");
  const picked = shortlist && shortlist.kind === "shortlist" ? shortlist.aliases.length : 0;
  return `${count(rec.pool, "student", "students")}, ${read} read, ${picked} shortlisted`;
}

export function ReplayTabs({ profile, search, initial = "profile" }: { profile: Recording; search: Recording; initial?: Tab }) {
  const reduce = useReduce();
  const [tab, setTab] = useState<Tab>(initial);
  const id = useId();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const stage = useMemo(() => searchGraphStage(search), [search]);
  const at = TABS.findIndex((t) => t.id === tab);
  const now = TABS[at];

  // Picking a tab is asking to watch it, so its player starts without waiting for half of itself to be on screen.
  const [picked, setPicked] = useState(false);
  const choose = (next: Tab) => {
    setTab(next);
    setPicked(true);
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
          {/* One player at a time, made new for each visit to a tab, so a tab always starts from the top. */}
          {tab === "profile" ? (
            <RunPlayer recording={profile} hideNames={false} key="profile" eager={picked} compact watchLabel="Watch it build" restLine={profile.ms ? `Patron built this profile in ${spokenDuration(profile.ms)}.` : undefined} />
          ) : (
            <RunPlayer recording={search} hideNames key="search" eager={picked} compact searchView={SearchGraph} searchStage={stage} searchPace={paceSearchGraph} watchLabel="Watch the search" restLine="Pick a shortlisted student to see the sentence that got them there." />
          )}
        </Panel>
      </div>
    </div>
  );
}
