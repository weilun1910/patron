"use client";

/**
 * The picture of a search. The role's requirements sit on the left and the people Patron judged on the right, with
 * the pool they came from beside the strip at the bottom. When the judge settles a level for a requirement, a thread
 * lights from the requirement to the person, and the strip along the bottom says why: the quote it cited and where
 * that came from, set apart from the judge's own note. The shortlist resolves at the end, and the picture rests on
 * the top person's best evidence for a must-have, with that thread in ink.
 */
import { useMemo } from "react";
import { LEVEL_WORDS, maskPlain, type RecCited, type Recording, type Step } from "@/core/recording";
import { cx } from "../ui";
import { IconCheck } from "../icons";
import { type Frame, Masked, fresh, part, plain, prog, seen } from "./frame";
import { curve, searchCast, textWidth, type SearchCast, type SearchLayout } from "./layout";
import { shortReq, type Script } from "./script";

type Level = 0 | 1 | 2 | 3;

/** A thread's look by level. Not shown draws nothing. */
const THREAD: Record<Level, { w: number; color: string; dash?: string; opacity: number } | null> = {
  0: null,
  1: { w: 0.9, color: "var(--color-ink-4)", dash: "3 3", opacity: 0.9 },
  2: { w: 1.15, color: "var(--color-ink-3)", opacity: 0.85 },
  3: { w: 1.7, color: "var(--color-ink-2)", opacity: 0.9 },
};

/** Below this height a person's card shows one line. */
const ONE_LINE = 34;

