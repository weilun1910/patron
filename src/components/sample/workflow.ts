/**
 * What the /sample dashboards can do, as pure functions over the saved state (src/core/patron-sample.ts). The screens
 * call these and the tests read them, so the rules sit in one place.
 *
 * Jane is Candidate A. The walkthrough's sample work stands in for hers, and the shared search (../demo/matching.ts)
 * decides who is on each shortlist. Nothing here is carried over from the /demo pages, and nothing reads a server.
 *
 * - Only Candidate A can be asked for an intro, once per role, after that role was searched, while she is on its
 *   shortlist and published.
 * - Before Jane says yes, a founder gets her card with every title and quote taken out. After, they get her name,
 *   email and the evidence she includes right now. Unpublishing hides it all again.
 * - The resume is a prepared source. Adding it shows Patron's fixed reading of it, and nothing typed is analysed.
 */
import type { FitLevel, GraphEdge, GraphNode, Requirement, Source } from "@/core/types";
import {
  INITIAL_SAMPLE, SAMPLE_EMAILS, SAMPLE_EVENTS_MAX, SAMPLE_MAX_DRAFTS, SAMPLE_OPEN_TO, SAMPLE_ROLE_ID, SAMPLE_TEXT_MAX, SAMPLE_TITLE_MAX,
  hasMust, openToCovers, tidyEdits,
  type SampleEdits, type SampleIntroMove, type SampleIntroStatus, type SampleOpenTo, type SampleRoleState, type SampleRoleType, type SampleState,
} from "@/core/patron-sample";
import { founderCard } from "../demo/anonymous";
import { matchDemo, type MatchOptions } from "../demo/matching";
import { ARTIFACTS, CANDIDATES, EDGES, EVIDENCE, NODES, OTHERS, REQUIREMENTS, SOURCES, STARTUP, type SampleCandidate } from "../home/sample";
import type { ArtifactLite, EvidenceLite } from "../student/profile-model";

export const JANE = { name: "Jane Doe", email: SAMPLE_EMAILS.students } as const;
/** Jane's card as the sample wrote it, before any switch is applied. */
export const JANE_CARD = CANDIDATES[0];
export const RESUME_SOURCE = "s3";
/** The source names Jane's screens use, s1 to s4. */
export const SOURCE_LABELS = INITIAL_SAMPLE.sources.slice(0, SOURCES.length);
/** Everyone else Patron reads closely in the sample. None of them can answer an intro. */
export const OTHER_STUDENTS = CANDIDATES.length - 1 + OTHERS.length;

export const isJane = (candidate: Pick<SampleCandidate, "alias">) => candidate.alias === JANE_CARD.alias;

/* ---------- what Jane shows ---------- */

const SOURCE_OF = new Map(ARTIFACTS.map((a) => [a.id, a.sourceId]));
const EVIDENCE_BY_ID = new Map(EVIDENCE.map((e) => [e.id, e]));
const QUOTED = new Map(EVIDENCE.flatMap((e) => (e.quote ? [[e.quote, e.id] as const] : [])));
const WORK_LABEL = new Map(NODES.map((n) => [n.id, n.label]));

/** Sources that don't count right now: the ones Jane switched off, and the resume until she adds it. */
export function janeOff(state: SampleState): string[] {
  return state.resumeAdded ? state.excludedSources : [...new Set([...state.excludedSources, RESUME_SOURCE])];
}

/** Sources not on Jane's list at all. */
export const notLinked = (state: SampleState): string[] => (state.resumeAdded ? [] : [RESUME_SOURCE]);

export interface Shown {
  /** Evidence under work Jane includes, from sources she allows. */
  evidence: Set<string>;
  /** Work with at least one such piece of evidence. */
  work: Set<string>;
}

