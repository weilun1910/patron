/**
 * What the player needs to know about a recording before it draws a frame: which step brings each thing on screen,
 * and the plain-words line each step adds to the column of thinking steps. Pure, so a frame depends only on the
 * recording and the playhead.
 */
import { LEVEL_WORDS, REWRITTEN_NOTE, andList, count, isWorkNode, personName, spokenDuration, startupName, type RecPerson, type Recording, type Step } from "@/core/recording";

export interface Script {
  /** The step that brings each quote, node, edge or source on. */
  quoteAt: Map<string, number>;
  nodeAt: Map<string, number>;
  edgeAt: Map<string, number>;
  sourceAt: Map<string, number>;
  sourceDoneAt: Map<string, number>;
  groupingAt: number;
  endAt: number;
  /** Search: the step each candidate first appears at, and their level steps. */
  candidateAt: Map<string, number>;
  levelAt: Map<string, number>; // `${alias}|${requirementId}`
  judgedAt: Map<string, number>;
  lookAt: Map<string, number>;
  shortlistAt: number;
  roleAt: number;
  filterAt: number;
  retrievalAt: number;
  /** The people a search judged, by alias. */
  people: Map<string, RecPerson>;
  /** All the words that would name anyone in this recording. */
  terms: string[];
}

export function buildScript(rec: Recording): Script {
  const s: Script = {
    quoteAt: new Map(),
    nodeAt: new Map(),
    edgeAt: new Map(),
    sourceAt: new Map(),
    sourceDoneAt: new Map(),
    groupingAt: -1,
    endAt: -1,
    candidateAt: new Map(),
    levelAt: new Map(),
    judgedAt: new Map(),
    lookAt: new Map(),
    shortlistAt: -1,
    roleAt: -1,
    filterAt: -1,
    retrievalAt: -1,
    people: new Map(rec.people.map((p) => [p.alias, p])),
    terms: [...new Set([...(rec.student?.terms ?? []), ...rec.people.flatMap((p) => p.terms)])].sort((a, b) => b.length - a.length),
  };
  rec.steps.forEach((step, i) => {
    switch (step.kind) {
      case "quote":
        if (!s.quoteAt.has(step.quote.id)) s.quoteAt.set(step.quote.id, i);
        break;
      case "node":
        if (!s.nodeAt.has(step.node.id)) s.nodeAt.set(step.node.id, i);
        break;
      case "edge":
        if (!s.edgeAt.has(`${step.from}>${step.to}`)) s.edgeAt.set(`${step.from}>${step.to}`, i);
        break;
      case "source":
        if (!s.sourceAt.has(step.sourceId)) s.sourceAt.set(step.sourceId, i);
        break;
      case "source.done":
        s.sourceDoneAt.set(step.sourceId, i);
        break;
      case "grouping":
        if (s.groupingAt < 0) s.groupingAt = i;
        break;
      case "end":
        s.endAt = i;
        break;
      case "role":
        if (s.roleAt < 0) s.roleAt = i;
        break;
      case "filter":
        s.filterAt = i;
        break;
      case "retrieval":
        s.retrievalAt = i;
        break;
      case "judging":
      case "judged":
        if (!s.candidateAt.has(step.alias)) s.candidateAt.set(step.alias, i);
        if (step.kind === "judged") s.judgedAt.set(step.alias, i);
        break;
      case "level":
        if (!s.candidateAt.has(step.alias)) s.candidateAt.set(step.alias, i);
        s.levelAt.set(`${step.alias}|${step.requirementId}`, i);
        break;
      case "second_look":
        s.lookAt.set(step.alias, i);
        break;
      case "shortlist":
        s.shortlistAt = i;
        break;
    }
  });
  return s;
}

/* ---------------- the column of thinking steps ---------------- */

export interface Line {
  /** The step that starts this line. */
  at: number;
  text: string;
  /** A second, quieter line. */
  sub?: string;
  /** done: finished. now: still going. */
  state: "now" | "done";
  tone?: "good" | "quiet" | "warn";
}

const possessive = (name: string) => (name.endsWith("s") ? `${name}'` : `${name}'s`);

const SOURCE_WORD: Record<string, string> = { github_repo: "the repo", url: "the page", pdf: "", text: "the note", sample_pack: "" };

/** "Reading the repo pagoda", "Reading Resume.pdf". */
function readingLine(rec: Recording, sourceId: string): string {
  const src = rec.sources.find((x) => x.id === sourceId);
  if (!src) return "Reading a source";
  if (src.private) return "Reading a private repo";
  const word = SOURCE_WORD[src.kind] ?? "";
  return `Reading ${word ? `${word} ` : ""}${src.title}`;
}

