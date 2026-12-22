/**
 * Everything the public demo remembers, as plain data and pure functions. The screens under /demo read and change
 * it through these, so the rules sit in one place and can be tested without a browser.
 *
 * The rules that matter:
 * - An intro starts with a founder asking. Nothing is requested when the demo opens.
 * - A request belongs to the role it was sent from. Two roles never share one, and a draft has none until it has
 *   been searched.
 * - Only Maya can be asked, because hers is the one student side a visitor can open. Omar's switches and
 *   preferences are his own and never reach a search.
 * - A founder gets Maya's name only while the intro is approved and her profile is published. A decline stays
 *   anonymous.
 * - A draft's requirements are the sample role's, set by hand. The text a visitor types is kept as context and is
 *   never read, so a draft can't be searched until the founder says they checked the requirements.
 *
 * Nothing here touches the signed-in pilot, the /sample pages or a server.
 */
import type { Activity, Requirement } from "@/core/types";
import { CANDIDATES, REQUIREMENTS, ROLE } from "../home/sample";
import type { Edits } from "../home/walkthrough";
import type { DemoPerson } from "./graph";
import type { InterviewProposal } from "../scheduling/proposal";
import { readInterview, type DemoInterview, type Side } from "./interviews";
import { isInteractive, matchDemo, type MatchOptions } from "./matching";
import { reasonsFor } from "@/learning/reasons";
import { cleanActivities } from "@/core/activities";
import { INITIAL_FIT, SAMPLE_WORK, readFit, type DemoFit } from "./fit";
import { SAMPLE_COMPANY, readCompany, type DemoCompany } from "./company";

export type IntroStatus = "idle" | "requested" | "approved" | "declined";
/** A status an intro can be moved to. Idle is where it starts and is never recorded. */
export type IntroMove = Exclude<IntroStatus, "idle">;
export type DemoRoleType = "full_time" | "internship";

export const OPEN_TO = ["Internship", "Full-time", "Either"] as const;
export type OpenTo = (typeof OPEN_TO)[number];

export const SAMPLE_ROLE_ID = "demo-role";
export const MAX_DRAFTS = 5;
export const TITLE_MAX = 100;
export const TEXT_MAX = 4000;
const EVENTS_MAX = 40;

/** A role at the demo startup: the sample role, or a draft a visitor saved. */
export interface PostedRole {
  id: string;
  title: string;
  /** The post as typed. Shown back as context and never turned into requirements. */
  text: string;
  roleType: DemoRoleType;
  activities: Activity[];
  firstAsked: Activity[];
  /** Changes to the sample requirements, by requirement id. */
  edits: Edits;
  /** The founder said they checked the requirements. A draft can't be searched before this. */
  reviewed: boolean;
  searched: boolean;
}

export interface DemoState {
  /** The startup, as the visitor set it up. */
  company: DemoCompany;
  /** Maya alone can receive an intro in this demo. */
  fit: DemoFit;
  /** Sources each student switched off. */
  off: Record<DemoPerson, string[]>;
  /** Work each student left out of matching. */
  excluded: Record<DemoPerson, string[]>;
  published: Record<DemoPerson, boolean>;
  openTo: Record<DemoPerson, OpenTo>;
  noteOn: boolean;
  /** The sample role first, then drafts in the order they were saved. */
  roles: PostedRole[];
  /** At most one request per role, by role id. A role with no entry is idle. */
  intros: Record<string, IntroMove>;
  interviews: Record<string, DemoInterview>;
  feedback: Record<string, Record<string, string>>;
  /** What happened to intros, oldest first. */
  events: Array<{ roleId: string; status: IntroMove }>;
  /** How many drafts have been saved, so a new draft never reuses an id. */
  drafts: number;
}

const sampleRole = (): PostedRole => ({ id: SAMPLE_ROLE_ID, title: ROLE.title, text: ROLE.summary, roleType: "full_time", activities: SAMPLE_WORK, firstAsked: SAMPLE_WORK, edits: {}, reviewed: true, searched: true });

export const INITIAL_DEMO: DemoState = {
  company: SAMPLE_COMPANY,
  fit: INITIAL_FIT,
  off: { omar: [], maya: [] },
  excluded: { omar: [], maya: [] },
  published: { omar: true, maya: true },
  openTo: { omar: "Either", maya: "Either" },
  noteOn: true,
  roles: [sampleRole()],
  intros: {},
  interviews: {},
  feedback: {},
  events: [],
  drafts: 0,
};

