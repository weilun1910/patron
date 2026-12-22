/**
 * The search behind the demo and the sample dashboards. It is the walkthrough's search (../home/walkthrough.ts) with
 * the things a visitor can now change: what the student shows, whether they are published, the kind of role they are
 * open to, the kind of role this is, the requirements, and the founder's one note.
 *
 * Candidate A is the only person here whose profile a visitor can change, and the only one who can get an intro.
 * That is Maya in the demo, and Maya's work stands in for Jane's in the sample. Omar has a profile in the demo and is
 * not in this search, so always pass Maya's switches, never the switches of whoever is on screen.
 *
 * No model runs and no free text is judged. Each level comes from a fixed reading of fixed evidence in
 * ../home/sample.ts, and Patron's own rules decide the rest: eligibility (src/match/eligibility.ts), the ceiling a
 * piece of evidence can reach (src/match/levels.ts), and the bar and the ranking (src/match/score.ts).
 *
 * It fails closed. A student who is unpublished, not open to this kind of role, or showing no work is not read at
 * all. Hidden work and switched-off sources take their quotes, their reasons and the levels they backed with them.
 * Nobody is added to fill a place.
 */
import type { Activity, FitLevel, Practice, Requirement, RequirementResult, RoleType, WorkStyle } from "@/core/types";
import { eligibility, type EligibilityStartup, type FilterReason } from "@/match/eligibility";
import { evidenceCeiling } from "@/match/levels";
import { mutualFit, scoreJudgement, rankAndSelect, shortfall as whyShort } from "@/match/score";
import { ARTIFACTS, CANDIDATES, EDGES, EVIDENCE, OTHERS, REQUIREMENTS, STARTUP, WORK_IDS, type SampleCandidate } from "../home/sample";
import { SHORTLIST_SIZE, type Edits } from "../home/walkthrough";
import { founderCard } from "./anonymous";
import { SAMPLE_STYLE } from "./fit";

export type MatchOptions = {
  requirements?: Requirement[];
  requiredIds?: string[];
  activities?: Activity[];
  roleActivities?: Activity[];
  dealbreakers?: Practice[];
  /** What the startup says working there is like. The sample startup's answers when it's left out. */
  workStyle?: WorkStyle;
  published: boolean;
  /** Source ids the student switched off ("s1" to "s4"). Ids this file doesn't know are ignored. */
  excludedSources: string[];
  /** Work ids the student hid ("w1" to "w3"). */
  excludedWork: string[];
  /** The preference as the dashboards store it: "Internship", "Full-time", "Full-time role" or "Either". */
  openTo: string;
  /** Whether the founder's note (NOTE below) is in use. */
  noteOn: boolean;
  roleType: "full_time" | "internship";
  /** Must have or nice to have, and the weight, by requirement id. Anything else in here is ignored. */
  edits: Edits;
};

export type MatchResult = {
  /** Aggregate only. No evidence from outside the shortlist goes to the founder. */
  read: number;
  /** Who goes to the founder, closest match first. Never more than three, and never padded. */
  shortlist: SampleCandidate[];
  /** The requirements the search judged, after the edits. */
  requirements: Requirement[];
  /** Why the list came out short, in words a founder can read. null when it is full. */
  shortfall: string | null;
};

/* ---------- the one person a visitor can change ---------- */

const A = CANDIDATES[0];

export const INTERACTIVE_ALIAS = A.alias;

/** True for the one card an intro can be requested from. */
export function isInteractive(candidate: Pick<SampleCandidate, "alias">): boolean {
  return candidate.alias === INTERACTIVE_ALIAS;
}

type Switches = Pick<MatchOptions, "excludedSources" | "excludedWork">;

const EVIDENCE_BY_ID = new Map(EVIDENCE.map((e) => [e.id, e]));
const SOURCE_OF = new Map(ARTIFACTS.map((a) => [a.id, a.sourceId]));

const strings = (value: unknown): Set<string> | null => (Array.isArray(value) ? new Set(value.filter((x): x is string => typeof x === "string")) : null);

interface Shown {
  /** Evidence under work the student left visible, from sources they still allow. */
  evidence: Set<string>;
  /** Work with at least one such piece of evidence. */
  work: Set<string>;
}

