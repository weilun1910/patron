"use client";

/**
 * The picture of a profile build. Sources sit on the left. As Patron reads each one, every real quote shows as a line
 * of text in one steady place near the middle, then settles into a small dot beside its source. When Patron sorts the
 * quotes into work, a thread runs from each dot to the piece of work it backs, and from the work to the strengths,
 * skills and interests it shows.
 *
 * At rest the picture keeps one complete path in ink (a sentence, its dot, the work it backs and one thing that work
 * shows) with the sentence readable beside its dot, and every other path drops to a hairline. On the admin page,
 * hovering or focusing a piece of work or a thing it shows puts its own path in ink instead.
 *
 * On a brief stage (the homepage band) that path is known from the start. Its sentence is read where it will rest and
 * never leaves, its piece of work is the one card, a few things that work shows are named, and the rest of the
 * record is quiet rows and a count.
 *
 * Words meant to be read are never faded: lines and dots step back at rest, text keeps a solid colour.
 *
 * Everything is placed by layout.ts and drawn from the frame alone, so the same playhead always gives the same picture.
 */
import { useId, useMemo, useState } from "react";
import { isWorkNode, maskPlain, type RecQuote, type Recording } from "@/core/recording";
import { cx } from "../ui";
import { IconDocument, IconGlobe, IconLock, IconMinus, IconPen, IconPlus, IconRepo, type IconComponent } from "../icons";
import { type Frame, Masked, fresh, part, plain, prog, seen } from "./frame";
import { HIDDEN_BUCKET, LEAD_MAX_LINES, curve, describeProfile, keptProof, profileCast, shortTitle, textWidth, type ProfileCast, type ProfileLayout, type Proof } from "./layout";
import type { Script } from "./script";

const SOURCE_ICON: Record<string, IconComponent> = { github_repo: IconRepo, url: IconGlobe, pdf: IconDocument, text: IconPen, sample_pack: IconDocument };
export const WORK_WORD: Record<string, string> = { project: "Project", experience: "Experience", writing: "Writing", course: "Coursework" };

/** File names and repo names are set in the mono face. */
export const monoTitle = (kind: string, title = "") => kind === "github_repo" || /\.[a-z0-9]{2,4}$/i.test(title);

const mix = (a: number, b: number, p: number) => a + (b - a) * p;

export type NodeFocus = { work?: string; show?: string } | null;