/** The same set the shared search reads, so the screens and the shortlist agree. */
export function janeShown(state: SampleState): Shown {
  const off = new Set(janeOff(state));
  const hidden = new Set(state.excludedWork);
  const shown: Shown = { evidence: new Set(), work: new Set() };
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

/**
 * Jane's card from what she shows now, with the titles and quotes that open after a yes. Only reasons whose quote is
 * still shown stay. null when none do.
 */
export function janeCard(state: SampleState): SampleCandidate | null {
  const shown = janeShown(state);
  const why = JANE_CARD.why
    .map((line) => ({ ...line, evidence: line.evidence.filter((e) => e.quote !== null && shown.evidence.has(QUOTED.get(e.quote) ?? "")) }))
    .filter((line) => line.evidence.length > 0);
  if (!why.length) return null;
  const gaps = JANE_CARD.gaps.filter((gap) => !/endowment/i.test(gap) || shown.work.has("w3"));
  return { ...JANE_CARD, headline: why.length === JANE_CARD.why.length ? JANE_CARD.headline : why[0].text, why, gaps };
}

/** The work a founder can open after a yes, in the order the profile lists it. */
export function janeWork(state: SampleState): Array<{ id: string; type: string; label: string }> {
  const shown = janeShown(state);
  return NODES.filter((n) => shown.work.has(n.id)).map((n) => ({ id: n.id, type: n.type, label: n.label }));
}

/**
 * A card with everything that opens after a yes taken out: titles become the kind of source, quotes go, and each
 * line is the version written for a founder before a yes. The same helper as the demo's.
 */
export function anonymous(card: SampleCandidate): SampleCandidate {
  return founderCard(card);
}

/** Jane's sources as her screens name them. */
export function janeSource(source: Source, index: number): Source {
  const label = SOURCE_LABELS[index] ?? source.label;
  // A source whose address is its name gets Jane's name for it, so no other student's address shows here.
  return { ...source, label, locator: source.locator === source.label ? label : source.locator };
}

/**
 * Jane's profile as an approved founder opens it: only sources she allows, only work she includes, and only the
 * skills and signals that work still shows.
 */
export function founderGraph(state: SampleState): { sources: Source[]; nodes: GraphNode[]; edges: GraphEdge[]; evidence: EvidenceLite[]; artifacts: ArtifactLite[] } {
  const shown = janeShown(state);
  const edges = EDGES.filter((e) => shown.work.has(e.from)).map((e) => ({ ...e, evidenceIds: e.evidenceIds.filter((id) => shown.evidence.has(id)) })).filter((e) => e.evidenceIds.length > 0);
  const ends = new Set(edges.flatMap((e) => [e.from, e.to]));
  const evidence = EVIDENCE.filter((e) => shown.evidence.has(e.id));
  const artifactIds = new Set(evidence.map((e) => e.artifactId));
  const artifacts = ARTIFACTS.filter((a) => artifactIds.has(a.id));
  const sourceIds = new Set(artifacts.map((a) => a.sourceId));
  return {
    sources: SOURCES.map(janeSource).filter((s) => sourceIds.has(s.id)),
    nodes: NODES.filter((n) => ends.has(n.id)),
    edges,
    evidence,
    artifacts,
  };
}

/* ---------- the prepared resume ---------- */

export interface ResumeLine {
  id: string;
  quote: string;
  claim: string;
  /** Where in the file the quote is. */
  where: string;
  trust: EvidenceLite["trust"];
  work: Array<{ id: string; label: string }>;
}

/** Patron's fixed reading of the prepared resume: each line it kept, quoted exactly, and the work it points to. */
export const RESUME_LINES: ResumeLine[] = EVIDENCE.filter((e) => SOURCE_OF.get(e.artifactId) === RESUME_SOURCE).map((e) => ({
  id: e.id,
  quote: e.quote ?? "",
  claim: e.claim,
  where: e.locator ?? "",
  trust: e.trust,
  work: [...new Set(EDGES.filter((edge) => edge.evidenceIds.includes(e.id)).map((edge) => edge.from))].map((id) => ({ id, label: WORK_LABEL.get(id) ?? id })),
}));

export function addResume(state: SampleState): SampleState {
  return state.resumeAdded ? state : { ...state, resumeAdded: true, excludedSources: state.excludedSources.filter((id) => id !== RESUME_SOURCE) };
}

export interface ResumeImpact {
  /** Work that only shows because of the resume. */
  workBack: string[];
  /** Per searched role, what adding the resume changed for Jane. */
  roles: Array<{ title: string; joined: boolean; left: boolean; changes: Array<{ requirement: string; from: FitLevel; to: FitLevel }> }>;
}

/** What adding the resume changes, worked out by running the search both ways. */
export function resumeImpact(state: SampleState): ResumeImpact {
  const before = { ...state, resumeAdded: false };
  const after = addResume({ ...state, resumeAdded: false });
  const shownBefore = janeShown(before).work;
  const workBack = [...janeShown(after).work].filter((id) => !shownBefore.has(id)).map((id) => WORK_LABEL.get(id) ?? id);
  const roles = state.roles.filter((r) => r.searched).map((role) => {
    const a = searchOf(before, role)?.shortlist.find(isJane) ?? null;
    const b = searchOf(after, role)?.shortlist.find(isJane) ?? null;
    const changes = a && b
      ? b.levels.flatMap((l) => {
        const from = a.levels.find((x) => x.requirementId === l.requirementId)?.level ?? 0;
        const requirement = REQUIREMENTS.find((r) => r.id === l.requirementId)?.text ?? l.requirementId;
        return from === l.level ? [] : [{ requirement, from, to: l.level }];
      })
      : [];
    return { title: role.title, joined: !a && !!b, left: !!a && !b, changes };
  });
  return { workBack, roles };
}

/* ---------- roles ---------- */

export const requirementsFor = (edits: SampleEdits): Requirement[] => REQUIREMENTS.map((r) => ({ ...r, ...edits[r.id] }));
export const isSampleRole = (role: Pick<SampleRoleState, "id">) => role.id === SAMPLE_ROLE_ID;
export const isEditedRole = (role: SampleRoleState) => Object.keys(role.edits).length > 0;
export const draftCount = (state: SampleState) => state.roles.filter((r) => !isSampleRole(r)).length;

export function roleOf(state: SampleState, id: string | null | undefined): SampleRoleState | undefined {
  return id ? state.roles.find((r) => r.id === id) : undefined;
}

function withRole(state: SampleState, roleId: string, change: (role: SampleRoleState) => SampleRoleState): SampleState {
  let touched = false;
  const roles = state.roles.map((r) => {
    if (r.id !== roleId) return r;
    const next = change(r);
    if (next !== r) touched = true;
    return next;
  });
  return touched ? { ...state, roles } : state;
}

/** True when this is the role's only must have, which can't become a nice to have. */
export function isLastMust(role: SampleRoleState, requirementId: string): boolean {
  const musts = requirementsFor(role.edits).filter((r) => r.kind === "must");
  return musts.length === 1 && musts[0].id === requirementId;
}

/** Changes one requirement of one role. A change that would leave no must have is refused. */
export function editRequirement(state: SampleState, roleId: string, requirementId: string, patch: { kind?: "must" | "nice"; weight?: number }): SampleState {
  if (!REQUIREMENTS.some((r) => r.id === requirementId)) return state;
  return withRole(state, roleId, (role) => {
    const merged: Record<string, unknown> = { ...role.edits[requirementId] };
    if (patch.kind === "must" || patch.kind === "nice") merged.kind = patch.kind;
    if (patch.weight === 1 || patch.weight === 2 || patch.weight === 3) merged.weight = patch.weight;
    const edits = tidyEdits({ ...role.edits, [requirementId]: merged });
    return hasMust(edits) && JSON.stringify(edits) !== JSON.stringify(role.edits) ? { ...role, edits } : role;
  });
}

export function resetRequirements(state: SampleState, roleId: string): SampleState {
  return withRole(state, roleId, (role) => (isEditedRole(role) ? { ...role, edits: {} } : role));
}

export function setRoleType(state: SampleState, roleId: string, roleType: SampleRoleType): SampleState {
  const next: SampleRoleType = roleType === "internship" ? "internship" : "full_time";
  return withRole(state, roleId, (role) => (role.roleType === next ? role : { ...role, roleType: next }));
}

/** Saves a draft. The text is kept as typed and nothing is read from it. */
export function saveDraft(state: SampleState, input: { title: string; text: string; roleType: SampleRoleType }): { state: SampleState; id: string | null; problem: string | null } {
  const title = input.title.trim().slice(0, SAMPLE_TITLE_MAX);
  const text = input.text.trim().slice(0, SAMPLE_TEXT_MAX);
  if (!title) return { state, id: null, problem: "Give the role a title first." };
  if (!text) return { state, id: null, problem: "Paste the job post, so you have it next to the requirements." };
  if (draftCount(state) >= SAMPLE_MAX_DRAFTS) return { state, id: null, problem: "The sample keeps up to five drafts. Reset the sample to clear them." };
  const drafts = state.drafts + 1;
  const id = `draft-${drafts}`;
  const role: SampleRoleState = { id, title, text, roleType: input.roleType === "internship" ? "internship" : "full_time", edits: {}, reviewed: false, searched: false };
  return { state: { ...state, drafts, roles: [...state.roles, role] }, id, problem: null };
}

/** The founder's own check of a draft's requirements. Once a role has been searched the check stays. */
export function setReviewed(state: SampleState, roleId: string, on: boolean): SampleState {
  return withRole(state, roleId, (role) => (role.searched || role.reviewed === on ? role : { ...role, reviewed: on }));
}

/** Runs the search for a role. Refused until the founder has checked the requirements. */
export function searchRole(state: SampleState, roleId: string): SampleState {
  return withRole(state, roleId, (role) => (role.reviewed && !role.searched ? { ...role, searched: true } : role));
}

/* ---------- the search ---------- */

/** What the shared search needs about Jane and one role. */
export function matchOptions(state: SampleState, role: SampleRoleState): MatchOptions {
  return {
    published: state.published,
    excludedSources: janeOff(state),
    excludedWork: state.excludedWork,
    openTo: state.openTo,
    noteOn: state.noteOn,
    roleType: role.roleType,
    edits: role.edits,
  };
}

/** The role's shortlist now. null until the role has been searched. */
export function searchOf(state: SampleState, role: SampleRoleState) {
  return role.searched ? matchDemo(matchOptions(state, role)) : null;
}

export function janeListed(state: SampleState, role: SampleRoleState): boolean {
  return Boolean(searchOf(state, role)?.shortlist.some(isJane));
}

/** Why Jane is or isn't on a role's shortlist, for her own screens. A founder is never told. */
export type JaneStanding = "listed" | "draft" | "unpublished" | "not_open" | "no_work" | "not_listed";

export function janeStanding(state: SampleState, role: SampleRoleState): JaneStanding {
  if (!role.searched) return "draft";
  if (!state.published) return "unpublished";
  if (!openToCovers(state.openTo, role.roleType)) return "not_open";
  if (!janeShown(state).evidence.size) return "no_work";
  return janeListed(state, role) ? "listed" : "not_listed";
}

/** Who the founder's note keeps off or lets on, worked out by running the search both ways. */
export function noteEffect(state: SampleState, role: SampleRoleState): { joins: string[]; leaves: string[] } {
  if (!role.searched) return { joins: [], leaves: [] };
  const listed = (noteOn: boolean) => matchDemo({ ...matchOptions(state, role), noteOn }).shortlist.map((c) => c.alias);
  const on = listed(true);
  const off = listed(false);
  return { joins: off.filter((a) => !on.includes(a)), leaves: on.filter((a) => !off.includes(a)) };
}

/* ---------- Jane's own switches ---------- */

const without = (list: string[], id: string) => list.filter((x) => x !== id);
const withId = (list: string[], id: string) => (list.includes(id) ? list : [...list, id]);

export function setPublished(state: SampleState, on: boolean): SampleState {
  return state.published === on ? state : { ...state, published: on };
}

export function setOpenTo(state: SampleState, value: string): SampleState {
  const next = SAMPLE_OPEN_TO.find((o) => o === value);
  return next && next !== state.openTo ? { ...state, openTo: next as SampleOpenTo } : state;
}

export function setExcludedSources(state: SampleState, ids: string[]): SampleState {
  const known = new Set(SOURCES.map((s) => s.id));
  return { ...state, excludedSources: [...new Set(ids.filter((id) => known.has(id) && (state.resumeAdded || id !== RESUME_SOURCE)))] };
}

export function setExcludedWork(state: SampleState, ids: string[]): SampleState {
  const known = new Set(NODES.filter((n) => n.id.startsWith("w")).map((n) => n.id));
  return { ...state, excludedWork: [...new Set(ids.filter((id) => known.has(id)))] };
}

export function toggleWork(state: SampleState, id: string, included: boolean): SampleState {
  return setExcludedWork(state, included ? without(state.excludedWork, id) : withId(state.excludedWork, id));
}

export function setNote(state: SampleState, on: boolean): SampleState {
  return state.noteOn === on ? state : { ...state, noteOn: on };
}

/* ---------- intros ---------- */

export function introOf(state: SampleState, roleId: string): SampleIntroStatus {
  return Object.hasOwn(state.intros, roleId) ? state.intros[roleId] : "idle";
}

/** A founder can ask once per role, after a search, while Candidate A is on that shortlist and published. */
export function canRequest(state: SampleState, roleId: string): boolean {
  const role = roleOf(state, roleId);
  return Boolean(role?.searched) && introOf(state, roleId) === "idle" && state.published && janeListed(state, role!);
}

const moved = (state: SampleState, roleId: string, status: SampleIntroMove): SampleState => ({
  ...state,
  intros: { ...state.intros, [roleId]: status },
  events: [...state.events, { roleId, status }].slice(-SAMPLE_EVENTS_MAX),
});

export function requestIntro(state: SampleState, roleId: string): SampleState {
  return canRequest(state, roleId) ? moved(state, roleId, "requested") : state;
}

/** Jane can decline any open request. She can approve only while published, since approving shares her profile. */
export function canApprove(state: SampleState, roleId: string): boolean {
  return introOf(state, roleId) === "requested" && state.published;
}

export function answerIntro(state: SampleState, roleId: string, answer: "approved" | "declined"): SampleState {
  if (introOf(state, roleId) !== "requested") return state;
  if (answer === "approved" && !canApprove(state, roleId)) return state;
  return moved(state, roleId, answer);
}

/**
 * What the founder's side may show for one role's intro.
 * - nothing: no request was made.
 * - anonymous: asked and waiting. No name.
 * - revealed: approved, and Jane is still published. The only state with a name.
 * - declined: she said no. No name and no reason.
 * - unavailable: she unpublished, so nothing about her shows, approved or not.
 */
export type FounderSees = "nothing" | "anonymous" | "revealed" | "declined" | "unavailable";

export function founderSees(state: SampleState, roleId: string): FounderSees {
  const status = introOf(state, roleId);
  if (status === "idle") return "nothing";
  if (status === "declined") return "declined";
  if (!state.published) return "unavailable";
  return status === "approved" ? "revealed" : "anonymous";
}

/** Every role with an intro, the ones waiting on Jane first and then the most recent. */
export function introRoles(state: SampleState): Array<{ role: SampleRoleState; status: SampleIntroMove }> {
  const last = new Map(state.events.map((e, i) => [e.roleId, i]));
  return state.roles
    .flatMap((role) => {
      const status = introOf(state, role.id);
      return status === "idle" ? [] : [{ role, status }];
    })
    .sort((a, b) => Number(b.status === "requested") - Number(a.status === "requested") || (last.get(b.role.id) ?? 0) - (last.get(a.role.id) ?? 0));
}

/* ---------- the career office ---------- */

const ACTIVITY: Record<SampleIntroMove, (title: string) => string> = {
  requested: (title) => `${STARTUP.name} asked for an intro for its ${title} role.`,
  approved: (title) => `A student approved an intro for ${STARTUP.name}'s ${title} role.`,
  declined: (title) => `A student declined an intro for ${STARTUP.name}'s ${title} role.`,
};

export interface OcsFigures {
  students: number;
  published: number;
  roles: number;
  shortlisted: number;
  requested: number;
  approved: number;
  /** Newest first. A line names the startup and the role, never a student. */
  activity: string[];
}

/**
 * The career office's view of this sample, counted from the sample itself: Jane and the five others Patron reads
 * closely, one startup, and what happened to its roles. Nothing is added from outside the sample.
 */
export function ocsFigures(state: SampleState): OcsFigures {
  const searched = state.roles.filter((r) => r.searched);
  const statuses = Object.values(state.intros);
  // Someone asked for was on that shortlist when the founder asked, so they still count once if they've since left it.
  const shortlisted = searched.reduce((sum, role) => {
    const listed = searchOf(state, role)?.shortlist ?? [];
    return sum + listed.length + (introOf(state, role.id) !== "idle" && !listed.some(isJane) ? 1 : 0);
  }, 0);
  const titles = new Map(state.roles.map((r) => [r.id, r.title]));
  return {
    students: OTHER_STUDENTS + 1,
    published: OTHER_STUDENTS + (state.published ? 1 : 0),
    roles: searched.length,
    shortlisted,
    requested: statuses.length,
    approved: statuses.filter((s) => s === "approved").length,
    activity: [...state.events].reverse().flatMap((e) => (titles.has(e.roleId) ? [ACTIVITY[e.status](titles.get(e.roleId)!)] : [])),
  };
}
