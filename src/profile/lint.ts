/**
 * Anonymity for what founders see before a student approves an intro.
 * The term list, lints and number broadening live in src/core/anon.ts (shared with matching);
 * this file adds the headline prefix: class year + broad field, never a rare double major.
 */
export * from "../core/anon";

import { broadField, classLabel } from "../core/anon";

/** Academic year word for a class year, as of `now` (US academic year starts in August). */
export function yearWord(classYear: number, now = new Date()): string {
  return classLabel(classYear, now);
}

export function headlinePrefix(classYear: number, major: string, now = new Date()): string {
  return `${yearWord(classYear, now)}, ${broadField(major)}.`;
}