/** The same set the student's own graph shows as included. Switches that can't be read show nothing. */
function shownTo(switches: Switches): Shown {
  const shown: Shown = { evidence: new Set(), work: new Set() };
  const off = strings(switches.excludedSources);
  const hidden = strings(switches.excludedWork);
  if (!off || !hidden) return shown;
  for (const edge of EDGES) {
    if (hidden.has(edge.from)) continue;
    for (const id of edge.evidenceIds) {
      const source = SOURCE_OF.get(EVIDENCE_BY_ID.get(id)?.artifactId ?? "");
      if (source === undefined || off.has(source)) continue;
      shown.evidence.add(id);
      shown.work.add(edge.from);
    }
  }
  return shown;
}

/* ---------- is the student in the pool at all ---------- */

/**
 * The kinds of role a stored preference covers. The dashboards word it a little differently ("Full-time" and
 * "Full-time role"), so this reads the words. A value it can't read covers nothing, so the student isn't matched.
 */
export function openToTypes(openTo: string): RoleType[] {
  if (typeof openTo !== "string") return [];
  const words = openTo.trim().toLowerCase();
  const internship = /\bintern/.test(words);
  const fullTime = /\bfull/.test(words);
  if (/\b(either|both)\b/.test(words) || (internship && fullTime)) return ["internship", "full_time"];
  if (internship) return ["internship"];
  if (fullTime) return ["full_time"];
  return [];
}

/** A role type that fits a stored preference, for a dashboard's first state. Full-time is the role as posted. */
export function compatibleRoleType(openTo: string): RoleType {
  const types = openToTypes(openTo);
  return types.length && !types.includes("full_time") ? "internship" : "full_time";
}

const DEMO_STARTUP: EligibilityStartup = { id: "demo-startup", workStyle: SAMPLE_STYLE, name: STARTUP.name, domain: "patron.com", website: null, stage: "seed", industry: STARTUP.industry, oneLiner: STARTUP.oneLiner };

export type Availability = { ok: true } | { ok: false; reason: FilterReason };

function availabilityOf(options: MatchOptions, shown: Shown): Availability {
  if (options.published !== true) return { ok: false, reason: "not_published" };
  const openTo = openToTypes(options.openTo);
  // Patron's own rule reads an empty list as "any role", which would let an unreadable preference through.
  if (!openTo.length) return { ok: false, reason: "not_open_to_type" };
  return eligibility(
    { published: true, preferences: { openTo, dealbreakers: options.dealbreakers, roleKinds: [], stages: [], domains: [], blockedCompanies: [], note: "" }, activeIntros: 0, declinedStartupIds: [], founderPassedOnRole: false, introducedForRole: false, visibleEvidence: shown.evidence.size },
    { type: options.roleType },
    options.workStyle ? { ...DEMO_STARTUP, workStyle: options.workStyle } : DEMO_STARTUP,
  );
}

/**
 * Whether Candidate A is read for this role, by Patron's eligibility rules. The reason is for the student's own
 * screens. A founder is never told why someone isn't on their list.
 */
export function availability(options: MatchOptions): Availability {
  return availabilityOf(options, shownTo(options));
}

/* ---------- Candidate A's card, from what is visible now ---------- */

const NOT_SHOWN = "Nothing in the work Patron read.";

/** The highest level each piece of the sample's evidence can back, by the rules a real search applies. */
const CEILING = new Map(
  EVIDENCE.map((e) => [e.id, evidenceCeiling({ id: e.id, trust: e.trust, status: e.status ?? "unclear", actor: e.actor ?? "unclear", kind: e.kind, claim: e.claim, quote: e.quote ?? "", commitShare: null }).max]),
);

/** One way of reading a requirement: the evidence it leans on, the level that evidence shows, and the note for it. */
interface Reading {
  needs: string[];
  level: FitLevel;
  note: string;
}

/** The level and note the walkthrough gives, for when the evidence behind it is all visible. */
function asWritten(requirementId: string, needs: string[]): Reading[] {
  const written = A.levels.find((l) => l.requirementId === requirementId);
  return written && written.level > 0 ? [{ needs, level: written.level, note: written.note }] : [];
}

/**
 * Strongest reading first. The first one whose evidence is all visible is used, so switching off the repo doesn't
 * leave a level standing that only the repo backed. Everything here is the scheduling project's own evidence.
 */
