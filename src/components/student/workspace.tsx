"use client";

/**
 * The student's home: their profile as Patron reads it, with the controls to change it.
 * While Patron is reading, this page plays the run back as it happens.
 *
 * Three places, each on its own ground. On the paper: what Patron read, as three numerals, with the page's actions.
 * On the floor: the map from sources to work to what it shows, where everything is a card to open or a switch. On
 * the paper again: what would count for more with something to open.
 */
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { IconAlert, IconCheck, IconMinus, IconPlus, IconRefresh, IconUpload } from "../icons";
import type { GraphEdge, GraphNode, ProfileGraph, RunEvent, Suggestion } from "@/core/types";
import {
  addSourceAction,
  removeNodeAction,
  removeSourceAction,
  resolveSuggestionAction,
  setNodeVisibleAction,
  setPublishedAction,
  setSourceReadAllowedAction,
  startProfileBuildAction,
  startRecheckAction,
  updateNodeAction,
} from "@/app/actions";
import { Button, Pill, TextArea, TextInput, cx, plural } from "../ui";
import { ErrorNote, Segmented, Working, arrive, useAct } from "../ui-client";
import { useRun } from "../use-run";
import { Arrive, Count, Raised, Section, SectionHeading, Seen, raisedClass } from "../kit";
import { IconTile, Slot, Strip, slotClass } from "../kit/student";
import { EvidenceDrawer } from "./evidence-drawer";
import { type GithubNotice, type PrivateRepoStatus, PrivateRepoPanel, PrivateRepoTabLine, PrivateSourceNote } from "./private-repo-panel";
import { PrivateReview } from "./private-review";
import { FLOW_COLUMNS_ABOVE, type FlowTarget, type LiveSource, ProfileFlow } from "./profile-flow";
import { type ArtifactLite, type EvidenceLite, buildModel } from "./profile-model";

interface Tip {
  nodeId: string;
  label: string;
  reason: string;
  ask: string;
}

type RunKind = "build" | "recheck";

/** What a finished "check for updates" says: what changed, and whether it is already in the profile. */
function recheckLine(stats: { suggestions?: number; autoApplied?: boolean; failedSources?: number } | null): string {
  const n = stats?.suggestions;
  if (typeof n !== "number") return "Done.";
  const failed = stats?.failedSources ?? 0;
  // Say what Patron couldn't read, so "nothing new" is never taken to cover a source it never reached.
  const unread = failed ? ` Patron couldn't re-read ${failed === 1 ? "one source" : `${failed} sources`}, so ${failed === 1 ? "it wasn't" : "those weren't"} checked.` : "";
  if (n === 0) return `Done. Nothing new to suggest from what Patron re-read.${unread}`;
  const what = n === 1 ? "one change" : `${n} changes`;
  return (stats?.autoApplied ? `Done. Patron found ${what} and applied ${n === 1 ? "it" : "them"} to your profile.` : `Done. Patron found ${what}, listed below for you to accept or dismiss.`) + unread;
}

function without<K, V>(map: Map<K, V>, key: K): Map<K, V> {
  const next = new Map(map);
  next.delete(key);
  return next;
}

const PACE: Record<string, number> = {
  "run.started": 250,
  "source.reading": 380,
  "artifact.read": 200,
  "evidence.found": 110,
  "source.done": 260,
  "source.failed": 260,
  "graph.consolidating": 900,
  "node.added": 120,
  "edge.added": 30,
  "summary.ready": 700,
};