/* ---------- reading a saved copy ---------- */

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const strings = (value: unknown): string[] => (Array.isArray(value) ? [...new Set(value.filter((x): x is string => typeof x === "string" && x.length <= 120))].slice(0, 100) : []);
const knownReason = (value: unknown): value is string =>
  typeof value === "string" && (reasonsFor("yes").includes(value) || reasonsFor("pass").includes(value));
const isMove = (value: unknown): value is IntroMove => value === "requested" || value === "approved" || value === "declined";
const isOpenTo = (value: unknown): value is OpenTo => OPEN_TO.some((option) => option === value);
const roleTypeOf = (value: unknown): DemoRoleType => (value === "internship" ? "internship" : "full_time");

/** The sample requirements with a role's changes applied. */
export function requirementsFor(edits: Edits): Requirement[] {
  return REQUIREMENTS.map((r) => ({ ...r, ...edits[r.id] }));
}

/** Keeps only changes to requirements that exist, to values the controls offer, and drops a change that changes nothing. */
function tidyEdits(value: unknown): Edits {
  if (!isRecord(value)) return {};
  const out: Edits = {};
  for (const r of REQUIREMENTS) {
    const patch = value[r.id];
    if (!isRecord(patch)) continue;
    const kind: Requirement["kind"] | null = patch.kind === "must" ? "must" : patch.kind === "nice" ? "nice" : null;
    const weight = patch.weight === 1 ? 1 : patch.weight === 2 ? 2 : patch.weight === 3 ? 3 : null;
    const next: Edits[string] = {};
    if (kind && kind !== r.kind) next.kind = kind;
    if (weight && weight !== r.weight) next.weight = weight;
    if (next.kind || next.weight) out[r.id] = next;
  }
  return out;
}

const hasMust = (edits: Edits) => requirementsFor(edits).some((r) => r.kind === "must");

function readRole(value: unknown, sample: boolean): PostedRole | null {
  if (!isRecord(value)) return null;
  const edits = tidyEdits(value.edits);
  // A role with no must have can't be searched, so a saved copy without one goes back to the post as written.
  const kept = hasMust(edits) ? edits : {};
  const activities = Array.isArray(value.activities) ? cleanActivities(value.activities) : SAMPLE_WORK;
  const firstAsked = sample ? SAMPLE_WORK : cleanActivities(Array.isArray(value.firstAsked) ? value.firstAsked : []);
  if (sample) return { ...sampleRole(), activities, firstAsked, roleType: roleTypeOf(value.roleType), edits: kept };
  const { id, title: savedTitle, text: savedText } = value;
  if (typeof id !== "string" || !/^draft-\d{1,6}$/.test(id)) return null;
  const title = typeof savedTitle === "string" ? savedTitle.trim().slice(0, TITLE_MAX) : "";
  const text = typeof savedText === "string" ? savedText.trim().slice(0, TEXT_MAX) : "";
  if (!title || !text) return null;
  const reviewed = value.reviewed === true;
  return { id, title, text, activities, firstAsked, roleType: roleTypeOf(value.roleType), edits: kept, reviewed, searched: reviewed && value.searched === true };
}

/**
 * Turns what the browser kept into a state the screens can trust. Anything missing, misshapen or left over from a
 * role that is gone is dropped, so a stale copy can never show a request nobody made.
 */
