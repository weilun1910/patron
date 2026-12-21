/**
 * The student's side of a request: why they might be interested, what might not suit them, and what the company
 * hasn't said. It compares what the student picked with what the company and role say, with no model call and no
 * score. Only the student reads it, so it can name their priorities and dealbreakers.
 */
import { ACTIVITY_LABEL, activityOverlap, cleanActivities } from "./activities";
import { PRACTICE_SHORT, TOPICS, cleanPicks, cleanWorkStyle, topicOf } from "./practices";
import type { Activity, Practice, StudentPreferences, WorkStyle } from "./types";

export interface CompanyCard {
  practices: WorkStyle["practices"];
  notFor: string;
  interest: string[];
  mismatches: string[];
  unknown: string[];
}

const low = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const work = (a: Activity) => low(ACTIVITY_LABEL[a]);
const short = (p: Practice) => PRACTICE_SHORT[p];
function join(words: string[]): string {
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

export function companyCard(input: {
  preferences: Partial<StudentPreferences> | null | undefined;
  workStyle: WorkStyle | null | undefined;
  roleActivities: Activity[] | undefined;
  /** The student's own industry preferences that this company matches. */
  industries: string[];
}): CompanyCard {
  const style = cleanWorkStyle(input.workStyle);
  const { priorities, dealbreakers } = cleanPicks(input.preferences?.priorities, input.preferences?.dealbreakers);
  const interest: string[] = [];
  const mismatches: string[] = [];

  const wanted = cleanActivities(input.preferences?.activities);
  const roleWork = cleanActivities(input.roleActivities);
  const { shared } = activityOverlap(wanted, roleWork);
  if (shared.length) interest.push(`The role involves work you want more of: ${join(shared.map(work))}.`);
  else if (wanted.length && roleWork.length) mismatches.push(`You want to do more of ${join(wanted.map(work))}. This role is mostly ${join(roleWork.map(work))}.`);
  if (input.industries.length) interest.push(`An industry you picked: ${join(input.industries)}.`);

  for (const p of style.practices) {
    const topic = topicOf(p.id).label;
    if (dealbreakers.includes(p.id)) {
      mismatches.push(p.status === "now" ? `${topic}: they say ${short(p.id)}, which you ruled out.` : `${topic}: they intend ${short(p.id)}, which you ruled out.`);
      continue;
    }
    const mine = priorities.filter((x) => topicOf(x) === topicOf(p.id));
    if (!mine.length) continue;
    if (!mine.includes(p.id)) mismatches.push(`${topic}: you want ${mine.map(short).join(" or ")}, they say ${short(p.id)}.`);
    else if (p.status === "now") interest.push(`${topic}: ${short(p.id)}, which you want.`);
    else mismatches.push(`${topic}: you want ${short(p.id)}, but it’s only intended.`);
  }

  // What the student cares about comes first. Three at most, so the card stays short.
  const said = new Set(style.practices.map((p) => topicOf(p.id).id));
  const cares = new Set([...priorities, ...dealbreakers].map((p) => topicOf(p).id));
  const open = TOPICS.filter((t) => !said.has(t.id));
  const unknown = [...open.filter((t) => cares.has(t.id)), ...open.filter((t) => !cares.has(t.id))].map((t) => t.unknown);
  if (!roleWork.length) unknown.unshift("which kinds of work fill most of the role");

  return { practices: style.practices, notFor: style.notFor, interest, mismatches, unknown: unknown.slice(0, 3) };
}
