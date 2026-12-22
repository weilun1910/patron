"use client";

/**
 * SearchGraph: a search drawn as a graph, for the homepage band and anywhere a search should read at a glance.
 * RunPlayer draws it through `searchView`, from the same frame as every other view, so the player's clock and caption
 * stay in step with it.
 *
 * Wide, it reads left to right: the job post, its requirements, the pieces of work, the people. The pool arrives as a
 * column of dots where the people will be. The ones whose own settings rule the role out fall away, and the rest
 * become the people as their work is read. For each level of Solid or better a line runs from the requirement through
 * the piece of work that proved it to the person. The one sentence being read sits in a band under the graph, tied to
 * its piece of work by a line that drops from the node.
 *
 * Narrow, the same story is one chain down the page: the requirement, the piece of work with its sentence right under
 * it, and the person. The other requirements fold away behind a count.
 *
 * At rest a visitor can pick each shortlisted person and see their own path and sentence, and point at a requirement
 * to read it in full. With reduced motion the player cuts from step to step, and this draws each one finished.
 */
import { useId, useMemo, useState } from "react";
import { LEVEL_WORDS } from "@/core/recording";
import { cx } from "../ui";
import { type Frame, easeOut, prog, seen } from "./frame";
import type { Pt } from "./layout";
import type { SearchViewProps } from "./run-player";
import { curve, describeSearch, fitWords, layoutGraph, leader, planSearch, readTexts, readingAt, readingOf, wrap, type GLevel, type GPerson, type GReq, type GraphPlan, type Level, type Reading } from "./search-graph-layout";

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
/** The stretch of a beat from `a` to `b`, eased, as 0..1. */
const span = (p: number, a: number, b: number) => easeOut(clamp01((p - a) / Math.max(0.0001, b - a)));
const mix = (a: Pt, b: Pt, k: number): Pt => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
const students = (n: number) => `${n} ${n === 1 ? "student" : "students"}`;

/** Where the story is at this frame, shared by the graph and the column. */
function storyAt(plan: GraphPlan, f: Frame) {
  const roleP = prog(f, plan.roleAt);
  const filterP = plan.filterAt >= 0 ? prog(f, plan.filterAt) : roleP >= 1 ? 1 : 0;
  const retrievalP = plan.retrievalAt >= 0 ? prog(f, plan.retrievalAt) : filterP >= 1 ? 1 : 0;
  const shortP = plan.shortlistAt >= 0 ? prog(f, plan.shortlistAt) : plan.endAt >= 0 && seen(f, plan.endAt) ? 1 : 0;
  const done = plan.shortlistAt >= 0 ? seen(f, plan.shortlistAt) : shortP > 0;
  const active = done ? null : (plan.people.find((p) => p.judgingAt <= f.cur && f.cur <= p.judgedAt) ?? null);
  const judged = plan.people.filter((p) => p.judgedAt < f.cur || (p.judgedAt === f.cur && prog(f, p.judgedAt) >= 1)).length;
  return { roleP, filterP, retrievalP, shortP, settle: span(shortP, 0, 0.55), done, active, judged };
}
type Story = ReturnType<typeof storyAt>;

/** The one line about the pool: who is in it, who fell away, how far the reading is. */
function poolLine(plan: GraphPlan, f: Frame, st: Story): string {
  if (st.done) return plan.shortlist.length ? `${plan.shortlist.length} shortlisted from ${students(plan.pool)}` : `Nobody shortlisted from ${students(plan.pool)}`;
  if (plan.shortlistOnly) return `${students(plan.pool)} checked`;
  if (f.cur === plan.filterAt) return st.filterP < 0.45 || !plan.left ? students(plan.pool) : `${plan.left} ruled this role out in their own settings`;
  if (f.cur < plan.filterAt || st.filterP <= 0) return "";
  if (f.cur === plan.retrievalAt && plan.unread) return `${plan.unread} set aside before reading`;
  if (!st.active && st.judged === 0) return `${students(plan.people.length)} to read`;
  return `Read ${Math.min(plan.people.length, st.judged + (st.active ? 1 : 0))} of ${plan.people.length}`;
}