/** Replays a run's events into the state the page draws. */
function reduceRun(events: RunEvent[]) {
  const sources = new Map<string, LiveSource>();
  const artifacts: ArtifactLite[] = [];
  const artifactSource = new Map<string, string>();
  const evidence: EvidenceLite[] = [];
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  let phase: "starting" | "reading" | "consolidating" | "summary" | "finished" | "failed" = "starting";
  let reading: string | null = null;
  type Stats = { nodes?: number; evidence?: number; groundingRate?: number; suggestions?: number; autoApplied?: boolean };
  let stats = null as Stats | null;
  let message: string | null = null;
  const src = (id: string) => sources.get(id) ?? sources.set(id, { state: "waiting", artifacts: 0, evidence: 0, lines: [] }).get(id)!;

  for (const e of events) {
    const d = e.data as Record<string, unknown>;
    switch (e.type) {
      case "run.started":
        for (const s of (d.sources as Array<{ id: string }> | undefined) ?? []) src(s.id);
        break;
      case "source.reading":
        phase = "reading";
        reading = String(d.label ?? "");
        src(String(d.sourceId)).state = "reading";
        break;
      case "artifact.read": {
        const a = { id: String(d.artifactId), sourceId: String(d.sourceId), title: String(d.title ?? ""), kind: String(d.kind ?? "") };
        artifacts.push(a);
        artifactSource.set(a.id, a.sourceId);
        src(a.sourceId).artifacts += 1;
        break;
      }
      case "evidence.found": {
        const ev = { id: String(d.evidenceId), artifactId: String(d.artifactId), claim: String(d.claim ?? ""), kind: d.kind as EvidenceLite["kind"], trust: d.trust as EvidenceLite["trust"] };
        evidence.push(ev);
        const s = artifactSource.get(ev.artifactId);
        if (s) {
          const row = src(s);
          row.evidence += 1;
          row.lines = [...row.lines, { id: ev.id, text: ev.claim }].slice(-2);
        }
        break;
      }
      case "source.done":
        src(String(d.sourceId)).state = "done";
        break;
      case "source.failed": {
        const row = src(String(d.sourceId));
        row.state = "failed";
        row.message = String(d.message ?? "Couldn't read this");
        break;
      }
      case "graph.consolidating":
        phase = "consolidating";
        break;
      case "node.added":
        if (d.node) nodes.push(d.node as GraphNode);
        break;
      case "edge.added":
        if (d.edge) edges.push(d.edge as GraphEdge);
        break;
      case "summary.ready":
        phase = "summary";
        break;
      case "run.finished":
        phase = "finished";
        stats = d as Stats;
        break;
      case "run.failed":
        phase = "failed";
        message = String(d.message ?? "Something went wrong while reading.");
        break;
    }
  }
  return { sources, artifacts, evidence, nodes, edges, phase, reading, stats, message };
}