export function parseDemoState(raw: string | null | undefined): DemoState {
  let saved: unknown = null;
  try {
    saved = raw ? JSON.parse(raw) : null;
  } catch {
    return INITIAL_DEMO;
  }
  if (!isRecord(saved)) return INITIAL_DEMO;

  const perPerson = <T,>(value: unknown, read: (item: unknown) => T): Record<DemoPerson, T> => {
    const from = isRecord(value) ? value : {};
    return { omar: read(from.omar), maya: read(from.maya) };
  };

  const savedRoles: unknown[] = Array.isArray(saved.roles) ? saved.roles : [];
  const first = readRole(savedRoles.find((r) => isRecord(r) && r.id === SAMPLE_ROLE_ID), true) ?? sampleRole();
  const drafts: PostedRole[] = [];
  for (const item of savedRoles) {
    const role = readRole(item, false);
    if (role && drafts.length < MAX_DRAFTS && !drafts.some((d) => d.id === role.id)) drafts.push(role);
  }
  const roles = [first, ...drafts];
  const open = new Set(roles.filter((r) => r.searched).map((r) => r.id));

  const intros: Record<string, IntroMove> = {};
  const savedIntros = isRecord(saved.intros) ? saved.intros : {};
  for (const id of open) {
    const status = Object.hasOwn(savedIntros, id) ? savedIntros[id] : null;
    if (isMove(status)) intros[id] = status;
  }
  const interviews: Record<string, DemoInterview> = {};
  if (isRecord(saved.interviews)) {
    for (const [id, status] of Object.entries(intros)) {
      if (status !== "approved") continue;
      const interview = readInterview(saved.interviews[id]);
      if (interview) interviews[id] = interview;
    }
  }
  const feedback: DemoState["feedback"] = {};
  if (isRecord(saved.feedback)) {
    for (const id of open) {
      const answers = saved.feedback[id];
      if (!isRecord(answers)) continue;
      for (const [candidate, reason] of Object.entries(answers)) {
        if (/^c[1-4]$/.test(candidate) && knownReason(reason)) (feedback[id] ??= {})[candidate] = reason;
      }
    }
  }
  const savedEvents: unknown[] = Array.isArray(saved.events) ? saved.events : [];
  const events = savedEvents
    .flatMap((e) => {
      if (!isRecord(e)) return [];
      const { roleId, status } = e;
      return typeof roleId === "string" && Object.hasOwn(intros, roleId) && isMove(status) ? [{ roleId, status }] : [];
    })
    .slice(-EVENTS_MAX);

  const highest = Math.max(0, ...drafts.map((d) => Number(d.id.slice("draft-".length))));
  const savedCount = saved.drafts;
  const counted = typeof savedCount === "number" && Number.isInteger(savedCount) && savedCount >= 0 && savedCount < 1_000_000 ? savedCount : 0;

  return {
    company: readCompany(saved.company),
    fit: isRecord(saved.fit) ? readFit(saved.fit) : INITIAL_FIT,
    off: perPerson<string[]>(saved.off, strings),
    excluded: perPerson<string[]>(saved.excluded, strings),
    published: perPerson<boolean>(saved.published, (value) => value !== false),
    openTo: perPerson<OpenTo>(saved.openTo, (value) => (isOpenTo(value) ? value : "Either")),
    noteOn: saved.noteOn !== false,
    roles,
    intros,
    interviews,
    feedback,
    events,
    drafts: Math.max(counted, highest),
  };
}

/* ---------- a student's own controls ---------- */

const without = (list: string[], id: string) => list.filter((x) => x !== id);
const withId = (list: string[], id: string) => (list.includes(id) ? list : [...list, id]);

/** `allowed` is whether Patron may read the source. Only that student's list changes. */
export function toggleSource(state: DemoState, person: DemoPerson, id: string, allowed: boolean): DemoState {
  return { ...state, off: { ...state.off, [person]: allowed ? without(state.off[person], id) : withId(state.off[person], id) } };
}

/** `visible` is whether the work counts in matching. Only that student's list changes. */
export function toggleWork(state: DemoState, person: DemoPerson, id: string, visible: boolean): DemoState {
  return { ...state, excluded: { ...state.excluded, [person]: visible ? without(state.excluded[person], id) : withId(state.excluded[person], id) } };
}

export function setPublished(state: DemoState, person: DemoPerson, on: boolean): DemoState {
  return { ...state, published: { ...state.published, [person]: on } };
}

export function setOpenTo(state: DemoState, person: DemoPerson, value: OpenTo): DemoState {
  return isOpenTo(value) ? { ...state, openTo: { ...state.openTo, [person]: value } } : state;
}

export function updateFit(state: DemoState, patch: Partial<DemoFit>): DemoState {
  return { ...state, fit: readFit({ ...state.fit, ...patch }) };
}

/** The founder can only record a ready answer on a card that is still on the shortlist. */
export function setReason(state: DemoState, id: string, candidate: string, reason: string): DemoState {
  const role = roleOf(state, id);
  if (!role?.searched || (reason && !knownReason(reason))) return state;
  if (!matchDemo(demoOptions(state, role)).shortlist.some((c) => c.id === candidate)) return state;
  const feedback = { ...state.feedback };
  const answers = { ...feedback[id] };
  if (reason) answers[candidate] = reason;
  else delete answers[candidate];
  if (Object.keys(answers).length) feedback[id] = answers;
  else delete feedback[id];
  return { ...state, feedback };
}

