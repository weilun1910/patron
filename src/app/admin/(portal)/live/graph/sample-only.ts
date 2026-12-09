/**
 * A search with only its sample students in it. Every sample search in the local database also judged the one real
 * student, so a search recording is never sample-only as it comes out of the recorder. This takes the real people out
 * before anything is drawn: their person, every step about them, their place on the shortlist, and their part of the
 * counts. The people left are lettered again in the order they were judged, so the picture reads Candidate A, B, C.
 *
 * It only makes sense when taking someone out leaves the rest of the story true. `honest` says whether it does: a real
 * person who made the shortlist could have kept a sample student who also cleared the bar off it, and that person
 * would then be missing from the shortlist shown.
 *
 * Pure, so the check page and a script that writes a local file can share it.
 */
import { studentAlias, type Recording, type Step } from "@/core/recording";

const candidate = (i: number) => studentAlias(i).replace(/^Student /, "Candidate ");

export function sampleOnly(rec: Recording): { rec: Recording; removed: number; honest: boolean } {
  const out = new Set(rec.people.filter((p) => !p.isSample).map((p) => p.alias));
  if (!out.size) return { rec, removed: 0, honest: true };

  const shortlist = rec.steps.findLast((s) => s.kind === "shortlist");
  const listed = shortlist?.kind === "shortlist" ? shortlist.aliases : [];
  // Who cleared the bar but missed the shortlist. If a real person held a place, one of them might have had it.
  const cleared = rec.steps.filter((s) => s.kind === "judged" && s.clears && !out.has(s.alias) && !listed.includes(s.alias)).length;
  const honest = !listed.some((a) => out.has(a)) || cleared === 0;

  // New letters, in the order people were first judged.
  const order: string[] = [];
  for (const s of rec.steps) if ("alias" in s && !out.has(s.alias) && !order.includes(s.alias)) order.push(s.alias);
  for (const p of rec.people) if (!out.has(p.alias) && !order.includes(p.alias)) order.push(p.alias);
  const letter = new Map(order.map((a, i) => [a, candidate(i)]));
  const re = (a: string) => letter.get(a) ?? a;

  const n = out.size;
  const steps: Step[] = [];
  for (const s of rec.steps) {
    if ("alias" in s) {
      if (out.has(s.alias)) continue;
      steps.push({ ...s, alias: re(s.alias) });
    } else if (s.kind === "shortlist") steps.push({ ...s, aliases: s.aliases.filter((a) => !out.has(a)).map(re) });
    else if (s.kind === "role") steps.push({ ...s, pool: Math.max(0, s.pool - n) });
    else if (s.kind === "filter") steps.push({ ...s, eligible: Math.max(0, s.eligible - n) });
    else if (s.kind === "retrieval") steps.push({ ...s, considered: Math.max(0, s.considered - n), kept: Math.max(0, s.kept - n) });
    // The closing message counts everyone, so it goes.
    else if (s.kind === "end") steps.push({ ...s, message: null });
    else steps.push(s);
  }
  return {
    rec: {
      ...rec,
      pool: Math.max(0, rec.pool - n),
      people: rec.people.filter((p) => !out.has(p.alias)).map((p) => ({ ...p, alias: re(p.alias) })),
      steps,
      notes: [...rec.notes, `${n === 1 ? "One real student was" : `${n} real students were`} taken out, so this shows only sample students.`],
    },
    removed: n,
    honest,
  };
}
