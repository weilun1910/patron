/**
 * The fictional /sample dashboards that open from the three sample emails. This file holds who each email is and
 * what the sample remembers, as plain data. It reads nothing from the database and imports nothing from the UI, so
 * the sign-in code can use `sampleRole` without pulling in the sample itself.
 *
 * The rules the saved copy keeps:
 * - An intro starts idle. Nothing is requested until the startup asks.
 * - A request belongs to the role it was sent from, and a draft has none until it has been searched.
 * - A decision belongs to one candidate and role. A proposed time needs a separate student acceptance.
 * - Older copies keep explicit replies, role edits and feedback. A prefilled request isn't a founder decision.
 *
 * This state is separate from the /demo pages and from anything signed in.
 */
import type { InterviewProposal } from "@/components/scheduling/proposal";
import type { PilotRole } from "./pilot-auth";

export const SAMPLE_EMAILS: Record<PilotRole, string> = {
  students: "jane.doe@yale.edu",
  startups: "john.doe@patron.com",
  ocs: "jack.doe@yale.edu",
};

export function sampleRole(value: unknown): PilotRole | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return (Object.keys(SAMPLE_EMAILS) as PilotRole[]).find((role) => SAMPLE_EMAILS[role] === email) ?? null;
}

/** Accept the displayed sample username on the login form. Authentication policy still uses sampleRole. */
export function sampleLoginRole(value: unknown): PilotRole | null {
  if (typeof value !== "string") return null;
  const input = value.trim().toLowerCase();
  const full = sampleRole(input);
  if (full) return full;
  if (input.includes("@")) return null;
  return (Object.keys(SAMPLE_EMAILS) as PilotRole[]).find((role) => SAMPLE_EMAILS[role].split("@")[0] === input) ?? null;
}

export const SAMPLE_TABS: Record<PilotRole, readonly string[]> = {
  students: ["work", "preview", "intros", "preferences"],
  startups: ["roles", "intros", "learned"],
  ocs: ["overview", "activity"],
};

/* ---------- the shape ---------- */

export const SAMPLE_VERSION = 4;
export const SAMPLE_CANDIDATES = ["c1", "c2", "c3", "c4"] as const;
export type SampleCandidateId = (typeof SAMPLE_CANDIDATES)[number];
export type SamplePriority = "not_required" | "nice" | "required" | "must";
export type SampleQuality = { id: string; text: string; priority: SamplePriority; weight: number };
export type SampleDecision = { verdict?: "interview" | "pass"; schedule?: InterviewProposal };

/** Candidate A keeps the original keys so version 3 saves and links still work. */
export function decisionKey(roleId: string, candidateId = "c1"): string {
  return candidateId === "c1" ? roleId : `${roleId}/${candidateId}`;
}

export type SampleIntroStatus = "idle" | "requested" | "approved" | "declined";
/** A status an intro can move to. Idle is where it starts and is never stored. */
export type SampleIntroMove = Exclude<SampleIntroStatus, "idle">;
export type SampleRoleType = "full_time" | "internship";
export const SAMPLE_OPEN_TO = ["Internship", "Full-time", "Either"] as const;
export type SampleOpenTo = (typeof SAMPLE_OPEN_TO)[number];
export type SampleEdits = Record<string, { kind?: "must" | "nice"; weight?: 1 | 2 | 3 }>;

/**
 * The sample role's requirements as the post sets them, by id. The same four as the walkthrough's
 * (src/components/home/sample.ts), and a test keeps the two in step.
 */
export const SAMPLE_REQUIREMENT_DEFAULTS: Record<string, { kind: "must" | "nice"; weight: 1 | 2 | 3 }> = {
  r1: { kind: "must", weight: 3 },
  r2: { kind: "must", weight: 2 },
  r3: { kind: "nice", weight: 2 },
  r4: { kind: "nice", weight: 1 },
};

export const SAMPLE_ROLE_ID = "sample-role";
export const SAMPLE_ROLE_TITLE = "Product Engineer";
export const SAMPLE_MAX_DRAFTS = 5;
export const SAMPLE_TITLE_MAX = 100;
export const SAMPLE_TEXT_MAX = 4000;
const EVENTS_MAX = 40;

export interface SampleRoleState {
  id: string;
  title: string;
  /** Original draft post, kept for comparison with the editable sample description. */
  text: string;
  roleType: SampleRoleType;
  /** Explicit edits to the description and priorities supersede the original four controls. */
  description?: string;
  qualities?: SampleQuality[];
  /** Changes from the original four controls, by requirement id. */
  edits: SampleEdits;
  /** The founder said they checked the requirements. A draft can't be searched before this. */
  reviewed: boolean;
  searched: boolean;
}

