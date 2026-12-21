/**
 * Whether two pieces of copy say the same thing, ignoring the apostrophe style. The ready answers in the pick
 * lists use curly apostrophes, and picks saved before they did use straight ones. Safe to import from the browser.
 */
export function sameText(a: string, b: string): boolean {
  const plain = (s: string) => s.trim().replace(/’/g, "'");
  return plain(a) === plain(b);
}

/** The option in `options` that says the same as `value`, if any. */
export function findOption(options: readonly string[], value: string): string | undefined {
  return options.find((o) => sameText(o, value));
}
