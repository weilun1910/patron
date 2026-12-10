import { z } from "zod";
import { Stage } from "./types";

const nameError = "Add your company's name.";
const shortLine = "Say what you do in a few words.";
const fields = z.strictObject({
  name: z.string({ error: nameError }).trim().min(1, nameError),
  oneLiner: z.string({ error: shortLine }).trim().min(8, shortLine).max(140, "Keep the description to 140 characters."),
  stage: Stage,
});
const patch = fields.partial();
export type StartupDetailPatch = z.infer<typeof patch>;

function checked<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  if (issue.path[0] === "stage") throw new Error("Choose a startup stage.");
  if (!issue.path.length) throw new Error("Only the name, description and stage can be edited.");
  throw new Error(issue.message);
}

export const startupDetails = (input: unknown) => checked(fields, input);
export function startupDetailPatch(input: unknown): StartupDetailPatch {
  const changes = checked(patch, input);
  if (Object.values(changes).every((value) => value === undefined)) throw new Error("Choose a detail to change.");
  return changes;
}