export interface SampleState {
  version: typeof SAMPLE_VERSION;
  published: boolean;
  openTo: SampleOpenTo;
  noteOn: boolean;
  /**
   * Source names in id order, s1 to s4. Older copies could add typed names after these. They are kept so a saved
   * copy reads back the same. They have no evidence attached.
   */
  sources: string[];
  /** Sources Jane switched off. */
  excludedSources: string[];
  /** Work Jane left out of matching. */
  excludedWork: string[];
  /** Whether Jane has added the prepared resume. Older copies always had it. */
  resumeAdded: boolean;
  /** The sample role first, then drafts in the order they were saved. */
  roles: SampleRoleState[];
  /** Founder feedback and proposals are separate from the student's answer. */
  decisions: Record<string, SampleDecision>;
  /** At most one request per role and candidate. A missing entry is idle. */
  intros: Record<string, SampleIntroMove>;
  /** What happened to intros, oldest first. */
  events: Array<{ roleId: string; candidateId: string; status: SampleIntroMove }>;
  /** How many drafts have been saved, so a new draft never reuses an id. */
  drafts: number;
}

/** True when a preference covers a kind of role. A preference that can't be read covers nothing. */
export function openToCovers(openTo: string, roleType: SampleRoleType): boolean {
  if (openTo === "Either") return true;
  if (openTo === "Internship") return roleType === "internship";
  if (openTo === "Full-time") return roleType === "full_time";
  return false;
}

/** The kind of role that fits a preference, for the sample role when a copy starts. */
export function roleTypeFor(openTo: SampleOpenTo): SampleRoleType {
  return openTo === "Internship" ? "internship" : "full_time";
}

const sampleRoleState = (roleType: SampleRoleType, title = SAMPLE_ROLE_TITLE, edits: SampleEdits = {}): SampleRoleState => ({
  id: SAMPLE_ROLE_ID, title, text: "", roleType, edits, reviewed: true, searched: true,
});

export const INITIAL_SAMPLE: SampleState = {
  version: SAMPLE_VERSION,
  published: true,
  openTo: "Internship",
  noteOn: true,
  sources: ["clinic-scheduler (GitHub repo)", "Personal site", "Resume.pdf", "Note on a summer job"],
  excludedSources: [],
  excludedWork: [],
  resumeAdded: false,
  // Jane is open to internships, so the sample role starts as one and she can be read for it.
  roles: [sampleRoleState(roleTypeFor("Internship"))],
  intros: {},
  decisions: {},
  events: [],
  drafts: 0,
};

/* ---------- requirement edits ---------- */

/** The requirements' kinds after a role's edits. */
function kindsAfter(edits: SampleEdits): Array<"must" | "nice"> {
  return Object.entries(SAMPLE_REQUIREMENT_DEFAULTS).map(([id, r]) => edits[id]?.kind ?? r.kind);
}

export const hasMust = (edits: SampleEdits) => kindsAfter(edits).includes("must");

/** Keeps changes to known requirements, to values the controls offer, and drops a change that changes nothing. */
export function tidyEdits(value: unknown): SampleEdits {
  if (!isRecord(value)) return {};
  const out: SampleEdits = {};
  for (const [id, r] of Object.entries(SAMPLE_REQUIREMENT_DEFAULTS)) {
    const patch = value[id];
    if (!isRecord(patch)) continue;
    const kind = patch.kind === "must" || patch.kind === "nice" ? patch.kind : null;
    const weight = patch.weight === 1 || patch.weight === 2 || patch.weight === 3 ? patch.weight : null;
    const next: SampleEdits[string] = {};
    if (kind && kind !== r.kind) next.kind = kind;
    if (weight && weight !== r.weight) next.weight = weight;
    if (next.kind || next.weight) out[id] = next;
  }
  return out;
}

/* ---------- reading a saved copy ---------- */

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isMove = (value: unknown): value is SampleIntroMove => value === "requested" || value === "approved" || value === "declined";
const roleTypeOf = (value: unknown): SampleRoleType => (value === "internship" ? "internship" : "full_time");
const strings = (value: unknown): string[] => (Array.isArray(value) ? [...new Set(value.filter((x): x is string => typeof x === "string" && x.length <= 120))].slice(0, 100) : []);

/** The old sample wrote "Full-time role". */
function openToOf(value: unknown): SampleOpenTo {
  if (value === "Full-time role") return "Full-time";
  return SAMPLE_OPEN_TO.find((option) => option === value) ?? INITIAL_SAMPLE.openTo;
}

