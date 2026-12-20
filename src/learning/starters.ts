/**
 * Ways to start a reason, offered as chips beside the founder's reason box. A chip only starts the sentence: it ends
 * on "because", so the founder still says what in the work showed it, which is what Patron learns from. A reason
 * left at the chip's words alone teaches nothing, like an empty one (src/learning/learn.ts asks what was missing).
 * Safe to import from the browser.
 */
export interface Starter {
  label: string;
  text: string;
  /** Points the requirement picker at "Something the role doesn't list yet". */
  notListed?: boolean;
}

export type StarterMoment = "pass" | "yes" | "ended";

const MISSING: Starter[] = [
  { label: "Not deep enough", text: "The work didn't go deep enough for this role, because " },
  { label: "Unclear what was theirs", text: "I couldn't tell which part of the work was theirs, because " },
  { label: "Didn't see it through", text: "I didn't see them take something from start to finish, because " },
  { label: "Different kind of work", text: "Their work is a different kind from what this role does, because " },
  { label: "Something the role doesn't list", text: "The role needs something it doesn't list yet: ", notListed: true },
];

const STOOD_OUT: Starter[] = [
  { label: "Real users", text: "Real people used what they built, because " },
  { label: "Clearly theirs", text: "It was clear which part of the work was theirs, because " },
  { label: "Close to what we do", text: "Their work is close to what this role does, because " },
  { label: "Saw it through", text: "They took something from start to finish, because " },
];

export function startersFor(moment: StarterMoment): Starter[] {
  return moment === "yes" ? STOOD_OUT : MISSING;
}

/** A chip may fill the box only while it holds nothing of the founder's own: empty, or another chip's words untouched. */
export function mayStart(current: string, moment: StarterMoment): boolean {
  const t = current.trim();
  return !t || startersFor(moment).some((s) => s.text.trim() === t);
}

/** True when the reason is a chip's words and nothing more, so there is nothing yet to learn from. */
export function onlyStarter(reason: string): boolean {
  const t = reason.trim();
  return [...MISSING, ...STOOD_OUT].some((s) => s.text.trim() === t);
}
