"use client";

/**
 * "Finding people": the pool of published students narrows, row by row, to the few Patron sends.
 * Every student is a dot. A dot moves on a step each time it passes one, so the founder can see
 * that most people were never a candidate and why.
 *
 * It has two looks. `card` is a small bordered panel with a row per step, for showing the search inside something
 * else (the home page's walkthrough). `ledger` is the role page's own section: no box, the four counts as large
 * serif numerals standing on a rule, the dots under them. Both read the same state and say the same words.
 */
import { useMemo } from "react";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "motion/react";
import type { RunEvent } from "@/core/types";
import { cx, plural } from "../ui";
import { arrive, settle } from "../ui-client";

export interface FunnelState {
  phase: "preparing" | "starting" | "filtering" | "choosing" | "reading" | "writing" | "done" | "failed";
  pool: number | null;
  eligible: number | null;
  filteredBy: Record<string, number>;
  kept: number | null;
  /** Aliases in the order Patron started reading them. */
  aliases: string[];
  reading: string[];
  judged: Record<string, number>; // alias -> work fit, used only for how solid the dot looks
  writing: string | null;
  /** Aliases that were sent. null until the shortlist is known. */
  sent: string[] | null;
  /** How many were sent, known as soon as the search says so (the aliases can arrive a moment later). */
  shortlisted: number | null;
  message: string | null;
}

export const EMPTY_FUNNEL: FunnelState = { phase: "starting", pool: null, eligible: null, filteredBy: {}, kept: null, aliases: [], reading: [], judged: {}, writing: null, sent: null, shortlisted: null, message: null };

const ORDER: FunnelState["phase"][] = ["preparing", "starting", "filtering", "choosing", "reading", "writing", "done", "failed"];

export const MATCH_PACE: Record<string, number> = {
  "run.started": 700,
  "filter.applied": 1300,
  "retrieval.done": 1200,
  "candidate.judging": 420,
  "candidate.judged": 380,
  "explain.writing": 650,
  "shortlist.ready": 500,
};

export function reduceMatch(events: RunEvent[]): FunnelState {
  const s: FunnelState = { ...EMPTY_FUNNEL, filteredBy: {}, aliases: [], reading: [], judged: {} };
  const explained: string[] = [];
  const see = (alias: string) => {
    if (alias && !s.aliases.includes(alias)) s.aliases.push(alias);
  };
  // A search only moves forward: a late event from an earlier step never pulls the picture back.
  const advance = (phase: FunnelState["phase"]) => {
    if (ORDER.indexOf(phase) > ORDER.indexOf(s.phase)) s.phase = phase;
  };
  for (const e of events) {
    // Finished and failed are final. Anything after them is ignored.
    if (s.phase === "done" || s.phase === "failed") break;
    const d = e.data as Record<string, unknown>;
    switch (e.type) {
      case "run.started":
        s.pool = Number(d.pool ?? 0);
        advance("filtering");
        break;
      case "filter.applied":
        s.eligible = Number(d.eligible ?? 0);
        s.filteredBy = (d.filteredBy as Record<string, number>) ?? {};
        advance("choosing");
        break;
      case "retrieval.done":
        s.kept = Number(d.kept ?? 0);
        advance("reading");
        break;
      case "candidate.judging":
        see(String(d.alias));
        s.reading = [...s.reading, String(d.alias)];
        advance("reading");
        break;
      case "candidate.judged":
        see(String(d.alias));
        s.reading = s.reading.filter((a) => a !== d.alias);
        s.judged[String(d.alias)] = Number(d.workFit ?? 0);
        break;
      case "explain.writing":
        s.writing = String(d.alias);
        if (!explained.includes(s.writing)) explained.push(s.writing);
        advance("writing");
        break;
      case "shortlist.ready":
        s.writing = null;
        s.shortlisted = Number(d.shortlisted ?? 0);
        // Reasons are only written for people who are sent, so when the counts agree we know who they are.
        if (s.shortlisted === 0) s.sent = [];
        else if (explained.length === s.shortlisted) s.sent = [...explained];
        break;
      case "run.finished":
        if (typeof d.shortlisted === "number") s.shortlisted = d.shortlisted;
        if (s.shortlisted === 0) s.sent = [];
        s.phase = "done";
        s.reading = [];
        s.writing = null;
        break;
      case "run.failed":
        s.phase = "failed";
        s.reading = [];
        s.writing = null;
        s.message = String(d.message ?? "The search stopped before it finished.");
        break;
    }
  }
  return s;
}

