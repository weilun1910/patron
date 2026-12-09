/**
 * The made-up founder reasons the seed gives about sample students, with the notes Patron keeps from each
 * (fixtures/learning/sample-notes.json). Read by the seed and the tests only.
 */
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { Requirement } from "../core/types";
import { NoteOut } from "./writer";

const Reason = z.object({ reason: z.string().min(1), about: z.string().optional(), answer: NoteOut });
const File = z.object({
  shortlist: z.array(Reason.extend({ verdict: z.enum(["would_interview", "not_a_fit"]) })),
  ended: Reason,
  hired: Reason,
  yes: Reason,
});
export type SampleReason = z.infer<typeof Reason>;
export type SampleNotes = z.infer<typeof File>;

export function loadSampleNotes(root = process.cwd()): SampleNotes {
  return File.parse(JSON.parse(fs.readFileSync(path.join(root, "fixtures/learning/sample-notes.json"), "utf8")));
}

/** The requirement a sample reason is tagged to: the first on the role whose text matches its "about", or none. */
export function sampleTag(about: string | undefined, requirements: Requirement[]): string | null {
  if (!about) return null;
  const re = new RegExp(about, "i");
  return requirements.find((q) => re.test(q.text))?.id ?? null;
}
