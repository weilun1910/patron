"use client";

/**
 * The picture of a search. The role's requirements sit on the left and the people Patron judged on the right, with
 * the pool they came from underneath. When the judge cites real evidence for a requirement, a thread lights from the
 * requirement to the person and the quote shows for a moment between them. The shortlist resolves at the end.
 */
import { useMemo } from "react";
import { LEVEL_WORDS, type RecCited, type Recording, type Step } from "@/core/recording";
import { cx } from "../ui";
import { IconCheck } from "../icons";
import { type Frame, Masked, fresh, part, plain, prog, seen } from "./frame";
import { curve, searchCast, type SearchLayout } from "./layout";
import type { Script } from "./script";

type Level = 0 | 1 | 2 | 3;

/** A thread's look by level. Not shown draws nothing. */
const THREAD: Record<Level, { w: number; color: string; dash?: string; opacity: number } | null> = {
  0: null,
  1: { w: 0.9, color: "var(--color-ink-4)", dash: "3 3", opacity: 0.9 },
  2: { w: 1.15, color: "var(--color-ink-3)", opacity: 0.85 },
  3: { w: 1.7, color: "var(--color-ink-2)", opacity: 0.9 },
};

export function SearchWeb({ rec, frame: f, layout: L, script: S, hideNames }: { rec: Recording; frame: Frame; layout: SearchLayout; script: Script; hideNames: boolean }) {
  const cast = useMemo(() => searchCast(rec), [rec]);
  const tall = L.stage.tall;
  const name = (alias: string) => (hideNames ? alias : (S.people.get(alias)?.name ?? alias));

  // Each person's level on each requirement as of this frame, raised where a second look found more.
  const levels = new Map<string, { level: Level; at: number; lifted: boolean }>();
  for (let i = 0; i <= Math.min(f.calm ? rec.steps.length - 1 : f.cur, rec.steps.length - 1); i++) {
    const s = rec.steps[i];
    if (s.kind === "level") levels.set(`${s.alias}|${s.requirementId}`, { level: s.level, at: i, lifted: false });
    if (s.kind === "second_look") for (const l of s.lifted) levels.set(`${s.alias}|${l.requirementId}`, { level: l.level, at: i, lifted: true });
  }
  const judged = new Map<string, Extract<Step, { kind: "judged" }>>();
  const looked = new Map<string, Extract<Step, { kind: "second_look" }>>();
  for (const [alias, i] of S.judgedAt) if (seen(f, i)) judged.set(alias, rec.steps[i] as Extract<Step, { kind: "judged" }>);
  for (const [alias, i] of S.lookAt) if (seen(f, i)) looked.set(alias, rec.steps[i] as Extract<Step, { kind: "second_look" }>);
  const shortlist = S.shortlistAt >= 0 && seen(f, S.shortlistAt) ? (rec.steps[S.shortlistAt] as Extract<Step, { kind: "shortlist" }>).aliases : null;
  const ended = S.endAt >= 0 && seen(f, S.endAt);

  // The quote between a requirement and a person: from the latest level or second look, until the next person.
  const card = cardAt(rec, f);
  const focusReq = card?.requirementId ?? null;
  const focusAlias = card?.alias ?? (f.cur >= 0 && "alias" in (rec.steps[f.cur] ?? {}) ? (rec.steps[f.cur] as { alias: string }).alias : null);

  // The pool: everyone the search started from, then who could be considered, then who was judged.
  const filter = S.filterAt >= 0 && seen(f, S.filterAt) ? (rec.steps[S.filterAt] as Extract<Step, { kind: "filter" }>) : null;
  const retrieval = S.retrievalAt >= 0 && seen(f, S.retrievalAt) ? (rec.steps[S.retrievalAt] as Extract<Step, { kind: "retrieval" }>) : null;
  const poolScale = L.pool.length / Math.max(1, cast.pool);
  const eligibleDots = filter ? Math.round(filter.eligible * poolScale) : L.pool.length;
  const keptDots = retrieval ? Math.round(retrieval.kept * poolScale) : eligibleDots;
  const poolWords = retrieval
    ? judged.size >= retrieval.kept || ended
      ? `${retrieval.kept} judged of ${cast.pool} people`
      : judged.size
        ? `${judged.size} of ${retrieval.kept} judged so far`
        : `${retrieval.kept} of ${cast.pool} people to judge`
    : filter
      ? `${filter.eligible} of ${cast.pool} people can be considered`
      : `${cast.pool} people`;
  const rolePrg = f.calm ? 1 : prog(f, S.roleAt);

  return (
    <div className="absolute left-0 top-0" style={{ width: L.stage.w, height: L.stage.h }}>
      <svg width={L.stage.w} height={L.stage.h} className="absolute inset-0 overflow-visible" aria-hidden>
        {/* requirement to person, one thread per level */}
        <g fill="none" strokeLinecap="round">
          {[...levels].map(([key, v]) => {
            const [alias, rid] = key.split("|");
            const a = L.requirements.get(rid)?.anchor;
            const b = L.candidates.get(alias)?.anchor;
            const look = THREAD[v.level];
            if (!a || !b || !look) return null;
            const hot = fresh(f, v.at, 250);
            const p = part(prog(f, v.at), 0.6);
            const out = shortlist && !shortlist.includes(alias);
            return (
              <path
                key={key}
                d={curve(a, b, false)}
                pathLength={1}
                strokeDasharray={look.dash && p >= 1 ? look.dash : "1 1"}
                strokeDashoffset={look.dash && p >= 1 ? 0 : 1 - p}
                stroke={hot ? (v.lifted ? "var(--color-moss)" : "var(--color-ember)") : look.color}
                strokeWidth={look.w}
                opacity={out ? 0.22 : hot ? 1 : look.opacity}
                style={{ transition: "opacity 600ms ease-out" }}
              />
            );
          })}
        </g>
        {/* the pool */}
        <g>
          {L.pool.map((p, i) => {
            if (!seen(f, S.roleAt) || i / Math.max(1, L.pool.length) > rolePrg * 1.4) return null;
            const out = i >= eligibleDots;
            const passed = !out && i >= keptDots;
            return <circle key={i} cx={p.x} cy={p.y} r={2.6} fill={out || passed ? "var(--color-paper)" : "var(--color-ink-3)"} stroke={out ? "var(--color-line)" : "var(--color-ink-3)"} strokeWidth={out || passed ? 0.9 : 0} style={{ transition: "fill 500ms, stroke 500ms" }} />;
          })}
        </g>
      </svg>

      {/* requirements */}
      {cast.requirements.map((r, i) => {
        const b = L.requirements.get(r.id);
        if (!b || !seen(f, S.roleAt)) return null;
        const p = f.calm ? 1 : part(prog(f, S.roleAt) - i * 0.08, 0.4);
        const on = focusReq === r.id && !ended;
        return (
          <div
            key={r.id}
            className={cx("absolute overflow-hidden rounded-[10px] border bg-surface transition-[border-color] duration-300", tall ? "px-2.5 py-1.5" : "px-3.5 py-2", on ? "border-ember/60" : "border-hairline")}
            style={{ left: b.x, top: b.y, width: b.w, height: b.h, opacity: p, transform: `translateX(${(1 - p) * -8}px)` }}
          >
            <p className="text-[10.5px] font-medium leading-tight text-ink-3">{r.kind === "must" ? "Must have" : "Nice to have"}</p>
            <p className={cx("mt-0.5 leading-snug text-ink", tall ? "line-clamp-3" : "line-clamp-3")} style={{ fontSize: L.reqText }}>
              {r.text}
            </p>
          </div>
        );
      })}

      {/* the people judged */}
      {cast.aliases.map((alias) => {
        const b = L.candidates.get(alias);
        const at = S.candidateAt.get(alias);
        if (!b || !seen(f, at)) return null;
        const p = f.calm ? 1 : part(prog(f, at), 0.3);
        const j = judged.get(alias);
        const look = looked.get(alias);
        const lookNow = look && fresh(f, S.lookAt.get(alias), 300);
        const inList = shortlist?.includes(alias);
        const rank = shortlist ? shortlist.indexOf(alias) + 1 : 0;
        const status = shortlist ? (inList ? "Shortlisted" : j?.clears ? "Cleared the bar" : "Not shortlisted") : look ? (look.lifted.length ? "Second look found more" : "Second look") : j ? (j.clears === null ? "Judged" : j.clears ? "Clears the bar" : "Falls short") : "Judging";
        const now = focusAlias === alias && !shortlist;
        return (
          <div
            key={alias}
            className={cx(
              "absolute flex items-center gap-2.5 rounded-[10px] border px-3 transition-[border-color,background-color,opacity] duration-500",
              lookNow ? "border-ember bg-surface" : inList ? "border-moss/50 bg-surface" : now ? "border-ember/50 bg-surface" : "border-hairline bg-surface",
            )}
            style={{ left: b.x, top: b.y, width: b.w, height: b.h, opacity: shortlist && !inList ? 0.5 : p, transform: `translateX(${(1 - p) * 8}px)` }}
          >
            {inList ? (
              <span className="grid size-5 shrink-0 place-items-center rounded-full bg-moss text-[10.5px] font-semibold text-paper tabular-nums">{rank}</span>
            ) : null}
            <div className="min-w-0 flex-1">
              <p className={cx("truncate font-medium leading-tight text-ink", tall ? "text-[12px]" : "text-[13.5px]")}>{name(alias)}</p>
              <p className={cx("mt-0.5 flex items-center gap-1.5 truncate leading-tight", tall ? "text-[10px]" : "text-[11px]", inList || (look && look.lifted.length) ? "text-moss-ink" : "text-ink-3")}>
                {!j && !shortlist ? <span className="pulse-dot size-1.5 shrink-0 rounded-full bg-ember" /> : null}
                {inList ? <IconCheck className="size-3" strokeWidth={2} /> : null}
                {status}
              </p>
            </div>
            {!tall ? (
              <div className="flex shrink-0 gap-[3px]" aria-hidden>
                {cast.requirements.map((r) => {
                  const v = levels.get(`${alias}|${r.id}`);
                  return <span key={r.id} title={v ? LEVEL_WORDS[v.level] : undefined} className={cx("size-2.5 rounded-[2px] border transition-colors duration-300", !v ? "border-hairline" : v.level === 0 ? "border-line" : v.level === 1 ? "border-ink-4 bg-ink-4" : v.level === 2 ? "border-ink-3 bg-ink-3" : "border-ink bg-ink")} />;
                })}
              </div>
            ) : null}
          </div>
        );
      })}

      {/* pool words */}
      {seen(f, S.roleAt) ? (
        <p className="absolute text-[11px] text-ink-3 transition-opacity duration-300" style={{ left: L.poolLabel.x, top: L.poolLabel.y }}>
          {poolWords}
        </p>
      ) : null}

      {/* the quote the judge cited */}
      {card ? <Quote card={card} layout={L} frame={f} name={name} terms={hideNames ? (S.people.get(card.alias)?.terms ?? []) : []} hideNames={hideNames} /> : null}
    </div>
  );
}