/** The same picture for a search that already finished, built from its saved counts. */
export function settledFunnel(run: { pool: number; eligible: number; judged: number; shortlisted?: number; filteredBy: Record<string, number> }, sent: string[]): FunnelState {
  // `sent` is who can still be shown. The count stays what the search sent, so someone who has since
  // withdrawn doesn't turn a search that found a person into one that found nobody.
  const shortlisted = Math.max(run.shortlisted ?? 0, sent.length);
  return { ...EMPTY_FUNNEL, phase: "done", pool: run.pool, eligible: run.eligible, filteredBy: run.filteredBy, kept: Math.max(run.judged, shortlisted), aliases: [...sent], sent, shortlisted };
}

/**
 * Founders see why people were set aside only in broad groups. A student blocking this startup or
 * declining it before is their business, so those fold into "not available".
 */
/** The reasons that are a student's stated preference about roles and companies in general. */
const PREFERENCE = new Set(["not_open_to_type", "stage_preference", "domain_preference"]);

/** How many were set aside for a stated preference, and how many for anything else (already introduced, at their limit, passed on before). */
export function asideCounts(filteredBy: Record<string, number>): { byPreference: number; other: number } {
  let byPreference = 0;
  let other = 0;
  for (const [reason, n] of Object.entries(filteredBy)) {
    if (PREFERENCE.has(reason)) byPreference += n;
    else other += n;
  }
  return { byPreference, other };
}

function setAside(filteredBy: Record<string, number>): string[] {
  let type = 0;
  let prefs = 0;
  let other = 0;
  for (const [reason, n] of Object.entries(filteredBy)) {
    if (reason === "not_open_to_type") type += n;
    else if (reason === "stage_preference" || reason === "domain_preference") prefs += n;
    else other += n;
  }
  const out: string[] = [];
  if (type) out.push(`${type} not open to this kind of role`);
  if (prefs) out.push(`${prefs} looking for a different stage or industry`);
  if (other) out.push(`${other} not available right now`);
  return out;
}

const MAX_DOTS = 72;