function title(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, SAMPLE_TITLE_MAX) : "";
}

function readRoleEdits(value: Record<string, unknown>): Pick<SampleRoleState, "description" | "qualities"> {
  const description = typeof value.description === "string" ? value.description.trim().slice(0, SAMPLE_TEXT_MAX) : "";
  if (!description || !Array.isArray(value.qualities)) return {};
  const qualities: SampleQuality[] = [];
  for (const q of value.qualities.slice(0, 8)) {
    if (!isRecord(q) || typeof q.id !== "string" || !/^(r[1-4]|custom-[a-z0-9-]{1,60}|legacy-r1)$/.test(q.id)) continue;
    if (typeof q.text !== "string" || !q.text.trim() || qualities.some((item) => item.id === q.id)) continue;
    if (q.priority !== "must" && q.priority !== "nice" && q.priority !== "required" && q.priority !== "not_required") continue;
    if (q.weight !== 1 && q.weight !== 2 && q.weight !== 3) continue;
    qualities.push({ id: q.id, text: q.text.slice(0, SAMPLE_TEXT_MAX), priority: q.priority, weight: q.weight });
  }
  return { description, qualities };
}

/** A bad date or time zone must never break either dashboard when the browser reloads. */
export function readSchedule(value: unknown): InterviewProposal | undefined {
  if (!isRecord(value) || typeof value.startsAt !== "string" || typeof value.timeZone !== "string") return;
  if (value.status !== "proposed" && value.status !== "accepted") return;
  try {
    const startsAt = new Date(value.startsAt).toISOString();
    new Intl.DateTimeFormat("en-US", { timeZone: value.timeZone });
    return { startsAt, timeZone: value.timeZone, status: value.status };
  } catch {
    return;
  }
}

function readDecision(value: unknown, intro?: SampleIntroMove): SampleDecision | undefined {
  if (!isRecord(value)) return;
  const decision: SampleDecision = {};
  if (value.verdict === "interview" || value.verdict === "pass") decision.verdict = value.verdict;
  const schedule = intro === "approved" ? readSchedule(value.schedule) : undefined;
  if (schedule) decision.schedule = schedule;
  return decision.verdict || schedule ? decision : undefined;
}

function readRole(value: unknown): SampleRoleState | null {
  if (!isRecord(value) || typeof value.id !== "string" || !/^draft-\d{1,6}$/.test(value.id)) return null;
  const name = title(value.title);
  const text = typeof value.text === "string" ? value.text.trim().slice(0, SAMPLE_TEXT_MAX) : "";
  if (!name || !text) return null;
  const edits = tidyEdits(value.edits);
  const reviewed = value.reviewed === true;
  return { ...readRoleEdits(value), id: value.id, title: name, text, roleType: roleTypeOf(value.roleType), edits: hasMust(edits) ? edits : {}, reviewed, searched: reviewed && value.searched === true };
}

/** Source names and switches. Sources an older copy removed come back switched off, keeping their ids. */
function readSources(saved: Record<string, unknown>): Pick<SampleState, "sources" | "excludedSources"> {
  const defaults = INITIAL_SAMPLE.sources;
  if (!Array.isArray(saved.excludedSources) && Array.isArray(saved.sources)) {
    const kept = strings(saved.sources);
    return {
      sources: [...defaults, ...kept.filter((source) => !defaults.includes(source))],
      excludedSources: defaults.flatMap((source, index) => (kept.includes(source) ? [] : [`s${index + 1}`])),
    };
  }
  const extras = strings(saved.sources).filter((source) => !defaults.includes(source));
  return { sources: [...defaults, ...extras], excludedSources: strings(saved.excludedSources) };
}

/**
 * The copy the old sample saved, before roles and intros had their own records. It opened with an intro already
 * requested, which nobody had asked for, so that one becomes idle. A yes or a no was Jane's own answer and stays,
 * on the sample role. The free text requirement was never read, so it goes.
 */