const READINGS: Partial<Record<string, Reading[]>> = {
  r1: [
    ...asWritten("r1", ["e1"]),
    { needs: ["e4", "e9"], level: 2, note: "A post on the candidate's own site describes building the tool and volunteers using it at a front desk." },
    { needs: ["e10"], level: 1, note: "A resume line describes a scheduling tool in use. It is self-described, so it can show some sign at most." },
  ],
  r2: [
    ...asWritten("r2", ["e4"]),
    { needs: ["e2"], level: 1, note: "The repo shows a change made to stop double-booking. Nothing Patron read shows time spent watching people use it." },
  ],
  r3: [
    ...asWritten("r3", ["e2"]),
    { needs: ["e4"], level: 1, note: "A post describes where volunteers got stuck after launch. Nothing Patron read shows the fixes that followed." },
  ],
};

function readRequirement(requirementId: string, visible: Set<string>): SampleCandidate["levels"][number] {
  for (const reading of READINGS[requirementId] ?? []) {
    if (!reading.needs.every((id) => visible.has(id))) continue;
    const ceiling = Math.max(0, ...reading.needs.map((id) => CEILING.get(id) ?? 0));
    const level = Math.min(reading.level, ceiling) as FitLevel;
    if (level > 0) return { requirementId, level, note: reading.note };
  }
  return { requirementId, level: 0, note: NOT_SHOWN };
}

/** Each quote on the card is one piece of the profile's evidence. A quote with no match counts as hidden. */
const QUOTED = new Map(EVIDENCE.flatMap((e) => (e.quote ? [[e.quote, e.id] as const] : [])));

/** The headline, strongest first, with the evidence each one stands on. */
const HEADLINES: Array<{ needs: string[]; text: string }> = [
  { needs: ["e1", "e2"], text: A.headline },
  { needs: ["e4"], text: "Watched volunteers use a scheduling tool for six shifts and wrote down every place they got stuck." },
];

/** The line about the summer job only makes sense while that job is on the profile. */
const SUMMER_GAP = A.gaps.find((gap) => /endowment/i.test(gap));

function cardFor(shown: Shown): SampleCandidate {
  const why = A.why
    .map((line) => ({ ...line, evidence: line.evidence.filter((item) => item.quote !== null && shown.evidence.has(QUOTED.get(item.quote) ?? "")) }))
    .filter((line) => line.evidence.length > 0);
  const levels = REQUIREMENTS.map((r) => readRequirement(r.id, shown.evidence));
  // With nothing left to say, the headline is the plain count a real search falls back to.
  const headline = HEADLINES.find((h) => h.needs.every((id) => shown.evidence.has(id)))?.text ?? `Shows ${levels.filter((l) => l.level >= 2).length} of ${levels.length} requirements in work Patron read.`;
  const gaps = A.gaps.filter((gap) => gap !== SUMMER_GAP || shown.work.has(WORK_IDS.endowment));
  return { ...A, headline, why, levels, gaps };
}

/**
 * Candidate A's card as Patron can write it from the work that is visible now, whether or not it clears the bar.
 * It is for the student's own preview. It still carries the titles and quotes that open after a yes, so run it
 * through `anonymousCard` before a founder sees it. null when no work is visible.
 */
export function candidateCard(switches: Switches): SampleCandidate | null {
  const shown = shownTo(switches);
  return shown.evidence.size ? cardFor(shown) : null;
}

/**
 * The card with everything that opens after a yes taken out: titles, quotes, and every exact count or detail in its
 * lines, which are swapped for the versions written in ./anonymous.ts. The card it is given is left as it was.
 */
export function anonymousCard(card: SampleCandidate): SampleCandidate {
  return founderCard(card);
}

/* ---------- the founder's note ---------- */

/** The founder's one note, as both dashboards word it, and the requirement it sits under. */
export const NOTE = { text: "A shipped project has people using it outside a course.", requirementId: "r1" } as const;

/**
 * The person the note is about. They built a web app for a course and only classmates used it. With the note on,
 * shipping needs use outside a course, so the requirement stops at Some sign and the must have isn't met. The
 * walkthrough's own reading in ../home/sample.ts stays at Solid and isn't changed here. With the note off, use inside
 * a course counts, and the level is Strong. They are never sent while the note is on.
 */
