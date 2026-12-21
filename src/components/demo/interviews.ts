/** A proposal belongs to a single approved demo intro. Both sides see it in this browser only. */
import { makeProposal, proposalLabel, type InterviewProposal } from "../scheduling/proposal";

export type Side = "startup" | "student";
export type DemoInterview = InterviewProposal & { from: Side };

/** Validate the stored instant and zone before handing either to Intl, even for an old confirmation. */
export function readInterview(value: unknown): DemoInterview | null {
  if (!value || typeof value !== "object") return null;
  const { startsAt, timeZone, status, from } = value as Partial<DemoInterview>;
  if (typeof startsAt !== "string" || typeof timeZone !== "string" || timeZone.length > 80) return null;
  if ((status !== "proposed" && status !== "accepted") || (from !== "student" && from !== "startup")) return null;
  try {
    const result = { startsAt: new Date(startsAt).toISOString(), timeZone, status, from };
    proposalLabel(result);
    return result;
  } catch {
    return null;
  }
}

/** A presenter can use the next weekday at 10 in their browser's time zone, or use the team's custom form. */
export function nextWeekday(now = Date.now()): InterviewProposal {
  const date = new Date(now);
  do {
    date.setDate(date.getDate() + 1);
  } while (date.getDay() === 0 || date.getDay() === 6);
  date.setHours(10, 0, 0, 0);
  return makeProposal(date.toISOString(), now)!;
}
