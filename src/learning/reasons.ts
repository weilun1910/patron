/**
 * The reasons a founder picks from a dropdown, so giving one takes no writing. "Other" opens a text box. A picked
 * reason teaches Patron something only together with the requirement it's about (src/learning/learn.ts).
 * Safe to import from the browser.
 */
import { findOption } from "../core/same-text";
import type { ReasonMoment } from "./lines";

export const MISSING = [
  "The work didn’t go deep enough",
  "I couldn’t tell which part was theirs",
  "They didn’t take it from start to finish",
  "It’s a different kind of work from this role",
];

export const STOOD_OUT = [
  "Real people used what they built",
  "It was clear which part was theirs",
  "They took it from start to finish",
  "It’s close to what this role does",
];

export function reasonsFor(moment: ReasonMoment): string[] {
  return moment === "yes" || moment === "hired" ? STOOD_OUT : MISSING;
}

/** True when the reason is one from the list, not the founder's own words. */
export function isPicked(reason: string): boolean {
  return !!reason.trim() && findOption([...MISSING, ...STOOD_OUT], reason) !== undefined;
}