export function setNote(state: DemoState, on: boolean): DemoState {
  return { ...state, noteOn: on };
}

/* ---------- the startup ---------- */

/**
 * Saves what the startup says about itself. The same rules that read a saved copy decide what is kept. Maya said yes to
 * the startup that asked her, so under another name the intros and everything after them start over.
 */
export function setCompany(state: DemoState, patch: Partial<DemoCompany>): DemoState {
  const company = readCompany({ ...state.company, ...patch });
  if (JSON.stringify(company) === JSON.stringify(state.company)) return state;
  if (company.name === state.company.name) return { ...state, company };
  return { ...state, company, intros: {}, interviews: {}, feedback: {}, events: [] };
}

/* ---------- roles ---------- */

export function roleOf(state: DemoState, id: string | null | undefined): PostedRole | undefined {
  return id ? state.roles.find((r) => r.id === id) : undefined;
}

export const isSampleRole = (role: PostedRole) => role.id === SAMPLE_ROLE_ID;
export const draftCount = (state: DemoState) => state.roles.filter((r) => !isSampleRole(r)).length;
export const isEditedRole = (role: PostedRole) => Object.keys(role.edits).length > 0;

function withRole(state: DemoState, roleId: string, change: (role: PostedRole) => PostedRole): DemoState {
  let touched = false;
  const roles = state.roles.map((r) => {
    if (r.id !== roleId) return r;
    const next = change(r);
    if (next !== r) touched = true;
    return next;
  });
  return touched ? { ...state, roles } : state;
}

/** True when this is the role's only must have, which can't be turned into a nice to have. */
export function isLastMust(role: PostedRole, requirementId: string): boolean {
  const musts = requirementsFor(role.edits).filter((r) => r.kind === "must");
  return musts.length === 1 && musts[0].id === requirementId;
}

/** Changes one requirement of one role. A change that would leave the role with no must have is refused. */
export function editRequirement(state: DemoState, roleId: string, requirementId: string, patch: Partial<Pick<Requirement, "kind" | "weight">>): DemoState {
  if (!REQUIREMENTS.some((r) => r.id === requirementId)) return state;
  return withRole(state, roleId, (role) => {
    const merged: Edits[string] = { ...role.edits[requirementId] };
    if (patch.kind === "must" || patch.kind === "nice") merged.kind = patch.kind;
    if (patch.weight === 1 || patch.weight === 2 || patch.weight === 3) merged.weight = patch.weight;
    // Setting a requirement back to what the post said drops the change, so an untouched role reads as untouched.
    const edits = tidyEdits({ ...role.edits, [requirementId]: merged });
    return hasMust(edits) ? { ...role, edits } : role;
  });
}

export function resetRequirements(state: DemoState, roleId: string): DemoState {
  return withRole(state, roleId, (role) => (isEditedRole(role) ? { ...role, edits: {} } : role));
}

export function setRoleWork(state: DemoState, roleId: string, activities: Activity[]): DemoState {
  return withRole(state, roleId, (role) => ({ ...role, activities: cleanActivities(activities) }));
}

export function setRoleType(state: DemoState, roleId: string, roleType: DemoRoleType): DemoState {
  return withRole(state, roleId, (role) => (role.roleType === roleTypeOf(roleType) ? role : { ...role, roleType: roleTypeOf(roleType) }));
}

/**
 * Saves a draft. The text is kept exactly as typed and nothing is read from it. `id` is the new draft's id, or null
 * with a `problem` to show when it wasn't saved.
 */
export function saveDraft(state: DemoState, input: { title: string; text: string; roleType: DemoRoleType; activities?: Activity[] }): { state: DemoState; id: string | null; problem: string | null } {
  const title = input.title.trim().slice(0, TITLE_MAX);
  const text = input.text.trim().slice(0, TEXT_MAX);
  if (!title) return { state, id: null, problem: "Give the role a title first." };
  if (!text) return { state, id: null, problem: "Paste the job post, or use the sample posting." };
  if (draftCount(state) >= MAX_DRAFTS) return { state, id: null, problem: "The demo keeps up to five drafts. Reset the demo to clear them." };
  const drafts = state.drafts + 1;
  const id = `draft-${drafts}`;
  const role: PostedRole = { id, title, text, activities: cleanActivities(input.activities ?? SAMPLE_WORK), firstAsked: [], roleType: roleTypeOf(input.roleType), edits: {}, reviewed: false, searched: false };
  return { state: { ...state, drafts, roles: [...state.roles, role] }, id, problem: null };
}

