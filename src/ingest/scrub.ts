/**
 * Removes contact details before any text reaches a model or the database:
 * emails, phone numbers, street addresses. Also drops every line that mentions a private term (PATRON_PRIVATE_TERMS).
 */
import { bannedPatterns } from "./types";
import { redactLinks, redactSecrets } from "./secrets";

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
// Phone numbers with separators or a leading +country code. Plain digit runs (ids, timestamps) are left alone.
const PHONE = /(?<![\w.])(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?|\d{3}[\s.-])\d{3,4}[\s.-]\d{4}(?![\w])/g;
const PHONE_INTL = /(?<![\w.])\+\d{1,3}(?:[\s.-]\d{2,5}){2,4}(?![\w])/g;
const STREET_TYPES =
  "Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct|Way|Place|Pl|Terrace|Ter|Parkway|Pkwy|Circle|Cir|Highway|Hwy|Square|Sq";
const ADDRESS = new RegExp(
  String.raw`\b\d{1,5}\s+(?:[NSEW]\.?\s+)?(?:[A-Z][A-Za-z0-9'.-]*\s+){1,4}(?:${STREET_TYPES})\b\.?(?:,?\s*(?:Apt|Apartment|Suite|Ste|Unit|Fl|Floor|#)\.?\s*[\w-]+)?(?:,\s*[A-Z][A-Za-z .'-]+(?:,\s*[A-Z]{2})?(?:\s+\d{5}(?:-\d{4})?)?)?`,
  "g",
);
const ZIP_LINE = /\b[A-Z][A-Za-z .'-]+,\s*[A-Z]{2}\s+\d{5}(?:-\d{4})?\b/g;

export interface ScrubResult {
  text: string;
  removed: { emails: number; phones: number; addresses: number; bannedLines: number };
}

export function scrubContacts(input: string): ScrubResult {
  const removed = { emails: 0, phones: 0, addresses: 0, bannedLines: 0 };
  const banned = bannedPatterns();
  let text = input
    .split("\n")
    .filter((line) => {
      const isBannedLine = banned.some((re) => re.test(line));
      if (isBannedLine) removed.bannedLines++;
      return !isBannedLine;
    })
    .join("\n");
  text = text.replace(EMAIL, () => {
    removed.emails++;
    return "[email removed]";
  });
  text = text.replace(ADDRESS, () => {
    removed.addresses++;
    return "[address removed]";
  });
  text = text.replace(ZIP_LINE, () => {
    removed.addresses++;
    return "[address removed]";
  });
  text = text.replace(PHONE_INTL, () => {
    removed.phones++;
    return "[phone removed]";
  });
  text = text.replace(PHONE, () => {
    removed.phones++;
    return "[phone removed]";
  });
  return { text, removed };
}

/** Collapse runs of blank lines and trailing spaces; keep line structure (quotes and locators depend on it). */
export function tidyText(s: string): string {
  return s
    .replace(/\r\n?/g, "\n")
    .replace(/ /g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * For text from a private repo: everything scrubContacts does, after the secret scan and the link and host
 * redaction, so no key, password, URL or server name reaches a model or the database.
 */
export function scrubPrivate(input: string): ScrubResult & { secrets: number; links: number } {
  const sec = redactSecrets(tidyText(input));
  const links = redactLinks(sec.text);
  const r = scrubContacts(links.text);
  return { ...r, secrets: sec.count, links: links.count };
}