export function ProfileWeb({
  rec,
  frame: f,
  layout: L,
  script: S,
  hideNames,
  spoken,
  proof,
  proofP = 1,
  onFocusNode,
}: {
  rec: Recording;
  frame: Frame;
  layout: ProfileLayout;
  script: Script;
  hideNames: boolean;
  spoken: Set<number>;
  /** The path kept in ink: the resting one, or the one under the pointer. */
  proof: Proof | null;
  /** How far the kept path has come in, 0 to 1. */
  proofP?: number;
  /** Given on the admin page, where hovering or focusing a piece of work shows its path. */
  onFocusNode?: (focus: NodeFocus) => void;
}) {
  const cast = useMemo(() => profileCast(rec), [rec]);
  const terms = S.terms;
  const tall = L.stage.tall;
  const noteId = useId();

  // Threads that never move: computed once per layout.
  const threads = useMemo(() => quoteThreads(cast, L), [cast, L]);
  const edges = useMemo(() => edgeThreads(cast, L), [cast, L]);
  const quotesBySource = useMemo(() => {
    const m = new Map<string, number>();
    for (const q of cast.quotes) m.set(q.sourceId, (m.get(q.sourceId) ?? 0) + 1);
    return m;
  }, [cast]);

  const grouping = S.groupingAt >= 0 && seen(f, S.groupingAt);
  const nodes = new Map([...cast.works, ...cast.shows].map((n) => [n.id, n]));
  const brief = !!L.lead;
  // The path in ink: the one at rest or under the pointer, and on a brief stage the lead from the first frame.
  const kept = proof ?? L.lead;
  const fade = proof ? proofP : 0;
  const pq = kept?.quote.id ?? null;
  const pWork = kept ? L.workOf.get(kept.work.id) : null;
  const pShow = kept?.show?.id ?? null;
  const pEdge = kept?.show ? `${kept.work.id}>${kept.show.id}` : null;
  // On a brief stage the lead's sentence shows from the step that finds it. While that step plays it is being read.
  const leadAt = brief && pq ? S.quoteAt.get(pq) : undefined;
  const leadSeen = brief && seen(f, leadAt);
  const leadIn = brief ? part(prog(f, leadAt), 0.25) : 0;
  const leadNow = leadSeen && !proof && fresh(f, leadAt, 250);
  // What a screen reader gets in place of the lines: the same path in sentences, whatever the playhead is doing.
  const said = useMemo(() => describeProfile(rec, L.lead ?? keptProof(rec), (t) => (hideNames ? maskPlain(t, terms, "a name") : t)), [rec, L, hideNames, terms]);

  // The quotes whose words are on screen: the last three spoken ones, until Patron starts sorting them into work.
  // A brief stage reads one sentence, the lead, in the place it keeps.
  const reading: Array<{ q: RecQuote; age: number; step: number }> = [];
  if (!grouping && !brief) {
    for (let i = Math.min(f.cur, rec.steps.length - 1); i >= 0 && reading.length < 3; i--) {
      const s = rec.steps[i];
      if (s.kind === "quote" && spoken.has(i) && s.quote.quote) reading.push({ q: s.quote, age: reading.length, step: i });
    }
  }
  const newest = reading[0];
  const words = newest ? L.words(newest.q.id) : null;

  // The work card a frame is on, to light its quotes.
  const freshNode = (id: string | null) => !!id && fresh(f, S.nodeAt.get(id), 500);

  const bucketNodes = cast.works.filter((n) => L.workOf.get(n.id) === HIDDEN_BUCKET);
  const bucketSeen = bucketNodes.filter((n) => seen(f, S.nodeAt.get(n.id)));

  const note = kept && !tall && (proof || leadSeen) ? L.note(kept.quote.id) : null;
  const noteDot = kept && (proof || leadSeen) ? L.dots.get(kept.quote.id) : null;
  // A sentence above its dot hangs from its bottom edge, so the line to the dot meets the sentence, not the words.
  const above = !!note && !!noteDot && note.y + note.h <= noteDot.y;
  const noteEnd = note ? (above ? { x: note.x + 1, y: note.y + note.h - 2 } : { x: note.x + 1, y: note.y + 3 }) : null;
  const proofThread = kept ? threads.find((t) => t.q.id === kept.quote.id) : null;
  const proofEdge = pEdge ? edges.find(({ e }) => `${e.from}>${e.to}` === pEdge) : null;
  const pSource = kept ? rec.sources.find((x) => x.id === kept.quote.sourceId) : null;
  const plainText = (t: string) => (hideNames ? maskPlain(t, terms, "a name") : t);
  const tallySeen = [...L.tally.keys()].filter((k) => seen(f, S.nodeAt.get(k))).length;
  const tallyOn = (tall || brief) && tallySeen > 0;
  // The selected path is a 2px line on a brief stage, where it is the point of the picture.
  const inkW = brief ? 1.8 : 1.3;

  const hover = (focus: NodeFocus) =>
    onFocusNode
      ? {
          onMouseEnter: () => onFocusNode(focus),
          onMouseLeave: () => onFocusNode(null),
          onFocus: () => onFocusNode(focus),
          onBlur: () => onFocusNode(null),
        }
      : {};

  return (
    <div className="absolute left-0 top-0" style={{ width: L.stage.w, height: L.stage.h }}>
      {said.length ? (
        <ul className="sr-only">
          {said.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : null}
      <svg width={L.stage.w} height={L.stage.h} className="absolute inset-0 overflow-visible" aria-hidden>
        {/* source to its quotes; a source with nothing to quote has no stub */}
        <g fill="none" strokeLinecap="round">
          {rec.sources.map((src) => {
            const b = L.sources.get(src.id);
            const at = S.sourceAt.get(src.id);
            if (!b || !seen(f, at) || tall || !quotesBySource.get(src.id)) return null;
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
            const hot = fresh(f, at, 400) && !proof;
            return <path key={q.id} d={d} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - p} stroke={hot ? "var(--color-ember)" : "var(--color-line)"} strokeWidth={hot ? 1 : 0.8} opacity={hot ? 0.9 : mix(0.85, 0.4, fade)} />;
          })}
        </g>
        {/* work to what it shows */}
        <g fill="none" strokeLinecap="round">
          {edges.map(({ e, d }) => {
            const at = S.edgeAt.get(`${e.from}>${e.to}`);
            if (!seen(f, at)) return null;
            const p = part(prog(f, at), 0.9);
            const hot = (fresh(f, at, 300) || fresh(f, S.nodeAt.get(e.to), 300)) && !proof;
            // On a brief stage the lead's other lines are 1px context, and every other piece of work's are hairlines.
            const mine = brief && L.workOf.get(e.from) === pWork;
            const w = brief ? (mine ? 1 : 0.7) : 0.6 + 0.8 * e.strength;
            const rest = brief ? (mine ? mix(0.9, 0.8, fade) : mix(0.6, 0.4, fade)) : mix(0.3 + 0.45 * e.strength, 0.16, fade);
            return <path key={`${e.from}>${e.to}`} d={d} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - p} stroke={hot ? "var(--color-ember)" : "var(--color-ink-4)"} strokeWidth={w} opacity={hot ? 0.9 : rest} />;
          })}
        </g>
        {/* the newest quote's words, tied to its dot */}
        {newest && words ? (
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
            if (!seen(f, at) || q.id === pq) return null;
            const d = L.dots.get(q.id);
            if (!d) return null;
            const p = prog(f, at);
            const hot = (fresh(f, at, 500) || freshNode(q.workId)) && !proof;
            const unused = grouping && !q.workId;
            const self = q.trust === "self_reported";
            const r = d.r * part(p, 0.3) * (hot ? 1.3 : 1);
            const tone = hot ? "var(--color-ember)" : unused ? "var(--color-ink-4)" : "var(--color-ink-3)";
            return <circle key={q.id} cx={d.x} cy={d.y} r={Math.max(0, r)} fill={self && !hot ? "var(--color-paper)" : tone} stroke={tone} strokeWidth={self ? 0.9 : 0} opacity={(unused ? 0.6 : 1) * mix(1, 0.55, fade)} />;
          })}
        </g>
        {/* what the work shows */}
        <g>
          {[...L.shows].map(([id, b]) => {
            const at = S.nodeAt.get(id);
            if (!seen(f, at) || (id === pShow && proof)) return null;
            const hot = fresh(f, at, 500) && !proof;
            return <circle key={id} cx={b.dot.x} cy={b.dot.y} r={(hot ? 3.4 : 2.8) * part(prog(f, at), 0.3)} fill={hot ? "var(--color-ember)" : "var(--color-ink-2)"} opacity={mix(1, brief ? 0.7 : 0.45, fade)} />;
          })}
        </g>
        {/* a phone and a brief stage count what the work shows as a row of small dots, filled in as each is named */}
        {tallyOn ? (
          <g>
            {[...L.tally].map(([id, pt]) => {
              const at = S.nodeAt.get(id);
              const on = seen(f, at);
              const hot = on && fresh(f, at, 400) && !proof;
              return <circle key={id} cx={pt.x} cy={pt.y} r={2.3} fill={on ? (hot ? "var(--color-ember)" : "var(--color-ink-3)") : "var(--color-paper)"} stroke={on ? "none" : "var(--color-line)"} strokeWidth={0.8} opacity={brief ? mix(1, 0.6, fade) : 1} />;
            })}
          </g>
        ) : null}

        {/* the kept path, on top of everything, in ink */}
        {proof && proofThread ? <path d={proofThread.d} fill="none" stroke="var(--color-ink)" strokeWidth={inkW} strokeLinecap="round" opacity={fade} /> : null}
        {proof && proofEdge ? <path d={proofEdge.d} fill="none" stroke="var(--color-ink)" strokeWidth={inkW} strokeLinecap="round" opacity={fade} /> : null}
        {noteEnd && noteDot ? (
          brief ? (
            // The line from the sentence to its dot is there for as long as the sentence is.
            <path d={curve(noteDot, noteEnd, true)} fill="none" stroke={leadNow ? "var(--color-ember)" : "var(--color-ink)"} strokeWidth={0.9} strokeLinecap="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={proof ? 0 : 1 - part(prog(f, leadAt), 0.35)} opacity={leadNow ? 0.8 : mix(0.45, 0.75, fade)} />
          ) : (
            <path d={curve(noteDot, noteEnd, true)} fill="none" stroke="var(--color-ink)" strokeWidth={0.9} strokeLinecap="round" opacity={0.7 * fade} />
          )
        ) : null}
        {noteDot ? (
          <circle
            cx={noteDot.x}
            cy={noteDot.y}
            r={noteDot.r * (brief && !proof ? part(prog(f, leadAt), 0.3) : 1) * (leadNow ? 1.3 : mix(1, 1.6, fade))}
            fill={leadNow ? "var(--color-ember)" : fade > 0.5 ? "var(--color-ink)" : brief ? "var(--color-ink-2)" : "var(--color-ink-3)"}
            stroke="var(--color-paper)"
            strokeWidth={brief && !leadNow ? 1.5 * fade : 1.5}
          />
        ) : null}
        {proof && pShow && L.shows.get(pShow) ? <circle cx={L.shows.get(pShow)!.dot.x} cy={L.shows.get(pShow)!.dot.y} r={mix(2.8, 3.6, fade)} fill="var(--color-ink)" /> : null}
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
        const sub = failed ? "Couldn’t read this" : unchanged ? "Nothing new" : isDone ? (quotes ? `${quotes} ${quotes === 1 ? "quote" : "quotes"}` : "Nothing to quote") : isReading ? (quotes ? `Reading, ${quotes} so far` : "Reading") : "Waiting";
        const mono = monoTitle(s.kind, s.title);
        const px = mono ? 11.5 : 12.5;
        const room = tall ? b.w - 8 : b.w - (b.compact ? 46 : 40);
        // A title too long for its card drops a trailing aside in brackets before it is cut. The whole title is one hover or focus away.
        const shown = !s.private && textWidth(s.title, px) > room ? shortTitle(s.title) : s.title;
        const clipped = !s.private && (shown !== s.title || textWidth(shown, px) > room);
        const inProof = pSource?.id === s.id;
        return (
          <div
            key={s.id}
            tabIndex={clipped ? 0 : undefined}
            aria-label={clipped ? plainText(s.title) : undefined}
            className={cx(
              "group absolute rounded-[8px] border outline-none transition-[border-color,background-color,opacity] duration-300 focus-visible:z-20",
              isReading ? "reading border-ember/50 bg-surface" : isDone ? (inProof && fade > 0.5 ? "border-ink-4 bg-surface" : "border-hairline bg-surface") : "border-dashed border-line bg-transparent",
              clipped && "hover:z-20",
            )}
            style={{ left: b.x, top: b.y, width: b.w, height: b.h }}
          >
            <div className={cx("flex h-full items-center gap-2 overflow-hidden rounded-[8px]", tall ? "flex-col justify-center gap-0.5 px-1 text-center" : "px-2.5")}>
              {!b.compact && !tall ? <Icon className={cx("size-3.5 shrink-0", isReading ? "text-ember" : "text-ink-3")} /> : null}
              <div className={cx("min-w-0", tall ? "w-full" : "flex-1", b.compact && !tall && "flex items-baseline gap-2")}>
                <p className={cx("truncate leading-tight", mono ? "font-mono text-[11.5px]" : "text-[12.5px] font-medium", isDone || isReading ? "text-ink" : "text-ink-2", b.compact && !tall && "min-w-0 flex-1")}>
                  <Masked text={shown} terms={terms} hide={hideNames} />
                </p>
                {b.compact ? (
                  <p className={cx("shrink-0 text-[10.5px] tabular-nums leading-tight", isReading ? "text-ember-ink" : "text-ink-3")}>{isDone || isReading ? quotes : ""}</p>
                ) : (
                  // A card not yet read has no fill, so its second line sits on the panel and takes the darker grey.
                  <p className={cx("truncate text-[11px] leading-tight", isReading ? "text-ember-ink" : failed || !isDone ? "text-ink-2" : "text-ink-3")}>{sub}</p>
                )}
              </div>
            </div>
            {clipped ? <Flyout mono={mono} px={px} text={s.title} terms={terms} hide={hideNames} radius={8} /> : null}
          </div>
        );
      })}

      {/* the words being read */}
      {words
        ? reading.map(({ q, age, step }) => {
            const p = part(prog(f, step), 0.25);
            const src = rec.sources.find((x) => x.id === q.sourceId);
            const lift = tall ? 0 : age * 78;
            return (
              <div
                key={q.id}
                className="absolute transition-[transform,opacity] duration-500 ease-out"
                style={{ left: words.x, top: words.y - lift, width: words.w, opacity: (age === 0 ? p : age === 1 ? 0.4 : 0.16) * (tall && age > 0 ? 0 : 1), transform: `translateY(${age === 0 ? (1 - p) * 8 : 0}px)` }}
              >
                <blockquote className={cx("border-l-2 pl-3 text-ink", age === 0 ? "border-copper" : "border-line", q.code ? "font-mono text-[12.5px] leading-[1.55]" : "text-[14.5px] leading-[1.5]", tall ? "line-clamp-4" : "line-clamp-3")}>
                  <Masked text={q.code ? q.quote : plain(q.quote)} terms={terms} hide={hideNames} />
                </blockquote>
                {age === 0 ? <Credit source={src} where={q.where} code={q.code} terms={terms} hide={hideNames} className="mt-1 pl-3.5" /> : null}
              </div>
            );
          })
        : null}

      {/* the kept sentence, beside its own dot */}
      {kept && note ? (
        <div
          id={`${noteId}-proof`}
          className={cx("absolute", note.backed && "rounded-[8px] border border-hairline bg-paper/95 py-1.5 pr-2")}
          style={{ left: note.x, ...(above ? { bottom: L.stage.h - (note.y + note.h) } : { top: note.y }), width: note.w, opacity: brief ? Math.max(leadIn, fade) : fade, transform: `translateY(${(1 - (brief ? Math.max(leadIn, fade) : fade)) * 6}px)` }}
        >
          <blockquote
            className={cx("border-l-2 pl-3 text-ink transition-[border-color] duration-300", brief ? (leadNow ? "border-copper" : fade > 0.5 ? "border-ink" : "border-ink-4") : "line-clamp-4 border-ink", kept.quote.code && "font-mono")}
            style={{ fontSize: kept.quote.code ? L.noteText - 1 : L.noteText, lineHeight: `${L.noteLine}px`, ...(brief ? { display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: LEAD_MAX_LINES, overflow: "hidden" } : {}) }}
          >
            <Masked text={kept.quote.code ? kept.quote.quote : plain(kept.quote.quote)} terms={terms} hide={hideNames} />
          </blockquote>
          <Credit source={pSource ?? undefined} where={kept.quote.where} code={kept.quote.code} terms={terms} hide={hideNames} stacked={brief} className={brief ? "mt-2 pl-3.5" : "mt-1 pl-3.5"} />
        </div>
      ) : null}

      {/* work */}
      {[...L.works].map(([id, b]) => {
        if (id === HIDDEN_BUCKET) {
          if (!bucketSeen.length) return null;
          const last = Math.max(...bucketSeen.map((n) => S.nodeAt.get(n.id) ?? -1));
          return (
            <div key={id} className={cx("absolute flex items-center rounded-[10px] border border-dashed px-3 transition-[border-color] duration-300", fresh(f, last, 400) && !proof ? "border-ember/60" : "border-line")} style={{ left: b.x, top: b.y, width: b.w, height: b.h, opacity: part(prog(f, S.nodeAt.get(bucketNodes[0].id)), 0.3) }}>
              <p className={cx("truncate text-ink-2", tall ? "text-[11.5px]" : "text-[12.5px]")}>{bucketSeen.length} more, hidden from matching</p>
            </div>
          );
        }
        const n = nodes.get(id);
        const at = S.nodeAt.get(id);
        if (!n || !seen(f, at)) return null;
        const p = part(prog(f, at), 0.3);
        const hot = fresh(f, at, 400) && !proof;
        const isKept = pWork === id;
        const quotes = cast.quotes.filter((q) => q.workId === id).length;
        if (brief && !isKept) return <WorkRow key={id} box={b} label={n.label} quotes={quotes} p={p} hot={hot} terms={terms} hide={hideNames} say={plainText} />;
        const roomy = !tall && b.h >= 38;
        const px = tall ? 11.5 : 13;
        const lines = (roomy && b.h >= 54) || tall ? 2 : 1;
        const clipped = textWidth(n.label, px) > (b.w - (roomy || tall ? 24 : 44)) * lines;
        const focusable = !!onFocusNode || clipped;
        return (
          <div
            key={id}
            {...hover({ work: id })}
            tabIndex={focusable ? 0 : undefined}
            aria-label={focusable ? `${plainText(n.label)}, ${quotes} ${quotes === 1 ? "quote" : "quotes"}` : undefined}
            aria-describedby={isKept && note ? `${noteId}-proof` : undefined}
            className={cx(
              "group absolute rounded-[10px] border bg-surface outline-none transition-[border-color,box-shadow] duration-300 focus-visible:z-20 focus-visible:ring-2 focus-visible:ring-ember",
              // The one card on a brief stage is outlined in ink at rest; anywhere else the kept card gets a quieter edge.
              hot ? "border-ember/60" : isKept && fade > 0.3 ? (brief ? "border-ink" : "border-ink/40") : brief ? "border-line" : "border-hairline",
              focusable && "hover:z-20",
            )}
            style={{ left: b.x, top: b.y, width: b.w, height: b.h, opacity: p, transform: `translateX(${tall ? 0 : (1 - p) * 10}px)` }}
          >
            <div className={cx("h-full overflow-hidden rounded-[10px]", tall ? "flex items-center px-2.5" : "px-3", roomy ? "py-1.5" : "flex items-center")}>
              {roomy ? (
                <>
                  <p className="flex items-center justify-between gap-2 text-[10.5px] leading-tight text-ink-3">
                    <span>{WORK_WORD[n.type] ?? "Work"}</span>
                    <span className="tabular-nums">{quotes ? `${quotes} ${quotes === 1 ? "quote" : "quotes"}` : ""}</span>
                  </p>
                  <p className={cx("font-medium text-ink", brief ? "mt-1 line-clamp-2 text-[14px] leading-[1.25]" : "mt-0.5 leading-tight", !brief && (b.h >= 54 ? "line-clamp-2 text-[13px]" : "truncate text-[13px]"))}>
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
            {clipped ? <Flyout px={px} text={n.label} terms={terms} hide={hideNames} weight="medium" radius={10} /> : null}
          </div>
        );
      })}

      {/* group titles and what the work shows */}
      {L.groups.map((g) => {
        // A brief stage has one title over its short list. The room has one for each kind of thing.
        const first = brief ? [...L.shows.keys()].find((id) => seen(f, S.nodeAt.get(id))) : [...L.shows.keys()].find((id) => nodes.get(id)?.type === groupType(g.title));
        if (!first || !seen(f, S.nodeAt.get(first))) return null;
        return (
          <p key={g.title} className={cx("absolute text-[11px] font-medium leading-none", brief ? "text-ink-2" : "text-ink-3")} style={{ left: g.x, top: g.y + 2 }}>
            {g.title}
          </p>
        );
      })}
      {[...L.shows].map(([id, b]) => {
        const n = nodes.get(id);
        const at = S.nodeAt.get(id);
        if (!n || !seen(f, at) || isWorkNode(n)) return null;
        const hot = fresh(f, at, 500) && !proof;
        const isKept = pShow === id;
        const p = part(prog(f, at), 0.3);
        const w = b.w - 12;
        // On a brief stage the kept one is the largest label in the column.
        const px = brief && isKept ? LEAD_SHOW_TEXT : L.showText;
        const clipped = textWidth(n.label, px) > w;
        const focusable = !!onFocusNode || clipped;
        return (
          <p
            key={id}
            {...hover({ show: id })}
            tabIndex={focusable ? 0 : undefined}
            aria-label={focusable ? plainText(n.label) : undefined}
            aria-describedby={isKept && note ? `${noteId}-proof` : undefined}
            className={cx("group absolute leading-none outline-none focus-visible:z-20 focus-visible:underline focus-visible:decoration-line focus-visible:underline-offset-4", hot || isKept ? "text-ink" : "text-ink-2", isKept && "font-medium", focusable && "hover:z-20")}
            style={{ left: b.x + 10, top: b.y + b.h / 2 - px / 2 - 1, width: w, fontSize: px, opacity: p }}
          >
            <span className="block truncate">
              <Masked text={n.label} terms={terms} hide={hideNames} />
            </span>
            {clipped ? (
              <span aria-hidden className="pointer-events-none absolute -left-1.5 -top-1 hidden whitespace-nowrap rounded-[4px] bg-paper px-1.5 py-1 text-ink shadow-[0_0_0_1px_var(--color-hairline)] group-hover:block group-focus-visible:block">
                <Masked text={n.label} terms={terms} hide={hideNames} />
              </span>
            ) : null}
          </p>
        );
      })}

      {/* a phone counts what the work shows, and a brief stage counts what it doesn't name */}
      {tallyOn && L.tallyLabel ? (
        brief ? (
          <p className="absolute whitespace-nowrap text-[12px] leading-none tabular-nums text-ink-2" style={{ left: L.tallyLabel.x, top: L.tallyLabel.y }}>
            and {tallySeen} more
          </p>
        ) : (
          <p className="absolute -translate-x-1/2 whitespace-nowrap text-[10.5px] leading-none text-ink-2" style={{ left: L.tallyLabel.x, top: L.tallyLabel.y }}>
            {tallySeen} {tallySeen === 1 ? "thing" : "things"} the work shows
          </p>
        )
      ) : null}

      {/* re-checks suggest changes instead of rebuilding */}
      <Suggestions rec={rec} frame={f} layout={L} terms={terms} hide={hideNames} />
    </div>
  );
}

