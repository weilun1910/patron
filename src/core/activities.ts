/**
 * The shared list of kinds of work (see `Activity` in ./types). A student picks the ones they want to do more of,
 * a founder confirms the ones the hire will spend most of their time on, and the overlap orders qualified
 * candidates. It never decides who qualifies, and a side that picked nothing counts as neutral.
 *
 * Pure functions, no model calls: the founder's picks are suggested from the posting by keywords, and the
 * founder confirms or changes them.
 */
import { Activity, type RoleSpec } from "./types";

export const ACTIVITY_MAX = 3;

/** In the order they're offered on both sides. Sentence case, plain words. */
export const ACTIVITY_LABEL: Record<Activity, string> = {
  building: "Building products",
  infrastructure: "Building infrastructure",
  customers: "Talking to customers",
  data: "Analyzing data",
  research: "Research",
  design: "Design",
  writing: "Writing",
  selling: "Selling",
  coordinating: "Coordinating people",
};

export const ACTIVITIES: Activity[] = Activity.options;

/** Lower-case word stems that suggest each kind of work in a posting's outcomes, summary or requirements. */
const CUES: Record<Activity, RegExp> = {
  building: /\b(build|ship|prototyp|feature|front[- ]?end|full[- ]?stack|product engineer|app\b|application)/,
  infrastructure: /\b(infrastructure|backend|back[- ]end|pipeline|platform|devops|scal(e|ing)|reliab|database|deploy)/,
  customers: /\b(customer|user interview|user research|onboard|discovery|support|forward[- ]deployed|client)/,
  data: /\b(data|analy[sz]|metric|dashboard|sql|model(s|ing)?\b|statistic|experiment)/,
  research: /\b(research|paper|literature|investigat|explor|novel)/,
  design: /\b(design|figma|ux\b|ui\b|interface|visual|brand)/,
  writing: /\b(writ(e|ing)|content|copy|documentation|blog|newsletter|editorial)/,
  selling: /\b(sell|sales|pipeline of deals|close deals|business development|partnership|go[- ]to[- ]market|outreach|growth)/,
  coordinating: /\b(coordinat|project manage|program manage|stakeholder|operations|lead (a|the) team|cross[- ]functional|hiring)/,
};

/** Keeps known values, drops repeats, keeps list order, and stops at three. */
export function cleanActivities(list: readonly unknown[] | null | undefined): Activity[] {
  if (!Array.isArray(list)) return [];
  const want = new Set(list.filter((x): x is Activity => (ACTIVITIES as readonly string[]).includes(x as string)));
  return ACTIVITIES.filter((a) => want.has(a)).slice(0, ACTIVITY_MAX);
}

/**
 * Up to three kinds of work the posting points at, most mentioned first. Outcomes count double, since they say
 * what the hire will actually do. Ties keep list order, so the answer is the same every time.
 */
export function suggestActivities(spec: Pick<RoleSpec, "outcomes" | "summary" | "requirements">): Activity[] {
  const texts: Array<[string, number]> = [
    ...(spec.outcomes ?? []).map((t) => [t, 2] as [string, number]),
    [spec.summary ?? "", 1],
    ...(spec.requirements ?? []).map((r) => [r.text, 1] as [string, number]),
  ];
  const score = new Map<Activity, number>();
  for (const [t, w] of texts) {
    const low = ` ${t.toLowerCase()} `;
    for (const a of ACTIVITIES) if (CUES[a].test(low)) score.set(a, (score.get(a) ?? 0) + w);
  }
  return ACTIVITIES.map((a, i) => ({ a, i, s: score.get(a) ?? 0 }))
    .filter((x) => x.s >= 2)
    .sort((x, y) => y.s - x.s || x.i - y.i)
    .slice(0, ACTIVITY_MAX)
    .map((x) => x.a);
}

/**
 * What the student wants that the role involves. `share` is the part of the student's picks the role covers, 0..1,
 * or null when either side picked nothing.
 */
export function activityOverlap(student: readonly Activity[] | undefined, role: readonly Activity[] | undefined): { shared: Activity[]; wanted: number; share: number | null } {
  const s = cleanActivities(student ?? []);
  const r = new Set(cleanActivities(role ?? []));
  const shared = s.filter((a) => r.has(a));
  return { shared, wanted: s.length, share: s.length && r.size ? shared.length / s.length : null };
}

/** "Talking to customers and analyzing data", for a sentence. */
export function activityList(list: readonly Activity[]): string {
  const words = list.map((a, i) => (i === 0 ? ACTIVITY_LABEL[a] : ACTIVITY_LABEL[a].charAt(0).toLowerCase() + ACTIVITY_LABEL[a].slice(1)));
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

/**
 * What a search saves about this for one candidate: the role's kinds of work it asked about, and which of those the
 * student wants. Saved, so a founder who edits the role afterwards can't read the student's other picks off the card.
 */
export interface SavedWants {
  asked: Activity[];
  shared: Activity[];
}

export function wantsToSave(student: readonly Activity[] | undefined, role: readonly Activity[] | undefined): SavedWants | null {
  const asked = cleanActivities(role ?? []);
  return asked.length ? { asked, shared: activityOverlap(student, asked).shared } : null;
}

/**
 * Searching again with other picks must not reveal more either. Once a role's founder has been shown a student, the
 * line stays within the kinds of work that first search asked about.
 */
export function withinFirstAsked(now: SavedWants, first: SavedWants | null | undefined): SavedWants {
  if (!first) return now;
  const asked = cleanActivities(first.asked);
  return { asked, shared: cleanActivities(now.shared).filter((a) => asked.includes(a)) };
}

/** Reads a saved value back, or null when there is none (searches from before this was saved). */
export function readSavedWants(v: unknown): SavedWants | null {
  const w = v as Partial<SavedWants> | null | undefined;
  return w && Array.isArray(w.asked) && Array.isArray(w.shared) ? { asked: cleanActivities(w.asked), shared: cleanActivities(w.shared) } : null;
}

/**
 * The line on a founder's card. It names only what the role shares and never says how many others there are.
 * "This role involves work they want to do more of: talking to customers and analyzing data."
 */
export function wantsLine(shared: readonly Activity[]): string {
  const list = activityList(shared);
  return `This role involves work they want to do more of: ${list.charAt(0).toLowerCase()}${list.slice(1)}.`;
}