/** The founder's own check of a draft's requirements. Once a role has been searched the check stays. */
export function setReviewed(state: DemoState, roleId: string, on: boolean): DemoState {
  return withRole(state, roleId, (role) => (role.searched || role.reviewed === on ? role : { ...role, reviewed: on }));
}

/** Opens a role to the search. Refused until the founder has checked the requirements. */
export function searchRole(state: DemoState, roleId: string): DemoState {
  return withRole(state, roleId, (role) => (role.reviewed && !role.searched ? { ...role, searched: true, firstAsked: role.activities } : role));
}

/* ---------- intros ---------- */

export function introOf(state: DemoState, roleId: string): IntroStatus {
  return Object.hasOwn(state.intros, roleId) ? state.intros[roleId] : "idle";
}

/**
 * A founder can ask once per role, after a search, while Maya is published and Candidate A is on that role's
 * shortlist right now. The search runs again on the state the request lands on, so a tab left open on an older
 * list can't ask for someone who has since left it.
 */
export function canRequest(state: DemoState, roleId: string): boolean {
  const role = roleOf(state, roleId);
  if (!role?.searched || introOf(state, roleId) !== "idle" || !state.published.maya) return false;
  return matchDemo(demoOptions(state, role)).shortlist.some((c) => c.id === CANDIDATES[0].id && isInteractive(c));
}

const moved = (state: DemoState, roleId: string, status: IntroMove): DemoState => ({
  ...state,
  intros: { ...state.intros, [roleId]: status },
  events: [...state.events, { roleId, status }].slice(-EVENTS_MAX),
});

export function requestIntro(state: DemoState, roleId: string): DemoState {
  return canRequest(state, roleId) ? moved(state, roleId, "requested") : state;
}

/** Maya can decline any open request. She can approve only while published, since approving shares her profile. */
export function canApprove(state: DemoState, roleId: string): boolean {
  return introOf(state, roleId) === "requested" && state.published.maya;
}

export function answerIntro(state: DemoState, roleId: string, answer: "approved" | "declined"): DemoState {
  if (introOf(state, roleId) !== "requested") return state;
  if (answer === "approved" && !canApprove(state, roleId)) return state;
  return moved(state, roleId, answer === "approved" ? "approved" : "declined");
}

/**
 * What the founder's side may show for one role's intro.
 * - nothing: no request was made.
 * - anonymous: asked and waiting. No name.
 * - revealed: approved, and Maya is still published. The only state with a name.
 * - declined: she said no. No name, and no reason.
 * - unavailable: she unpublished, so the card shows nothing about her, approved or not.
 */
export type FounderSees = "nothing" | "anonymous" | "revealed" | "declined" | "unavailable";

export function founderSees(state: DemoState, roleId: string): FounderSees {
  const status = introOf(state, roleId);
  if (status === "idle") return "nothing";
  if (status === "declined") return "declined";
  if (!state.published.maya) return "unavailable";
  return status === "approved" ? "revealed" : "anonymous";
}

/** A proposal can change until the other side accepts. A stale tab cannot replace a newer proposal. */
export function proposeInterview(state: DemoState, id: string, from: Side, proposal: InterviewProposal, previous?: string, now = Date.now()): DemoState {
  if (founderSees(state, id) !== "revealed") return state;
  const current = state.interviews[id];
  if (current?.status === "accepted" || current?.startsAt !== previous || (!current && from === "student")) return state;
  const next = readInterview({ ...proposal, from });
  if (!next || next.status !== "proposed" || Date.parse(next.startsAt) <= now || current?.startsAt === next.startsAt) return state;
  return { ...state, interviews: { ...state.interviews, [id]: next } };
}

export function acceptInterview(state: DemoState, id: string, side: Side, startsAt: string, now = Date.now()): DemoState {
  const current = state.interviews[id];
  if (founderSees(state, id) !== "revealed" || !current || current.status !== "proposed" || side === current.from) return state;
  if (current.startsAt !== startsAt || Date.parse(startsAt) <= now) return state;
  return { ...state, interviews: { ...state.interviews, [id]: { ...current, status: "accepted" } } };
}

