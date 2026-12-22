/**
 * How an intro ended, as each side reads it. Pure, so the founder's and the student's screens use the same words and
 * tests can check them. The student's line names who ended it and at which stage, never the founder's reason.
 */
import type { Intro } from "../core/types";

export type EndedBy = "startup" | "student" | "role_closed";
export const ENDED_BY: EndedBy[] = ["startup", "student", "role_closed"];

/** An intro's ending as anyone may see it: who ended it and the stage it had reached. */
export interface IntroEnding {
  endedBy: EndedBy;
  stage: Intro["stage"];
}

/** intros.closed_reason for each way an intro can end before a hire. */
export const ENDED_REASON: Record<EndedBy, string> = { startup: "startup ended it", student: "student ended it", role_closed: "role closed" };
export const isEndedReason = (r: string | null | undefined): boolean => !!r && Object.values(ENDED_REASON).includes(r);

/** Only the founder's cancellation of a still-unanswered request permits a fresh request. */
export function cancelledByRoleClose(i: { status: string; closedReason: string | null; respondedAt: Date | null; stage: string }): boolean {
  return i.status === "withdrawn" && i.closedReason === ENDED_REASON.role_closed && i.respondedAt === null && i.stage === "none";
}

const WHEN: Record<Intro["stage"], string> = {
  none: "before a first conversation",
  conversation: "after the first conversation",
  interviewed: "after the interview",
  offer: "after the offer",
  hired: "after the hire",
};

/** The founder's line in "Earlier". */
export function founderEndingLine(e: IntroEnding): string {
  if (e.endedBy === "role_closed") return "The role was filled or closed.";
  if (e.endedBy === "student") return `They decided not to go ahead ${WHEN[e.stage]}.`;
  return `It didn’t go further ${WHEN[e.stage]}.`;
}

/** The student's line in "Earlier", in the same style as their other lines there (no full stop). */
export function studentEndingLine(startupName: string, e: IntroEnding & { beforeAnswer?: true }): string {
  if (e.beforeAnswer) return `${startupName} closed the role before you answered`;
  if (e.endedBy === "role_closed") return `${startupName} filled or closed the role`;
  if (e.endedBy === "student") return `${startupName} says you decided not to go ahead ${WHEN[e.stage]}`;
  return `${startupName} didn’t take it further ${WHEN[e.stage]}`;
}

/**
 * intros.closed_reason for every intro a student had open when they deleted their profile (src/server/student-details.ts):
 * a request they hadn't answered, or an intro they had said yes to. Their name, email and photo went with the profile.
 */
export const LEFT_REASON = "student left Patron";
/** What the founder reads on those intros, in place of the name. */
export const LEFT_LINE = "They left Patron.";