/** `readOnly`: a sample profile on a shared copy of Patron. Everything shows, and nothing can be changed or started. */
/** `theirs`: someone else's real profile on a shared copy, read by a visitor, so the heading talks about the student. */
/** `running`: a build or re-check the server says is still going, for a visit that has no memory of starting it. */
export function StudentWorkspace({
  graph,
  suggestions,
  tips,
  readOnly = false,
  theirs = false,
  running = null,
  privateRepos = null,
  githubNotice = null,
}: {
  graph: ProfileGraph;
  suggestions: Suggestion[];
  tips: Tip[];
  readOnly?: boolean;
  theirs?: boolean;
  running?: { id: string; kind: "build" | "recheck" } | null;
  /** Whether private repos are on here, and the student's GitHub connection. Null on a read-only profile. */
  privateRepos?: PrivateRepoStatus | null;
  /** What the GitHub callback sent back, which opens the private repo panel. */
  githubNotice?: GithubNotice;
}) {
  const router = useRouter();
  const studentId = graph.student.id;
  const [act, busy, error] = useAct();
  const [target, setTarget] = useState<FlowTarget | null>(null);
  // Coming back from GitHub opens the panel once (the picker, or what went wrong), then the address is cleaned up.
  // With private repos off (the GitHub App isn't set up here), none of this shows and the page is as it always was.
  const privateOn = !readOnly && !!privateRepos?.on;
  const [privateOpen, setPrivateOpen] = useState(() => !!githubNotice && privateOn);
  const [notice] = useState(githubNotice);
  useEffect(() => {
    if (githubNotice && privateOn) router.replace(`/student/${studentId}`, { scroll: false });
  }, [githubNotice, privateOn, router, studentId]);
  const [reviewing, setReviewing] = useState<string | null>(null);

  // Optimistic copies, so a toggle moves the moment it is pressed.
  const [workOverride, setWorkOverride] = useState<Map<string, boolean>>(new Map());
  const [sourceOverride, setSourceOverride] = useState<Map<string, boolean>>(new Map());
  // When the page's data comes back, a switch lets go of its own copy only once the data agrees with it.
  // Clearing them all would flip back a second switch that is still saving. A save that fails removes its own.
  const [seen, setSeen] = useState(graph);
  if (seen !== graph) {
    setSeen(graph);
    const works = new Map(graph.nodes.map((n) => [n.id, n.visible]));
    const reads = new Map(graph.sources.map((x) => [x.id, x.readAllowed]));
    if (workOverride.size) setWorkOverride(new Map([...workOverride].filter(([id, v]) => works.has(id) && works.get(id) !== v)));
    if (sourceOverride.size) setSourceOverride(new Map([...sourceOverride].filter(([id, v]) => reads.has(id) && reads.get(id) !== v)));
  }

  // Each press of a switch gets a number, and only the latest press for that switch may take its copy
  // away. An earlier save that fails, or settles late, can't undo a newer choice.
  const presses = useRef(new Map<string, number>());
  const toggle = (id: string, value: boolean, set: typeof setWorkOverride, save: () => Promise<unknown>) => {
    const n = (presses.current.get(id) ?? 0) + 1;
    presses.current.set(id, n);
    const latest = () => presses.current.get(id) === n;
    set((m) => new Map(m).set(id, value));
    act(async () => {
      try {
        await save();
        // Saved. The copy normally goes when the page's data agrees with it. If it never does (another
        // tab changed the same switch since), let go anyway so the page shows what is really stored.
        setTimeout(() => {
          if (latest()) set((m) => without(m, id));
        }, 5000);
      } catch (e) {
        // The switch must never show a privacy choice the server didn't take.
        if (latest()) set((m) => without(m, id));
        throw e;
      }
    });
  };

  /* ----- the run ----- */
  const [run, setRun] = useState<{ id: string; kind: RunKind; restored?: boolean } | null>(null);
  const storeKey = `patron.run.${studentId}`;
  // A build keeps going on the server if the page is reloaded, so pick it back up.
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = window.sessionStorage.getItem(storeKey);
    } catch {}
    // This tab didn't start one, but the server may know of one from another tab or an earlier visit.
    if (!saved && !running) return;
    const t = setTimeout(() => {
      try {
        setRun({ ...(saved ? JSON.parse(saved) : running), restored: true });
      } catch {}
    }, 0);
    return () => clearTimeout(t);
    // `running` is read once, when the page opens. A refresh after the run ends must not start following it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeKey]);
  const clearTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const { events } = useRun(run?.id ?? null, {
    owner: studentId,
    pace: (e) => PACE[e.type] ?? 120,
    onDone: (failed, gone) => {
      window.sessionStorage.removeItem(storeKey);
      router.refresh();
      // A run picked up from an earlier visit that no longer exists is dropped without a banner.
      // One that really failed keeps its banner, so the student sees why.
      if (failed && gone && run?.restored) setRun(null);
      else if (!failed) clearTimer.current = setTimeout(() => setRun(null), 2600);
    },
  });
  useEffect(() => () => clearTimeout(clearTimer.current), []);
  const live = useMemo(() => (run ? reduceRun(events) : null), [run, events]);
  const building = !!run && run.kind === "build" && live?.phase !== "failed";

  const begin = (kind: RunKind) => {
    setTarget(null);
    act(
      () => (kind === "build" ? startProfileBuildAction(studentId) : startRecheckAction(studentId)),
      ({ runId }) => {
        const next = { id: runId, kind };
        window.sessionStorage.setItem(storeKey, JSON.stringify(next));
        setRun(next);
      },
    );
  };

  /* ----- the model the columns draw ----- */
  const sources = useMemo(() => graph.sources.map((s) => (sourceOverride.has(s.id) ? { ...s, readAllowed: sourceOverride.get(s.id)! } : s)), [graph.sources, sourceOverride]);
  const model = useMemo(() => {
    if (building && live) return buildModel({ sources, nodes: live.nodes, edges: live.edges, evidence: live.evidence, artifacts: live.artifacts });
    return buildModel({ sources, nodes: graph.nodes, edges: graph.edges, evidence: graph.evidence, artifacts: graph.artifacts });
  }, [building, live, sources, graph]);
  const hidden = useMemo(() => {
    const out = new Set<string>();
    for (const n of model.work) if (!(workOverride.has(n.id) ? workOverride.get(n.id)! : n.visible)) out.add(n.id);
    return out;
  }, [model.work, workOverride]);

  const hasWork = graph.nodes.some((n) => ["project", "experience", "writing", "course"].includes(n.type));
  const readable = sources.filter((s) => s.readAllowed).length;
  const published = graph.student.published;
  const shownWork = model.work.length - hidden.size;
  const sourcesRead = graph.sources.filter((s) => s.status === "read").length;
  // While a build plays, the three numerals count what it has read and found so far.
  const liveRead = building && live ? [...live.sources.values()].filter((s) => s.state === "done").length : null;

  const status = hasWork ? (
    <Pill tone={published ? "moss" : "neutral"} dot>
      {published ? "Matching anonymously" : "Not matching yet"}
    </Pill>
  ) : null;
  const actions = run ? null : readOnly ? (
    status
  ) : hasWork ? (
    // A phone has no room for the three side by side, so the row may wrap inside the width of the page.
    <div className="flex max-w-[calc(100vw-3rem)] flex-wrap items-center gap-x-2 gap-y-3">
      <span className="flex basis-full sm:basis-auto">{status}</span>
      {/* On a phone the buttons get a row of their own, pulled left so their words line up with the page. */}
      <div className="-ml-4 flex items-center gap-2 sm:ml-0">
        <Button variant="quiet" disabled={busy || !readable} onClick={() => begin("recheck")} title="Look at each source again and suggest what changed">
          <IconRefresh className="size-3.5" />
          Check for updates
        </Button>
        {published ? (
          <Button variant="quiet" disabled={busy} onClick={() => act(() => setPublishedAction(studentId, false))}>
            Unpublish
          </Button>
        ) : (
          <Button variant="primary" disabled={busy || shownWork === 0} onClick={() => act(() => setPublishedAction(studentId, true))}>
            Publish to startups
          </Button>
        )}
      </div>
    </div>
  ) : (
    <Button variant="primary" size="lg" disabled={busy || !readable} onClick={() => begin("build")}>
      Read my work
    </Button>
  );

  return (
    <>
      {/* ---------- what Patron read, and what the student can do about it ---------- */}
      <Section tight>
        <SectionHeading
          as="h1"
          lead={
            theirs
              ? hasWork
                ? "Patron read their sources and kept the exact line behind each claim. It matches them on the work they leave visible."
                : "Patron hasn't read this profile's sources yet."
              : hasWork && !building
                ? "Patron read your sources and kept the exact line behind each claim. It matches you on the work you leave visible."
                : "Add links to your work and Patron will read them. It pulls out what you did and quotes the exact line behind each claim, so you can check every one."
          }
          aside={actions}
        >
          {theirs ? "What their work shows" : hasWork || building ? "What your work shows" : "Link your work once"}
        </SectionHeading>
        <ErrorNote>{error}</ErrorNote>

        <AnimatePresence>{run && live ? <RunBanner key="run" kind={run.kind} live={live} onDismiss={() => setRun(null)} /> : null}</AnimatePresence>

        {hasWork || building ? (
          // The three stand over the three columns of the map under them: sources, work, and the quotes that back it.
          <div className={cx("mt-10 grid grid-cols-3 gap-x-5 md:mt-12", FLOW_COLUMNS_ABOVE)}>
            <Count
              i={2}
              rule={1}
              value={liveRead ?? sourcesRead}
              label={(liveRead ?? sourcesRead) === 1 ? "Source read" : "Sources read"}
              hint={<span className="hidden sm:inline">{liveRead !== null ? `of ${live!.sources.size}` : sourcesRead < graph.sources.length ? `of the ${graph.sources.length} added` : "Every link and file added"}</span>}
            />
            <Count
              i={3}
              rule={1}
              // Ember is the one highlight on a screen. A change waiting for an answer, or a source being read, takes it.
              accent={!run && !suggestions.length}
              value={model.work.length}
              label={model.work.length === 1 ? "Piece of work" : "Pieces of work"}
              hint={<span className="hidden sm:inline">{building ? "so far" : hidden.size ? `${shownWork} switched on for matching` : "All switched on for matching"}</span>}
            />
            <Count i={4} rule={1} value={model.evidenceCount} label={model.evidenceCount === 1 ? "Quote" : "Quotes"} hint={<span className="hidden sm:inline">{building ? "so far" : "The exact line behind each claim"}</span>} />
          </div>
        ) : null}

        <AnimatePresence initial={false}>
          {!run && !readOnly && suggestions.length ? (
            <motion.div key="suggestions" className="mt-10 md:mt-12" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={arrive}>
              <h2 className="text-heading font-semibold text-ink">Patron noticed {plural(suggestions.length, "change")} in your sources</h2>
              {graph.student.autoApplyUpdates ? null : <p className="mt-0.5 text-small text-ink-3">Nothing changes until you say so.</p>}
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                <AnimatePresence initial={false}>
                  {suggestions.map((s) => (
                    <motion.div key={s.id} layout exit={{ opacity: 0, scale: 0.98 }} transition={arrive}>
                      <Raised className="flex h-full items-start gap-3.5 p-5">
                        <IconTile tone="ember">{s.kind === "stale_work" ? <IconMinus className="size-4" /> : s.kind === "changed_work" ? <IconRefresh className="size-4" /> : <IconPlus className="size-4" />}</IconTile>
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-ink">{s.title}</p>
                          <p className="mt-0.5 text-small text-ink-2">{s.detail}</p>
                          <div className="mt-3.5 flex gap-1.5">
                            <Button size="sm" variant="secondary" disabled={busy} onClick={() => act(() => resolveSuggestionAction(s.id, true))}>
                              {/* Accepting a "no longer found" suggestion takes that work and its quotes off the profile. */}
                              {s.kind === "stale_work" ? "Remove it" : s.kind === "changed_work" ? "Update it" : "Add it"}
                            </Button>
                            <Button size="sm" variant="quiet" disabled={busy} onClick={() => act(() => resolveSuggestionAction(s.id, false))}>
                              Dismiss
                            </Button>
                          </div>
                        </div>
                      </Raised>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </Section>

      {/* ---------- the map: sources, the work in them, and what it shows ---------- */}
      <Section tone="floor">
        <SectionHeading
          lead={
            hasWork || building ? (
              <>
                <span className="hidden md:inline">Hover anything to follow its lines, or click it to read the quotes.</span>
                <span className="md:hidden">Tap anything to read the quotes behind it.</span>
              </>
            ) : (
              "Patron fills in the work and what it shows once it has read the sources."
            )
          }
        >
          {hasWork || building ? "Where each claim comes from" : "What Patron will read"}
        </SectionHeading>
        {/* On a laptop the map starts below the first screen, so it waits there and comes in when it is scrolled to. */}
        <Seen className="mt-10 md:mt-12">
          {/* Between a phone and a laptop the three columns scroll sideways. The room around them keeps the cards' shadows whole. */}
          <div className="no-scrollbar -mx-6 -my-4 overflow-x-auto px-6 py-4 lg:m-0 lg:overflow-visible lg:p-0">
            <ProfileFlow
              model={model}
              hidden={hidden}
              readOnly={readOnly}
              live={run ? live?.sources : null}
              building={building}
              onOpen={setTarget}
              onToggleWork={(id, visible) => toggle(id, visible, setWorkOverride, () => setNodeVisibleAction(id, visible))}
              onToggleSource={(id, allowed) => toggle(id, allowed, setSourceOverride, () => setSourceReadAllowedAction(id, allowed))}
              waitingCheck={(s) => s.access === "private" && (graph.privateReview?.[s.id]?.pending ?? 0) > 0}
              sourceExtra={(s) =>
                s.access === "private" && !readOnly && !run ? <PrivateSourceNote source={s} counts={graph.privateReview?.[s.id]} connection={privateRepos?.connection ?? null} onCheck={() => setReviewing(s.id)} /> : null
              }
              sourcesFooter={
                run || readOnly ? null : (
                  <>
                    <SourceComposer studentId={studentId} empty={sources.length === 0} privateRepos={privateOn ? privateRepos : null} onPrivate={() => setPrivateOpen(true)} />
                    {hasWork ? (
                      <button type="button" disabled={busy || !readable} onClick={() => begin("build")} className="mt-3 px-1 text-label font-medium text-ink-3 underline decoration-line underline-offset-2 transition-colors hover:text-ink disabled:opacity-40">
                        Read everything again from scratch
                      </button>
                    ) : null}
                  </>
                )
              }
              emptyWork={
                <Slot className="px-6 py-9">
                  <p className="text-heading font-semibold text-ink">Nothing read yet</p>
                  <p className="mt-1 text-small text-ink-2">
                    {readOnly ? "Patron hasn't read this profile's sources yet." : sources.length ? "Press Read my work. It takes about a minute, and you can watch it happen." : "Add a repo, a portfolio link or a paper on the left to start."}
                  </p>
                </Slot>
              }
            />
          </div>
        </Seen>
      </Section>

      {/* ---------- what would count for more with something to open ---------- */}
      {!run && tips.length ? (
        <Section>
          <SectionHeading lead="For now these only come from your own description. Adding one link or file that Patron can open would make each one count for more.">Worth backing up</SectionHeading>
          <ul className="mt-10 border-b border-hairline md:mt-12">
            {tips.slice(0, 6).map((t, index) => (
              <Arrive as="li" key={t.nodeId} i={2 + Math.min(index, 6)} className="grid gap-x-10 gap-y-1.5 border-t border-hairline py-5 md:grid-cols-[minmax(0,5fr)_minmax(0,8fr)_minmax(0,8fr)] md:py-6">
                <p className="text-heading font-semibold text-ink">{t.label}</p>
                <p className="text-ink-2">{t.reason}</p>
                <p className="flex items-start gap-2 text-ink">
                  <IconPlus className="mt-1 size-3.5 text-ink-3" />
                  <span className="min-w-0">{t.ask}</span>
                </p>
              </Arrive>
            ))}
          </ul>
        </Section>
      ) : null}

      <EvidenceDrawer
        target={target}
        model={model}
        hidden={hidden}
        readOnly={readOnly}
        busy={busy}
        error={target ? error : null}
        onClose={() => setTarget(null)}
        onUpdateNode={(id, patch) => act(() => updateNodeAction(id, patch))}
        onRemoveNode={(id) => {
          setTarget(null);
          act(() => removeNodeAction(id));
        }}
        onRemoveSource={(id) => {
          setTarget(null);
          act(() => removeSourceAction(id));
        }}
      />
      {privateOn ? <PrivateRepoPanel studentId={studentId} status={privateRepos!} notice={notice} open={privateOpen} onClose={() => setPrivateOpen(false)} /> : null}
      {!readOnly ? <PrivateReview sourceId={reviewing} label={graph.sources.find((s) => s.id === reviewing)?.label ?? "this repo"} onClose={() => setReviewing(null)} /> : null}
    </>
  );
}

function RunBanner({ kind, live, onDismiss }: { kind: RunKind; live: ReturnType<typeof reduceRun>; onDismiss: () => void }) {
  const done = live.phase === "finished";
  const failed = live.phase === "failed";
  const total = live.sources.size;
  const read = [...live.sources.values()].filter((s) => s.state === "done" || s.state === "failed").length;
  const rate = live.stats?.groundingRate;
  let line: React.ReactNode;
  if (failed) line = live.message;
  else if (done)
    line =
      kind === "build"
        ? `Done. ${plural(live.nodes.filter((n) => ["project", "experience", "writing", "course"].includes(n.type)).length, "piece", "pieces")} of work from ${plural(live.evidence.length, "quote")}${typeof rate === "number" ? `, and ${Math.round(rate * 100)}% of the quotes matched the source word for word` : ""}.`
        : recheckLine(live.stats);
  else if (live.phase === "consolidating") line = "Putting it together. The same project seen in two places becomes one.";
  else if (live.phase === "summary") line = "Writing the summary a startup will see, with your name left out.";
  else if (live.phase === "reading") line = `Reading ${live.reading}`;
  else line = "Getting started";

  return (
    <motion.div initial={{ opacity: 0, y: -6, height: 0 }} animate={{ opacity: 1, y: 0, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={arrive} className="overflow-hidden">
      {/* Cut in while Patron is still going. Moss once it is done, rust if it stopped. */}
      <Strip tone={failed ? "rust" : done ? "moss" : "plain"} className="mt-8 flex min-h-14 items-center gap-4 px-5 py-3.5">
        {done ? (
          <span className="grid size-5 shrink-0 place-items-center rounded-full bg-moss text-on-moss">
            <IconCheck className="size-3" strokeWidth={2.6} />
          </span>
        ) : failed ? (
          <IconAlert className="size-5 shrink-0" />
        ) : (
          <Working>{null}</Working>
        )}
        {/* The next line fades in as the last one fades out, so the row is never blank between updates. */}
        <div className="relative min-w-0 flex-1">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.p key={String(line)} initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }} transition={{ duration: 0.2 }} className={cx("w-full font-medium", done || failed ? "" : "truncate text-ink")}>
              {line}
            </motion.p>
          </AnimatePresence>
        </div>
        {/* A build's counts are the numerals under this. A check for updates has none of its own, so it says them here. */}
        {!done && !failed && total && kind === "recheck" ? (
          <span className="hidden shrink-0 text-label tabular-nums text-ink-3 sm:inline">
            {read} of {total} sources, {plural(live.evidence.length, "quote")} so far
          </span>
        ) : null}
        {failed ? (
          <Button size="sm" variant="quiet" onClick={onDismiss}>
            Close
          </Button>
        ) : null}
      </Strip>
    </motion.div>
  );
}

/* ---------- adding a source ---------- */

type Kind = "github_repo" | "url" | "pdf" | "text";

function SourceComposer({ studentId, empty, privateRepos, onPrivate }: { studentId: string; empty: boolean; privateRepos: PrivateRepoStatus | null; onPrivate: () => void }) {
  const [open, setOpen] = useState(empty);
  const [kind, setKind] = useState<Kind>("github_repo");
  const [value, setValue] = useState("");
  const [name, setName] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [act, busy, error] = useAct();
  const fileInput = useRef<HTMLInputElement>(null);

  const reset = () => {
    setValue("");
    setName("");
    setFile(null);
    setLocalError(null);
  };

  const submit = async () => {
    setLocalError(null);
    if (kind === "github_repo") {
      const repo = value.trim().replace(/^https?:\/\/(www\.)?github\.com\//i, "").replace(/\.git$/, "").replace(/\/+$/, "");
      if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return setLocalError("Write it as owner/repo, or paste the GitHub link.");
      act(() => addSourceAction(studentId, { kind, label: `github.com/${repo}`, locator: repo }), reset);
    } else if (kind === "url") {
      let url = value.trim();
      if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
      try {
        const u = new URL(url);
        act(() => addSourceAction(studentId, { kind, label: name.trim() || `${u.host.replace(/^www\./, "")}${u.pathname === "/" ? "" : u.pathname}`, locator: url }), reset);
      } catch {
        setLocalError("That doesn't look like a link.");
      }
    } else if (kind === "pdf") {
      if (!file) return setLocalError("Choose a PDF first.");
      setUploading(true);
      try {
        const form = new FormData();
        form.set("file", file);
        form.set("studentId", studentId);
        const res = await fetch("/api/upload", { method: "POST", body: form });
        // A host refuses a body over its limit before Patron sees it, and the answer is not JSON.
        if (res.status === 413) return setLocalError("That PDF is too big to upload here. Try one under 4 MB.");
        const body = (await res.json()) as { locator?: string; label?: string; error?: string };
        if (!res.ok || !body.locator) return setLocalError(body.error ?? "The upload didn't go through.");
        act(() => addSourceAction(studentId, { kind, label: name.trim() || body.label || file.name, locator: body.locator! }), reset);
      } catch {
        setLocalError("The upload didn't go through.");
      } finally {
        setUploading(false);
      }
    } else {
      const text = value.trim();
      if (text.length < 40) return setLocalError("Say a little more, like what you did, who it was for and what came of it.");
      act(() => addSourceAction(studentId, { kind, label: name.trim() || "In my words", locator: text.slice(0, 600) }), reset);
    }
  };

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={slotClass({ press: true, extra: "flex h-12 w-full items-center gap-3 px-3.5 text-small font-medium" })}>
        <span className="grid size-8 shrink-0 place-items-center">
          <IconPlus className="size-4" />
        </span>
        Add a source
      </button>
    );
  }

  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={arrive} className={raisedClass({ extra: "p-4" })}>
      <Segmented
        size="sm"
        value={kind}
        onChange={(k) => {
          setKind(k);
          reset();
        }}
        options={[
          { value: "github_repo", label: "Repo" },
          { value: "url", label: "Link" },
          { value: "pdf", label: "PDF" },
          { value: "text", label: "Describe" },
        ]}
      />
      <div className="mt-3 space-y-2">
        {kind === "github_repo" ? (
          <>
            <TextInput autoFocus value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submit()} placeholder="owner/repo" className="font-mono text-small" />
            <PrivateRepoTabLine status={privateRepos} onOpen={onPrivate} />
          </>
        ) : null}
        {kind === "url" ? (
          <>
            <TextInput autoFocus value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submit()} placeholder="A portfolio, a live product, a post" />
            <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="What is it? (optional)" />
          </>
        ) : null}
        {kind === "pdf" ? (
          <>
            <input ref={fileInput} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            <button type="button" onClick={() => fileInput.current?.click()} className="flex h-10 w-full items-center gap-2 rounded-control border border-dashed border-line px-3 text-small text-ink-2 hover:border-ink-3 hover:text-ink">
              <IconUpload className="size-3.5" />
              <span className="truncate">{file ? file.name : "Choose a paper, a deck or a resume"}</span>
            </button>
          </>
        ) : null}
        {kind === "text" ? (
          <>
            <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="Name it, like Summer at a fintech startup" />
            <TextArea autoFocus value={value} maxLength={600} onChange={(e) => setValue(e.target.value)} placeholder="For work you can't link. Say what you did, who it was for and what came of it." className="min-h-28 text-small" />
            <p className="text-label text-ink-3">Patron has nothing to open here, so this is marked self-described and counts for less. {value.length}/600</p>
          </>
        ) : null}
      </div>
      <ErrorNote>{localError ?? error}</ErrorNote>
      <div className="mt-3 flex items-center gap-1.5">
        {/* The page's black button is Read my work or Publish, so this one is outlined. */}
        <Button variant="secondary" size="sm" disabled={busy || uploading} onClick={submit}>
          {uploading ? "Uploading" : busy ? "Adding" : "Add"}
        </Button>
        {!empty ? (
          <Button variant="quiet" size="sm" onClick={() => setOpen(false)}>
            Close
          </Button>
        ) : null}
      </div>
      <div className="mt-4 border-t border-hairline pt-3">
        <p className="text-label text-ink-3">Coming later, so new work is picked up without you adding it</p>
        <div className="mt-1.5 flex gap-1.5">
          <Pill>Google Calendar</Pill>
          <Pill>Granola</Pill>
        </div>
      </div>
    </motion.div>
  );
}
