"use client";

/**
 * SearchGraph: a search drawn as a spacious graph, for the homepage band and anywhere a search should read at a
 * glance. RunPlayer draws it through `searchView`. Plays from the same frame as every other view, so the player's
 * clock, caption and scrub bar stay in step with it.
 *
 * The story, in order: the job post arrives and splits into its requirements. The pool appears as quiet dots, and the
 * people whose own settings rule the role out fall away before anyone's work is read. Then the judge works through
 * the rest. For each level of Solid or better a line runs from the requirement through the piece of work that proved
 * it to the person, and for the people played in full the sentence being read shows beside that piece of work. At
 * the end the shortlist comes forward with its proof in ink, everyone else recedes to hairlines, and one whole path
 * stays readable: the requirement, the sentence and the person.
 *
 * With reduced motion it shows that finished picture and nothing moves.
 */
import { Fragment, useId, useMemo } from "react";
import { LEVEL_WORDS, maskPlain } from "@/core/recording";
import { cx } from "../ui";
import { type Frame, Masked, easeOut, prog, seen } from "./frame";
import { textWidth, type Pt } from "./layout";
import type { SearchViewProps } from "./run-player";
import { curve, layoutGraph, planSearch, type GLevel, type GPerson, type GWork, type GraphLayout, type TextBlock } from "./search-graph-layout";

const PERSON_PX = 13;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
/** The stretch of a beat from `a` to `b`, eased, as 0..1. */
const span = (p: number, a: number, b: number) => easeOut(clamp01((p - a) / Math.max(0.0001, b - a)));
const mix = (a: Pt, b: Pt, k: number): Pt => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });

/** On a phone: down the gutter from one point to another, turning in with a soft corner. */
function rail(a: Pt, b: Pt, gutter: number): string {
  const r = 7;
  return `M${a.x},${a.y} C${a.x - 4},${a.y} ${gutter},${a.y + 2} ${gutter},${a.y + r} L${gutter},${b.y - r} C${gutter},${b.y - 2} ${b.x - 4},${b.y} ${b.x},${b.y}`;
}

