/**
 * Match run events, validated against a strict schema before they are stored: aliases, counts and scores only.
 * An event that fails validation is dropped (and logged), never stored.
 */
import { z } from "zod";

const alias = z.string().regex(/^Candidate [A-Z]{1,2}$/);
const count = z.number().int().min(0);
const pct = z.number().min(0).max(100);

export const MATCH_EVENT_SCHEMAS: Record<string, z.ZodType<Record<string, unknown>>> = {
  "run.started": z.object({ kind: z.literal("match"), roleId: z.string().regex(/^[a-z]+_[a-z0-9]+$/), pool: count }).strict(),
  "filter.applied": z.object({ eligible: count, filteredBy: z.record(z.string().regex(/^[a-z_]+$/), count) }).strict(),
  "retrieval.done": z.object({ considered: count, kept: count }).strict(),
  "candidate.judging": z.object({ alias }).strict(),
  "candidate.judged": z.object({ alias, workFit: pct, mutualFit: pct.nullable(), score: pct }).strict(),
  // A near miss being read again. If a requirement is raised, a second "candidate.judged" follows with the new numbers.
  "candidate.second_look": z.object({ alias }).strict(),
  "explain.writing": z.object({ alias }).strict(),
  "shortlist.ready": z.object({ candidateIds: z.array(z.string().regex(/^cand_[a-z0-9]+$/)), shortlisted: count }).strict(),
  "run.finished": z.object({ shortlisted: count, judged: count, costUsd: z.number().min(0), ms: count }).strict(),
  "run.failed": z.object({ message: z.string().max(300) }).strict(),
};

export function validateMatchEvent(type: string, data: Record<string, unknown>): { ok: true } | { ok: false; error: string } {
  const schema = MATCH_EVENT_SCHEMAS[type];
  if (!schema) return { ok: false, error: `unknown match event type ${type}` };
  const r = schema.safeParse(data);
  return r.success ? { ok: true } : { ok: false, error: r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
}

/** Wraps a raw event writer so only valid match events are stored. */
export function strictMatchEmitter(runId: string, write: (runId: string, type: string, data: Record<string, unknown>) => Promise<void>) {
  return async (type: string, data: Record<string, unknown>) => {
    const v = validateMatchEvent(type, data);
    if (!v.ok) {
      console.error(`[match] dropped invalid event ${type}: ${v.error}`);
      return;
    }
    await write(runId, type, data);
  };
}