interface Card {
  at: number;
  alias: string;
  requirementId: string;
  level: Level;
  cited: RecCited[];
  note: string;
  lifted: boolean;
  passage: string;
}

/** The quote card for this frame: the latest level or second look that found something, until the next person starts. */
function cardAt(rec: Recording, f: Frame): Card | null {
  for (let i = Math.min(f.cur, rec.steps.length - 1); i >= 0; i--) {
    const s = rec.steps[i];
    if (s.kind === "level") {
      if (!s.cited.length && s.level === 0 && !s.note) return null;
      return { at: i, alias: s.alias, requirementId: s.requirementId, level: s.level, cited: s.cited, note: s.note, lifted: false, passage: "" };
    }
    if (s.kind === "second_look") {
      const l = s.lifted[0];
      return l ? { at: i, alias: s.alias, requirementId: l.requirementId, level: l.level, cited: l.cited, note: "", lifted: true, passage: l.passage } : null;
    }
    if (s.kind === "judging" || s.kind === "shortlist" || s.kind === "end" || s.kind === "explain" || s.kind === "role") return null;
  }
  return null;
}

function Quote({ card, layout: L, frame: f, name, terms, hideNames }: { card: Card; layout: SearchLayout; frame: Frame; name: (a: string) => string; terms: string[]; hideNames: boolean }) {
  const box = L.card(card.requirementId, card.alias);
  const p = f.calm ? 1 : part(prog(f, card.at), 0.2);
  const first = card.cited.find((c) => c.quote) ?? card.cited[0];
  const text = card.lifted ? card.passage || first?.quote || "" : first?.quote || "";
  const isPrivate = !text && card.cited.some((c) => !c.quote);
  return (
    <div
      className={cx("absolute rounded-[12px] border bg-raised px-4 py-3 shadow-[0_1px_2px_rgb(27_26_22/0.06),0_8px_24px_-12px_rgb(27_26_22/0.18)]", card.lifted ? "border-moss/40" : "border-hairline")}
      style={{ left: box.x, top: box.y, width: box.w, opacity: p, transform: `translateY(${(1 - p) * 6}px)` }}
    >
      <p className="flex items-baseline justify-between gap-3 text-[11px] leading-tight">
        <span className="font-medium text-ink">{name(card.alias)}</span>
        <span className={card.lifted ? "text-moss-ink" : "text-ink-2"}>{card.lifted ? `${LEVEL_WORDS[card.level]} after a second look` : LEVEL_WORDS[card.level]}</span>
      </p>
      {text ? (
        <blockquote className={cx("mt-2 line-clamp-4 border-l-2 pl-3 text-ink", card.lifted ? "border-moss" : "border-ember", first?.code && !card.lifted ? "font-mono text-[12px] leading-[1.55]" : "text-[13.5px] leading-[1.5]")}>
          <Masked text={first?.code && !card.lifted ? text : plain(text)} terms={terms} hide={hideNames} />
        </blockquote>
      ) : isPrivate ? (
        <p className="mt-2 border-l-2 border-line pl-3 text-[12.5px] leading-[1.5] text-ink-3">This came from a private repo, so the words aren&apos;t shown.</p>
      ) : (
        <p className="mt-2 line-clamp-3 border-l-2 border-line pl-3 text-[12.5px] leading-[1.5] text-ink-3">
          <Masked text={card.note || "No quote cited."} terms={terms} hide={hideNames} />
        </p>
      )}
      {text && first ? (
        <p className="mt-1.5 flex gap-2 truncate pl-3.5 text-[11px] text-ink-3">
          <span className="truncate text-ink-2">
            <Masked text={first.from} terms={terms} hide={hideNames} />
          </span>
          {first.where ? <span className={cx("truncate", first.code && "font-mono text-[10.5px]")}>{first.where}</span> : null}
        </p>
      ) : null}
    </div>
  );
}
