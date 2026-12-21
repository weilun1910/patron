import type { SamplePriority, SampleQuality, SampleRoleState } from "@/core/patron-sample";
import type { Requirement } from "@/core/types";
import { runSample } from "@/components/home/walkthrough";
import { CANDIDATES, POST_LINES, REQUIREMENTS } from "@/components/home/sample";

export type Priority = SamplePriority;
export type Quality = SampleQuality;

export const INITIAL_DESCRIPTION = POST_LINES.slice(0, 4).map((line) => line.text).join("\n");
export const INITIAL_QUALITIES: Quality[] = REQUIREMENTS.map((r) => ({
  id: r.id, text: r.text, priority: r.kind === "must" ? "must" : "nice", weight: r.weight,
}));

/** One set of controls for both the role page and What Patron learned, including older saved edits. */
export function roleQualities(role: SampleRoleState): Quality[] {
  if (role.qualities) return restoreRecordedQualities(role.qualities);
  return INITIAL_QUALITIES.map((q) => {
    const edit = role.edits[q.id];
    return edit ? { ...q, priority: edit.kind ?? q.priority, weight: edit.weight ?? q.weight } : q;
  });
}

/** A deletion can weaken an existing quality while keeping its recorded evidence.
 * New words, reordered words and changes involving negation need a new ID. */
function isShortenedQuality(before: string, after: string): boolean {
  const words = (s: string) => s.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const a = words(before);
  const b = words(after);
  const filler = new Set(["has", "have", "and", "that", "the", "with", "from", "into", "what", "for", "you", "are"]);
  if (b.length >= a.length || b.length < 3) return false;
  if (a.some((w) => ["not", "never", "without", "only", "no"].includes(w))) return false;
  if (b.filter((w) => !filler.has(w)).length < 2) return false;
  // A contiguous fragment can also result from deleting the beginning of a line.
  if (a.some((_, start) => b.every((word, offset) => a[start + offset] === word))) return true;
  if (b[0] !== a[0]) return false;
  let i = 0;
  for (const word of a) if (word === b[i]) i++;
  return i === b.length;
}

/** Recover shortened qualities saved by older versions of the sample. */
export function restoreRecordedQualities(qualities: Quality[]): Quality[] {
  const used = new Set(qualities.filter((q) => !q.id.startsWith("custom-")).map((q) => q.id));
  return qualities.map((q) => {
    if (!q.id.startsWith("custom-")) return q;
    const matches = INITIAL_QUALITIES.filter((original, i) => !used.has(original.id) && (
      isShortenedQuality(original.text, q.text) || isShortenedQuality(POST_LINES[i].text, q.text)
    ));
    if (matches.length !== 1) return q;
    used.add(matches[0].id);
    return { ...q, id: matches[0].id };
  });
}

/** Keep recorded IDs for unchanged or shortened qualities. New claims receive fresh IDs. */
export function qualitiesFromDescription(description: string, previous: Quality[]): Quality[] {
  const lines = description.split(/\n+|(?<=[.!?])\s+(?=[A-Z])/).map((line) => line.trim().replace(/^[-*•]\s*/, "")).filter(Boolean).slice(0, 8);
  previous = restoreRecordedQualities(previous);
  const used = new Set<string>();
  return [...new Set(lines)].map((line, i) => {
    const original = POST_LINES.slice(0, 4).findIndex((post) => post.text === line);
    const text = original >= 0 ? REQUIREMENTS[original].text : line;
    const exact = previous.find((q) => q.text === text || (original >= 0 && q.id === INITIAL_QUALITIES[original].id))
      ?? INITIAL_QUALITIES.find((q) => q.text === text);
    const shortened = exact ? undefined : previous.find((q) => !used.has(q.id) && (
      isShortenedQuality(q.text, line) ||
      POST_LINES.some((p) => "req" in p.to && p.to.req === q.id && isShortenedQuality(p.text, line))
    ));
    const match = exact ?? shortened;
    if (match && !used.has(match.id)) {
      used.add(match.id);
      return { ...match, text };
    }
    // A stable content key keeps a new claim from inheriting another quality's evidence.
    let hash = 2166136261;
    for (const char of text) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
    const id = `custom-${(hash >>> 0).toString(36)}-${i}`;
    used.add(id);
    return { id, text, priority: "nice", weight: 2 };
  });
}

export function scoringRequirements(qualities: Quality[]): Requirement[] {
  return qualities.filter((q) => q.priority !== "not_required").map((q) => ({
    id: q.id, text: q.text, kind: q.priority === "must" ? "must" : "nice",
    weight: q.weight, evidenceHint: REQUIREMENTS.find((r) => r.id === q.id)?.evidenceHint ?? "",
  }));
}

/** Required qualities need some evidence. Must haves need solid evidence. Only full sample profiles can be opened. */
export function startupShortlist(qualities: Quality[]): string[] {
  return runSample(scoringRequirements(qualities), {
    aliases: CANDIDATES.map((c) => c.alias),
    requiredIds: qualities.filter((q) => q.priority === "required").map((q) => q.id),
  }).shortlist;
}