/** Roles with an intro or interview request Maya hasn't answered. */
export function waitingOnMaya(state: DemoState): PostedRole[] {
  return state.roles.filter((r) => {
    const time = state.interviews[r.id];
    return introOf(state, r.id) === "requested" || (state.published.maya && time?.from === "startup" && time.status === "proposed");
  });
}

/** Every role with an intro, the ones waiting on an answer first and then the most recent. */
export function introRoles(state: DemoState, focus?: string): Array<{ role: PostedRole; status: IntroMove }> {
  const waiting = new Set(waitingOnMaya(state).map((r) => r.id));
  const last = new Map(state.events.map((e, i) => [e.roleId, i]));
  return state.roles
    .flatMap((role) => {
      const status = introOf(state, role.id);
      return status === "idle" ? [] : [{ role, status }];
    })
    .sort((a, b) => Number(b.role.id === focus) - Number(a.role.id === focus) || Number(waiting.has(b.role.id)) - Number(waiting.has(a.role.id)) || (last.get(b.role.id) ?? 0) - (last.get(a.role.id) ?? 0));
}

/* ---------- what a search means for Maya ---------- */

/** One searched role, and whether Maya is on its shortlist right now. */
export interface Reach {
  id: string;
  title: string;
  roleType: DemoRoleType;
  on: boolean;
  /** For Maya's own screens, why she isn't on it. A founder is never told. */
  reason?: string | null;
}

/** One sentence for Maya on where her current choices put her. It only repeats what the searches returned. */
export function reachLine(published: boolean, reach: Reach[]): string {
  if (!published) return "You are not matching right now, so no founder is sent your summary.";
  if (!reach.length) return "No role has been searched yet.";
  const on = reach.filter((r) => r.on).length;
  if (reach.length === 1) return on ? `With this work visible, you are on the shortlist for ${reach[0].title}.` : `With these choices, you are not on the shortlist for ${reach[0].title}.`;
  if (on === reach.length) return `With this work visible, you are on the shortlist for all ${reach.length} roles this startup has searched.`;
  if (on === 0) return `With these choices, you are not on the shortlist for any of the ${reach.length} roles this startup has searched.`;
  return `With these choices, you are on the shortlist for ${on} of the ${reach.length} roles this startup has searched.`;
}

/* ---------- what leaves this file for the other parts ---------- */

/**
 * What the search needs to know about Maya and one role. It reads Maya's switches and preference only, so nothing
 * Omar does can change who a founder is sent.
 */
export function mayaOptions(state: DemoState, role: PostedRole): { published: boolean; excludedSources: string[]; excludedWork: string[]; openTo: string; noteOn: boolean; roleType: DemoRoleType; edits: Edits } {
  return {
    published: state.published.maya,
    excludedSources: state.off.maya,
    excludedWork: state.excluded.maya,
    openTo: state.openTo.maya,
    noteOn: state.noteOn,
    roleType: role.roleType,
    edits: role.edits,
  };
}

/** Only the demo has these extra choices. Other recorded samples keep their original neutral ranking. */
export function demoOptions(state: DemoState, role: PostedRole): MatchOptions {
  const { activities, dealbreakers } = state.fit;
  return { ...mayaOptions(state, role), activities, dealbreakers, roleActivities: role.activities, workStyle: state.company.workStyle };
}

const ACTIVITY: Record<IntroMove, (title: string) => string> = {
  requested: (title) => `A startup requested an intro for the ${title} role.`,
  approved: (title) => `A student approved the intro for the ${title} role.`,
  declined: (title) => `A student declined the intro for the ${title} role.`,
};

/**
 * The career office's view of the demo: counts, and one line per thing that happened, newest first. A line carries
 * the role's title and what happened to the intro. It never carries a student's name or email.
 */
export function ocsFigures(state: DemoState): { published: boolean; requested: number; approved: number; activity: string[] } {
  const statuses = Object.values(state.intros);
  const titles = new Map(state.roles.map((r) => [r.id, r.title]));
  return {
    published: state.published.maya,
    requested: statuses.length,
    approved: statuses.filter((s) => s === "approved").length,
    activity: [...state.events].reverse().flatMap((e) => (titles.has(e.roleId) ? [ACTIVITY[e.status](titles.get(e.roleId)!)] : [])),
  };
}