const COURSE_ALIAS = "Candidate D";
const HELD: FitLevel = 1;
const COUNTED: FitLevel = 3;

const COURSE: Pick<SampleCandidate, "id" | "headline" | "why" | "gaps"> & { held: string; counted: string; notes: Partial<Record<string, string>> } = {
  id: "c4",
  headline: "Built a room-booking web app for a course and reworked it after watching classmates use it.",
  why: [
    {
      text: "Built a room-booking web app for a course, and classmates booked rooms on it through the whole term.",
      evidence: [{ trust: "verified", sourceType: "GitHub repo", description: "A TypeScript repo from a course project, with 100+ commits that are all the candidate's", title: "GitHub repo", quote: null }],
    },
    {
      text: "Watched classmates book rooms in two lab sessions and shortened the booking form where they stalled.",
      evidence: [{ trust: "document", sourceType: "Course report", description: "A project report with notes from both sessions and the form before and after", title: "Course report", quote: null }],
    },
  ],
  held: "A working web app built for a course. Only classmates used it, and your note doesn't count use inside a course.",
  counted: "A working web app that classmates used through a whole term. With your note off, use inside a course counts as people using it.",
  notes: {
    r2: "A report describes two sessions spent watching classmates use it, and the change that followed.",
    r3: "A few fixes went in during the term. Nothing Patron read shows it running after the course ended.",
  },
  gaps: ["Everyone who used it was in the same course. Ask whether anyone outside the course has used it.", "No sign yet of connecting a product to an EHR, a billing system or another outside system."],
};

/* ---------- everyone read closely ---------- */

type Level = { requirementId: string; level: FitLevel };

interface Read {
  alias: string;
  levels: Level[];
  /** What the founder would get. null when Patron has no card to send. */
  card: SampleCandidate | null;
}

function courseRead(written: Level[], noteOn: boolean): Read {
  const levels = written.map((l) => (l.requirementId === NOTE.requirementId ? { ...l, level: noteOn ? HELD : COUNTED } : l));
  const note = (l: Level) => (l.requirementId === NOTE.requirementId ? (noteOn ? COURSE.held : COURSE.counted) : l.level > 0 ? COURSE.notes[l.requirementId] ?? "" : NOT_SHOWN);
  return { alias: COURSE_ALIAS, levels, card: anonymousCard({ id: COURSE.id, alias: COURSE_ALIAS, headline: COURSE.headline, why: COURSE.why, levels: levels.map((l) => ({ ...l, note: note(l) })), gaps: COURSE.gaps }) };
}

/** Everyone but Candidate A, in the order Patron read them. None of them can say yes, so nothing of theirs opens. */
function everyoneElse(noteOn: boolean): Read[] {
  return [
    ...CANDIDATES.filter((c) => !isInteractive(c)).map((c) => ({ alias: c.alias, levels: c.levels, card: anonymousCard(c) })),
    ...OTHERS.map((o) => (o.alias === COURSE_ALIAS ? courseRead(o.levels, noteOn) : { alias: o.alias, levels: o.levels, card: null })),
  ];
}

/* ---------- the search ---------- */

/** The post with the edits a dashboard can make. A kind or a weight Patron doesn't offer leaves the post's own. */
function requirementsFor(edits: Edits): Requirement[] {
  const safe: Record<string, unknown> = edits && typeof edits === "object" ? edits : {};
  return REQUIREMENTS.map((r) => {
    const edit = (safe[r.id] && typeof safe[r.id] === "object" ? safe[r.id] : {}) as { kind?: unknown; weight?: unknown };
    const kind = edit.kind === "must" ? "must" : edit.kind === "nice" ? "nice" : r.kind;
    const weight = edit.weight === 1 ? 1 : edit.weight === 2 ? 2 : edit.weight === 3 ? 3 : r.weight;
    return { ...r, kind, weight };
  });
}

type Judged = { results: RequirementResult[]; qualified: boolean };