export function SearchGraph({ rec, frame: f, script: S, hideNames, stage }: SearchViewProps) {
  const plan = useMemo(() => planSearch(rec), [rec]);
  const tall = stage.h > stage.w;
  const L = useMemo(() => layoutGraph(plan, { w: stage.w, h: stage.h, tall }), [plan, stage.w, stage.h, tall]);
  const column = tall;
  const uid = `sg${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const calm = f.calm;
  const terms = hideNames ? S.terms : [];
  const name = (alias: string) => (hideNames ? alias : (S.people.get(alias)?.name ?? alias));

  /* ---- where the story is ---- */
  const roleP = calm ? 1 : prog(f, plan.roleAt);
  const filterP = calm ? 1 : plan.filterAt >= 0 ? prog(f, plan.filterAt) : roleP;
  const retrievalP = calm ? 1 : plan.retrievalAt >= 0 ? prog(f, plan.retrievalAt) : filterP;
  const settle = calm ? 1 : plan.shortlistAt >= 0 ? span(prog(f, plan.shortlistAt), 0, 0.55) : 0;
  const settled = settle > 0.02;
  const listed = new Set(plan.shortlistAt >= 0 && seen(f, plan.shortlistAt) ? plan.shortlist : []);

  // The sentence being read: the latest read level, until the next person starts or the shortlist resolves.
  // When the next person starts, the sentence fades out over their first beat instead of vanishing.
  let reading: GLevel | null = null;
  let leaving = 1;
  if (!calm) {
    for (let i = Math.min(f.cur, rec.steps.length - 1); i >= 0; i--) {
      const s = rec.steps[i];
      if (plan.spoken.has(i)) {
        reading = plan.levels.find((l) => l.at === i) ?? null;
        break;
      }
      if (s.kind === "judging" && i === f.cur && leaving === 1) {
        leaving = 1 - span(prog(f, i), 0, 0.7);
        continue;
      }
      if (s.kind === "judging" || s.kind === "shortlist" || s.kind === "end" || s.kind === "explain") break;
    }
    if (leaving <= 0) reading = null;
  }
  const hero = settled ? plan.hero : null;
  const shown = reading ?? hero;
  const gapNow = !calm && plan.gaps.has(f.cur) ? plan.levels.find((l) => l.at === f.cur) ?? null : null;
  const judgingNow = !calm && !settled ? (() => {
    for (let i = Math.min(f.cur, rec.steps.length - 1); i >= 0; i--) {
      const s = rec.steps[i];
      if (s.kind === "judged") return null;
      if (s.kind === "judging") return s.alias;
    }
    return null;
  })() : null;

  /* ---- people ---- */
  const placeOf = (alias: string): Pt => {
    const p = plan.people.find((x) => x.alias === alias)!;
    const home = L.people.get(alias)!.node;
    const slot = L.pool[L.poolOf.get(alias) ?? 0] ?? home;
    if (column) return home;
    const started = calm || seen(f, p.judgingAt);
    const m = calm ? 1 : started ? easeOut(clamp01((f.t - (f.beats[p.judgingAt]?.start ?? 0)) / 700)) : 0;
    const at = mix(slot, home, m);
    // The shortlist steps forward a little; everyone else steps back.
    const fwd = listed.has(alias) ? -16 : 8;
    return { x: at.x + fwd * settle, y: at.y };
  };
  const places = new Map(plan.people.map((p) => [p.alias, placeOf(p.alias)]));

  /* ---- edges ---- */
  // z: quiet lines first, then the shortlist's, then the path held at the end, then the one being read.
  type Edge = { key: string; d: string; len: number; w: number; color: string; opacity: number; dash?: string; z: number };
  const edges: Edge[] = [];
  const heroKey = plan.hero ? `${plan.hero.alias}|${plan.hero.reqId}` : "";
  // The latest level per person and requirement, as of this frame.
  const latest = new Map<string, GLevel>();
  for (const l of plan.levels) if (calm || l.at <= f.cur) latest.set(`${l.alias}|${l.reqId}`, l);

  if (!column) {
    // Post to each requirement.
    plan.reqs.forEach((r, i) => {
      const b = L.reqs.get(r.id);
      if (!b || (!calm && f.cur < plan.roleAt)) return;
      const p = calm ? 1 : span(roleP, 0.16 + i * 0.06, 0.5 + i * 0.06);
      if (p <= 0) return;
      edges.push({ key: `post|${r.id}`, d: curve(L.post.node, b.node), len: p, w: 0.9, color: "var(--color-line)", opacity: 1, z: 0 });
    });
    for (const [key, l] of latest) {
      if (l.level === 0) continue;
      const req = L.reqs.get(l.reqId);
      const to = places.get(l.alias);
      if (!req || !to) continue;
      const p = calm ? 1 : prog(f, l.at);
      const active = reading?.at === l.at || (!reading && !settled && f.cur === l.at && l.level >= 2);
      const onList = listed.has(l.alias);
      const isHero = settled && key === heroKey;
      let color: string;
      let w: number;
      let opacity = 1;
      let dash: string | undefined;
      let z = 0;
      if (active) {
        color = "var(--color-ember)";
        w = 1.7;
        z = 3;
      } else if (settled) {
        if (isHero) {
          color = "var(--color-ink)";
          w = 1.8;
          z = 2;
        } else if (onList && l.level >= 2) {
          color = "var(--color-ink-3)";
          w = l.level === 3 ? 1.1 : 0.9;
          opacity = 0.75;
          z = 1;
        } else {
          color = "var(--color-line)";
          w = 0.75;
          opacity = l.level === 1 ? 0 : 0.8;
        }
      } else {
        color = l.level === 3 ? "var(--color-ink-2)" : l.level === 2 ? "var(--color-ink-3)" : "var(--color-ink-4)";
        w = l.level === 3 ? 1.25 : l.level === 2 ? 1 : 0.8;
        // Some sign shows while that person is read, then fades, so the picture keeps only real proof.
        opacity = l.level === 1 ? (judgingNow === l.alias ? 0.85 : 0) : 0.85;
        if (l.level === 1) dash = "1.5 3.5";
        z = l.level >= 2 ? 1 : 0;
      }
      const work = l.workId ? L.works.get(l.workId)?.node : null;
      if (work) {
        edges.push({ key: `${key}|a`, d: curve(req.port, work), len: span(p, 0, 0.32), w, color, opacity, z });
        edges.push({ key: `${key}|b`, d: curve(work, to), len: span(p, 0.22, 0.6), w, color, opacity, z });
      } else edges.push({ key, d: curve(req.port, to), len: span(p, 0, 0.5), w, color, opacity, dash, z });
    }
  }
  edges.sort((a, b) => a.z - b.z);

  /* ---- the pool ---- */
  const poolIn = calm ? 1 : span(filterP, 0, 0.3) * (seen(f, plan.filterAt >= 0 ? plan.filterAt : plan.roleAt) ? 1 : 0);
  const fall = calm ? 1 : span(filterP, 0.42, 0.95);
  const setAside = calm ? 1 : span(retrievalP, 0, 0.8);
  const judgedCount = plan.people.filter((p) => calm || seen(f, p.judgedAt)).length;
  const poolWords = settled
    ? plan.shortlist.length
      ? `${plan.shortlist.length} shortlisted from ${plan.pool} students`
      : `Nobody cleared the bar, from ${plan.pool} students`
    : plan.left && fall > 0.05 && judgedCount === 0
      ? `${plan.left} ruled this role out in their own settings`
      : judgedCount
        ? `Read ${judgedCount} of ${plan.people.length}`
        : `${plan.pool} students`;

  /* ---- text ---- */
  const hold = (b: TextBlock, children: React.ReactNode, cls: string, style?: React.CSSProperties) => (
    <div
      className={cx("absolute", cls)}
      style={{ left: b.align === "center" ? b.x + b.w / 2 : b.align === "right" ? undefined : b.x, right: b.align === "right" ? L.stage.w - (b.x + b.w) : undefined, top: b.y, fontSize: b.px, lineHeight: `${b.lh}px`, textAlign: b.align, transform: b.align === "center" ? "translateX(-50%)" : undefined, ...style }}
    >
      {children}
    </div>
  );
  const lines = (b: TextBlock, mask = true) =>
    b.lines.map((line, i) => (
      <span key={i} className="block whitespace-nowrap">
        {mask ? <Masked text={line} terms={terms} hide={hideNames} /> : line}
      </span>
    ));
  const fadeT = calm ? undefined : "opacity 500ms ease-out, color 500ms ease-out";

  const heroReq = hero ? hero.reqId : null;
  const activeReq = reading?.reqId ?? gapNow?.reqId ?? null;
  const readBox = shown ? L.reading.get(shown.at) : undefined;
  const readP = !shown ? 0 : calm || shown === hero ? (calm ? 1 : span(settle, 0.2, 1)) : span(prog(f, shown.at), 0.12, 0.3) * leaving;

  const lastJudged = calm ? null : [...plan.people].filter((p) => seen(f, p.judgedAt)).sort((a, b) => b.judgedAt - a.judgedAt)[0]?.alias ?? null;
  // While a sentence shows, any other piece of work under it steps out of the way.
  const under = (w: GWork) => {
    const b = readBox && shown?.workId !== w.id ? L.works.get(w.id) : null;
    if (!b || !readBox) return false;
    const r = { x: readBox.x - 8, y: readBox.y - 6, w: readBox.w + 16, h: readBox.h + 10 };
    const hit = (x: number, y: number, ww: number, hh: number) => x < r.x + r.w && x + ww > r.x && y < r.y + r.h && y + hh > r.y;
    return hit(b.node.x - 5, b.node.y - 5, 10, 10);
  };
  const clear = (w: GWork) => (under(w) ? 1 - readP : 1);
  const subOf = (p: GPerson) => {
    const done = calm || seen(f, p.judgedAt);
    const mustShort = p.shortOn.some((id) => plan.reqs.find((r) => r.id === id)?.must);
    if (settled) return listed.has(p.alias) ? "Shortlisted" : "";
    if (judgingNow === p.alias) return "Reading their work";
    if (!done) return "";
    if (p.clears) return "Clears the bar";
    // Falling short is said once, for the person just read, and then left to the hollow dot.
    return lastJudged === p.alias ? (mustShort ? "Short on a must-have" : "Falls short") : "";
  };
  const gapMid = gapNow && !column ? (() => {
    const req = L.reqs.get(gapNow.reqId);
    const to = places.get(gapNow.alias);
    return req && to ? mix(req.port, to, 0.5) : null;
  })() : null;
  const gapO = gapNow ? Math.min(span(prog(f, gapNow.at), 0.1, 0.3), 1 - span(prog(f, gapNow.at), 0.75, 1)) : 0;

  // Where words sit over the lines, so the lines can fade out under them.
  const knockouts: Array<{ x: number; y: number; w: number; h: number; o: number }> = [];
  if (!column) {
    for (const p of plan.people) {
      if (!calm && !seen(f, p.judgingAt)) continue;
      const at = places.get(p.alias)!;
      const sub = subOf(p);
      knockouts.push({ x: at.x + 9, y: at.y - 9, w: Math.max(textWidth(name(p.alias), PERSON_PX + 0.5), sub ? textWidth(sub, 11) : 0) + 4, h: sub ? 31 : 18, o: 1 });
    }
    if (gapMid && gapO > 0) {
      const w = textWidth(LEVEL_WORDS[0], 11.5) + 6;
      knockouts.push({ x: gapMid.x - w / 2, y: gapMid.y - 22, w, h: 16, o: gapO });
    }
  }

  return (
    <div className="absolute left-0 top-0 select-none" style={{ width: L.stage.w, height: L.stage.h }}>
      <svg width={L.stage.w} height={L.stage.h} className="absolute inset-0 overflow-visible" aria-hidden>
        {/* Lines fade out under words instead of running through them. */}
        <defs>
          <filter id={`${uid}-soft`} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="2" />
          </filter>
          <filter id={`${uid}-wide`} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="7" />
          </filter>
          <mask id={`${uid}-mask`} maskUnits="userSpaceOnUse" x={-40} y={-40} width={L.stage.w + 80} height={L.stage.h + 80}>
            <rect x={-40} y={-40} width={L.stage.w + 80} height={L.stage.h + 80} fill="white" />
            <g fill="black" filter={`url(#${uid}-soft)`}>
              {knockouts.map((b, i) => (
                <rect key={i} x={b.x - 3} y={b.y - 2} width={b.w + 6} height={b.h + 4} rx={3} style={{ opacity: b.o }} />
              ))}
            </g>
            {readBox && readP > 0 && !column ? <rect x={readBox.x - 10} y={readBox.y - 8} width={readBox.w + 20} height={readBox.h + 14} fill="black" filter={`url(#${uid}-wide)`} style={{ opacity: readP }} /> : null}
          </mask>
        </defs>
        <g fill="none" strokeLinecap="round" mask={`url(#${uid}-mask)`}>
          {edges.map((e) =>
            e.len <= 0 ? null : e.dash && e.len >= 1 ? (
              <path key={e.key} d={e.d} strokeDasharray={e.dash} style={{ stroke: e.color, strokeWidth: e.w, opacity: e.opacity, transition: calm ? undefined : "stroke 600ms ease-out, opacity 600ms ease-out" }} />
            ) : (
              <path
                key={e.key}
                d={e.d}
                pathLength={1}
                strokeDasharray="1 1"
                strokeDashoffset={1 - e.len}
                style={{ stroke: e.color, strokeWidth: e.w, opacity: e.opacity, transition: calm ? undefined : "stroke 600ms ease-out, opacity 600ms ease-out, stroke-width 600ms ease-out" }}
              />
            ),
          )}
          {/* the phone: one line at a time, down the gutter */}
          {column ? <ColumnLines L={L} f={f} reading={reading} hero={hero} settle={settle} gap={gapNow} /> : null}
          {/* a must-have with nothing for it: a short dashed line that stops */}
          {gapNow && !column
            ? (() => {
                const req = L.reqs.get(gapNow.reqId);
                const to = places.get(gapNow.alias);
                if (!req || !to) return null;
                const p = prog(f, gapNow.at);
                return <path d={curve(req.port, to)} pathLength={1} strokeDasharray="0.012 0.018" style={{ stroke: "var(--color-ember)", strokeWidth: 1.1, opacity: Math.min(span(p, 0, 0.25), 1 - span(p, 0.7, 1)) * 0.9 }} />;
              })()
            : null}
        </g>

        {/* the post */}
        {calm || f.cur >= plan.roleAt ? (
          <rect x={L.post.node.x - 3.5} y={L.post.node.y - 3.5} width={7} height={7} rx={1} fill="var(--color-ink)" style={{ opacity: calm ? 1 : span(roleP, 0, 0.15) }} />
        ) : null}

        {/* requirements */}
        {plan.reqs.map((r, i) => {
          const b = L.reqs.get(r.id);
          if (!b) return null;
          const p = calm ? 1 : span(roleP, 0.3 + i * 0.06, 0.62 + i * 0.06);
          if (p <= 0) return null;
          const hot = activeReq === r.id;
          const ink = hot ? "var(--color-ember)" : heroReq === r.id ? "var(--color-ink)" : r.must ? "var(--color-ink)" : "var(--color-ink-3)";
          return <circle key={r.id} cx={b.node.x} cy={b.node.y} r={r.must ? 3.6 : 3.3} fill={r.must ? ink : "var(--color-surface)"} stroke={ink} strokeWidth={r.must ? 0 : 1.2} style={{ opacity: p, transition: calm ? undefined : "fill 400ms, stroke 400ms" }} />;
        })}

        {/* the pool: a dot per student. Whoever leaves it, by ruling the role out or by being read, leaves a ring. */}
        {L.pool.map((pt, i) => {
          if (poolIn <= 0) return null;
          const out = L.ruledOut.includes(i);
          const unread = L.unread.includes(i);
          const someone = [...L.poolOf].find(([, slot]) => slot === i)?.[0];
          const risen = !!someone && !column && (calm || seen(f, plan.people.find((p) => p.alias === someone)!.judgingAt));
          const appear = calm ? 1 : span(poolIn, (i / Math.max(1, L.pool.length)) * 0.5, 0.5 + (i / Math.max(1, L.pool.length)) * 0.5);
          const gone = out ? fall : risen ? 1 : 0;
          const ring = <circle key={`ring${i}`} cx={pt.x} cy={pt.y} r={2.4} fill="none" stroke="var(--color-ink-4)" strokeWidth={0.8} style={{ opacity: appear * gone * 0.8 }} />;
          if (gone >= 1) return ring;
          return (
            <Fragment key={`pool${i}`}>
              {gone > 0 ? ring : null}
              <circle
                cx={pt.x}
                cy={pt.y + (out ? gone * 16 : 0)}
                r={2.6}
                fill={unread && setAside > 0.5 ? "var(--color-surface)" : "var(--color-ink-4)"}
                stroke={unread && setAside > 0.5 ? "var(--color-ink-4)" : "none"}
                strokeWidth={0.9}
                style={{ opacity: appear * (1 - gone) }}
              />
            </Fragment>
          );
        })}

        {/* pieces of work */}
        {!column
          ? plan.works.map((w) => {
              const b = L.works.get(w.id);
              if (!b || (!calm && f.cur < w.at)) return null;
              const p = calm ? 1 : span(prog(f, w.at), 0.18, 0.36);
              const hot = reading?.workId === w.id;
              const onList = listed.has(w.alias);
              const isHero = settled && plan.hero?.workId === w.id;
              const fill = hot ? "var(--color-ember)" : isHero || (settled && onList) ? "var(--color-ink)" : settled ? "var(--color-surface)" : "var(--color-surface)";
              const stroke = hot ? "var(--color-ember)" : settled && !onList ? "var(--color-line)" : "var(--color-ink-3)";
              const s = isHero || hot ? 7 : 6;
              return <rect key={w.id} x={b.node.x - s / 2} y={b.node.y - s / 2} width={s} height={s} rx={1} fill={fill} stroke={stroke} strokeWidth={1} style={{ opacity: p * clear(w), transition: calm ? undefined : "fill 500ms, stroke 500ms" }} />;
            })
          : null}

        {/* people */}
        {plan.people.map((p) => {
          if (!calm && !seen(f, p.judgingAt) && !column) return null;
          if (column && poolIn <= 0) return null;
          const at = places.get(p.alias)!;
          const judging = judgingNow === p.alias;
          const done = calm || seen(f, p.judgedAt);
          const onList = listed.has(p.alias);
          let fill = "var(--color-surface)";
          let stroke = "var(--color-ink-4)";
          let r = 4;
          let sw = 1;
          if (!calm && !seen(f, p.judgingAt)) {
            fill = "var(--color-ink-4)";
            stroke = "none";
            r = 2.6;
          } else if (judging) {
            stroke = "var(--color-ember)";
            sw = 1.6;
            r = 5;
          } else if (settled) {
            if (onList) {
              fill = "var(--color-moss)";
              stroke = "var(--color-moss)";
              r = 5.5;
            } else {
              stroke = "var(--color-line)";
              r = 3.6;
            }
          } else if (done) {
            fill = p.clears ? "var(--color-ink-2)" : "var(--color-surface)";
            stroke = p.clears ? "var(--color-ink-2)" : "var(--color-ink-3)";
            r = 4.2;
          }
          return <circle key={p.alias} cx={at.x} cy={at.y} r={r} fill={fill} stroke={stroke} strokeWidth={sw} style={{ transition: calm ? undefined : "fill 500ms, stroke 500ms, r 500ms" }} />;
        })}
      </svg>

      {/* ---- words ---- */}
      {calm || f.cur >= plan.roleAt ? (
        <>
          {hold(L.post.startup, lines(L.post.startup, false), "text-ink-3", { opacity: calm ? 1 : span(roleP, 0, 0.18) })}
          {hold(L.post.title, lines(L.post.title, false), "font-serif tracking-[-0.01em] text-ink", { opacity: calm ? 1 : span(roleP, 0.04, 0.22) })}
          {L.groups.map((g, i) => (
            <Fragment key={i}>{hold(g, lines(g, false), "font-medium text-ink-3", { opacity: calm ? 1 : span(roleP, 0.3, 0.6) })}</Fragment>
          ))}
          {plan.reqs.map((r, i) => {
            const b = L.reqs.get(r.id);
            if (!b) return null;
            const p = calm ? 1 : span(roleP, 0.34 + i * 0.06, 0.66 + i * 0.06);
            const hot = activeReq === r.id || heroReq === r.id;
            const quiet = settled && !hot;
            return <Fragment key={r.id}>{hold(b.label, lines(b.label, false), cx(hot ? "text-ink" : quiet ? "text-ink-3" : r.must ? "text-ink" : "text-ink-2"), { opacity: p, transition: fadeT })}</Fragment>;
          })}
        </>
      ) : null}

      {/* people, named */}
      {plan.people.map((p) => {
        const b = L.people.get(p.alias);
        if (!b) return null;
        if (column ? poolIn <= 0 : !calm && !seen(f, p.judgingAt)) return null;
        const at = places.get(p.alias)!;
        const onList = listed.has(p.alias);
        const judging = judgingNow === p.alias;
        const sub = subOf(p);
        if (column) {
          const label = { ...b.label, x: at.x - 10, y: at.y + 9 };
          const known = calm || seen(f, p.judgingAt);
          return <Fragment key={p.alias}>{hold(label, <span className="block">{known ? b.label.lines[0] : ""}</span>, cx("font-medium", onList && settled ? "text-moss-ink" : judging ? "text-ember-ink" : "text-ink-3"), { width: 20 })}</Fragment>;
        }
        const label = { ...b.label, x: at.x + 11, y: at.y - 9 };
        return (
          <Fragment key={p.alias}>
            {hold(
              label,
              <>
                <span className={cx("block whitespace-nowrap", onList && settled ? "font-semibold" : "font-medium")}>{name(p.alias)}</span>
                {sub ? <span className={cx("block whitespace-nowrap text-[11px] leading-[13px]", onList && settled ? "text-moss-ink" : judging ? "text-ember-ink" : "text-ink-3")}>{sub}</span> : null}
              </>,
              cx(settled && !onList ? "text-ink-4" : "text-ink"),
              { transition: fadeT },
            )}
          </Fragment>
        );
      })}

      {/* the pool, in words */}
      {poolIn > 0
        ? hold({ ...L.poolText, lines: [poolWords] }, <span className="block whitespace-nowrap">{poolWords}</span>, "text-ink-3", { opacity: poolIn })
        : null}

      {/* a must-have with nothing for it */}
      {gapNow && !column
        ? (() => {
            const req = L.reqs.get(gapNow.reqId);
            const to = places.get(gapNow.alias);
            if (!req || !to) return null;
            const mid = mix(req.port, to, 0.5);
            const p = prog(f, gapNow.at);
            return (
              <p className="absolute whitespace-nowrap text-[11.5px] font-medium text-ember-ink" style={{ left: mid.x, top: mid.y - 22, transform: "translateX(-50%)", opacity: Math.min(span(p, 0.1, 0.3), 1 - span(p, 0.75, 1)) }}>
                {LEVEL_WORDS[0]}
              </p>
            );
          })()
        : null}

      {/* the sentence being read, beside its piece of work */}
      {shown && readBox && readP > 0 ? (
        <figure
          className={cx("absolute m-0 pl-3", column ? "" : "rounded-[3px]")}
          style={{ left: readBox.x, top: readBox.y, width: readBox.w, opacity: readP, transform: calm ? undefined : `translateY(${(1 - readP) * 5}px)`, paddingTop: 2, paddingBottom: 4 }}
        >
          <span aria-hidden className="absolute bottom-1 left-0 top-1 w-[2px] rounded-full" style={{ background: shown === hero ? "var(--color-ink)" : "var(--color-ember)", transition: fadeT }} />
          <blockquote className="m-0 font-serif text-ink" style={{ fontSize: readBox.px, lineHeight: `${readBox.lh}px` }}>
            {readBox.lines.map((line, i) => (
              <span key={i} className="block whitespace-nowrap">
                <Masked text={line} terms={terms} hide={hideNames} />
              </span>
            ))}
          </blockquote>
          <figcaption className="mt-1 flex gap-2 whitespace-nowrap text-[11px] leading-[14px] text-ink-3">
            {column ? (
              <span className="text-ink-2">{name(shown.alias)}</span>
            ) : null}
            <span className={shown === hero ? "text-ink-2" : "text-ember-ink"}>
              {LEVEL_WORDS[shown.level]} on {column ? "this must-have" : "this requirement"}
            </span>
          </figcaption>
        </figure>
      ) : null}

      <p className="sr-only">
        {plan.shortlist.length ? `${plan.shortlist.map(name).join(" and ")} made the shortlist.` : "Nobody made the shortlist."}
        {plan.hero?.cite?.quote ? ` ${name(plan.hero.alias)}: ${maskPlain(plan.hero.cite.quote, terms)}` : ""}
      </p>
    </div>
  );
}

