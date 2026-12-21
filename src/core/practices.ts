/**
 * The shared list of what working somewhere is like (see `Practice` in ./types). A founder says which are true at their
 * company now and which they intend, and a student privately picks the ones that matter to them and the ones they
 * rule out. Both sides pick from this one list, so the two can be compared without a model reading free text.
 *
 * What a student picks here is theirs. It never scores, orders or describes them, and no founder screen, founder
 * message or prompt gets it. Dealbreakers only leave a company out of the student's own matches
 * (src/match/eligibility.ts), and the rest shows on the student's side of a request (src/core/company-card.ts).
 */
import { Practice, type WorkStyle } from "./types";

export const PRACTICE_MAX = 3;
export const EXAMPLE_MAX = 200;
export const NOT_FOR_MAX = 200;

/** Ready answers to "what isn't for everyone?". Already checked, so picking one needs no model call. */
export const NOT_FOR_OPTIONS = [
  "Plans change often, and finished work sometimes gets dropped.",
  "There isn’t much structure. You often work out the next step yourself.",
  "Some weeks include evenings or weekends.",
  "You’d do a bit of everything instead of one specialty.",
];

export type Topic = "place" | "mentoring" | "ownership" | "hours" | "change" | "customers";

/**
 * Each topic is a question with one answer. `unknown` finishes "Ask about ...". `ask` is the optional follow-up, about
 * something that happened, since most founders would say yes to "do you value mentorship?".
 */
export const TOPICS: Array<{ id: Topic; label: string; question: string; unknown: string; ask: string; options: Practice[] }> = [
  { id: "place", label: "Work environment", question: "Where do people work?", unknown: "where people work", ask: "Where did the team work last week?", options: ["in_person", "hybrid", "remote"] },
  { id: "mentoring", label: "Mentoring", question: "How do new hires learn the job?", unknown: "how new hires get mentored", ask: "How did you bring on your most recent hire?", options: ["regular_mentoring", "side_by_side", "self_directed"] },
  { id: "ownership", label: "Projects", question: "How are projects run?", unknown: "how projects are run", ask: "What did someone last decide without checking with you?", options: ["own_projects", "shared_projects", "guided_projects"] },
  { id: "hours", label: "Hours", question: "What does a normal week look like?", unknown: "typical hours", ask: "When did the team last work over a weekend, and why?", options: ["regular_hours", "flexible_hours", "extended_hours"] },
  { id: "change", label: "Priorities change", question: "How often do priorities change?", unknown: "how often priorities change", ask: "When did your priorities last change, and why?", options: ["steady_priorities", "monthly_priorities", "changing_priorities"] },
  { id: "customers", label: "Customer contact", question: "How often would they talk to customers?", unknown: "how much contact there is with customers", ask: "When did customer feedback last change your plans?", options: ["customer_contact", "some_customer_contact", "little_customer_contact"] },
];

/** The short answer under its topic. Neutral on purpose: neither side of a topic reads as the good one. */
export const PRACTICE_SHORT: Record<Practice, string> = {
  in_person: "In person",
  hybrid: "Hybrid",
  remote: "Virtual",
  regular_mentoring: "Weekly one-on-ones",
  side_by_side: "Working side by side",
  self_directed: "Help when you ask",
  own_projects: "One person owns each project",
  shared_projects: "People share projects",
  guided_projects: "The founder sets the plan",
  regular_hours: "Regular weekdays",
  flexible_hours: "Flexible hours",
  extended_hours: "Some evenings or weekends",
  steady_priorities: "Every few months",
  monthly_priorities: "About once a month",
  changing_priorities: "Week to week",
  customer_contact: "Every week",
  some_customer_contact: "A few times a month",
  little_customer_contact: "Rarely",
};

export const PRACTICES: Practice[] = TOPICS.flatMap((t) => t.options);

const TOPIC_OF = new Map(TOPICS.flatMap((t) => t.options.map((p) => [p, t] as const)));
export const topicOf = (p: Practice) => TOPIC_OF.get(p)!;

/** "Work environment: Hybrid", for where the topic isn't already said. */
export const practiceLabel = (p: Practice) => `${topicOf(p).label}: ${PRACTICE_SHORT[p]}`;

/** Keeps known values, drops repeats, keeps list order, and stops at three. */
export function cleanPractices(list: readonly unknown[] | null | undefined): Practice[] {
  if (!Array.isArray(list)) return [];
  const want = new Set(list);
  return PRACTICES.filter((p) => want.has(p)).slice(0, PRACTICE_MAX);
}

/** A student's two lists. Something ruled out can't also be something they want. */
export function cleanPicks(priorities: readonly unknown[] | undefined, dealbreakers: readonly unknown[] | undefined): { priorities: Practice[]; dealbreakers: Practice[] } {
  const out = cleanPractices(dealbreakers);
  return { priorities: cleanPractices((priorities ?? []).filter((p) => !out.includes(p as Practice))), dealbreakers: out };
}

/**
 * What a founder said, tidied: one practice per topic, three at most, in list order. An example is about something that
 * already happened, so an intended practice has none.
 */
export function cleanWorkStyle(style: Partial<WorkStyle> | null | undefined): WorkStyle {
  const given = Array.isArray(style?.practices) ? style.practices : [];
  const practices = TOPICS.flatMap((t) => {
    const hit = given.find((p) => t.options.includes(p?.id));
    if (!hit) return [];
    const status = hit.status === "now" ? "now" : "intended";
    return [{ id: hit.id, status, example: status === "now" ? oneLine(hit.example) : "" } as const];
  }).slice(0, PRACTICE_MAX);
  return { practices, notFor: oneLine(style?.notFor) };
}

const oneLine = (s: unknown) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim() : "");

/** The first practice the student rules out that the company says is true now. One it only intends doesn't count. */
export function brokenDeal(dealbreakers: readonly Practice[] | undefined, style: WorkStyle | null | undefined): Practice | null {
  const out = new Set(dealbreakers ?? []);
  return style?.practices.find((p) => p.status === "now" && out.has(p.id))?.id ?? null;
}