function shortfallLine(requirements: Requirement[], judged: Judged[], sent: number): string | null {
  const short = whyShort(requirements, judged, sent, SHORTLIST_SIZE);
  if (!short) return null;
  const { blocker, read } = short;
  const requirement = blocker ? requirements.find((r) => r.id === blocker.requirementId) : undefined;
  if (sent === 0) {
    const opening = "Nobody cleared the bar this time.";
    if (blocker && requirement) {
      const everyone = blocker.missed >= blocker.of;
      return `${opening} ${everyone ? `None of the ${blocker.of} people Patron read closely showed` : `${blocker.missed} of the ${blocker.of} people Patron read closely didn't show`} the must have "${requirement.text}" in work Patron could check.`;
    }
    const musts = requirements.some((r) => r.kind === "must");
    return musts ? `${opening} Everyone Patron read closely cleared your must haves. With these weights, though, nobody's levels came out nearly Solid on average.` : `${opening} With these weights, nobody's levels came out nearly Solid on average.`;
  }
  const opening = `Only ${sent} of the ${read} people Patron read closely cleared the bar, so this shortlist is shorter than three.`;
  if (blocker && requirement) return `${opening} Of those ${blocker.of}, ${blocker.missed} didn't show the must have "${requirement.text}" in work Patron could check.`;
  return `${opening} With these weights, nobody else's levels came out nearly Solid on average.`;
}

/**
 * Runs the search. Everyone on the list cleared the bar on the requirements as edited, and the order is the
 * scorer's. Candidate A's card keeps the titles and quotes of the work still visible, because they open after a
 * yes. Show a founder `anonymousCard(card)` until the intro for this role is approved. The other cards come back
 * with nothing to open.
 */
export function matchDemo(options: MatchOptions): MatchResult {
  const requirements = options.requirements ?? requirementsFor(options.edits);
  const shown = shownTo(options);
  const pool: Read[] = [];
  if (availabilityOf(options, shown).ok) {
    const card = cardFor(shown);
    pool.push({ alias: card.alias, levels: card.levels, card });
  }
  // A note that can't be read as off stays on, which is the stricter reading.
  pool.push(...everyoneElse(options.noteOn !== false));

  const judged = pool.map((person) => {
    const results: RequirementResult[] = person.levels.map((l) => ({ requirementId: l.requirementId, level: l.level, evidenceIds: [], note: "" }));
    // Only Candidate A states a preference. Overlap can reorder qualified people, never qualify someone.
    const mutual = person.alias === INTERACTIVE_ALIAS
      ? mutualFit({ prefs: { activities: options.activities, roleKinds: [], note: "" }, roleTitle: "", roleActivities: options.roleActivities, kindSimilarity: null, noteSimilarity: null })
      : null;
    const q = scoreJudgement(results, requirements, mutual, options.requiredIds);
    // As in a real search, someone Patron can't write a grounded reason for is not sent.
    const qualified = q.qualified && person.card !== null && person.card.why.length > 0;
    return { key: person.alias, workFit: q.workFit, mutualFit: mutual, score: q.score, qualified, strong: q.strong, results, card: person.card };
  });
  const shortlist = rankAndSelect(judged, SHORTLIST_SIZE).flatMap((r) => (r.verdict === "shortlisted" && r.card ? [r.card] : []));
  return { read: judged.length, shortlist, requirements, shortfall: shortfallLine(requirements, judged, shortlist.length) };
}

/**
 * What the note is doing to this search, for the "What Patron learned" tab. It runs the search both ways and says
 * what differs, so the sentence can't drift from the shortlist. It names a kind of work and, at most, an alias
 * that is already on the founder's list.
 */
export function noteEffect(options: MatchOptions): string {
  const listed = (noteOn: boolean) => matchDemo({ ...options, noteOn }).shortlist.map((c) => c.alias);
  const on = listed(true);
  const off = listed(false);
  const joins = off.filter((alias) => !on.includes(alias));
  const leaves = on.filter((alias) => !off.includes(alias));
  const noteOn = options.noteOn !== false;
  const reading = noteOn ? "With this note on, Patron doesn't count a project as shipped when only people inside a course used it." : "With this note off, Patron counts people inside a course as people using a project.";
  if (!joins.length) return `${reading} For this role as it's set now, your shortlist is the same with the note on or off.`;
  if (noteOn) return `${reading} One person Patron read closely stays off your shortlist because of it.`;
  const joined = `${reading} ${joins[0]} now clears the bar and joins your shortlist.`;
  return leaves.length ? `${joined} Patron sends three people at most, so ${leaves[0]} comes off it.` : joined;
}
