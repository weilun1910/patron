"use client";

/**
 * The picture of a profile build. Sources sit on the left. As Patron reads each one, every real quote shows as a line
 * of text, then settles into a small dot beside its source. When Patron sorts the quotes into work, a thread runs from
 * each dot to the piece of work it backs, and from the work to the strengths, skills and interests it shows.
 *
 * Everything is placed by layout.ts and drawn from the frame alone, so the same playhead always gives the same picture.
 */
import { useMemo } from "react";
import { isWorkNode, type RecQuote, type Recording } from "@/core/recording";
import { cx } from "../ui";
import { IconDocument, IconGlobe, IconLock, IconPen, IconRepo, type IconComponent } from "../icons";
import { type Frame, Masked, fresh, part, plain, prog, seen } from "./frame";
import { HIDDEN_BUCKET, curve, profileCast, type ProfileCast, type ProfileLayout } from "./layout";
import type { Script } from "./script";

const SOURCE_ICON: Record<string, IconComponent> = { github_repo: IconRepo, url: IconGlobe, pdf: IconDocument, text: IconPen, sample_pack: IconDocument };
const WORK_WORD: Record<string, string> = { project: "Project", experience: "Experience", writing: "Writing", course: "Coursework" };

/** File names and repo names are set in the mono face. */
const monoTitle = (kind: string, title = "") => kind === "github_repo" || /\.[a-z0-9]{2,4}$/i.test(title);

