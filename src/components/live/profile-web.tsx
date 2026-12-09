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
 * Everything is placed by layout.ts and drawn from the frame alone, so the same playhead always gives the same picture.
 */
import { useId, useMemo } from "react";
import { isWorkNode, maskPlain, type RecQuote, type Recording } from "@/core/recording";
import { cx } from "../ui";
import { IconDocument, IconGlobe, IconLock, IconPen, IconRepo, type IconComponent } from "../icons";
import { type Frame, Masked, fresh, part, plain, prog, seen } from "./frame";
import { HIDDEN_BUCKET, NOTE_LINE, NOTE_TEXT, curve, profileCast, textWidth, type ProfileCast, type ProfileLayout, type Proof } from "./layout";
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
  const fade = proof ? proofP : 0;
  const pq = proof?.quote.id ?? null;
  const pWork = proof ? L.workOf.get(proof.work.id) : null;
  const pShow = proof?.show?.id ?? null;
  const pEdge = proof?.show ? `${proof.work.id}>${proof.show.id}` : null;

  // The quotes whose words are on screen: the last three spoken ones, until Patron starts sorting them into work.
  const reading: Array<{ q: RecQuote; age: number; step: number }> = [];
  if (!f.calm && !grouping) {
    for (let i = Math.min(f.cur, rec.steps.length - 1); i >= 0 && reading.length < 3; i--) {
      const s = rec.steps[i];
      if (s.kind === "quote" && spoken.has(i) && s.quote.quote) reading.push({ q: s.quote, age: reading.length, step: i });
    }
  } else if (f.calm && !proof) {
    const s = rec.steps[f.cur];
    if (s?.kind === "quote" && s.quote.quote) reading.push({ q: s.quote, age: 0, step: f.cur });
  }
  const newest = reading[0];
  const words = newest ? L.words(newest.q.id) : null;

  // The work card a frame is on, to light its quotes.
  const freshNode = (id: string | null) => !!id && fresh(f, S.nodeAt.get(id), 500);

  const bucketNodes = cast.works.filter((n) => L.workOf.get(n.id) === HIDDEN_BUCKET);
  const bucketSeen = bucketNodes.filter((n) => seen(f, S.nodeAt.get(n.id)));

  const note = proof && !tall ? L.note(proof.quote.id) : null;
  const noteDot = proof ? L.dots.get(proof.quote.id) : null;
  // A sentence above its dot hangs from its bottom edge, so the line to the dot meets the sentence, not the words.
  const above = !!note && !!noteDot && note.y + note.h <= noteDot.y;
  const noteEnd = note ? (above ? { x: note.x + 1, y: note.y + note.h - 2 } : { x: note.x + 1, y: note.y + 3 }) : null;
  const proofThread = proof ? threads.find((t) => t.q.id === proof.quote.id) : null;
  const proofEdge = pEdge ? edges.find(({ e }) => `${e.from}>${e.to}` === pEdge) : null;
  const pSource = proof ? rec.sources.find((x) => x.id === proof.quote.sourceId) : null;
  const plainText = (t: string) => (hideNames ? maskPlain(t, terms, "a name") : t);
  const tallyOn = tall && [...L.tally.keys()].some((k) => seen(f, S.nodeAt.get(k)));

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
            return <path key={`${e.from}>${e.to}`} d={d} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - p} stroke={hot ? "var(--color-ember)" : "var(--color-ink-4)"} strokeWidth={0.6 + 0.8 * e.strength} opacity={hot ? 0.9 : mix(0.3 + 0.45 * e.strength, 0.16, fade)} />;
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
            if (!seen(f, at) || q.id === pq) return null;
            const d = L.dots.get(q.id);
            if (!d) return null;
            const p = prog(f, at);
            const hot = (fresh(f, at, 500) || freshNode(q.workId)) && !proof;
            const unused = grouping && !q.workId;
            const self = q.trust === "self_reported";
            const r = d.r * (f.calm ? 1 : part(p, 0.3)) * (hot ? 1.3 : 1);
            const tone = hot ? "var(--color-ember)" : unused ? "var(--color-ink-4)" : "var(--color-ink-3)";
            return <circle key={q.id} cx={d.x} cy={d.y} r={Math.max(0, r)} fill={self && !hot ? "var(--color-paper)" : tone} stroke={tone} strokeWidth={self ? 0.9 : 0} opacity={(unused ? 0.6 : 1) * mix(1, 0.55, fade)} />;
          })}
        </g>
        {/* what the work shows */}
        <g>
          {[...L.shows].map(([id, b]) => {
            const at = S.nodeAt.get(id);
            if (!seen(f, at) || id === pShow) return null;
            const hot = fresh(f, at, 500) && !proof;
            return <circle key={id} cx={b.dot.x} cy={b.dot.y} r={(hot ? 3.4 : 2.8) * (f.calm ? 1 : part(prog(f, at), 0.3))} fill={hot ? "var(--color-ember)" : "var(--color-ink-2)"} opacity={mix(1, 0.45, fade)} />;
          })}
        </g>
        {/* a phone counts what the work shows as a row of small dots, filled in as each is named */}
        {tallyOn ? (
          <g>
            {[...L.tally].map(([id, pt]) => {
              const at = S.nodeAt.get(id);
              const on = seen(f, at);
              const hot = on && fresh(f, at, 400) && !proof;
              return <circle key={id} cx={pt.x} cy={pt.y} r={2.3} fill={on ? (hot ? "var(--color-ember)" : "var(--color-ink-3)") : "var(--color-paper)"} stroke={on ? "none" : "var(--color-line)"} strokeWidth={0.8} />;
            })}
          </g>
        ) : null}

        {/* the kept path, on top of everything, in ink */}
        {proof && proofThread ? <path d={proofThread.d} fill="none" stroke="var(--color-ink)" strokeWidth={1.3} strokeLinecap="round" opacity={fade} /> : null}
        {proof && proofEdge ? <path d={proofEdge.d} fill="none" stroke="var(--color-ink)" strokeWidth={1.3} strokeLinecap="round" opacity={fade} /> : null}
        {noteEnd && noteDot ? <path d={curve(noteDot, noteEnd, true)} fill="none" stroke="var(--color-ink)" strokeWidth={0.9} strokeLinecap="round" opacity={0.7 * fade} /> : null}
        {proof && noteDot ? <circle cx={noteDot.x} cy={noteDot.y} r={noteDot.r * mix(1, 1.6, fade)} fill={fade > 0.5 ? "var(--color-ink)" : "var(--color-ink-3)"} stroke="var(--color-paper)" strokeWidth={1.5} /> : null}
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
        const sub = failed ? "Couldn't read this" : unchanged ? "Nothing new" : isDone ? (quotes ? `${quotes} ${quotes === 1 ? "quote" : "quotes"}` : "Nothing to quote") : isReading ? (quotes ? `Reading, ${quotes} so far` : "Reading") : "Waiting";
        const mono = monoTitle(s.kind, s.title);
        const px = mono ? 11.5 : 12.5;
        const room = tall ? b.w - 8 : b.w - (b.compact ? 46 : 40);
        const clipped = !s.private && textWidth(s.title, px) > room;
        const inProof = pSource?.id === s.id;
        return (
          <div
            key={s.id}
            tabIndex={clipped ? 0 : undefined}
            aria-label={clipped ? plainText(s.title) : undefined}
            className={cx(
              "group absolute rounded-[8px] border outline-none transition-[border-color,background-color,opacity] duration-300 focus-visible:z-20",
              isReading ? "reading border-ember/50 bg-surface" : isDone ? (inProof && fade > 0.5 ? "border-ink-4 bg-surface" : "border-hairline bg-surface") : "border-dashed border-line bg-transparent",
              !isReading && !isDone && "opacity-70",
              clipped && "hover:z-20",
            )}
            style={{ left: b.x, top: b.y, width: b.w, height: b.h }}
          >
            <div className={cx("flex h-full items-center gap-2 overflow-hidden rounded-[8px]", tall ? "flex-col justify-center gap-0.5 px-1 text-center" : "px-2.5")}>
              {!b.compact && !tall ? <Icon className={cx("size-3.5 shrink-0", isReading ? "text-ember" : "text-ink-3")} /> : null}
              <div className={cx("min-w-0", tall ? "w-full" : "flex-1", b.compact && !tall && "flex items-baseline gap-2")}>
                <p className={cx("truncate leading-tight", mono ? "font-mono text-[11.5px]" : "text-[12.5px] font-medium", isDone || isReading ? "text-ink" : "text-ink-3", b.compact && !tall && "min-w-0 flex-1")}>
                  <Masked text={s.title} terms={terms} hide={hideNames} />
                </p>
                {b.compact ? (
                  <p className={cx("shrink-0 text-[10.5px] tabular-nums leading-tight", isReading ? "text-ember-ink" : "text-ink-3")}>{isDone || isReading ? quotes : ""}</p>
                ) : (
                  <p className={cx("truncate text-[11px] leading-tight", isReading ? "text-ember-ink" : failed ? "text-ink-2" : "text-ink-3")}>{sub}</p>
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
                {age === 0 ? <Credit source={src} where={q.where} code={q.code} terms={terms} hide={hideNames} className="mt-1 pl-3.5" /> : null}
              </div>
            );
          })
        : null}

      {/* the kept sentence, beside its own dot */}
      {proof && note ? (
        <div id={`${noteId}-proof`} className={cx("absolute", note.backed && "rounded-[8px] border border-hairline bg-paper/95 py-1.5 pr-2")} style={{ left: note.x, ...(above ? { bottom: L.stage.h - (note.y + note.h) } : { top: note.y }), width: note.w, opacity: fade, transform: `translateY(${(1 - fade) * 6}px)` }}>
          <blockquote className={cx("line-clamp-4 border-l-2 border-ink pl-3 text-ink", proof.quote.code && "font-mono")} style={{ fontSize: proof.quote.code ? NOTE_TEXT - 1 : NOTE_TEXT, lineHeight: `${NOTE_LINE}px` }}>
            <Masked text={proof.quote.code ? proof.quote.quote : plain(proof.quote.quote)} terms={terms} hide={hideNames} />
          </blockquote>
          <Credit source={pSource ?? undefined} where={proof.quote.where} code={proof.quote.code} terms={terms} hide={hideNames} className="mt-1 pl-3.5" />
        </div>
      ) : null}

      {/* work */}
      {[...L.works].map(([id, b]) => {
        if (id === HIDDEN_BUCKET) {
          if (!bucketSeen.length) return null;
          const last = Math.max(...bucketSeen.map((n) => S.nodeAt.get(n.id) ?? -1));
          return (
            <div key={id} className={cx("absolute flex items-center rounded-[10px] border border-dashed px-3 transition-[border-color] duration-300", fresh(f, last, 400) && !proof ? "border-ember/60" : "border-line")} style={{ left: b.x, top: b.y, width: b.w, height: b.h, opacity: part(prog(f, S.nodeAt.get(bucketNodes[0].id)), 0.3) * mix(1, 0.6, fade) }}>
              <p className={cx("truncate text-ink-3", tall ? "text-[11.5px]" : "text-[12.5px]")}>{bucketSeen.length} more, hidden from matching</p>
            </div>
          );
        }
        const n = nodes.get(id);
        const at = S.nodeAt.get(id);
        if (!n || !seen(f, at)) return null;
        const p = f.calm ? 1 : part(prog(f, at), 0.3);
        const hot = fresh(f, at, 400) && !proof;
        const kept = pWork === id;
        const quotes = cast.quotes.filter((q) => q.workId === id).length;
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
            aria-describedby={kept && note ? `${noteId}-proof` : undefined}
            className={cx(
              "group absolute rounded-[10px] border bg-surface outline-none transition-[border-color,box-shadow] duration-300 focus-visible:z-20 focus-visible:ring-2 focus-visible:ring-ink/15",
              hot ? "border-ember/60" : kept && fade > 0.3 ? "border-ink/40" : "border-hairline",
              focusable && "hover:z-20",
            )}
            style={{ left: b.x, top: b.y, width: b.w, height: b.h, opacity: p * (proof && !kept ? mix(1, 0.72, fade) : 1), transform: `translateX(${tall ? 0 : (1 - p) * 10}px)` }}
          >
            <div className={cx("h-full overflow-hidden rounded-[10px]", tall ? "flex items-center px-2.5" : "px-3", roomy ? "py-1.5" : "flex items-center")}>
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
            {clipped ? <Flyout px={px} text={n.label} terms={terms} hide={hideNames} weight="medium" radius={10} /> : null}
          </div>
        );
      })}

      {/* group titles and what the work shows */}
      {L.groups.map((g) => {
        const first = [...L.shows.keys()].find((id) => nodes.get(id)?.type === groupType(g.title));
        if (!first || !seen(f, S.nodeAt.get(first))) return null;
        return (
          <p key={g.title} className="absolute text-[11px] font-medium leading-none text-ink-3" style={{ left: g.x, top: g.y + 2, opacity: mix(1, 0.7, fade) }}>
            {g.title}
          </p>
        );
      })}
      {[...L.shows].map(([id, b]) => {
        const n = nodes.get(id);
        const at = S.nodeAt.get(id);
        if (!n || !seen(f, at) || isWorkNode(n)) return null;
        const hot = fresh(f, at, 500) && !proof;
        const kept = pShow === id;
        const p = f.calm ? 1 : part(prog(f, at), 0.3);
        const w = b.w - 12;
        const clipped = textWidth(n.label, L.showText) > w;
        const focusable = !!onFocusNode || clipped;
        return (
          <p
            key={id}
            {...hover({ show: id })}
            tabIndex={focusable ? 0 : undefined}
            aria-label={focusable ? plainText(n.label) : undefined}
            aria-describedby={kept && note ? `${noteId}-proof` : undefined}
            className={cx("group absolute leading-none outline-none focus-visible:z-20 focus-visible:underline focus-visible:decoration-line focus-visible:underline-offset-4", hot || kept ? "text-ink" : proof ? "text-ink-3" : "text-ink-2", kept && "font-medium", focusable && "hover:z-20")}
            style={{ left: b.x + 10, top: b.y + b.h / 2 - L.showText / 2 - 1, width: w, fontSize: L.showText, opacity: p * (proof && !kept ? mix(1, 0.8, fade) : 1) }}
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

      {/* a phone counts what the work shows */}
      {tallyOn ? <TallyLabel cast={cast} frame={f} layout={L} script={S} /> : null}

      {/* re-checks suggest changes instead of rebuilding */}
      <Suggestions rec={rec} frame={f} layout={L} terms={terms} hide={hideNames} />
    </div>
  );
}

/**
 * How a phone ends a profile: the pieces of work as a short list, the kept one opened up with the sentence behind it
 * and one thing it shows, and the rest counted. It sets its own height.
 */
export function ProfileEnding({ rec, proof, terms, hideNames }: { rec: Recording; proof: Proof; terms: string[]; hideNames: boolean }) {
  const cast = profileCast(rec);
  const works = cast.works.filter((n) => n.visible);
  const quotes = (id: string) => cast.quotes.filter((q) => q.workId === id).length;
  const others = works.filter((n) => n.id !== proof.work.id);
  const listed = others.slice(0, 2);
  const more = others.length - listed.length;
  const src = rec.sources.find((x) => x.id === proof.quote.sourceId);
  const n = quotes(proof.work.id);
  return (
    <div className="pb-1">
      <p className="text-small text-ink-2">
        Patron found {works.length} {works.length === 1 ? "piece" : "pieces"} of work. Here&apos;s one, with a sentence that backs it up.
      </p>
      <ul className="mt-3 border-y border-hairline">
        <li className="py-3.5">
          <p className="flex items-baseline justify-between gap-3 text-[11px] text-ink-3">
            <span>{WORK_WORD[proof.work.type] ?? "Work"}</span>
            <span className="tabular-nums">{n ? `${n} ${n === 1 ? "quote" : "quotes"}` : ""}</span>
          </p>
          <p className="mt-0.5 text-[15px] font-medium leading-snug text-ink">
            <Masked text={proof.work.label} terms={terms} hide={hideNames} />
          </p>
          <blockquote className={cx("mt-2.5 border-l-2 border-ink pl-3 text-ink", proof.quote.code ? "font-mono text-[12.5px] leading-[1.55]" : "text-[14px] leading-[1.5]")}>
            <Masked text={proof.quote.code ? proof.quote.quote : plain(proof.quote.quote)} terms={terms} hide={hideNames} />
          </blockquote>
          <Credit source={src} where={proof.quote.where} code={proof.quote.code} terms={terms} hide={hideNames} className="mt-1 pl-3.5" />
          {proof.show ? (
            <p className="mt-3 text-small text-ink-3">
              Shows <span className="font-medium text-ink">
                <Masked text={proof.show.label} terms={terms} hide={hideNames} />
              </span>
            </p>
          ) : null}
        </li>
        {listed.map((w) => {
          const c = quotes(w.id);
          return (
            <li key={w.id} className="flex items-baseline gap-3 border-t border-hairline py-2.5">
              <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-ink-2">
                <Masked text={w.label} terms={terms} hide={hideNames} />
              </span>
              <span className="shrink-0 text-label tabular-nums text-ink-3">{c ? `${c} ${c === 1 ? "quote" : "quotes"}` : ""}</span>
            </li>
          );
        })}
      </ul>
      {more > 0 ? (
        <p className="mt-2.5 text-label text-ink-3">
          And {more} more {more === 1 ? "piece" : "pieces"} of work
        </p>
      ) : null}
    </div>
  );
}

/** Where a sentence came from: the source's title and the place in it, quieter than the words themselves. */
export function Credit({ source, where, code, terms, hide, className }: { source?: { kind: string; title: string }; where: string; code: boolean; terms: string[]; hide: boolean; className?: string }) {
  return (
    <p className={cx("flex min-w-0 gap-2 text-[11px] leading-tight text-ink-3", className)}>
      {source ? (
        <span className={cx("shrink-0 text-ink-2", monoTitle(source.kind, source.title) && "font-mono text-[10.5px]")}>
          <Masked text={source.title} terms={terms} hide={hide} />
        </span>
      ) : null}
      {where && where !== source?.title ? (
        <span className={cx("min-w-0 truncate", code && "font-mono text-[10.5px]")}>
          <Masked text={where} terms={terms} hide={hide} />
        </span>
      ) : null}
    </p>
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

function TallyLabel({ cast, frame: f, layout: L, script: S }: { cast: ProfileCast; frame: Frame; layout: ProfileLayout; script: Script }) {
  const n = cast.shows.filter((s) => L.tally.has(s.id) && seen(f, S.nodeAt.get(s.id))).length;
  if (!n || !L.tallyLabel) return null;
  return (
    <p className="absolute -translate-x-1/2 whitespace-nowrap text-[10.5px] leading-none text-ink-3" style={{ left: L.tallyLabel.x, top: L.tallyLabel.y }}>
      {n} {n === 1 ? "thing" : "things"} the work shows
    </p>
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
