/** Short random ids with a readable prefix: id("stu") -> "stu_x7k2m9q4a1b3". Safe on server and client. */
const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";

export function id(prefix: string): string {
  const bytes = new Uint8Array(12);
  globalThis.crypto.getRandomValues(bytes);
  let s = "";
  for (const b of bytes) s += ALPHABET[b % 36];
  return `${prefix}_${s}`;
}