/** What the band says in plain words when there is no sentence to read. */
function narrationAt(plan: GraphPlan, f: Frame, st: Story, name: (alias: string) => string): string {
  if (plan.shortlistOnly) {
    if (st.done) return plan.hero ? "" : "No matches";
    if (f.cur <= plan.roleAt) return `Patron checks the sample students’ work against your ${plan.reqs.length} requirements.`;
    if (st.active) return `Checking ${name(st.active.alias)}’s work.`;
    return `Patron checked ${students(plan.pool)}. Only the people who qualify appear here.`;
  }
  if (st.done) return plan.hero ? "" : "Nobody’s work covered every must-have, so nobody is shortlisted.";
  if (f.cur <= plan.roleAt) return `Patron reads ${plan.startup}’s job post for ${plan.title} and pulls out ${plan.reqs.length} requirements.`;
  if (f.cur === plan.filterAt) return st.filterP < 0.45 || !plan.left ? `Patron starts with ${students(plan.pool)}.` : `${plan.left} ruled this role out in their own settings, so their work stays unread.`;
  if (st.active) return `Reading ${name(st.active.alias)}’s work.`;
  return `Now it reads the work of the other ${plan.people.length}.`;
}

/** The line under a person's name. */
function subOf(plan: GraphPlan, p: GPerson, f: Frame, st: Story): { text: string; tone: "ember" | "moss" | "quiet" } | null {
  if (st.done) return p.rank > 0 ? { text: "Shortlisted", tone: "moss" } : null;
  if (st.active?.alias === p.alias && !(p.judgedAt === f.cur && p.judgedAt !== p.judgingAt)) return { text: "Reading their work", tone: "ember" };
  if (p.judgedAt > f.cur) return null;
  if (p.clears) return { text: "Meets the must-haves", tone: "quiet" };
  const musts = new Set(plan.reqs.filter((r) => r.must).map((r) => r.id));
  return { text: p.shortOn.some((id) => musts.has(id)) ? "Missing a must-have" : "Not enough yet", tone: "quiet" };
}

/** The level a person holds on a requirement at this frame. Undefined until the judge has given one. */
function levelAt(plan: GraphPlan, alias: string, reqId: string, cur: number): Level | undefined {
  let out: Level | undefined;
  for (const l of plan.levels) if (l.alias === alias && l.reqId === reqId && l.at <= cur) out = l.level;
  return out;
}