function seeded(seed: string) {
  let h = 1779033703;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

const letter = (alias: string) => alias.replace(/^Candidate\s+/i, "");
/** An entrance's place in its block's order (globals.css, data-arrive). */
const order = (i: number) => ({ "--i": i }) as React.CSSProperties;

export function MatchFunnel({
  id,
  state,
  requirements,
  held,
  look = "card",
}: {
  id: string;
  state: FunnelState;
  requirements: number;
  /** People cleared the bar, but none could be sent. */
  held?: boolean;
  look?: "card" | "ledger";
}) {
  const reduce = useReducedMotion();
  const pool = state.pool ?? 0;
  const dots = Math.min(pool, MAX_DOTS);
  const per = pool > MAX_DOTS ? pool / MAX_DOTS : 1;

  // Which dot is which is arbitrary (nobody is identified here), but it is stable for a given search.
  const rank = useMemo(() => {
    const random = seeded(id);
    const order = Array.from({ length: dots }, (_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const out = new Array<number>(dots);
    order.forEach((dot, r) => (out[dot] = r));
    return out;
  }, [id, dots]);

  const kept = state.kept === null ? null : Math.min(Math.max(state.kept, state.aliases.length), dots);
  const eligible = state.eligible === null ? null : Math.max(Math.min(Math.round(state.eligible / per), dots), kept ?? 0);
  const sent = state.sent;

  type Dot = { i: number; alias: string | null; fit: number | null; reading: boolean };
  const rows: [Dot[], Dot[], Dot[], Dot[]] = [[], [], [], []];
  for (let i = 0; i < dots; i++) {
    const r = rank[i];
    if (kept !== null && r < kept) {
      const alias = state.aliases[r] ?? null;
      const dot: Dot = { i, alias, fit: alias && alias in state.judged ? state.judged[alias] : null, reading: !!alias && state.reading.includes(alias) };
      if (alias && sent?.includes(alias)) rows[3].push(dot);
      else rows[2].push(dot);
    } else if (eligible !== null && r < eligible) rows[1].push({ i, alias: null, fit: null, reading: false });
    else rows[0].push({ i, alias: null, fit: null, reading: false });
  }
  rows[3].sort((a, b) => (a.alias ?? "").localeCompare(b.alias ?? ""));

  const aside = setAside(state.filteredBy);
  const asideTotal = Object.values(state.filteredBy).reduce((a, n) => a + n, 0);
  const done = state.phase === "done";
  // Unknown until the search says how many it is sending.
  const sentCount = sent === null && state.shortlisted === null ? null : Math.max(sent?.length ?? 0, state.shortlisted ?? 0);
  const nobody = done && sentCount === 0;
  // People the search sent who can no longer be shown (they changed what they share since).
  const gone = done && sent !== null && sentCount !== null ? sentCount - sent.length : 0;

  let status: string | null = null;
  if (state.phase === "preparing") status = "Getting your requirements ready";
  else if (state.phase === "starting") status = "Starting the search";
  else if (state.phase === "filtering") status = "Checking who is open to a role like this, and to a company like yours";
  else if (state.phase === "choosing") status = "Picking the people whose work is closest to what you asked for";
  else if (state.phase === "reading") status = state.reading.length ? `Reading ${state.reading[state.reading.length - 1]}'s work against your ${plural(requirements, "requirement")}` : "Reading their work against each requirement";
  else if (state.phase === "writing") status = state.writing ? `Writing up why ${state.writing} fits, with the evidence behind each reason` : "Writing up the reasons";
  else if (state.phase === "failed") status = state.message;

  const dot = (d: Dot, row: number) => {
    const transition = reduce ? { duration: 0 } : { ...arrive, delay: (rank[d.i] % 12) * 0.018 };
    if (row === 3) {
      return (
        <motion.span key={d.i} layoutId={`${id}-${d.i}`} transition={transition} className="grid size-6 place-items-center rounded-full bg-ember text-[11px] font-semibold leading-none text-white" title={d.alias ?? undefined}>
          {d.alias ? letter(d.alias) : ""}
        </motion.span>
      );
    }
    if (row === 2) {
      const solid = d.fit !== null;
      return (
        <motion.span key={d.i} layoutId={`${id}-${d.i}`} transition={transition} className="relative grid size-3.5 place-items-center" title={d.alias ?? undefined}>
          <span className={cx("size-3.5 rounded-full transition-colors duration-300", solid || done ? "bg-ink" : "bg-ink-4")} style={{ opacity: solid ? 0.3 + 0.7 * Math.min(1, (d.fit ?? 0) / 100) : done ? 0.45 : 1 }} />
          {d.reading ? <span className="pulse-dot absolute -inset-1 rounded-full border border-ember" /> : null}
        </motion.span>
      );
    }
    const off = row === 0 ? state.eligible !== null : state.kept !== null;
    return (
      <motion.span key={d.i} layoutId={`${id}-${d.i}`} transition={transition} className="grid size-3.5 place-items-center">
        <span className={cx("size-2.5 rounded-full transition-colors duration-500", off ? "border border-line bg-transparent" : "bg-ink-3")} />
      </motion.span>
    );
  };

  const steps: Array<{ label: string; hint: string; count: number | null; note?: React.ReactNode }> = [
    {
      label: "Published profiles",
      hint: "Students who chose to be visible",
      count: state.pool,
      note: aside.length ? (aside.length === 1 ? `Set aside: ${aside[0]}.` : `${asideTotal} set aside: ${aside.join(", ")}.`) : null,
    },
    {
      label: "Open to a role like this",
      hint: "Their preferences and yours both fit",
      count: state.eligible,
      note: state.kept !== null && state.eligible !== null && state.kept < state.eligible ? `Patron reads the ${state.kept} whose work is closest to what you asked for. ${state.eligible - state.kept === 1 ? "The other one stays here." : `The other ${state.eligible - state.kept} stay here.`}` : null,
    },
    {
      label: "Read closely",
      hint: "Their work against each requirement",
      count: state.kept,
      note: done && sentCount !== null && state.kept !== null && state.kept > sentCount && !nobody ? `${state.kept - sentCount} showed less of what you asked for, or didn't clear a must have.` : null,
    },
    {
      label: "Sent to you",
      hint: "Cleared the bar on the work itself",
      count: sentCount,
      note: nobody
        ? state.eligible === 0
          ? state.pool === 0
            ? "No student has published a profile yet, so there was no one to read."
            : asideCounts(state.filteredBy).byPreference === 0
              ? "Nobody was available for this role, so Patron read no one's work."
              : "Nobody was open to a role like this, so Patron read no one's work."
          : held
            ? "Patron couldn't back up a summary of anyone who cleared the bar, so it sent no one."
            : "Nobody cleared the bar this time."
        : gone > 0
          ? `${gone === sentCount ? (gone === 1 ? "This person is" : "These people are") : `${gone} of them ${gone === 1 ? "is" : "are"}`} no longer available.`
          : null,
    },
  ];

  if (look === "ledger") {
    const failed = state.phase === "failed";
    // A search that stopped before it counted anyone has no steps worth drawing: the reason stands alone.
    const bare = failed && state.pool === null;
    return (
      <LayoutGroup id={id}>
        <div>
          {/* The line that says what Patron is doing right now. It folds away when the search ends. */}
          <AnimatePresence initial={false}>
            {status ? (
              <motion.div key="status" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={arrive} className="overflow-hidden">
                <div className={bare ? undefined : "pb-9"}>
                  {failed ? (
                    <p className="max-w-[720px] rounded-control bg-rust-soft px-4 py-3 font-medium text-rust">{status}</p>
                  ) : (
                    <div className="flex items-start gap-3">
                      <span className="pulse-dot mt-[9px] size-2 shrink-0 rounded-full bg-ember" />
                      {/* Two lines are held on a phone, where the longer lines wrap, so the counts below don't jump. */}
                      <div className="relative min-h-[2lh] min-w-0 flex-1 text-lead md:min-h-0">
                        <AnimatePresence mode="popLayout" initial={false}>
                          <motion.p key={status} initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }} transition={{ duration: 0.2 }} className="w-full font-medium text-ink">
                            {status}
                          </motion.p>
                        </AnimatePresence>
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
          {/* A row per step on a phone, with the count beside what it counts. Four columns from a laptop up. */}
          <ol className={cx("grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 lg:grid-cols-4 lg:gap-x-10", bare && "hidden")}>
            {steps.map((step, row) => {
              const reached = step.count !== null;
              const share = reached && pool > 0 ? Math.max(0, Math.min(1, (step.count ?? 0) / pool)) : 0;
              const hot = row === 3 && (step.count ?? 0) > 0;
              return (
                <li key={step.label} className={cx("col-span-2 grid grid-cols-subgrid items-start lg:col-span-1 lg:block", row > 0 && "border-t border-hairline pt-5 lg:border-t-0 lg:pt-0", row < 3 && "pb-5 lg:pb-0")}>
                  <div data-arrive="lift" style={order(row)} className="relative grid min-w-[3.5rem] lg:min-w-0">
                    {/* Holds the line's height before the count is known. */}
                    <span aria-hidden className="invisible col-start-1 row-start-1 block font-serif text-numeral lg:text-numeral-lg">
                      0
                    </span>
                    <AnimatePresence mode="popLayout" initial={false}>
                      {reached ? (
                        <motion.span
                          key={step.count}
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -14 }}
                          transition={arrive}
                          className={cx("col-start-1 row-start-1 block font-serif tabular-nums lining-nums text-numeral lg:text-numeral-lg", hot ? "text-ember" : "text-ink")}
                        >
                          {step.count}
                        </motion.span>
                      ) : null}
                    </AnimatePresence>
                  </div>
                  <div className="min-w-0 pt-1 lg:pt-0">
                    {/* The rule the count stands on, inked in as far as its share of everyone Patron started from. */}
                    <span aria-hidden data-arrive="draw" style={order(row)} className="mt-2 hidden h-px w-full bg-hairline lg:block">
                      <motion.span initial={false} animate={{ scaleX: share }} transition={reduce ? { duration: 0 } : settle} className={cx("block h-px origin-left", hot ? "bg-ember" : "bg-ink")} />
                    </span>
                    <div data-arrive="rise" style={order(row + 1)} className="lg:mt-3.5">
                      <div className={cx("transition-opacity duration-300", !reached && "opacity-45")}>
                        <p className="font-medium text-ink">{step.label}</p>
                        <p className="text-small text-ink-3">{step.hint}</p>
                      </div>
                      <div className={cx("mt-3 flex min-h-6 flex-wrap items-center", row === 3 ? "gap-2" : "gap-1.5")}>{rows[row as 0 | 1 | 2 | 3].map((d) => dot(d, row))}</div>
                      <AnimatePresence initial={false}>
                        {step.note ? (
                          <motion.p key="note" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={arrive} className="overflow-hidden text-small text-ink-2">
                            <span className="block max-w-[44ch] pt-2">{step.note}</span>
                          </motion.p>
                        ) : null}
                      </AnimatePresence>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
          {per > 1 ? <p className="mt-8 text-small text-ink-3">Each dot stands for about {Math.round(per)} students.</p> : null}
        </div>
      </LayoutGroup>
    );
  }

  return (
    <LayoutGroup id={id}>
      <div className="overflow-hidden rounded-card border border-hairline bg-surface">
        {/* The status line folds away when the search ends. Taking it out in one go would move every row up
            at once, and the dots (which glide between rows) would lag behind the text for a moment. */}
        <AnimatePresence initial={false}>
          {status ? (
            <motion.div key="status" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={arrive} className="overflow-hidden">
              <div className={cx("flex items-center gap-2.5 border-b border-hairline px-5 py-3", state.phase === "failed" && "bg-rust-soft")}>
                {state.phase === "failed" ? null : <span className="pulse-dot size-1.5 shrink-0 rounded-full bg-ember" />}
                {/* The next line fades in as the last one fades out. Waiting for one to leave first left the
                    row blank for a moment on every change, and the line changes often. */}
                <div className="relative min-w-0 flex-1">
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.p key={status} initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }} transition={{ duration: 0.2 }} className={cx("w-full truncate text-small font-medium", state.phase === "failed" ? "text-rust" : "text-ink")}>
                      {status}
                    </motion.p>
                  </AnimatePresence>
                </div>
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
        {steps.map((step, row) => {
          const reached = step.count !== null;
          return (
            <div key={step.label} className={cx("grid grid-cols-[minmax(0,1fr)_40px] items-start gap-x-5 gap-y-2.5 px-5 py-4 md:grid-cols-[minmax(150px,220px)_40px_minmax(0,1fr)]", row > 0 && "border-t border-hairline")}>
              <div className={cx("transition-opacity duration-300", !reached && "opacity-45")}>
                <p className="text-small font-medium text-ink">{step.label}</p>
                <p className="text-label text-ink-3">{step.hint}</p>
              </div>
              <div className="relative h-6 overflow-hidden text-right">
                <AnimatePresence mode="popLayout" initial={false}>
                  {reached ? (
                    <motion.span key={step.count} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={arrive} className={cx("block text-heading font-medium tabular-nums leading-6", row === 3 && (step.count ?? 0) > 0 ? "text-ember-ink" : "text-ink")}>
                      {step.count}
                    </motion.span>
                  ) : null}
                </AnimatePresence>
              </div>
              <div className="col-span-2 min-w-0 md:col-span-1">
                <div className={cx("flex flex-wrap items-center", row === 3 ? "min-h-6 gap-2" : "min-h-6 gap-1.5")}>{rows[row as 0 | 1 | 2 | 3].map((d) => dot(d, row))}</div>
                <AnimatePresence initial={false}>
                  {step.note ? (
                    <motion.p key="note" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={arrive} className="overflow-hidden text-label text-ink-3">
                      <span className="block pt-1.5">{step.note}</span>
                    </motion.p>
                  ) : null}
                </AnimatePresence>
              </div>
            </div>
          );
        })}
        {per > 1 ? <p className="border-t border-hairline px-5 py-2 text-label text-ink-3">Each dot stands for about {Math.round(per)} students.</p> : null}
      </div>
    </LayoutGroup>
  );
}