/** The phone's lines: from the requirement being read, down the gutter to the sentence and on to the person. */
function ColumnLines({ L, f, reading, hero, settle, gap }: { L: GraphLayout; f: Frame; reading: GLevel | null; hero: GLevel | null; settle: number; gap: GLevel | null }) {
  const l = reading ?? hero ?? gap;
  if (!l || !L.readingSpot) return null;
  const req = L.reqs.get(l.reqId);
  const person = L.people.get(l.alias);
  if (!req || !person) return null;
  const p = f.calm ? 1 : l === hero ? span(settle, 0, 0.8) : span(prog(f, l.at), 0, 0.4);
  const color = l === gap ? "var(--color-ember)" : l === hero ? "var(--color-ink)" : "var(--color-ember)";
  const top = L.readingSpot.y + 6;
  const bottom = L.readingSpot.y + L.readingSpot.h - 6;
  return (
    <g fill="none" strokeLinecap="round" style={{ stroke: color, strokeWidth: 1.4 }}>
      <path d={rail(req.node, { x: L.gutter + 14, y: top }, L.gutter)} pathLength={1} strokeDasharray={l === gap ? "0.02 0.03" : "1 1"} strokeDashoffset={l === gap ? 0 : 1 - span(p, 0, 0.5)} style={{ opacity: l === gap ? 1 - span(prog(f, l.at), 0.7, 1) : 1 }} />
      {l !== gap ? (
        <path
          d={`M${L.gutter},${bottom} L${L.gutter},${person.node.y - 21} Q${L.gutter},${person.node.y - 14} ${L.gutter + 7},${person.node.y - 14} L${person.node.x - 7},${person.node.y - 14} Q${person.node.x},${person.node.y - 14} ${person.node.x},${person.node.y - 7}`}
          pathLength={1}
          strokeDasharray="1 1"
          strokeDashoffset={1 - span(p, 0.45, 1)}
        />
      ) : null}
    </g>
  );
}
