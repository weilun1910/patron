/**
 * How a server action reports a problem the person can do something about.
 *
 * A production build of Next.js hides the message of any error thrown on the server, so "Patron's model
 * is busy right now" would reach the screen as a generic crash line. Actions return this instead, and
 * the client turns it back into an error with its message intact (see src/app/actions.ts).
 */
export interface Failed {
  failed: string;
}

export function isFailed(value: unknown): value is Failed {
  return typeof value === "object" && value !== null && typeof (value as Failed).failed === "string" && Object.keys(value).length === 1;
}

/** What a person sees when the real reason is not theirs to act on. Forms can swap it for something more useful. */
export const GENERIC = "Something went wrong. Try again.";

// Setup problems (a missing key, a missing setting) help whoever is running Patron on their own machine,
// and mean nothing to a visitor of a deployed one.
const SETUP = /API_KEY|\.env\b|environment variable/i;

// Messages written for a person are short sentences. Anything that looks like it came from a driver, the
// runtime or a stack is replaced, so a database or network detail never reaches the page.
const INTERNAL = /(ECONN|ENOTFOUND|ETIMEDOUT|EPIPE|postgres|drizzle|sql\b|syntax error|relation "|column "|violates|constraint|TypeError|ReferenceError|RangeError|is not a function|Cannot read|undefined|\bnull\b|\bat .+\(.+:\d+:\d+\)|node:|\.tsx?\b|\bJSON\b|fetch failed)/i;

/** The message a person may see for a thrown error. */
export function publicMessage(e: unknown): string {
  const message = e instanceof Error ? e.message : typeof e === "string" ? e : "";
  const text = message.trim();
  if (!text || text.length > 300 || text.includes("\n") || INTERNAL.test(text)) return GENERIC;
  if (SETUP.test(text) && process.env.NODE_ENV === "production") return GENERIC;
  return text;
}