const GROUP_LINE: Record<string, [string, string]> = {
  signal: ["strength", "strengths"],
  skill: ["skill", "skills"],
  interest: ["thing they keep coming back to", "things they keep coming back to"],
};

/**
 * The lines in the column of thinking steps once step `upto` has started, oldest first. Consecutive steps that say the
 * same thing share a line whose count goes up, so a build with 200 quotes reads as a handful of lines.
 */
export function linesUpTo(rec: Recording, upto: number, hideNames: boolean): Line[] {
  const out: Line[] = [];
  const name = (alias: string) => (hideNames ? alias : (rec.people.find((p) => p.alias === alias)?.name ?? alias));
  const who = personName(rec.student, hideNames);
  const last = () => out[out.length - 1];
  // A build reads up to four sources at once, so each source being read keeps its own line, by source id, until it
  // is done. Moving on to a new line never closes another source's line.
  const reading = new Map<string, { line: Line; quotes: number }>();
  const open = new Set<Line>();
  const finish = () => {
    const l = last();
    if (l && !open.has(l)) l.state = "done";
  };
  /** Once grouping starts or the run ends, nothing is still being read. */
  const closeAll = () => {
    for (const l of open) l.state = "done";
    open.clear();
    reading.clear();
  };
  let group: { line: Line; type: string; n: number } | null = null;
  let judging = new Map<string, Line>();

  for (let i = 0; i <= Math.min(upto, rec.steps.length - 1); i++) {
    const step: Step = rec.steps[i];
    switch (step.kind) {
      case "start":
        finish();
        // A replay of an older build says first that it shows the profile as it is now (at -1: before any step).
        if (rec.notes.includes(REWRITTEN_NOTE)) out.push({ at: -1, state: "done", text: REWRITTEN_NOTE, tone: "quiet" });
        out.push({ at: i, state: "now", text: rec.kind === "recheck" ? `Checking ${possessive(who)} sources for anything new` : `Starting ${possessive(who)} profile`, sub: count(rec.sources.length, "source") });
        break;
      case "source": {
        finish();
        const line: Line = { at: i, state: "now", text: readingLine(rec, step.sourceId) };
        const before = reading.get(step.sourceId);
        if (before) open.delete(before.line);
        reading.set(step.sourceId, { line, quotes: 0 });
        open.add(line);
        out.push(line);
        break;
      }
      case "artifact": {
        const r = reading.get(step.artifact.sourceId);
        const src = rec.sources.find((x) => x.id === step.artifact.sourceId);
        if (r && step.artifact.title && src?.title !== step.artifact.title && !src?.private && step.artifact.title !== "Private repo") r.line.sub = step.artifact.title;
        break;
      }
      case "quote": {
        const r = reading.get(step.quote.sourceId);
        if (r) {
          r.quotes++;
          r.line.sub = `${count(r.quotes, "quote")} so far`;
        }
        break;
      }
      case "source.done": {
        const src = rec.sources.find((x) => x.id === step.sourceId);
        const title = src?.private ? "a private repo" : (src?.title ?? "a source");
        const line = reading.get(step.sourceId)?.line ?? null;
        const text = step.failed ? `Couldn't read ${title}` : step.unchanged ? `Nothing new in ${title}` : step.quotes ? `Found ${count(step.quotes, "quote")} in ${title}` : `Found nothing to quote in ${title}`;
        if (line) {
          line.text = text;
          line.sub = step.failed ? step.failed : undefined;
          line.state = "done";
          line.tone = step.failed ? "warn" : step.quotes ? undefined : "quiet";
          open.delete(line);
        } else out.push({ at: i, state: "done", text, tone: step.failed ? "warn" : undefined });
        reading.delete(step.sourceId);
        break;
      }
      case "grouping":
        closeAll();
        finish();
        out.push({ at: i, state: "now", text: `Sorting ${count(step.quotes, "quote")} into pieces of work` });
        break;
      case "node": {
        if (isWorkNode(step.node)) {
          finish();
          group = null;
          const n = step.evidenceIds.length;
          out.push({ at: i, state: "now", text: step.node.label, sub: `${n ? `${count(n, "quote")} behind it` : "Work"}${step.node.visible ? "" : ", hidden from matching"}`, tone: step.node.visible ? undefined : "quiet" });
        } else {
          const words = GROUP_LINE[step.node.type] ?? ["thing it shows", "things it shows"];
          if (!group || group.type !== step.node.type) {
            finish();
            group = { line: { at: i, state: "now", text: "" }, type: step.node.type, n: 0 };
            out.push(group.line);
          }
          group.n++;
          group.line.text = `Naming ${group.n === 1 ? `a ${words[0]}` : `${group.n} ${words[1]}`}`;
          group.line.sub = step.node.label;
        }
        break;
      }
      case "summary":
        finish();
        group = null;
        out.push({ at: i, state: "now", text: "Writing the summary at the top of the profile" });
        break;
      case "suggestion":
        finish();
        out.push({ at: i, state: "now", text: "Suggesting a change", sub: step.title });
        break;
      case "role":
        finish();
        out.push({ at: i, state: "now", text: `Reading the role's ${count(step.requirements.length, "requirement")}`, sub: `${step.requirements.filter((r) => r.kind === "must").length} must-haves` });
        break;
      case "filter": {
        finish();
        const left = step.left.reduce((n, l) => n + l.count, 0);
        const top = [...step.left].sort((a, b) => b.count - a.count).filter((l) => l.count > 0)[0];
        out.push({ at: i, state: "now", text: `${step.eligible} of ${count(rec.pool, "person", "people")} can be considered`, sub: left ? `${left} left out${top && top.count === left ? `. ${top.reason}` : " by the rules"}` : "Nobody left out by a rule" });
        break;
      }
      case "retrieval":
        finish();
        out.push({ at: i, state: "now", text: step.kept >= step.considered ? `Judging all ${step.considered}` : `Keeping the ${step.kept} closest to the role`, sub: step.kept < step.considered ? `out of ${step.considered}` : undefined });
        break;
      case "judging": {
        finish();
        const line: Line = { at: i, state: "now", text: `Judging ${name(step.alias)}` };
        judging.set(step.alias, line);
        out.push(line);
        break;
      }
      case "level": {
        const line = judging.get(step.alias);
        if (line) line.sub = `${LEVEL_WORDS[step.level]} on ${shortReq(rec, step.requirementId)}`;
        break;
      }
      case "judged": {
        const line = judging.get(step.alias);
        const text = step.clears === null ? `Judged ${name(step.alias)}` : step.clears ? `${name(step.alias)} clears the bar` : `${name(step.alias)} falls short`;
        const sub = step.clears === false && step.shortOn.length ? `Short on ${step.shortOn.map((r) => shortReq(rec, r)).join(" and ")}` : undefined;
        if (line) {
          line.text = text;
          line.sub = sub;
          line.state = "done";
          line.tone = step.clears === false ? "quiet" : undefined;
        } else out.push({ at: i, state: "done", text, sub });
        break;
      }
      case "second_look":
        finish();
        out.push({
          at: i,
          state: "now",
          text: `Taking a second look at ${name(step.alias)}`,
          sub: step.lifted.length ? `Found more on ${step.lifted.map((l) => shortReq(rec, l.requirementId)).join(" and ")}` : "Nothing more found",
          tone: step.lifted.length ? "good" : undefined,
        });
        break;
      case "explain":
        finish();
        out.push({ at: i, state: "now", text: `Writing why ${name(step.alias)} fits` });
        break;
      case "shortlist":
        finish();
        judging = new Map();
        out.push({ at: i, state: "now", text: step.aliases.length ? `Shortlisted ${step.aliases.length}` : "Nobody cleared the bar", sub: step.aliases.length ? andList(step.aliases.map(name)) : undefined, tone: step.aliases.length ? "good" : "quiet" });
        break;
      case "end":
        closeAll();
        finish();
        out.push({ at: i, state: "done", text: step.ok ? (rec.ms && rec.ms >= 3000 ? `Done in ${spokenDuration(rec.ms)}` : "Done") : "Stopped before it finished", sub: step.message ?? undefined, tone: step.ok ? "good" : "warn" });
        break;
      case "edge":
        break;
    }
  }
  return out;
}

/** A requirement in a few words: its first clause, for a line that has no room for the whole thing. */
export function shortReq(rec: Recording, requirementId: string): string {
  const role = rec.steps.find((s) => s.kind === "role");
  const r = role?.kind === "role" ? role.requirements.find((x) => x.id === requirementId) : undefined;
  if (!r) return "a requirement";
  const t = r.text.replace(/^(has|have|is|can|knows?|experience)\s+/i, "").replace(/[.,;:].*$/, "");
  const words = t.split(/\s+/);
  const short = words.length > 6 ? `${words.slice(0, 6).join(" ")}...` : t;
  return short.charAt(0).toLowerCase() + short.slice(1);
}

/** The few large words at the top: whose build, or which role. */
export function headline(rec: Recording, hideNames: boolean): { title: string; sub: string } {
  if (rec.kind === "search") return { title: rec.role?.title ?? "A search", sub: rec.startup ? `A search for ${startupName(rec.startup)}` : "A search" };
  const who = personName(rec.student, hideNames, true);
  return { title: who, sub: rec.kind === "recheck" ? "Checking for anything new" : "Building a profile" };
}
