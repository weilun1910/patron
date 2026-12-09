/**
 * Student-facing messages for run and source failures. Provider and limiter errors never reach an event or a
 * source row as raw text: quota, rate-limit and busy cases become BUSY_MESSAGE; everything else gets a plain line.
 */
import { BUSY_MESSAGE, BudgetExceededError, ModelBusyError } from "../ai/gemini";
import { SkipSourceError } from "../ingest/types";

/** An error whose message was written for the student. */
export class PlainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlainError";
  }
}

const BUSY = /\b429\b|quota|rate.?limit|resource_exhausted|too many requests|out of quota|model is busy|overloaded|\b503\b|unavailable|deadline|timed? ?out|all models/i;

export function isBusyError(e: unknown): boolean {
  if (e instanceof ModelBusyError || e instanceof BudgetExceededError) return true;
  if (e instanceof SkipSourceError || e instanceof PlainError) return false;
  return BUSY.test(e instanceof Error ? `${e.name} ${e.message}` : String(e));
}

/** The message a student sees for this error. Never contains a provider's raw text. */
export function plainError(e: unknown, fallback = "Something went wrong. Try again in a minute."): string {
  if (e instanceof SkipSourceError || e instanceof PlainError) return e.message.slice(0, 300);
  if (isBusyError(e)) return BUSY_MESSAGE;
  const msg = e instanceof Error ? e.message : String(e);
  if (/^GitHub (403|429)\b/.test(msg)) return "GitHub is limiting requests right now. Try again in a few minutes.";
  if (/^GitHub (404|451)\b/.test(msg)) return "Patron couldn't find this repository, or it isn't public.";
  if (/^HTTP 4\d\d\b/.test(msg)) return "Patron couldn't open this page. Check the link, and make sure it's public.";
  if (/^HTTP 5\d\d\b/.test(msg)) return "This site didn't respond properly. Try again later.";
  if (/^Not an HTML page/.test(msg)) return "This link isn't a web page Patron can read. Upload it as a PDF instead.";
  if (/fetch failed|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|certificate|socket/i.test(msg)) return "Patron couldn't reach this site. Check the link and try again.";
  if (/^Student not found/.test(msg)) return "This profile no longer exists.";
  return fallback;
}

/** The run-level message when every source failed: busy if any failure was a quota or busy case. */
export function allSourcesFailedMessage(errors: unknown[]): string {
  if (errors.some(isBusyError)) return BUSY_MESSAGE;
  return "Patron couldn't read any of your sources. Check them and try again.";
}