export function ProfileWeb({ rec, frame: f, layout: L, script: S, hideNames, spoken }: { rec: Recording; frame: Frame; layout: ProfileLayout; script: Script; hideNames: boolean; spoken: Set<number> }) {
  const cast = useMemo(() => profileCast(rec), [rec]);
  const terms = S.terms;
  const tall = L.stage.tall;

  // Threads that never move: computed once per layout.
  const threads = useMemo(() => quoteThreads(cast, L), [cast, L]);
  const edges = useMemo(() => edgeThreads(cast, L), [cast, L]);

  const grouping = S.groupingAt >= 0 && seen(f, S.groupingAt);
  const nodes = new Map([...cast.works, ...cast.shows].map((n) => [n.id, n]));

  // The quotes whose words are on screen: the last three spoken ones, until Patron starts sorting them into work.
  const reading: Array<{ q: RecQuote; age: number; step: number }> = [];
  if (!f.calm && !grouping) {
    for (let i = Math.min(f.cur, rec.steps.length - 1); i >= 0 && reading.length < 3; i--) {
      const s = rec.steps[i];
      if (s.kind === "quote" && spoken.has(i) && s.quote.quote) reading.push({ q: s.quote, age: reading.length, step: i });
    }
  } else if (f.calm) {
    const s = rec.steps[f.cur];
    if (s?.kind === "quote" && s.quote.quote) reading.push({ q: s.quote, age: 0, step: f.cur });
  }
  const newest = reading[0];
  const words = newest ? L.words(newest.q.id) : null;

  // The work card a frame is on, to light its quotes.
  const freshNode = (id: string | null) => !!id && fresh(f, S.nodeAt.get(id), 500);

  const bucketNodes = cast.works.filter((n) => L.workOf.get(n.id) === HIDDEN_BUCKET);
  const bucketSeen = bucketNodes.filter((n) => seen(f, S.nodeAt.get(n.id)));

  return (
    <div className="absolute left-0 top-0" style={{ width: L.stage.w, height: L.stage.h }}>
      <svg width={L.stage.w} height={L.stage.h} className="absolute inset-0 overflow-visible" aria-hidden>
        {/* source to its quotes */}
        <g fill="none" strokeLinecap="round">
          {rec.sources.map((src) => {
            const b = L.sources.get(src.id);
            const at = S.sourceAt.get(src.id);
            if (!b || !seen(f, at) || tall) return null;
            const reading = !seen(f, S.sourceDoneAt.get(src.id));
            return <path key={src.id} d={`M${b.anchor.x + 1},${b.anchor.y} L${b.field.x},${b.field.y}`} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - part(prog(f, at), 0.4)} stroke={reading ? "var(--color-ember)" : "var(--color-line)"} strokeWidth={0.9} opacity={reading ? 0.7 : 1} />;
          })}
        </g>
        {/* quote to work */}
        <g fill="none" strokeLinecap="round">
          {threads.map(({ q, d, node }) => {
            const at = S.nodeAt.get(node);
            if (!seen(f, at) || !seen(f, S.quoteAt.get(q.id))) return null;
            const p = part(prog(f, at), 0.75);
            const hot = fresh(f, at, 400);
            return <path key={q.id} d={d} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - p} stroke={hot ? "var(--color-ember)" : "var(--color-line)"} strokeWidth={hot ? 1 : 0.8} opacity={hot ? 0.9 : 0.85} />;
          })}
        </g>
        {/* work to what it shows */}
        <g fill="none" strokeLinecap="round">
          {edges.map(({ e, d }) => {
            const at = S.edgeAt.get(`${e.from}>${e.to}`);
            if (!seen(f, at)) return null;
            const p = part(prog(f, at), 0.9);
            const hot = fresh(f, at, 300) || fresh(f, S.nodeAt.get(e.to), 300);
            return <path key={`${e.from}>${e.to}`} d={d} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - p} stroke={hot ? "var(--color-ember)" : "var(--color-ink-4)"} strokeWidth={0.6 + 0.8 * e.strength} opacity={hot ? 0.9 : 0.3 + 0.45 * e.strength} />;
          })}
        </g>
        {/* the newest quote's words, tied to its dot */}
        {newest && words && !f.calm ? (
          <path
            d={curve(L.dots.get(newest.q.id) ?? { x: 0, y: 0 }, tall ? { x: words.x + 14, y: words.y } : { x: words.x - 6, y: words.y + 12 }, tall)}
            fill="none"
            stroke="var(--color-ember)"
            strokeWidth={0.9}
            pathLength={1}
            strokeDasharray="1 1"
            strokeDashoffset={1 - part(prog(f, newest.step), 0.35)}
            opacity={0.75}
          />
        ) : null}
        {/* quote dots */}
        <g>
          {cast.quotes.map((q) => {
            const at = S.quoteAt.get(q.id);
            if (!seen(f, at)) return null;
            const d = L.dots.get(q.id);
            if (!d) return null;
            const p = prog(f, at);
            const hot = fresh(f, at, 500) || freshNode(q.workId);
            const unused = grouping && !q.workId;
            const self = q.trust === "self_reported";
            const r = d.r * (f.calm ? 1 : part(p, 0.3)) * (hot ? 1.3 : 1);
            const tone = hot ? "var(--color-ember)" : unused ? "var(--color-ink-4)" : "var(--color-ink-3)";
            return <circle key={q.id} cx={d.x} cy={d.y} r={Math.max(0, r)} fill={self && !hot ? "var(--color-paper)" : tone} stroke={tone} strokeWidth={self ? 0.9 : 0} opacity={unused ? 0.6 : 1} />;
          })}
        </g>
        {/* what the work shows */}
        <g>
          {[...L.shows].map(([id, b]) => {
            const at = S.nodeAt.get(id);
            if (!seen(f, at)) return null;
            const hot = fresh(f, at, 500);
            return <circle key={id} cx={b.dot.x} cy={b.dot.y} r={(hot ? 3.4 : 2.8) * (f.calm ? 1 : part(prog(f, at), 0.3))} fill={hot ? "var(--color-ember)" : "var(--color-ink-2)"} />;
          })}
        </g>
      </svg>

      {/* sources */}
      {rec.sources.map((s) => {
        const b = L.sources.get(s.id);
        if (!b) return null;
        const start = S.sourceAt.get(s.id);
        const done = S.sourceDoneAt.get(s.id);
        const step = done !== undefined ? rec.steps[done] : undefined;
        const isDone = seen(f, done);
        const isReading = seen(f, start) && !isDone;
        const quotes = isDone && step?.kind === "source.done" ? step.quotes : cast.quotes.filter((q) => q.sourceId === s.id && seen(f, S.quoteAt.get(q.id))).length;
        const failed = isDone && step?.kind === "source.done" && step.failed;
        const unchanged = isDone && step?.kind === "source.done" && step.unchanged;
        const Icon = s.private ? IconLock : (SOURCE_ICON[s.kind] ?? IconDocument);
        const sub = failed ? "Couldn't read this" : unchanged ? "Nothing new" : isDone ? (quotes ? `${quotes} ${quotes === 1 ? "quote" : "quotes"}` : "Nothing to quote") : isReading ? (quotes ? `Reading, ${quotes} so far` : "Reading") : "Waiting";
        return (
          <div
            key={s.id}
            className={cx(
              "absolute flex items-center gap-2 overflow-hidden rounded-[8px] border transition-[border-color,background-color,opacity] duration-300",
              tall ? "flex-col justify-center gap-0.5 px-1 text-center" : "px-2.5",
              isReading ? "reading border-ember/50 bg-surface" : isDone ? "border-hairline bg-surface" : "border-dashed border-line bg-transparent",
              !isReading && !isDone && "opacity-70",
            )}
            style={{ left: b.x, top: b.y, width: b.w, height: b.h }}
          >
            {!b.compact && !tall ? <Icon className={cx("size-3.5", isReading ? "text-ember" : "text-ink-3")} /> : null}
            <div className={cx("min-w-0", tall ? "w-full" : "flex-1", b.compact && !tall && "flex items-baseline gap-2")}>
              <p className={cx("truncate leading-tight", monoTitle(s.kind, s.title) ? "font-mono text-[11.5px]" : "text-[12.5px] font-medium", isDone || isReading ? "text-ink" : "text-ink-3", b.compact && !tall && "min-w-0 flex-1")}>
                <Masked text={s.title} terms={terms} hide={hideNames} />
              </p>
              {b.compact ? (
                <p className={cx("shrink-0 text-[10.5px] tabular-nums leading-tight", isReading ? "text-ember-ink" : "text-ink-3")}>{isDone || isReading ? quotes : ""}</p>
              ) : (
                <p className={cx("truncate text-[11px] leading-tight", isReading ? "text-ember-ink" : failed ? "text-ink-2" : "text-ink-3")}>{sub}</p>
              )}
            </div>
          </div>
        );
      })}

      {/* the words being read */}
      {words
        ? reading.map(({ q, age, step }) => {
            const p = f.calm ? 1 : part(prog(f, step), 0.25);
            const src = rec.sources.find((x) => x.id === q.sourceId);
            const lift = tall ? 0 : age * 78;
            return (
              <div
                key={q.id}
                className="absolute transition-[transform,opacity] duration-500 ease-out"
                style={{ left: words.x, top: words.y - lift, width: words.w, opacity: (age === 0 ? p : age === 1 ? 0.4 : 0.16) * (tall && age > 0 ? 0 : 1), transform: `translateY(${age === 0 ? (1 - p) * 8 : 0}px)` }}
              >
                <blockquote className={cx("border-l-2 pl-3 text-ink", age === 0 ? "border-ember" : "border-line", q.code ? "font-mono text-[12.5px] leading-[1.55]" : "text-[14.5px] leading-[1.5]", tall ? "line-clamp-4" : "line-clamp-3")}>
                  <Masked text={q.code ? q.quote : plain(q.quote)} terms={terms} hide={hideNames} />
                </blockquote>
                {age === 0 ? (
                  <p className="mt-1 flex gap-2 pl-3.5 text-[11px] text-ink-3">
                    <span className={cx("text-ink-2", src && monoTitle(src.kind, src.title) && "font-mono text-[10.5px]")}>
                      <Masked text={src?.title ?? ""} terms={terms} hide={hideNames} />
                    </span>
                    {q.where ? (
                      <span className={cx("truncate", q.code && "font-mono text-[10.5px]")}>
                        <Masked text={q.where} terms={terms} hide={hideNames} />
                      </span>
                    ) : null}
                  </p>
                ) : null}
              </div>
            );
          })
        : null}

      {/* work */}
      {[...L.works].map(([id, b]) => {
        if (id === HIDDEN_BUCKET) {
          if (!bucketSeen.length) return null;
          const last = Math.max(...bucketSeen.map((n) => S.nodeAt.get(n.id) ?? -1));
          return (
            <div key={id} className={cx("absolute flex items-center rounded-[10px] border border-dashed px-3 transition-[border-color] duration-300", fresh(f, last, 400) ? "border-ember/60" : "border-line")} style={{ left: b.x, top: b.y, width: b.w, height: b.h, opacity: part(prog(f, S.nodeAt.get(bucketNodes[0].id)), 0.3) }}>
              <p className={cx("truncate text-ink-3", tall ? "text-[11.5px]" : "text-[12.5px]")}>
                {bucketSeen.length} more, hidden from matching
              </p>
            </div>
          );
        }
        const n = nodes.get(id);
        const at = S.nodeAt.get(id);
        if (!n || !seen(f, at)) return null;
        const p = f.calm ? 1 : part(prog(f, at), 0.3);
        const hot = fresh(f, at, 400);
        const quotes = cast.quotes.filter((q) => q.workId === id).length;
        const roomy = !tall && b.h >= 38;
        return (
          <div
            key={id}
            className={cx("absolute overflow-hidden rounded-[10px] border bg-surface transition-[border-color] duration-300", hot ? "border-ember/60" : "border-hairline", tall ? "flex items-center px-2.5" : "px-3", roomy ? "py-1.5" : "flex items-center")}
            style={{ left: b.x, top: b.y, width: b.w, height: b.h, opacity: p, transform: `translateX(${tall ? 0 : (1 - p) * 10}px)` }}
          >
            {roomy ? (
              <>
                <p className="flex items-center justify-between gap-2 text-[10.5px] leading-tight text-ink-3">
                  <span>{WORK_WORD[n.type] ?? "Work"}</span>
                  <span className="tabular-nums">{quotes ? `${quotes} ${quotes === 1 ? "quote" : "quotes"}` : ""}</span>
                </p>
                <p className={cx("mt-0.5 font-medium leading-tight text-ink", b.h >= 54 ? "line-clamp-2 text-[13px]" : "truncate text-[13px]")}>
                  <Masked text={n.label} terms={terms} hide={hideNames} />
                </p>
              </>
            ) : tall ? (
              <p className="line-clamp-2 w-full text-[11.5px] font-medium leading-[1.25] text-ink">
                <Masked text={n.label} terms={terms} hide={hideNames} />
              </p>
            ) : (
              <p className="flex w-full items-baseline gap-2 text-[12.5px] leading-tight">
                <span className="min-w-0 flex-1 truncate font-medium text-ink">
                  <Masked text={n.label} terms={terms} hide={hideNames} />
                </span>
                {quotes ? <span className="shrink-0 text-[10.5px] tabular-nums text-ink-3">{quotes}</span> : null}
              </p>
            )}
          </div>
        );
      })}

      {/* group titles and what the work shows */}
      {L.groups.map((g) => {
        const first = [...L.shows.keys()].find((id) => nodes.get(id)?.type === groupType(g.title));
        if (!first || !seen(f, S.nodeAt.get(first))) return null;
        return (
          <p key={g.title} className="absolute text-[11px] font-medium text-ink-3" style={{ left: g.x, top: g.y + 4 }}>
            {g.title}
          </p>
        );
      })}
      {[...L.shows].map(([id, b]) => {
        const n = nodes.get(id);
        const at = S.nodeAt.get(id);
        if (!n || !seen(f, at) || isWorkNode(n)) return null;
        const hot = fresh(f, at, 500);
        const p = f.calm ? 1 : part(prog(f, at), 0.3);
        return (
          <p
            key={id}
            className={cx("absolute truncate leading-none", hot ? "text-ink" : "text-ink-2")}
            style={{ left: tall ? b.x + 11 : b.x + 10, top: tall ? b.y + 3 : b.y + b.h / 2 - L.showText / 2 - 1, width: tall ? b.w - 10 : b.w - 12, fontSize: L.showText, opacity: p }}
          >
            <Masked text={n.label} terms={terms} hide={hideNames} />
          </p>
        );
      })}

      {/* re-checks suggest changes instead of rebuilding */}
      <Suggestions rec={rec} frame={f} layout={L} />
    </div>
  );
}

