"use client";

/**
 * The profile as three columns: what the student linked, the work Patron found in it, and what that work shows.
 * Lines between the columns are the evidence. Hover anything to follow its lines; click to read the quotes.
 */
import { CHANGED_SOURCE } from "@/core/source-input";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useReduce } from "../live/use-reduce";
import { type IconComponent, IconAlert, IconBook, IconBriefcase, IconChevronRight, IconDocument, IconFolder, IconGlobe, IconLayers, IconLock, IconPen, IconRepo } from "../icons";
import type { GraphNode, Source } from "@/core/types";
import { TrustDot, cx, timeAgo } from "../ui";
import { PRIVATE_WORK_TAG } from "@/core/private-copy";
import { Toggle, arrive } from "../ui-client";
import { CardFoot, Raised, raisedClass } from "../kit";
import { IconTile, Slot, slotClass } from "../kit/student";
import { type FlowModel, SIGNAL_WORD, WORK_WORD, connected, linkKey, supported } from "./profile-model";

export interface LiveSource {
  state: "waiting" | "reading" | "done" | "failed";
  artifacts: number;
  evidence: number;
  lines: Array<{ id: string; text: string }>;
  message?: string;
}

export type FlowTarget = { kind: "source" | "work" | "shows"; id: string };

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

function offsetWithin(el: HTMLElement, root: HTMLElement): Box {
  let x = 0;
  let y = 0;
  let cur: HTMLElement | null = el;
  while (cur && cur !== root) {
    x += cur.offsetLeft;
    y += cur.offsetTop;
    cur = cur.offsetParent as HTMLElement | null;
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

const SOURCE_ICON = { github_repo: IconRepo, url: IconGlobe, pdf: IconDocument, text: IconPen, sample_pack: IconLayers } as const;
const ARTIFACT_ICON: Record<string, IconComponent> = { repo: IconRepo, page: IconGlobe, document: IconDocument, writing: IconPen, note: IconPen };

/** A sample pack stands in for a real repo, page or paper, so it shows the icon of what it stands for. */
function sourceIcon(source: Source, model: FlowModel): IconComponent {
  if (source.access === "private") return IconLock;
  if (source.kind !== "sample_pack") return SOURCE_ICON[source.kind] ?? IconGlobe;
  for (const a of model.artifacts.values()) if (a.sourceId === source.id && a.kind && ARTIFACT_ICON[a.kind]) return ARTIFACT_ICON[a.kind];
  return IconLayers;
}
const WORK_ICON = { project: IconFolder, experience: IconBriefcase, writing: IconPen, course: IconBook } as const;
const SKILL_LIMIT = 14;

type WorkMeta = { timeframe?: string; role?: string; overflow?: boolean; privateOnly?: boolean };

/** What Patron may use is a raised card. What is switched off lies flat as a dashed slot, so the two read apart at a glance. */
const raisedCard = (extra?: string) => raisedClass({ lift: true, extra });
const flatCard = (extra?: string) => slotClass({ extra: cx("transition-colors duration-200 hover:border-ink-3", extra) });

// The evidence button covers the card. Switches and source actions sit above it as separate controls.
function EvidenceButton({ label, open }: { label: string; open: () => void }) {
  return (
    <button
      type="button"
      aria-label={`View evidence for ${label}`}
      className="absolute inset-0 z-10 rounded-card focus-visible:rounded-card! focus-visible:-outline-offset-2!"
      onClick={open}
    />
  );
}

export function ProfileFlow({
  model,
  hidden,
  unavailableWork,
  readOnly,
  live,
  building,
  onToggleWork,
  onToggleSource,
  onOpen,
  sourcesFooter,
  sourceExtra,
  waitingCheck,
  emptyWork,
}: {
  model: FlowModel;
  hidden: Set<string>;
  unavailableWork?: Set<string>;
  readOnly?: boolean;
  /** Per-source progress while a run is playing. */
  live?: Map<string, LiveSource> | null;
  /** True while a full build is playing: the work columns fill in as nodes arrive. */
  building?: boolean;
  onToggleWork?: (id: string, visible: boolean) => void;
  onToggleSource?: (id: string, allowed: boolean) => void;
  onOpen?: (target: FlowTarget) => void;
  sourcesFooter?: React.ReactNode;
  /** More under one source's row: a private repo's findings waiting for a check, or lost access. */
  sourceExtra?: (source: Source) => React.ReactNode;
  /** Private repos whose findings wait for the student's check, so their row doesn't say "nothing to cite". */
  waitingCheck?: (source: Source) => boolean;
  emptyWork?: React.ReactNode;
}) {
  // Follows the setting live. The server and the first client pass both say no, so nothing rendered on the server
  // may depend on it. The cards below keep one `initial` and leave the reduced case to MotionConfig.
  const reduce = useReduce();
  const root = useRef<HTMLDivElement>(null);
  const els = useRef(new Map<string, HTMLElement>());
  const [boxes, setBoxes] = useState<Map<string, Box>>(new Map());
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [focus, setFocus] = useState<string | null>(null);
  // The opening trace is kept apart from a real hover, so its timer can never dim what the pointer is on.
  const [tour, setTour] = useState<string | null>(null);
  const [allSkills, setAllSkills] = useState(false);
  const stamp = useRef("");

  // On arrival, trace one piece of work for a moment: where it came from and what it shows. It teaches what
  // the lines mean, then lets go. Hovering anything takes over straight away.
  const toured = useRef(false);
  const tourOff = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // The order is fixed when the page opens, so a card doesn't jump away the moment it is switched off.
  // Work found later (a new source, a rebuild) goes on top.
  const [opened] = useState(() => new Map(model.work.map((n, i) => [n.id, i])));
  const work = useMemo(() => {
    const fresh = model.work.filter((n) => !opened.has(n.id));
    const known = model.work.filter((n) => opened.has(n.id)).sort((a, b) => opened.get(a.id)! - opened.get(b.id)!);
    return [...fresh, ...known];
  }, [model.work, opened]);
  const firstWork = work.find((n) => !hidden.has(n.id))?.id ?? null;
  // Patron leads with the strongest work and leaves the rest off to start. Those get one heading that says why, in
  // place of the same sentence on every card. Which pieces sit under it is fixed when the page opens, like the order,
  // so turning one on doesn't move it.
  const [offAtOpen] = useState(() => new Set(model.work.filter((n) => hidden.has(n.id)).map((n) => n.id)));
  const startsOff = (n: GraphNode) => Boolean((n.meta as WorkMeta).overflow) && (opened.has(n.id) ? offAtOpen.has(n.id) : true);
  const grouped = work.filter(startsOff).length >= 2;
  const lead = grouped ? work.filter((n) => !startsOff(n)) : work;
  const rest = grouped ? work.filter(startsOff) : [];
  useEffect(() => {
    if (toured.current || building || reduce || !firstWork) return;
    const on = setTimeout(() => {
      toured.current = true;
      setTour(firstWork);
      tourOff.current = setTimeout(() => setTour(null), 2600);
    }, 900);
    return () => clearTimeout(on);
  }, [firstWork, building, reduce]);
  useEffect(() => () => clearTimeout(tourOff.current), []);

  const reg = useCallback(
    (id: string) => (el: HTMLElement | null) => {
      if (el) els.current.set(id, el);
      else els.current.delete(id);
    },
    [],
  );

  const measure = useCallback(() => {
    const r = root.current;
    if (!r) return;
    const next = new Map<string, Box>();
    let sig = `${r.offsetWidth}x${r.offsetHeight}`;
    for (const [id, el] of els.current) {
      const b = offsetWithin(el, r);
      next.set(id, b);
      sig += `|${id}:${b.x},${b.y},${b.w},${b.h}`;
    }
    if (sig === stamp.current) return;
    stamp.current = sig;
    setBoxes(next);
    setSize({ w: r.offsetWidth, h: r.offsetHeight });
  }, []);

  // Positions depend on layout, so measure after every render and whenever anything resizes.
  useLayoutEffect(() => {
    measure();
  });
  useEffect(() => {
    const r = root.current;
    if (!r) return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(r);
    for (const child of Array.from(r.children)) ro.observe(child);
    window.addEventListener("resize", measure);
    document.fonts?.ready.then(measure).catch(() => {});
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [measure]);

  const skills = allSkills ? model.skills : model.skills.slice(0, SKILL_LIMIT);
  const shown = useMemo(() => new Set([...skills, ...model.signals].map((n) => n.id)), [skills, model.signals]);

  const links = useMemo(() => {
    const out: Array<{ key: string; d: string; strength: number; kind: "source" | "shows"; off: boolean }> = [];
    const curve = (a: Box, b: Box) => {
      const sx = a.x + a.w;
      const sy = a.y + a.h / 2;
      const ex = b.x;
      const ey = b.y + b.h / 2;
      const c = Math.max(24, (ex - sx) * 0.55);
      return `M${sx},${sy} C${sx + c},${sy} ${ex - c},${ey} ${ex},${ey}`;
    };
    for (const [workId, sources] of model.workSources) {
      const b = boxes.get(workId);
      if (!b) continue;
      for (const s of sources) {
        const a = boxes.get(s);
        if (a) out.push({ key: linkKey(s, workId), d: curve(a, b), strength: 0.5, kind: "source", off: false });
      }
    }
    const seen = new Set<string>();
    for (const e of model.edges) {
      if (!shown.has(e.to)) continue;
      const key = linkKey(e.from, e.to);
      if (seen.has(key)) continue;
      seen.add(key);
      const a = boxes.get(e.from);
      const b = boxes.get(e.to);
      if (a && b) out.push({ key, d: curve(a, b), strength: Math.max(0, Math.min(1, e.strength)), kind: "shows", off: hidden.has(e.from) });
    }
    return out;
  }, [model, boxes, shown, hidden]);

  const traced = focus ?? tour;
  const lit = useMemo(() => (traced ? connected(model, traced, hidden) : null), [traced, model, hidden]);
  const dim = (id: string) => (lit ? !lit.nodes.has(id) : false);

  const hover = (id: string) => ({
    onMouseEnter: () => setFocus(id),
    onMouseLeave: () => setFocus((f) => (f === id ? null : f)),
    onFocus: () => setFocus(id),
    onBlur: () => setFocus((f) => (f === id ? null : f)),
  });
  const open = (target: FlowTarget) => () => onOpen?.(target);

  const evidenceCount = (n: GraphNode) => new Set((model.outOf.get(n.id) ?? []).flatMap((e) => e.evidenceIds)).size;
  const hasWork = model.work.length > 0;

  const workCard = (n: GraphNode, compact: boolean) => {
    const isHidden = hidden.has(n.id);
    const Icon = WORK_ICON[n.type as keyof typeof WORK_ICON] ?? IconFolder;
    // privateOnly: set on a founder's view of work that rests only on a private repo (src/intros/intros.ts).
    const meta = n.meta as WorkMeta;
    const count = evidenceCount(n);
    const trust = model.bestTrust.get(n.id);
    const unavailable = unavailableWork?.has(n.id) ?? false;
    const evidence = <EvidenceButton label={n.label} open={open({ kind: "work", id: n.id })} />;
    const toggle = !readOnly ? (
      <Toggle
        size="graph"
        on={!isHidden}
        disabled={unavailable}
        onChange={(v) => onToggleWork?.(n.id, v)}
        label={`Include ${n.label} in matching`}
        description={unavailable ? "Turn on a source for this work first." : isHidden ? "Hidden from matching. Turn on to show it." : "Used for matching. Turn off to hide it."}
      />
    ) : null;
    return (
      <div key={n.id} ref={reg(n.id)} className={cx("transition-opacity duration-200", dim(n.id) && "opacity-35")} {...hover(n.id)}>
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={arrive}>
          {isHidden && compact ? (
            // One of the pieces Patron left off to start: its name and its switch, under the heading that says why.
            <div className={flatCard("relative h-11")}>
              {evidence}
              <div className="flex h-full items-center gap-2.5 px-4">
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <Icon className="size-3.5 shrink-0 text-ink-4" />
                  <p className="truncate text-small font-medium text-ink-2">{n.label}</p>
                </div>
                {toggle}
              </div>
            </div>
          ) : (
            <div className={isHidden ? flatCard("group relative") : raisedCard("group relative")}>
              {evidence}
              <div className="flex items-start gap-3 px-4 pt-3">
                <div className={cx("min-w-0 flex-1 transition-opacity duration-200", isHidden && "opacity-50")}>
                  <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-label text-ink-3">
                    <Icon className="size-3.5" />
                    {WORK_WORD[n.type] ?? "Work"}
                    {meta.timeframe ? <span>{meta.timeframe}</span> : null}
                    {meta.privateOnly ? (
                      <span className="inline-flex items-center gap-1">
                        <IconLock className="size-3" />
                        {PRIVATE_WORK_TAG}
                      </span>
                    ) : null}
                  </p>
                  <p className="mt-1 font-medium leading-snug text-ink">{n.label}</p>
                  {n.summary ? <p className="mt-0.5 line-clamp-2 text-small text-ink-2">{n.summary}</p> : null}
                </div>
                {toggle}
              </div>
              {isHidden ? (
                <p className="px-4 pb-3 pt-3.5 text-label text-ink-3">
                  {meta.overflow
                    ? // Patron shows the strongest work and leaves the rest off, so the student didn't hide this one.
                      "Off to start, because Patron leads with your strongest work. Turn it on to count it."
                    : "Hidden. Startups can’t see it, and Patron won’t match you on it."}
                </p>
              ) : (
                // The card's foot: what is kept behind it. The whole card opens the quotes.
                <CardFoot className="mt-3">
                  <p className="flex items-center gap-1.5 px-4 py-2 text-label text-ink-2 transition-colors group-hover:text-ink">
                    {trust ? <TrustDot trust={trust} /> : null}
                    <span className="min-w-0 flex-1 truncate">{meta.privateOnly ? "See what Patron checked" : count ? `See the ${count === 1 ? "quote" : `${count} quotes`} behind it` : "See what Patron read"}</span>
                    <IconChevronRight className="size-3.5 shrink-0 text-ink-3 transition-transform group-hover:translate-x-0.5" />
                  </p>
                </CardFoot>
              )}
            </div>
          )}
        </motion.div>
      </div>
    );
  };

  return (
    // With reduced motion asked for, Motion jumps x, y and height straight to where they end and only fades.
    // It reads the setting as each card mounts, so the server markup stays the same either way.
    <MotionConfig reducedMotion="user">
    {/* On a phone the three columns stack and the lines between them are left out: there is no room to
        follow a line, and tapping a card opens the same quotes. */}
    <div ref={root} className="relative grid grid-cols-1 items-start gap-y-9 md:min-w-[860px] md:grid-cols-[minmax(230px,280px)_minmax(300px,1fr)_minmax(240px,320px)] md:gap-x-10 md:gap-y-0 lg:min-w-0 xl:gap-x-16">
      <svg className="pointer-events-none absolute left-0 top-0 hidden md:block" width={size.w} height={size.h} aria-hidden>
        {links.map((l) => {
          const on = lit ? lit.links.has(l.key) : false;
          const opacity = l.off ? 0 : lit ? (on ? 1 : 0.07) : l.kind === "source" ? 0.55 : 0.32 + 0.45 * l.strength;
          return (
            <motion.path
              key={l.key}
              d={l.d}
              fill="none"
              stroke={on ? "var(--color-ink)" : "var(--color-line)"}
              strokeWidth={on ? 1.6 : l.kind === "source" ? 1.1 : 0.9 + l.strength * 0.9}
              strokeLinecap="round"
              style={{ transition: "stroke 160ms ease-out, stroke-width 160ms ease-out" }}
              initial={{ pathLength: reduce ? 1 : 0, opacity: 0 }}
              animate={{ pathLength: l.off ? 0 : 1, opacity }}
              transition={{ pathLength: { duration: reduce ? 0 : 0.6, ease: [0.22, 1, 0.36, 1] }, opacity: { duration: 0.18, ease: "easeOut" } }}
            />
          );
        })}
      </svg>

      {/* ---------- sources ---------- */}
      <section>
        <ColumnHead title="Sources" hint={readOnly ? "What they linked." : "What you linked. You decide what Patron may read."} />
        <div className="space-y-2">
          {model.sources.map((s) => (
            <SourceRow
              key={s.id}
              source={s}
              icon={sourceIcon(s, model)}
              live={live?.get(s.id)}
              dim={dim(s.id)}
              readOnly={readOnly}
              refFn={reg(s.id)}
              hover={hover(s.id)}
              open={open({ kind: "source", id: s.id })}
              onToggle={(allowed) => onToggleSource?.(s.id, allowed)}
              works={model.sourceWork.get(s.id)?.size ?? 0}
              extra={sourceExtra?.(s)}
              waiting={waitingCheck?.(s) ?? false}
            />
          ))}
          {sourcesFooter}
          {/* A visitor to a profile with nothing linked: say so, so the column is not a heading over a gap. */}
          {!model.sources.length && !sourcesFooter ? (
            <Slot as="p" className="px-4 py-3.5 text-small text-ink-3">
              No sources linked yet.
            </Slot>
          ) : null}
        </div>
      </section>

      {/* ---------- work ---------- */}
      <section>
        <ColumnHead title="Work" hint={readOnly ? "What Patron found in those sources." : "What Patron found. Turn anything off to keep it out of matching."} />
        <div className="space-y-2.5">
          {lead.map((n) => workCard(n, false))}
          {rest.length ? (
            <>
              <div className={cx("px-1", lead.length > 0 && "pt-3")}>
                <p className="text-label font-semibold text-ink-2">Off to start</p>
                <p className="text-label text-ink-3">{readOnly ? "Patron leads with the strongest work, so these start switched off." : "Patron leads with your strongest work, so these start switched off. Turn one on to count it."}</p>
              </div>
              {rest.map((n) => workCard(n, true))}
            </>
          ) : null}
          {!hasWork ? building ? <ReadingPlaceholder /> : emptyWork : null}
        </div>
      </section>

      {/* ---------- what it shows ---------- */}
      <section>
        <ColumnHead title="What it shows" hint="Skills and strengths, each backed by quotes." />
        {model.skills.length + model.signals.length === 0 ? (
          building ? (
            <ReadingPlaceholder rows={5} />
          ) : (
            <Slot as="p" className="px-4 py-6 text-small text-ink-3">
              Nothing yet. Skills appear once Patron has read some work.
            </Slot>
          )
        ) : (
          <div className="space-y-3">
            {model.signals.length ? (
              <ShowsGroup title="Strengths">
                {model.signals.map((n) => (
                  <ShowsRow key={n.id} node={n} label={(n.signalKey && SIGNAL_WORD[n.signalKey]) || n.label} model={model} hidden={hidden} dim={dim(n.id)} refFn={reg(n.id)} hover={hover(n.id)} open={open({ kind: "shows", id: n.id })} />
                ))}
              </ShowsGroup>
            ) : null}
            {model.skills.length ? (
              <ShowsGroup title="Skills">
                {skills.map((n) => (
                  <ShowsRow key={n.id} node={n} label={n.label} model={model} hidden={hidden} dim={dim(n.id)} refFn={reg(n.id)} hover={hover(n.id)} open={open({ kind: "shows", id: n.id })} />
                ))}
                {model.skills.length > SKILL_LIMIT ? (
                  <button type="button" onClick={() => setAllSkills((v) => !v)} className="h-10 w-full px-3.5 text-left text-label font-medium text-ink-3 transition-colors hover:bg-sunken hover:text-ink">
                    {allSkills ? "Show fewer" : `Show all ${model.skills.length} skills`}
                  </button>
                ) : null}
              </ShowsGroup>
            ) : null}
            {model.interests.length ? (
              <div>
                <p className="mb-1.5 px-1 text-label font-medium text-ink-3">Keeps coming back to</p>
                <div className="flex flex-wrap gap-2">
                  {model.interests.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      {...hover(n.id)}
                      onClick={() => onOpen?.({ kind: "shows", id: n.id })}
                      className={cx("h-7 rounded-full bg-raised px-2.5 text-small text-ink-2 shadow-raise transition-[opacity,box-shadow,color] duration-200 hover:text-ink hover:shadow-raise-hover", dim(n.id) && "opacity-35", !supported(model, n.id, hidden) && "opacity-45")}
                    >
                      {n.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        )}
      </section>
    </div>
    </MotionConfig>
  );
}

function ColumnHead({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="mb-3 min-h-[42px]">
      <h2 className="text-small font-semibold text-ink">{title}</h2>
      <p className="text-label text-ink-3">{hint}</p>
    </div>
  );
}

function SourceRow({
  source,
  icon: Icon,
  live,
  dim,
  readOnly,
  refFn,
  hover,
  open,
  onToggle,
  works,
  extra,
  waiting,
}: {
  source: Source;
  icon: IconComponent;
  live?: LiveSource;
  dim: boolean;
  readOnly?: boolean;
  refFn: (el: HTMLElement | null) => void;
  hover: object;
  open: () => void;
  onToggle: (allowed: boolean) => void;
  works: number;
  extra?: React.ReactNode;
  waiting?: boolean;
}) {
  const reading = live?.state === "reading";
  const failed = live?.state === "failed" || (!live && source.status === "error");
  let status: React.ReactNode;
  if (!source.readAllowed) status = "Not read or used";
  else if (reading) status = "Reading";
  else if (live?.state === "waiting") status = "Next up";
  else if (live?.state === "done") status = live.evidence ? `Found ${live.evidence} ${live.evidence === 1 ? "quote" : "quotes"}` : "Read, nothing to cite";
  else if (failed) status = live?.message ?? source.error ?? "Couldn’t read this";
  else if (source.status === "read" && waiting) status = "Read, waiting for your check";
  else if (source.status === "read") status = works ? `Read ${timeAgo(source.lastReadAt)}` : "Read, nothing to cite";
  else if (source.status === "no_access") status = "Can’t open it now";
  else status = source.status === "changed" ? CHANGED_SOURCE : "Not read yet";

  // A repo reads better as its name, with where it lives underneath.
  const repo = source.kind === "github_repo" ? source.locator.replace(/^https?:\/\/github\.com\//, "").replace(/\/+$/, "") : null;
  const title = repo && source.label === `github.com/${repo}` ? repo.split("/").pop() || source.label : source.label;
  if (repo && typeof status === "string" && !failed) status = `${source.access === "private" ? "Private repo" : "GitHub"}, ${status.charAt(0).toLowerCase()}${status.slice(1)}`;

  const off = !source.readAllowed;
  const wrong = failed && !off;
  const box = "relative overflow-hidden px-3 py-2.5";

  return (
    <div ref={refFn} className={cx("transition-opacity duration-200", dim && "opacity-35")} {...hover}>
      {/* While Patron reads it the row carries the sweep and an ember edge. Switched off, it lies flat. */}
      <div className={off ? flatCard(box) : raisedCard(cx(box, reading && "reading ring-1 ring-ember/50"))}>
        <EvidenceButton label={title} open={open} />
        <div className="flex items-center gap-2.5">
          <IconTile sm tone={off ? "off" : reading ? "ember" : wrong ? "rust" : "plain"}>
            <Icon className="size-3.5" />
          </IconTile>
          <div className={cx("min-w-0 flex-1 transition-opacity duration-200", off && "opacity-55")}>
            <p className="truncate text-small font-medium text-ink">{title}</p>
            {/* What went wrong is worth reading whole, so it may run to three lines. */}
            <p className={cx("flex items-start gap-1 text-label", wrong ? "text-rust" : "text-ink-3")} suppressHydrationWarning>
              {wrong ? <IconAlert className="mt-0.5 size-3 shrink-0" /> : null}
              <span className={wrong ? "line-clamp-3" : "truncate"}>{status}</span>
            </p>
          </div>
          {!readOnly ? (
            <Toggle
              size="graph"
              on={source.readAllowed}
              onChange={onToggle}
              label={`Allow Patron to read ${title}`}
              description={source.readAllowed ? "Patron may read this. Turning it off also removes what Patron found in it." : "Patron won’t read or use this. Turn it on, then check for updates, to bring it back."}
            />
          ) : null}
        </div>
        {extra && !reading ? (
          <div className="relative z-20 mt-2 border-t border-hairline pt-2">
            {extra}
          </div>
        ) : null}
        <AnimatePresence initial={false}>
          {reading && live?.lines.length ? (
            <motion.ul className="mt-2 space-y-1 overflow-hidden border-t border-hairline pt-2" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }}>
              <AnimatePresence initial={false} mode="popLayout">
                {live.lines.map((line) => (
                  <motion.li key={line.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="line-clamp-2 text-label leading-snug text-ink-2">
                    {line.text}
                  </motion.li>
                ))}
              </AnimatePresence>
            </motion.ul>
          ) : null}
        </AnimatePresence>
      </div>
    </div>
  );
}

function ShowsGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Raised className="overflow-hidden">
      <p className="border-b border-hairline px-3.5 py-2 text-label font-medium text-ink-3">{title}</p>
      <div className="divide-y divide-hairline">{children}</div>
    </Raised>
  );
}

function ShowsRow({ node, label, model, hidden, dim, refFn, hover, open }: { node: GraphNode; label: string; model: FlowModel; hidden: Set<string>; dim: boolean; refFn: (el: HTMLElement | null) => void; hover: object; open: () => void }) {
  const ok = supported(model, node.id, hidden);
  const trust = model.bestTrust.get(node.id) ?? "self_reported";
  const strength = model.strength.get(node.id) ?? 0;
  const ticks = strength >= 0.8 ? 4 : strength >= 0.55 ? 3 : strength >= 0.3 ? 2 : 1;
  return (
    <motion.button
      type="button"
      ref={refFn}
      initial={{ opacity: 0, x: 8 }}
      animate={{ opacity: 1, x: 0 }}
      transition={arrive}
      {...hover}
      onClick={open}
      title={ok ? undefined : "Only hidden work shows this, so startups won’t see it."}
      className="flex h-10 w-full items-center gap-2.5 px-3.5 text-left focus-visible:-outline-offset-2! transition-[background-color] duration-150 hover:bg-sunken"
    >
      <span className={cx("flex min-w-0 flex-1 items-center gap-2.5 transition-opacity duration-200", dim ? "opacity-35" : !ok ? "opacity-40" : "")}>
        <TrustDot trust={trust} />
        <span className={cx("truncate text-small", ok ? "text-ink" : "text-ink-3 line-through decoration-ink-4")}>{label}</span>
      </span>
      <span className={cx("flex items-center gap-[3px] transition-opacity duration-200", dim || !ok ? "opacity-25" : "")} aria-hidden>
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className={cx("h-2.5 w-[3px] rounded-full", i <= ticks ? "bg-ink-2" : "bg-hairline")} />
        ))}
      </span>
    </motion.button>
  );
}

function ReadingPlaceholder({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-2.5">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className={slotClass({ extra: "reading" })} style={{ height: rows > 3 ? 40 : 84, animationDelay: `${i * 180}ms` }} />
      ))}
      <p className="px-1 text-label text-ink-3">Patron is still reading. This fills in once it has read everything.</p>
    </div>
  );
}