function readLegacy(saved: Record<string, unknown>): SampleState {
  const openTo = openToOf(saved.openTo);
  const startup = isRecord(saved.startupEdits) ? saved.startupEdits : {};
  const role = { ...sampleRoleState(roleTypeFor(openTo), title(saved.roleTitle) || SAMPLE_ROLE_TITLE), ...readRoleEdits(startup) };
  const decisions: SampleState["decisions"] = {};
  const intros: SampleState["intros"] = {};
  const events: SampleState["events"] = [];
  const previous = isRecord(startup.decisions) ? startup.decisions : {};
  for (const candidateId of SAMPLE_CANDIDATES) {
    const key = decisionKey(role.id, candidateId);
    const decision = previous[candidateId];
    const status = candidateId === "c1" ? saved.intro : isRecord(decision) ? decision.intro : undefined;
    // The old sample always prefilled Candidate A. Other candidates only had requests after a click.
    if (isMove(status) && (candidateId !== "c1" || status !== "requested")) {
      intros[key] = status;
      events.push({ roleId: role.id, candidateId, status: "requested" });
      if (status !== "requested") events.push({ roleId: role.id, candidateId, status });
    }
    const kept = readDecision(decision, intros[key]);
    if (kept) decisions[key] = kept;
  }
  return {
    ...INITIAL_SAMPLE,
    ...readSources(saved),
    published: saved.published !== false,
    openTo,
    noteOn: saved.noteOn !== false,
    excludedWork: strings(saved.excludedWork),
    resumeAdded: true,
    roles: [role],
    intros, decisions, events,
  };
}

/**
 * Turns what the browser kept into a state the screens can trust. Anything missing or misshapen falls back to the
 * start, and a request for a role that is gone or was never searched is dropped.
 */
export function parseSampleState(value: string | null | undefined): SampleState {
  let saved: unknown = null;
  try {
    saved = value ? JSON.parse(value) : null;
  } catch {
    return INITIAL_SAMPLE;
  }
  if (!isRecord(saved)) return INITIAL_SAMPLE;
  if (saved.version !== 3 && saved.version !== SAMPLE_VERSION) return readLegacy(saved);

  const openTo = openToOf(saved.openTo);
  const savedRoles: unknown[] = Array.isArray(saved.roles) ? saved.roles : [];
  const savedSample = savedRoles.find((r) => isRecord(r) && r.id === SAMPLE_ROLE_ID);
  const sampleEdits = isRecord(savedSample) ? tidyEdits(savedSample.edits) : {};
  const first = isRecord(savedSample)
    ? { ...sampleRoleState(roleTypeOf(savedSample.roleType), title(savedSample.title) || SAMPLE_ROLE_TITLE, hasMust(sampleEdits) ? sampleEdits : {}), ...readRoleEdits(savedSample) }
    : sampleRoleState(roleTypeFor(openTo));
  const drafts: SampleRoleState[] = [];
  for (const item of savedRoles) {
    const role = readRole(item);
    if (role && drafts.length < SAMPLE_MAX_DRAFTS && !drafts.some((d) => d.id === role.id)) drafts.push(role);
  }
  const roles = [first, ...drafts];
  const open = new Set(roles.filter((r) => r.searched).map((r) => r.id));

  const intros: Record<string, SampleIntroMove> = {};
  const savedIntros = isRecord(saved.intros) ? saved.intros : {};
  const decisions: SampleState["decisions"] = {};
  const savedDecisions = isRecord(saved.decisions) ? saved.decisions : {};
  for (const roleId of open) {
    for (const candidateId of SAMPLE_CANDIDATES) {
      const key = decisionKey(roleId, candidateId);
      const status = savedIntros[key];
      if (isMove(status)) intros[key] = status;
      const decision = readDecision(savedDecisions[key], intros[key]);
      if (decision) decisions[key] = decision;
    }
  }
  const savedEvents: unknown[] = Array.isArray(saved.events) ? saved.events : [];
  const events = savedEvents.flatMap((event) => {
    if (!isRecord(event) || typeof event.roleId !== "string" || !open.has(event.roleId) || !isMove(event.status)) return [];
    const candidateId = saved.version === 3 ? "c1" : SAMPLE_CANDIDATES.find((id) => id === event.candidateId);
    if (!candidateId || !Object.hasOwn(intros, decisionKey(event.roleId, candidateId))) return [];
    return [{ roleId: event.roleId, candidateId, status: event.status }];
  }).slice(-EVENTS_MAX);
  const highest = Math.max(0, ...drafts.map((d) => Number(d.id.slice("draft-".length))));
  const counted = typeof saved.drafts === "number" && Number.isInteger(saved.drafts) && saved.drafts >= 0 && saved.drafts < 1_000_000 ? saved.drafts : 0;

  return {
    version: SAMPLE_VERSION,
    ...readSources(saved),
    published: saved.published !== false,
    openTo,
    noteOn: saved.noteOn !== false,
    excludedWork: strings(saved.excludedWork),
    resumeAdded: saved.resumeAdded === true,
    roles,
    decisions,
    intros,
    events,
    drafts: Math.max(counted, highest),
  };
}

export const SAMPLE_EVENTS_MAX = EVENTS_MAX;
