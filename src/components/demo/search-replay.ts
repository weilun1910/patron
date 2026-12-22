import { RECORDING_VERSION, type Recording, type Step } from "@/core/recording";
import { STARTUP } from "../home/sample";
import { founderCard } from "./anonymous";
import type { DemoSearch } from "./parts";
import type { PostedRole } from "./state";

/** The graph can show the size of the search, but only the shortlist gets paths. Even after
 * an intro, these are the founder's anonymous summaries. No source text goes into the player. */
export function demoSearchRecording({ id, title }: Pick<PostedRole, "id" | "title">, search: DemoSearch, startup: string = STARTUP.name): Recording {
  const { read: pool, requirements } = search;
  const cards = search.shortlist.map(founderCard);
  const aliases = cards.map((card) => card.alias);
  const steps: Step[] = [
    { kind: "role", at: null, pool, requirements: requirements.map(({ id, text, kind, weight }) => ({ id, text, kind, weight })) },
    { kind: "filter", at: null, eligible: pool, left: [] },
  ];
  for (const { alias, levels } of cards) {
    steps.push({ kind: "judging", at: null, alias });
    for (const { id } of requirements) {
      const result = levels.find((l) => l.requirementId === id);
      if (result) steps.push({ kind: "level", at: null, alias, requirementId: id, level: result.level, note: result.note, cited: [] });
    }
    steps.push({ kind: "judged", at: null, alias, clears: true, shortOn: [] });
  }
  steps.push({ kind: "shortlist", at: null, aliases }, { kind: "end", at: null, ok: true, message: null });
  return {
    version: RECORDING_VERSION,
    kind: "search",
    shortlistOnly: true,
    runId: "demo-search",
    status: "done",
    startedAt: "",
    finishedAt: null,
    ms: null,
    student: null,
    startup: { id: "demo-startup", name: startup, isSample: true, copy: false },
    role: { id, title },
    people: aliases.map((alias) => ({ studentId: alias, name: alias, alias, isSample: true, terms: [] })),
    sources: [],
    pool,
    steps,
    notes: [],
  };
}