function quoteThreads(cast: ProfileCast, L: ProfileLayout): Array<{ q: RecQuote; d: string; node: string }> {
  const out: Array<{ q: RecQuote; d: string; node: string }> = [];
  for (const q of cast.quotes) {
    const a = L.dots.get(q.id);
    if (q.workId && a && L.workOf.has(q.workId)) out.push({ q, d: curve(a, L.threadEnd(q.id), L.stage.tall), node: q.workId });
  }
  return out;
}

function edgeThreads(cast: ProfileCast, L: ProfileLayout): Array<{ e: ProfileCast["edges"][number]; d: string }> {
  const out: Array<{ e: ProfileCast["edges"][number]; d: string }> = [];
  for (const e of cast.edges) {
    const card = L.workOf.get(e.from);
    const from = card ? L.works.get(card)?.out : undefined;
    const to = L.shows.get(e.to);
    if (from && to) out.push({ e, d: curve(from, L.stage.tall ? { x: to.dot.x, y: to.y } : to.dot, L.stage.tall) });
  }
  return out;
}

function groupType(title: string): string {
  return title === "Strengths" ? "signal" : title === "Skills" ? "skill" : "interest";
}

function Suggestions({ rec, frame: f, layout: L }: { rec: Recording; frame: Frame; layout: ProfileLayout }) {
  const items = rec.steps.map((s, i) => ({ s, i })).filter(({ s, i }) => s.kind === "suggestion" && seen(f, i));
  if (!items.length) return null;
  const x = L.stage.tall ? 14 : 468;
  const w = L.stage.tall ? L.stage.w - 28 : 320;
  return (
    <div className="absolute space-y-2" style={{ left: x, top: L.stage.tall ? L.stage.h - 150 : 40, width: w }}>
      <p className="text-[11px] font-medium text-ink-3">Suggested changes</p>
      {items.slice(-5).map(({ s, i }) => (
        <div key={i} className={cx("rounded-[10px] border bg-surface px-3 py-2 text-[12.5px] text-ink transition-[border-color] duration-300", fresh(f, i, 600) ? "border-ember/60" : "border-hairline")}>
          {s.kind === "suggestion" ? s.title : ""}
        </div>
      ))}
    </div>
  );
}