export function SearchWeb({ rec, frame: f, layout: L, script: S, hideNames, rest = 0 }: { rec: Recording; frame: Frame; layout: SearchLayout; script: Script; hideNames: boolean; rest?: number }) {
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

  // The reason on screen: the latest level or second look, until the next person. At rest, the top person's best.
  const resting = useMemo(() => (shortlist?.length ? restCard(rec, cast, shortlist[0]) : null), [rec, cast, shortlist]);
  const card = rest > 0 && resting ? resting : cardAt(rec, f);
  const restKey = rest > 0 && resting ? `${resting.alias}|${resting.requirementId}` : null;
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
  const restThread = restKey ? levels.get(restKey) : undefined;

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
            if (!a || !b || !look || key === restKey) return null;
            const hot = fresh(f, v.at, 250) && !restKey;
            const p = part(prog(f, v.at), 0.6);
            const out = shortlist && !shortlist.includes(alias);
            const base = out ? 0.22 : hot ? 1 : look.opacity;
            return (
              <path
                key={key}
                d={curve(a, b, false)}
                pathLength={1}
                strokeDasharray={look.dash && p >= 1 ? look.dash : "1 1"}
                strokeDashoffset={look.dash && p >= 1 ? 0 : 1 - p}
                stroke={hot ? (v.lifted ? "var(--color-moss)" : "var(--color-ember)") : look.color}
                strokeWidth={look.w}
                opacity={base * (1 - 0.45 * rest)}
                style={{ transition: "opacity 600ms ease-out" }}
              />
            );
          })}
        </g>
        {/* at rest, the top person's best evidence for a must-have, in ink */}
        {restKey && restThread ? (
          <path d={curve(L.requirements.get(resting!.requirementId)!.anchor, L.candidates.get(resting!.alias)!.anchor, false)} fill="none" stroke="var(--color-ink)" strokeWidth={1.8} strokeLinecap="round" opacity={0.35 + 0.65 * rest} />
        ) : null}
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
        const on = focusReq === r.id && (!ended || !!restKey);
        // As many lines as the box holds, and the whole requirement over the box on hover or focus when it doesn't fit.
        const padY = tall ? 12 : 16;
        const lineH = L.reqText * 1.375;
        const lines = Math.max(1, Math.min(4, Math.floor((b.h - padY - 15) / lineH)));
        const clipped = textWidth(r.text, L.reqText) > (b.w - (tall ? 20 : 28)) * lines * 0.94;
        return (
          <div
            key={r.id}
            tabIndex={clipped ? 0 : undefined}
            aria-label={clipped ? `${r.kind === "must" ? "Must have" : "Nice to have"}: ${hideNames ? maskPlain(r.text, S.terms, "a name") : r.text}` : undefined}
            className={cx("group absolute rounded-[10px] border bg-surface outline-none transition-[border-color] duration-300 focus-visible:z-20", clipped && "hover:z-20", on ? (restKey ? "border-ink/40" : "border-ember/60") : "border-hairline")}
            style={{ left: b.x, top: b.y, width: b.w, height: b.h, opacity: p, transform: `translateX(${(1 - p) * -8}px)` }}
          >
            <div className={cx("h-full overflow-hidden rounded-[10px]", tall ? "px-2.5 py-1.5" : "px-3.5 py-2")}>
              <p className="text-[10.5px] font-medium leading-tight text-ink-3">{r.kind === "must" ? "Must have" : "Nice to have"}</p>
              <p className="mt-0.5 overflow-hidden text-ink [-webkit-box-orient:vertical] [display:-webkit-box]" style={{ fontSize: L.reqText, lineHeight: `${lineH}px`, WebkitLineClamp: lines }}>
                <Masked text={r.text} terms={S.terms} hide={hideNames} />
              </p>
            </div>
            {clipped ? (
              <div aria-hidden className={cx("pointer-events-none absolute -inset-x-px -top-px z-10 hidden rounded-[10px] border border-line bg-surface shadow-lift group-hover:block group-focus-visible:block", tall ? "px-2.5 py-1.5" : "px-3.5 py-2")}>
                <p className="text-[10.5px] font-medium leading-tight text-ink-3">{r.kind === "must" ? "Must have" : "Nice to have"}</p>
                <p className="mt-0.5 text-ink" style={{ fontSize: L.reqText, lineHeight: `${lineH}px` }}>
                  <Masked text={r.text} terms={S.terms} hide={hideNames} />
                </p>
              </div>
            ) : null}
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
        const one = b.h < ONE_LINE;
        const summary = cast.requirements
          .map((r) => {
            const v = levels.get(`${alias}|${r.id}`);
            const req = shortReq(rec, r.id);
            return v ? `${hideNames ? maskPlain(req, S.terms, "a name") : req}: ${LEVEL_WORDS[v.level].toLowerCase()}` : null;
          })
          .filter(Boolean)
          .join("; ");
        return (
          <div
            key={alias}
            className={cx(
              "absolute flex items-center gap-2.5 rounded-[10px] border px-3 transition-[border-color,background-color,opacity] duration-500",
              lookNow ? "border-ember bg-surface" : inList ? "border-moss/50 bg-surface" : now ? "border-ember/50 bg-surface" : "border-hairline bg-surface",
            )}
            style={{ left: b.x, top: b.y, width: b.w, height: b.h, opacity: shortlist && !inList ? 0.5 : p, transform: `translateX(${(1 - p) * 8}px)` }}
          >
            {inList ? <span className={cx("grid shrink-0 place-items-center rounded-full bg-moss font-semibold leading-none text-paper tabular-nums", one ? "size-4 text-[9.5px]" : "size-5 text-[10.5px]")}>{rank}</span> : null}
            <div className={cx("min-w-0 flex-1", one && "flex items-baseline gap-2")}>
              <p className={cx("truncate font-medium leading-tight text-ink", tall || one ? "text-[12px]" : "text-[13.5px]", one && "min-w-0 shrink")}>{name(alias)}</p>
              <p className={cx("flex items-center gap-1.5 truncate leading-tight", one ? "shrink-0" : "mt-0.5", tall || one ? "text-[10px]" : "text-[11px]", inList || (look && look.lifted.length) ? "text-moss-ink" : "text-ink-3")}>
                {!j && !shortlist ? <span className="pulse-dot size-1.5 shrink-0 rounded-full bg-ember" /> : null}
                {inList && !one ? <IconCheck className="size-3" strokeWidth={2} /> : null}
                {status}
              </p>
              {summary ? <span className="sr-only">{`. ${summary}.`}</span> : null}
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

      {/* why the judge gave that level */}
      {card ? <Reason rec={rec} card={card} layout={L} frame={f} name={name} terms={S.terms} hideNames={hideNames} fade={restKey ? rest : null} /> : null}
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

/** The reason for this frame: the latest level or second look that found something, until the next person starts. */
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

/**
 * Where a finished search rests: the top person's strongest cited evidence, on a must-have when there is one. Only a
 * level backed by a real quote counts, so the strip always shows words the judge actually cited.
 */
export function restCard(rec: Recording, cast: SearchCast, alias: string): Card | null {
  const latest = new Map<string, Card>();
  rec.steps.forEach((s, i) => {
    if (s.kind === "level" && s.alias === alias) latest.set(s.requirementId, { at: i, alias, requirementId: s.requirementId, level: s.level, cited: s.cited, note: s.note, lifted: false, passage: "" });
    if (s.kind === "second_look" && s.alias === alias)
      for (const l of s.lifted) latest.set(l.requirementId, { at: i, alias, requirementId: l.requirementId, level: l.level, cited: l.cited, note: "", lifted: true, passage: l.passage });
  });
  const must = new Set(cast.requirements.filter((r) => r.kind === "must").map((r) => r.id));
  const order = cast.requirements.map((r) => r.id);
  const quoted = (c: Card) => c.cited.some((x) => x.quote) || (c.lifted && !!c.passage);
  const score = (c: Card) => (must.has(c.requirementId) ? 10 : 0) + c.level * 2 + (c.cited.some((x) => x.trust === "verified") ? 1 : 0);
  const picks = [...latest.values()].filter((c) => c.level > 0 && quoted(c));
  picks.sort((a, b) => score(b) - score(a) || order.indexOf(a.requirementId) - order.indexOf(b.requirementId));
  return picks[0] ?? null;
}

/** Three small marks, filled up to the level. */
function LevelMark({ level, tone }: { level: Level; tone: string }) {
  return (
    <span className="flex gap-[2px]" aria-hidden>
      {[1, 2, 3].map((n) => (
        <span key={n} className={cx("h-2 w-[3px] rounded-[1px]", n <= level ? tone : "bg-line")} />
      ))}
    </span>
  );
}

function Reason({ rec, card, layout: L, frame: f, name, terms, hideNames, fade }: { rec: Recording; card: Card; layout: SearchLayout; frame: Frame; name: (a: string) => string; terms: string[]; hideNames: boolean; fade: number | null }) {
  const box = L.card(card.requirementId, card.alias);
  const tall = L.stage.tall;
  const p = fade ?? (f.calm ? 1 : part(prog(f, card.at), 0.2));
  const first = card.cited.find((c) => c.quote) ?? card.cited[0];
  const text = card.lifted ? card.passage || first?.quote || "" : first?.quote || "";
  const code = !!first?.code && !card.lifted;
  const isPrivate = !text && card.cited.some((c) => !c.quote);
  const note = card.note.trim();
  const levelTone = card.lifted ? "text-moss-ink" : card.level === 3 ? "text-ink" : "text-ink-2";
  const markTone = card.lifted ? "bg-moss" : card.level === 3 ? "bg-ink" : "bg-ink-3";
  const twoCols = !tall && !!text && !!note;
  return (
    <div className="absolute border-t border-hairline pt-3" style={{ left: box.x, top: box.y, width: box.w, height: box.h, opacity: p, transform: `translateY(${(1 - p) * 4}px)` }}>
      <p className="flex items-baseline justify-between gap-4 text-[11.5px] leading-tight">
        <span className="min-w-0 truncate">
          <span className="font-medium text-ink">{name(card.alias)}</span>
          <span className="text-ink-3"> on </span>
          <span className="text-ink-2">
            <Masked text={shortReq(rec, card.requirementId)} terms={terms} hide={hideNames} />
          </span>
        </span>
        <span className={cx("flex shrink-0 items-center gap-1.5", levelTone)}>
          <LevelMark level={card.level} tone={markTone} />
          {card.lifted ? `${LEVEL_WORDS[card.level]} after a second look` : LEVEL_WORDS[card.level]}
        </span>
      </p>
      <div className={cx("mt-2.5", twoCols && "grid grid-cols-[minmax(0,1fr)_200px] gap-6")}>
        {text ? (
          <figure className="min-w-0">
            <blockquote className={cx("border-l-2 pl-3 text-ink", tall ? "line-clamp-4" : "line-clamp-3", card.lifted ? "border-moss" : "border-ember", code ? "font-mono text-[12px] leading-[1.55]" : "text-[13.5px] leading-[1.45]")}>
              <Masked text={code ? text : plain(text)} terms={terms} hide={hideNames} />
            </blockquote>
            {first ? (
              <figcaption className="mt-1 flex min-w-0 gap-2 pl-3.5 text-[11px] leading-tight text-ink-3">
                <span className="shrink-0 text-ink-2">
                  <Masked text={first.from} terms={terms} hide={hideNames} />
                </span>
                {first.where && first.where !== first.from ? (
                  <span className={cx("min-w-0 truncate", first.code && "font-mono text-[10.5px]")}>
                    <Masked text={first.where} terms={terms} hide={hideNames} />
                  </span>
                ) : null}
              </figcaption>
            ) : null}
          </figure>
        ) : null}
        {isPrivate ? (
          <p className="text-[12.5px] leading-[1.5] text-ink-3">This came from a private repo, so the words aren&apos;t shown.</p>
        ) : null}
        {note && (twoCols || !text) ? (
          <div className="min-w-0">
            <p className="text-[10.5px] font-medium leading-tight text-ink-3">{text ? "The judge's note" : "No quote cited. The judge's note"}</p>
            <p className={cx("mt-1 text-[12px] leading-[1.45] text-ink-2", text ? "line-clamp-4" : "line-clamp-3")}>
              <Masked text={note} terms={terms} hide={hideNames} />
            </p>
          </div>
        ) : null}
        {!text && !note && !isPrivate ? <p className="text-[12.5px] text-ink-3">No quote cited.</p> : null}
      </div>
    </div>
  );
}