/** How many pieces of work a phone lists before "Show more". */
const ENDING_FIRST = 3;

/**
 * How a phone ends a profile: the pieces of work as a list. The kept one is open, with the sentence behind it and one
 * thing it shows. Every other row opens the same way when it is picked, one at a time, so a second piece of work can
 * be traced with a thumb or a keyboard. It sets its own height.
 */
export function ProfileEnding({ rec, proof, terms, hideNames }: { rec: Recording; proof: Proof; terms: string[]; hideNames: boolean }) {
  const uid = useId();
  const cast = useMemo(() => profileCast(rec), [rec]);
  // The kept piece first, then the rest in the order Patron found them. Each has its own best sentence.
  const rows = useMemo(() => {
    const works = cast.works.filter((n) => n.visible);
    return [proof.work, ...works.filter((n) => n.id !== proof.work.id)].map((work) => ({
      work,
      proof: work.id === proof.work.id ? proof : keptProof(rec, { work: work.id }),
      quotes: cast.quotes.filter((q) => q.workId === work.id).length,
    }));
  }, [rec, cast, proof]);
  const [open, setOpen] = useState<string | null>(proof.work.id);
  const [all, setAll] = useState(false);
  const listed = all ? rows : rows.slice(0, ENDING_FIRST);
  const more = rows.length - listed.length;
  return (
    <div className="pb-1">
      <p className="text-small text-ink-2">
        Patron found {rows.length} {rows.length === 1 ? "piece" : "pieces"} of work. {rows.length === 1 ? "Here is a sentence that backs it up." : "Pick one to see a sentence that backs it up."}
      </p>
      <ul className="mt-3 border-y border-hairline">
        {listed.map(({ work, proof: pr, quotes }, i) => {
          const isOpen = open === work.id && !!pr;
          const src = pr ? rec.sources.find((x) => x.id === pr.quote.sourceId) : undefined;
          const Sign = isOpen ? IconMinus : IconPlus;
          return (
            <li key={work.id} className={i ? "border-t border-hairline" : undefined}>
              <button
                type="button"
                disabled={!pr}
                aria-expanded={pr ? isOpen : undefined}
                aria-controls={pr ? `${uid}-${i}` : undefined}
                onClick={() => setOpen(isOpen ? null : work.id)}
                className="flex min-h-11 w-full items-center gap-3 py-2.5 text-left outline-none focus-visible:underline focus-visible:decoration-line focus-visible:underline-offset-4"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-[11px] leading-tight text-ink-2">
                    {WORK_WORD[work.type] ?? "Work"}, {quotes} {quotes === 1 ? "quote" : "quotes"}
                  </span>
                  <span className={cx("mt-0.5 line-clamp-2 font-medium leading-snug", isOpen ? "text-[15px] text-ink" : "text-[14px] text-ink-2")}>
                    <Masked text={work.label} terms={terms} hide={hideNames} />
                  </span>
                </span>
                {pr ? <Sign className="size-4 shrink-0 text-ink-2" /> : null}
              </button>
              {pr ? (
                <div id={`${uid}-${i}`} hidden={!isOpen} className="pb-4">
                  <blockquote className={cx("border-l-2 border-ink pl-3 text-ink", pr.quote.code ? "font-mono text-[13px] leading-[1.55]" : "text-[16px] leading-[1.5]")}>
                    <Masked text={pr.quote.code ? pr.quote.quote : plain(pr.quote.quote)} terms={terms} hide={hideNames} />
                  </blockquote>
                  <Credit source={src} where={pr.quote.where} code={pr.quote.code} terms={terms} hide={hideNames} stacked className="mt-2 pl-3.5" />
                  {pr.show ? (
                    <p className="mt-3 text-small text-ink-2">
                      Shows{" "}
                      <span className="font-medium text-ink">
                        <Masked text={pr.show.label} terms={terms} hide={hideNames} />
                      </span>
                    </p>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {more > 0 ? (
        <button type="button" onClick={() => setAll(true)} className="mt-1 inline-flex min-h-11 items-center text-small font-medium text-ink underline decoration-line underline-offset-4 outline-none focus-visible:decoration-ink">
          Show {more} more
        </button>
      ) : null}
    </div>
  );
}

/**
 * Where a sentence came from: the source's title and the place in it, quieter than the words themselves. `stacked`
 * gives each its own line, for a sentence that sits straight on the panel: both lines keep the darker grey there.
 */
export function Credit({ source, where, code, terms, hide, stacked, className }: { source?: { kind: string; title: string }; where: string; code: boolean; terms: string[]; hide: boolean; stacked?: boolean; className?: string }) {
  const place = where && where !== source?.title ? where : "";
  if (stacked) {
    return (
      <p className={cx("min-w-0 text-[12px] leading-[1.35] text-ink-2", className)}>
        {source ? (
          <span className={cx("block truncate font-medium", monoTitle(source.kind, source.title) && "font-mono text-[11.5px]")}>
            <Masked text={source.title} terms={terms} hide={hide} />
          </span>
        ) : null}
        {place ? (
          <span className={cx("block truncate", code && "font-mono text-[11.5px]")}>
            <Masked text={place} terms={terms} hide={hide} />
          </span>
        ) : null}
      </p>
    );
  }
  return (
    <p className={cx("flex min-w-0 gap-2 text-[11px] leading-tight text-ink-3", className)}>
      {source ? (
        <span className={cx("shrink-0 text-ink-2", monoTitle(source.kind, source.title) && "font-mono text-[10.5px]")}>
          <Masked text={source.title} terms={terms} hide={hide} />
        </span>
      ) : null}
      {place ? (
        <span className={cx("min-w-0 truncate", code && "font-mono text-[10.5px]")}>
          <Masked text={place} terms={terms} hide={hide} />
        </span>
      ) : null}
    </p>
  );
}

/** The kept thing a piece of work shows, on a brief stage: the largest label in its column. */
const LEAD_SHOW_TEXT = 16.5;

/**
 * A piece of work that is not the lead, on a brief stage: one quiet row, with a small dot where its quotes arrive and
 * how many there are. Its words sit straight on the panel, so they keep the darker grey.
 */
function WorkRow({ box: b, label, quotes, p, hot, terms, hide, say }: { box: { x: number; y: number; w: number; h: number }; label: string; quotes: number; p: number; hot: boolean; terms: string[]; hide: boolean; say: (t: string) => string }) {
  const small = b.h < 24;
  const px = small ? 11.5 : 13;
  const clipped = textWidth(label, px) > b.w - 14 - (quotes ? 22 : 0) - 8;
  // "syllabot, syllabus-to-calendar web app": the name before the comma carries the weight, so a cut lands on the rest.
  const cut = label.indexOf(", ");
  const name = cut > 1 ? label.slice(0, cut) : label;
  const what = cut > 1 ? label.slice(cut + 2) : "";
  return (
    <div
      tabIndex={clipped ? 0 : undefined}
      aria-label={clipped ? `${say(label)}, ${quotes} ${quotes === 1 ? "quote" : "quotes"}` : undefined}
      className={cx("group absolute flex items-center gap-2 outline-none focus-visible:z-20", clipped && "hover:z-20")}
      style={{ left: b.x, top: b.y, width: b.w, height: b.h, opacity: p, transform: `translateX(${(1 - p) * 10}px)` }}
    >
      <span aria-hidden className={cx("size-[5px] shrink-0 -translate-x-1/2 rounded-full transition-colors duration-300", hot ? "bg-ember" : "bg-ink-3")} />
      <span className={cx("min-w-0 flex-1 truncate leading-[1.3] text-ink-2", hot && "text-ink")} style={{ fontSize: px }}>
        <span className="font-medium">
          <Masked text={name} terms={terms} hide={hide} />
        </span>
        {what ? <Masked text={`, ${what}`} terms={terms} hide={hide} /> : null}
      </span>
      {quotes ? (
        <span className="shrink-0 pr-2 text-[11px] tabular-nums leading-none text-ink-2" aria-label={clipped ? undefined : `${quotes} ${quotes === 1 ? "quote" : "quotes"}`}>
          {quotes}
        </span>
      ) : null}
      {clipped ? <Flyout px={px} text={label} terms={terms} hide={hide} weight="medium" radius={8} /> : null}
    </div>
  );
}

/** The whole of a title the card cuts short, shown over the card while it is hovered or focused. */
function Flyout({ text, terms, hide, px, mono, weight, radius }: { text: string; terms: string[]; hide: boolean; px: number; mono?: boolean; weight?: "medium"; radius: number }) {
  return (
    <span
      aria-hidden
      className={cx("pointer-events-none absolute -inset-x-px -top-px z-10 hidden border border-line bg-surface px-3 py-2 leading-snug text-ink shadow-lift group-hover:block group-focus-visible:block", mono && "font-mono", weight === "medium" && "font-medium")}
      style={{ fontSize: px, borderRadius: radius }}
    >
      <Masked text={text} terms={terms} hide={hide} />
    </span>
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

function Suggestions({ rec, frame: f, layout: L, terms, hide }: { rec: Recording; frame: Frame; layout: ProfileLayout; terms: string[]; hide: boolean }) {
  const items = rec.steps.map((s, i) => ({ s, i })).filter(({ s, i }) => s.kind === "suggestion" && seen(f, i));
  if (!items.length) return null;
  const x = L.stage.tall ? 14 : 468;
  const w = L.stage.tall ? L.stage.w - 28 : 320;
  return (
    <div className="absolute space-y-2" style={{ left: x, top: L.stage.tall ? Math.max(14, L.stage.h - 150) : 40, width: w }}>
      <p className="text-[11px] font-medium text-ink-3">Suggested changes</p>
      {items.slice(-5).map(({ s, i }) => (
        <div key={i} className={cx("rounded-[10px] border bg-surface px-3 py-2 text-[12.5px] text-ink transition-[border-color] duration-300", fresh(f, i, 600) ? "border-ember/60" : "border-hairline")}>
          {s.kind === "suggestion" ? <Masked text={s.title} terms={terms} hide={hide} /> : null}
        </div>
      ))}
    </div>
  );
}