export function SearchGraph({ rec, frame: f, script: S, hideNames, stage, width, rest }: SearchViewProps) {
  const plan = useMemo(() => planSearch(rec), [rec]);
  const [picked, setPicked] = useState<string | null>(null);
  const name = (alias: string) => (hideNames ? alias : (S.people.get(alias)?.name ?? alias));
  // At rest the path in ink is the person a visitor picked. Until they pick, and while it plays, the top of the list.
  const sel = (rest && picked && plan.best.has(picked) ? picked : plan.hero?.alias) ?? "";
  const said = useMemo(() => describeSearch(plan, (a) => (hideNames ? a : (S.people.get(a)?.name ?? a))), [plan, hideNames, S]);
  return (
    <>
      {stage ? <Wide plan={plan} f={f} rest={rest} name={name} stage={stage} sel={sel} onPick={setPicked} /> : <Column plan={plan} f={f} rest={rest} name={name} width={width} sel={sel} onPick={setPicked} />}
      <ul className="sr-only">
        {said.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ul>
    </>
  );
}

interface ViewProps {
  plan: GraphPlan;
  f: Frame;
  rest: boolean;
  name: (alias: string) => string;
  sel: string;
  onPick: (alias: string) => void;
}

/* ---------------- wide: the graph ---------------- */

function Wide({ plan, f, rest, name, stage, sel, onPick }: ViewProps & { stage: { w: number; h: number } }) {
  const L = useMemo(() => layoutGraph(plan, stage.w), [plan, stage.w]);
  const [peek, setPeek] = useState<string | null>(null);
  const st = storyAt(plan, f);
  const settled = st.settle > 0.5;
  const reading: Reading | null = rest ? (readingOf(plan, sel) ?? readingAt(plan, f.cur)) : readingAt(plan, f.cur);
  const readP = rest || !reading ? 1 : st.done ? span(st.shortP, 0.35, 0.8) : span(prog(f, reading.level.at), 0.1, 0.38);
  const peeked = rest && peek ? (plan.reqs.find((r) => r.id === peek) ?? null) : null;
  const reqOf = (id: string) => plan.reqs.find((r) => r.id === id);

  const poolIn = plan.filterAt >= 0 ? span(st.filterP, 0, 0.2) : span(st.roleP, 0.8, 1);
  const travel = plan.retrievalAt >= 0 ? span(st.retrievalP, 0.25, 1) : span(st.filterP, 0.8, 1);
  const posOf = (p: GPerson): Pt => {
    const at = L.people.get(p.alias);
    if (!at) return { x: 0, y: 0 };
    const from = L.pool[L.poolOf.get(p.alias) ?? -1] ?? at.slot;
    return mix(mix(from, at.slot, travel), at.rest, st.settle);
  };
  const pos = new Map(plan.people.map((p) => [p.alias, posOf(p)]));
  const taken = new Set(L.poolOf.values());

  /* ---- lines ---- */
  const lines: Array<{ key: string; d: string; draw: number; cls: string; w: number; o: number; dash?: string; top: number }> = [];
  let hotWork: Pt | null = null;
  let gapEnd: Pt | null = null;
  for (const l of plan.levels) {
    const d = prog(f, l.at);
    const a = L.reqs.get(l.reqId)?.port;
    const at = pos.get(l.alias);
    if (!a || !at || d <= 0) continue;
    const b = { x: at.x - 9, y: at.y };
    const isActive = st.active?.alias === l.alias;
    const mine = settled && l.alias === sel;
    const hot = reading?.kind === "quote" && reading.level === l && !peeked;
    const key = `${l.at}-${l.reqId}`;
    if (reading?.kind === "gap" && reading.level === l) {
      // Nothing backed this must-have: the line sets out and stops short.
      gapEnd = { x: a.x + (b.x - a.x) * 0.36, y: a.y };
      lines.push({ key, d: `M${a.x},${a.y} L${gapEnd.x.toFixed(1)},${a.y}`, draw: span(d, 0, 0.5), cls: "stroke-ember", w: 1.6, o: 1, dash: "3 4", top: 2 });
      continue;
    }
    if (l.level === 0) continue;
    const look = hot
      ? { cls: st.done ? "stroke-ink" : "stroke-ember", w: 2, o: 1, top: 3 }
      : isActive
        ? { cls: "stroke-ember", w: 1.3, o: 0.85, top: 2 }
        : mine
          ? { cls: "stroke-ink-2", w: 1.1, o: 0.8, top: 1 }
          : settled
            ? { cls: "stroke-line", w: 1, o: plan.shortlist.includes(l.alias) ? 1 : 0.55, top: 0 }
            : { cls: "stroke-line", w: 1, o: 1, top: 0 };
    const w = l.level >= 2 && l.workId ? L.works.get(l.workId) : undefined;
    if (!w) {
      // Some sign: a faint line straight to the person, only while it matters.
      if (isActive || mine) lines.push({ key, d: curve(a, b), draw: span(d, 0, 1), ...look, w: 1, o: 0.6, dash: "2 4" });
      continue;
    }
    if (hot) hotWork = w;
    lines.push({ key: `${key}-a`, d: curve(a, w), draw: span(d, 0, 0.55), ...look });
    lines.push({ key: `${key}-b`, d: curve(w, b), draw: span(d, 0.45, 1), ...look });
  }
  lines.sort((x, y) => x.top - y.top);
  const tie: Pt | null = peeked ? null : (hotWork ?? gapEnd);
  const hotAt: Pt | null = hotWork;
  const gapAt: Pt | null = gapEnd;

  const narration = reading || peeked ? "" : narrationAt(plan, f, st, name);
  const band = L.band;
  const head = poolLine(plan, f, st);
  const listedN = plan.shortlist.length;
  const othersN = plan.people.filter((p) => p.rank === 0).length;
  const tone = st.done ? "ink" : "ember";

  return (
    <div className="relative" style={{ width: L.stage.w, height: L.stage.h }}>
      <svg className="absolute inset-0 overflow-visible" width={L.stage.w} height={L.stage.h} viewBox={`0 0 ${L.stage.w} ${L.stage.h}`} aria-hidden>
        {/* the post to its requirements */}
        {plan.reqs.map((r, i) => {
          const at = L.reqs.get(r.id);
          if (!at) return null;
          const draw = span(st.roleP, 0.08 + i * 0.07, 0.5 + i * 0.07);
          return <path key={r.id} d={curve(L.post.node, { x: at.node.x - 7, y: at.node.y })} pathLength={1} strokeDasharray="1" strokeDashoffset={1 - draw} className="fill-none stroke-line" strokeWidth={1} opacity={draw > 0 ? 1 : 0} />;
        })}
        {lines.map((l) => (
          <path key={l.key} d={l.d} pathLength={l.dash ? undefined : 1} strokeDasharray={l.dash ?? "1"} strokeDashoffset={l.dash ? undefined : 1 - l.draw} className={cx("fill-none", l.cls)} strokeWidth={l.w} strokeLinecap="round" opacity={l.dash ? l.o * l.draw : l.draw > 0 ? l.o : 0} />
        ))}
        {/* the band's rule, and the line that ties the sentence to its piece of work */}
        <path d={`M${band.x},${band.y + 10} L${band.x},${band.y + band.h}`} className="fill-none stroke-line" strokeWidth={1} opacity={st.roleP > 0 ? 1 : 0} />
        {tie ? <path d={leader(tie, band, hotWork ? L.lane : tie.x)} className={cx("fill-none", tone === "ink" ? "stroke-ink" : "stroke-ember")} strokeWidth={1.4} strokeLinejoin="round" opacity={readP} /> : null}
        {gapAt ? <circle cx={gapAt.x} cy={gapAt.y} r={3.5} className="fill-surface stroke-ember" strokeWidth={1.4} opacity={readP} /> : null}

        {/* the post */}
        <rect x={L.post.node.x - 4} y={L.post.node.y - 4} width={8} height={8} className="fill-ink" opacity={span(st.roleP, 0, 0.15)} />
        {/* requirements */}
        {plan.reqs.map((r, i) => {
          const at = L.reqs.get(r.id);
          if (!at) return null;
          const lit = (!peeked && reading?.level.reqId === r.id) || peeked?.id === r.id;
          const stroke = lit ? (tone === "ink" ? "stroke-ink" : "stroke-ember") : "stroke-ink-2";
          const fill = !r.must ? "fill-surface" : lit ? (tone === "ink" ? "fill-ink" : "fill-ember") : "fill-ink-2";
          return <circle key={r.id} cx={at.node.x} cy={at.node.y} r={lit ? 5 : 4} className={cx(stroke, fill)} strokeWidth={1.4} opacity={span(st.roleP, 0.2 + i * 0.07, 0.5 + i * 0.07)} />;
        })}
        {/* pieces of work */}
        {plan.works.map((w) => {
          const at = L.works.get(w.id);
          if (!at || !seen(f, w.at)) return null;
          const hot = at === hotAt;
          const near = (settled && w.alias === sel) || st.active?.alias === w.alias;
          const s = hot ? 10 : 6;
          const cls = hot ? (tone === "ink" ? "fill-ink stroke-ink" : "fill-ember stroke-ember") : cx("fill-surface", near ? "stroke-ink-2" : "stroke-line");
          return <rect key={w.id} x={at.x - s / 2} y={at.y - s / 2} width={s} height={s} rx={1} className={cls} strokeWidth={1.2} opacity={span(prog(f, w.at), 0.3, 0.7)} />;
        })}
        {/* the pool: everyone a dot at first */}
        {L.pool.map((pt, i) => {
          if (taken.has(i)) return null;
          const out = L.ruledOut.includes(i) ? span(st.filterP, 0.45, 0.8) : span(st.retrievalP, 0.15, 0.6);
          const o = poolIn * (1 - out);
          return o > 0.01 ? <circle key={i} cx={pt.x + out * 14} cy={pt.y} r={3} className="fill-none stroke-ink-3" strokeWidth={1.1} opacity={o} /> : null;
        })}
        {/* the people */}
        {plan.people.map((p) => {
          const at = pos.get(p.alias);
          if (!at || poolIn <= 0.01) return null;
          const started = seen(f, p.judgingAt);
          const isActive = st.active?.alias === p.alias;
          const listed = st.done && p.rank > 0;
          const r = listed ? 5.5 : isActive ? 5 : started ? 4 : 3;
          const cls = listed ? "fill-moss stroke-moss" : isActive ? "fill-surface stroke-ember" : started && p.judgedAt <= f.cur && p.clears ? "fill-ink-2 stroke-ink-2" : started ? "fill-surface stroke-ink-2" : "fill-none stroke-ink-3";
          return (
            <g key={p.alias} opacity={poolIn}>
              {listed && rest && p.alias === sel && plan.best.size > 1 ? <circle cx={at.x} cy={at.y} r={9.5} className="fill-none stroke-ink" strokeWidth={1.2} /> : null}
              <circle cx={at.x} cy={at.y} r={r} className={cls} strokeWidth={1.4} />
            </g>
          );
        })}
      </svg>

      {/* the post */}
      <div className="absolute" style={{ left: L.post.startup.x, top: L.post.startup.y, width: L.post.startup.w, opacity: span(st.roleP, 0, 0.18) }}>
        <p className="truncate text-ink-3" style={{ fontSize: L.post.startup.px, lineHeight: `${L.post.startup.lh}px` }}>
          {plan.startup}
        </p>
        <p className="mt-1 font-serif tracking-[-0.012em] text-ink" style={{ fontSize: L.post.title.px, lineHeight: `${L.post.title.lh}px` }}>
          {plan.title}
        </p>
      </div>

      {/* requirements */}
      {L.groups.map((g, i) => (
        <p key={g.text} className="absolute text-[12px] leading-4 text-ink-3" style={{ left: g.x, top: g.y, opacity: span(st.roleP, 0.15 + i * 0.1, 0.4 + i * 0.1) }}>
          {g.text}
        </p>
      ))}
      {plan.reqs.map((r, i) => {
        const at = L.reqs.get(r.id);
        if (!at) return null;
        const on = (!peeked && reading?.level.reqId === r.id) || peeked?.id === r.id;
        const style = { left: at.label.x, top: at.label.y, fontSize: at.label.px, lineHeight: `${at.label.lh}px`, opacity: span(st.roleP, 0.2 + i * 0.07, 0.5 + i * 0.07) };
        const cls = cx("absolute text-left", on ? "font-medium text-ink" : r.must ? "text-ink" : "text-ink-2");
        const text = at.label.lines.map((line, k) => (
          <span key={k} className="block whitespace-nowrap">
            {line}
          </span>
        ));
        return rest ? (
          <button key={r.id} type="button" aria-label={r.label} className={cx(cls, "cursor-help rounded-[3px] outline-offset-4")} style={style} onMouseEnter={() => setPeek(r.id)} onMouseLeave={() => setPeek(null)} onFocus={() => setPeek(r.id)} onBlur={() => setPeek(null)}>
            {text}
          </button>
        ) : (
          <p key={r.id} className={cls} style={style}>
            {text}
          </p>
        );
      })}

      {/* the pool in one line, at the head of the people */}
      {!st.done && head ? (
        <p className="absolute text-[12.5px] leading-[17px] text-ink-2" style={{ left: L.heads.pool.x, top: L.heads.pool.y, width: L.nameW + 5 }}>
          {head}
        </p>
      ) : null}
      {st.done ? (
        <>
          <p className="absolute text-[12.5px] font-medium leading-[17px] text-moss-ink" style={{ left: L.heads.listed.x, top: L.heads.listed.y, opacity: st.settle }}>
            {listedN ? `${listedN} shortlisted` : "Nobody shortlisted"}
          </p>
          {L.heads.others ? (
            <p className="absolute text-[12.5px] leading-[17px] text-ink-3" style={{ left: L.heads.others.x, top: L.heads.others.y, opacity: st.settle }}>
              {othersN} more read
            </p>
          ) : null}
        </>
      ) : null}

      {/* the people */}
      {plan.people.map((p) => {
        const at = pos.get(p.alias);
        if (!at || !seen(f, p.judgingAt)) return null;
        const sub = subOf(plan, p, f, st);
        const listed = st.done && p.rank > 0;
        const can = rest && plan.best.has(p.alias) && plan.best.size > 1;
        const strong = listed || st.active?.alias === p.alias;
        const quiet = st.done && !listed;
        const inner = (
          <>
            <span className={cx("block whitespace-nowrap", strong ? "font-medium text-ink" : "text-ink-2")} style={{ fontSize: quiet ? L.namePx - 1.5 : L.namePx, lineHeight: "18px" }}>
              {name(p.alias)}
            </span>
            {sub ? <span className={cx("block whitespace-nowrap text-[12.5px] leading-4", sub.tone === "ember" ? "text-ember-ink" : sub.tone === "moss" ? "text-moss-ink" : "text-ink-3")}>{sub.text}</span> : null}
          </>
        );
        const style = { left: at.x + 14, top: at.y - 9, opacity: span(prog(f, p.judgingAt), 0, 0.5) };
        return can ? (
          <button key={p.alias} type="button" aria-pressed={p.alias === sel} onClick={() => onPick(p.alias)} className="absolute -my-1.5 -ml-7 min-h-11 rounded-[6px] py-1.5 pl-7 pr-2 text-left outline-offset-2 hover:bg-ink/[0.04]" style={style}>
            {inner}
          </button>
        ) : (
          <div key={p.alias} className="absolute" style={style}>
            {inner}
          </div>
        );
      })}

      {/* the label on the piece of work being read */}
      {hotAt && reading?.kind === "quote" ? (
        <p className={cx("absolute -translate-x-full whitespace-nowrap text-[12px] leading-4", tone === "ink" ? "text-ink-2" : "text-ember-ink")} style={{ left: L.lane - 12, top: band.y - 23, opacity: readP }}>
          A piece of their work
        </p>
      ) : null}

      {/* the band: the sentence being read, a requirement in full, or what is happening in plain words */}
      <div className="absolute" style={{ left: band.textX, top: band.y + 16, width: band.textW }}>
        {peeked ? (
          <div>
            <p className="font-serif text-ink" style={{ fontSize: band.px, lineHeight: `${band.lh}px` }}>
              {peeked.label}
            </p>
            <p className="mt-2 text-[13.5px] leading-5 text-ink-2">
              {peeked.must ? "A must-have." : "A nice-to-have."}{" "}
              {[...plan.best.keys()].map((alias) => (
                <span key={alias}>
                  {name(alias)} is <span className="font-medium text-ink">{LEVEL_WORDS[plan.people.find((p) => p.alias === alias)?.final.get(peeked.id) ?? 0].toLowerCase()}</span> on it.{" "}
                </span>
              ))}
            </p>
          </div>
        ) : reading ? (
          <figure style={{ opacity: readP }}>
            <blockquote className={cx("text-pretty font-serif", reading.kind === "quote" ? "text-ink" : "text-ink-2")} style={{ fontSize: band.px, lineHeight: `${band.lh}px` }}>
              {reading.kind === "quote" ? (reading.level.summary ?? `"${reading.text}"`) : `Nothing in ${name(reading.level.alias)}’s work shows this one.`}
            </blockquote>
            <figcaption className="mt-2 text-[13.5px] leading-5 text-ink-2">
              {reading.kind === "quote" ? (
                <>
                  {reading.level.summary ? "What Patron found in" : "From a piece of"} <span className="font-medium text-ink">{name(reading.level.alias)}</span>’s work. <span className={tone === "ink" ? "text-ink-2" : "text-ember-ink"}>{fitWords(plan, reading.level)}.</span>
                </>
              ) : (
                <span className="text-ember-ink">
                  {fitWords(plan, reading.level)}: {reqOf(reading.level.reqId)?.short}.
                </span>
              )}
            </figcaption>
          </figure>
        ) : narration ? (
          <p className="font-serif text-ink-2" style={{ fontSize: band.px, lineHeight: `${band.lh}px` }}>
            {narration}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/* ---------------- narrow: one chain down the page ---------------- */

function Column({ plan, f, rest, name, width, sel, onPick }: ViewProps & { width: number }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const st = storyAt(plan, f);
  const reading: Reading | null = rest ? (readingOf(plan, sel) ?? readingAt(plan, f.cur)) : readingAt(plan, f.cur);
  const readP = rest || !reading ? 1 : st.done ? span(st.shortP, 0.2, 0.7) : span(prog(f, reading.level.at), 0.1, 0.38);
  const who = reading?.level.alias ?? st.active?.alias ?? null;
  const person = who ? (plan.people.find((p) => p.alias === who) ?? null) : null;
  // The requirement in view: the one the sentence backs, or the one the judge is on.
  let onReq: GReq | undefined = reading ? plan.reqs.find((r) => r.id === reading.level.reqId) : undefined;
  if (!onReq && st.active) {
    let last: GLevel | undefined;
    for (const l of plan.levels) if (l.alias === st.active.alias && l.at <= f.cur) last = l;
    const id = last?.reqId;
    onReq = id ? plan.reqs.find((r) => r.id === id) : undefined;
  }
  const req = onReq ?? plan.reqs[0];
  const narration = reading ? "" : narrationAt(plan, f, st, name);
  const tone = st.done ? "ink" : "ember";

  // Room for the longest requirement and the longest sentence, so the band keeps its height while it plays.
  const W = Math.max(260, Math.min(width || 320, 520)) - 30;
  const room = useMemo(() => {
    const reqLines = Math.max(1, ...plan.reqs.map((r) => wrap(r.label, W, 15).length));
    const quoteLines = Math.max(3, ...readTexts(plan).map((t) => wrap(`"${t}"`, W, 18 * 0.9).length));
    return { req: Math.min(6, reqLines) * 21, quote: Math.min(9, quoteLines + 1) * 25 + 48 };
  }, [plan, W]);

  const sub = person ? subOf(plan, person, f, st) : null;
  // Where a person will stand. While the pool is filtered it says who is left, since the sentence above says who went.
  const slotLine = f.cur === plan.filterAt ? (st.filterP < 0.45 || !plan.left ? "" : `${plan.pool - plan.left} of ${plan.pool} are open to this role`) : poolLine(plan, f, st);
  const quiet = "text-ink-3";
  // The first seconds, before anyone's work is read, have no sentence and nobody to show. The column opens on the
  // whole list of requirements instead, arriving one by one, then the pool and who is left in it, and hands over to
  // the three places below as the first person's work is opened.
  const firstRead = plan.people.length ? Math.min(...plan.people.map((p) => p.judgingAt)) : plan.shortlistAt >= 0 ? plan.shortlistAt : plan.endAt;
  const into = rest || firstRead < 0 ? 1 : span(prog(f, firstRead), 0, 0.5);
  const gone = f.cur > plan.filterAt || st.filterP >= 0.45 ? plan.left : 0;
  const aside = f.cur >= plan.retrievalAt && plan.retrievalAt >= 0 ? plan.unread : 0;
  return (
    <div className="mx-auto w-full max-w-[520px]">
      <div style={{ opacity: span(st.roleP, 0, 0.2) }}>
        <p className="text-[13px] leading-[18px] text-ink-3">{plan.startup}</p>
        <p className="mt-0.5 font-serif text-[27px] leading-[31px] tracking-[-0.012em] text-ink">{plan.title}</p>
      </div>

      {/* The opening and the column share one cell, so the band keeps its height when one gives way to the other. */}
      <div className="grid grid-cols-[minmax(0,1fr)]">
        {into < 1 ? (
          <div className="mt-5 [grid-area:1/1]" style={{ opacity: 1 - into }}>
            <p className="min-h-[75px] font-serif text-[18px] leading-[25px] text-ink-2">{narrationAt(plan, f, st, name)}</p>
            <ul className="relative mt-3 pl-[30px]">
              <span aria-hidden className="absolute bottom-5 left-[5px] top-2 w-px bg-line" style={{ opacity: span(st.roleP, 0.2, 0.5) }} />
              {plan.reqs.map((r, i) => {
                const p = span(st.roleP, 0.16 + i * 0.12, 0.34 + i * 0.12);
                const head = i === 0 || plan.reqs[i - 1].must !== r.must;
                return (
                  <li key={r.id} className="relative pb-3" style={{ opacity: p, transform: `translateY(${(1 - p) * 6}px)` }}>
                    {head ? <p className={cx("text-[12.5px] leading-5", quiet)}>{r.must ? "Must-have" : "Nice to have"}</p> : null}
                    <span aria-hidden className={cx("absolute -left-[30px] size-[11px] rounded-full border-[1.5px] border-ink-2", r.must ? "bg-ink-2" : "bg-surface")} style={{ top: head ? 25 : 5 }} />
                    <p className="text-[15px] leading-[21px] text-ink">{r.short}</p>
                  </li>
                );
              })}
            </ul>
            <div className="pt-1" style={{ opacity: span(st.filterP, 0, 0.2) }}>
              {plan.pool <= 48 ? (
                <p aria-hidden className="flex flex-wrap gap-[7px]">
                  {Array.from({ length: plan.pool }, (_, i) => {
                    const out = i >= plan.pool - gone || (i >= plan.pool - gone - aside && aside > 0);
                    return <span key={i} className={cx("block size-[9px] rounded-full border-[1.5px] transition-colors duration-300", out ? "border-line" : "border-ink-2")} />;
                  })}
                </p>
              ) : null}
              <p className="mt-2 min-h-5 text-[13.5px] leading-5 text-ink-2">{slotLine || students(plan.pool)}</p>
            </div>
          </div>
        ) : null}

        <div className="[grid-area:1/1]" style={{ opacity: into, visibility: into > 0 ? undefined : "hidden" }}>
          <div className="relative mt-5 pl-[30px]">
            <span aria-hidden className="absolute bottom-3 left-[5px] top-2 w-px bg-line" style={{ opacity: span(st.roleP, 0.2, 0.5) }} />

            {/* the requirement, in full */}
            <div className="relative" style={{ minHeight: room.req + 24, opacity: span(st.roleP, 0.25, 0.6) }}>
              <span aria-hidden className={cx("absolute -left-[30px] top-[27px] size-[11px] rounded-full border-[1.5px]", reading ? (tone === "ink" ? "border-ink" : "border-ember") : "border-ink-2", !req?.must ? "bg-surface" : reading ? (tone === "ink" ? "bg-ink" : "bg-ember") : "bg-ink-2")} />
              <div className="flex items-center justify-between gap-3">
                <p className={cx("text-[12.5px] leading-5", quiet)}>{req?.must ? "Must-have" : "Nice to have"}</p>
                <p aria-hidden className="flex items-center gap-1.5">
                  {plan.reqs.map((r) => {
                    const lv = who ? levelAt(plan, who, r.id, rest ? Infinity : f.cur) : undefined;
                    const here = r.id === req?.id;
                    return <span key={r.id} className={cx("block rounded-full", here ? "size-2" : "size-1.5", lv === undefined ? "bg-line" : lv >= 2 ? (here && tone === "ember" ? "bg-ember" : "bg-ink") : lv === 1 ? "bg-ink-3" : "border border-ink-3 bg-transparent")} />;
                  })}
                </p>
              </div>
              <p className="mt-1 text-[15px] leading-[21px] text-ink">{req?.label}</p>
            </div>

            {/* the piece of work, and its sentence right under the requirement it backs */}
            <div className="relative mt-4" style={{ minHeight: room.quote }}>
              <span aria-hidden className={cx("absolute -left-[29px] top-[5px] size-[9px] rounded-[1.5px] border-[1.5px]", reading?.kind === "quote" ? (tone === "ink" ? "border-ink bg-ink" : "border-ember bg-ember") : reading ? "border-ember bg-surface" : "border-line bg-surface")} style={{ opacity: st.filterP > 0 || reading ? 1 : 0 }} />
              {reading ? (
                <figure style={{ opacity: readP }}>
                  <p className={cx("text-[12.5px] leading-5", tone === "ink" ? quiet : "text-ember-ink")}>{reading.kind === "quote" ? `${reading.level.summary ? "What Patron found in" : "A piece of"} ${name(reading.level.alias)}’s work` : "No piece of work"}</p>
                  <blockquote className={cx("mt-1 text-pretty font-serif text-[18px] leading-[25px]", reading.kind === "quote" ? "text-ink" : "text-ink-2")}>{reading.kind === "quote" ? (reading.level.summary ?? `"${reading.text}"`) : `Nothing in ${name(reading.level.alias)}’s work shows this one.`}</blockquote>
                  <figcaption className={cx("mt-2 text-[13.5px] leading-5", tone === "ink" ? "text-ink-2" : "text-ember-ink")}>{fitWords(plan, reading.level)}</figcaption>
                </figure>
              ) : (
                <p className="font-serif text-[18px] leading-[25px] text-ink-2">{narration}</p>
              )}
            </div>

            {/* whose it is */}
            <div className="relative mt-3 min-h-[40px]">
              <span aria-hidden className={cx("absolute -left-[31px] top-[4px] size-[13px] rounded-full border-[1.5px]", !person ? "border-line bg-surface" : st.done && person.rank > 0 ? "border-moss bg-moss" : st.active ? "border-ember bg-surface" : "border-ink-2 bg-surface")} style={{ opacity: st.filterP > 0 ? 1 : 0 }} />
              {person ? (
                <>
                  <p className="text-[15px] font-medium leading-5 text-ink">{name(person.alias)}</p>
                  {sub ? <p className={cx("text-[12.5px] leading-[18px]", sub.tone === "ember" ? "text-ember-ink" : sub.tone === "moss" ? "text-moss-ink" : quiet)}>{sub.text}</p> : null}
                </>
              ) : (
                <p className="text-[15px] leading-5 text-ink-2">{slotLine}</p>
              )}
            </div>
          </div>

          {/* the pool in one line, then the shortlist to pick from */}
          <div className="mt-4 border-t border-hairline pt-3">
            <p className="min-h-5 text-[13.5px] leading-5 text-ink-2">{person || st.done ? poolLine(plan, f, st) : ""}</p>
            <ul className="mt-1" style={{ opacity: st.settle, visibility: st.done ? undefined : "hidden" }}>
              {[...plan.best.keys()].map((alias) => {
                const on = alias === sel;
                const listed = plan.shortlist.includes(alias);
                return (
                  <li key={alias}>
                    <button type="button" disabled={!rest} aria-pressed={on} onClick={() => onPick(alias)} className="flex min-h-11 w-full items-center gap-3 rounded-[8px] text-left outline-offset-2">
                      <span aria-hidden className={cx("ml-px size-[11px] shrink-0 rounded-full", listed ? "bg-moss" : "border-[1.5px] border-ink-2", on && "outline outline-[1.5px] outline-offset-[3px] outline-ink")} />
                      <span className={cx("text-[15px] leading-5", on ? "font-medium text-ink" : "text-ink-2")}>{name(alias)}</span>
                      {plan.shortlistOnly ? null : <span className={cx("ml-auto text-[13px] leading-5", on ? "text-ink-2" : quiet)}>{on ? "Showing" : "Show their sentence"}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
            <div hidden={plan.shortlistOnly} style={{ visibility: rest ? undefined : "hidden" }}>
              <button type="button" disabled={!rest} aria-expanded={open} aria-controls={listId} onClick={() => setOpen(!open)} className="min-h-11 text-[13.5px] leading-5 text-ink-2 underline decoration-line underline-offset-4 outline-offset-2">
                {open ? "Hide the requirements" : `See all ${plan.reqs.length} requirements`}
              </button>
              <ul id={listId} hidden={!open || !rest} className="pb-1">
                {plan.reqs.map((r) => {
                  const lv = plan.people.find((p) => p.alias === sel)?.final.get(r.id) ?? 0;
                  return (
                    <li key={r.id} className="flex items-baseline justify-between gap-4 border-t border-hairline py-2.5">
                      <span className="text-[14px] leading-5 text-ink">
                        {r.label}
                        <span className={cx("block text-[12.5px]", quiet)}>{r.must ? "Must-have" : "Nice to have"}</span>
                      </span>
                      <span className={cx("shrink-0 text-[13px] leading-5", lv >= 2 ? "font-medium text-ink" : "text-ink-2")}>{LEVEL_WORDS[lv]}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
