/**
 * Quotes are stored exactly as they appear in the source, so they can be checked against it.
 * These two only change how a quote is drawn: the stored text is never touched.
 */

/** Takes out markdown markers (bold, italics, headings, links) so a quote reads as a sentence. */
export function stripMarkup(text: string): string {
  return text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1") // [label](url) keeps its label
    .replace(/(\*\*|__)/g, "")
    .replace(/(^|\s)[*_](?=\S)/g, "$1") // opening * or _ of italics
    .replace(/(?<=\S)[*_](?=\s|[.,;:!?)]|$)/g, "") // closing one
    .replace(/^\s{0,3}(#{1,6}|>|[-*+])\s+/gm, "") // heading, quote and list markers at line start
    .replace(/`([^`]*)`/g, "$1");
}

/** A quote cut out of a longer sentence can start or end inside quotation marks. Close the open one. */
function balance(text: string): string {
  const marks = [...text.matchAll(/"/g)];
  if (marks.length % 2 === 0) return text;
  const first = marks[0].index ?? 0;
  const before = text[first - 1];
  // A first mark that follows a letter or punctuation is a closing mark whose opener was cut off.
  if (before !== undefined && !/\s|[([]/.test(before)) return `"${text}`;
  return `${text}"`;
}

/** How a stored quote is shown to a reader. */
export function tidyQuote(text: string): string {
  return balance(stripMarkup(text).replace(/\s+/g, " ").trim());
}
