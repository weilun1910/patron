/**
 * Words founders (and the student's own preview) see on work read in a private repo. Kept apart from
 * private-evidence.ts so client components can import them without the leak checks.
 */

/** Next to "Read by Patron" on private work. */
export const PRIVATE_TRUST_LINE =
  "The student let Patron read this private repo, and Patron checked this line against the code. The code stays private, so there's nothing to open, even after an intro.";

/** Once above a list of reasons when some of them rest on a private repo. */
export const PRIVATE_TRUST_NOTE =
  "The student let Patron read a private repo for some of these lines, and Patron checked each one against the code. The code stays private, so there's nothing to open, even after an intro.";

/** Where a link would be, before and after an intro. */
export const PRIVATE_NO_LINK = "Private repo, so there's no link.";

/** On a work in the full profile that rests only on private evidence. */
export const PRIVATE_WORK_TAG = "From a private repo";
