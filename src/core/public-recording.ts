/**
 * The public form of a recording: a copy safe to ship to any visitor's browser, for the homepage band. A recording
 * (src/core/recording.ts) is admin data. It holds the masking words for every student in it, their ids, and for a
 * search the evidence about people who never made the shortlist. Masking in the player only hides words on screen;
 * whatever is in the props reaches the browser. So anything public goes through publicRecording first, which either
 * returns a narrower copy or throws NotPublic with a plain reason.
 *
 * A profile build or re-check may go public when it finished, read no private repo, holds only profile steps and no
 * search data, and is a sample student's, unless the caller passes `{ allowReal: true }` on purpose.
 *
 * A search may go public only when it finished, everyone in it is a sample student, the startup is a sample and not a
 * visitor's copy, and nothing in it came from a private repo. There is no allowReal for a search. Each person becomes
 * their alias: name, masking words and id go, and the words that would name them are replaced in the text of their
 * work itself. The startup, the role and its requirements stay as recorded.
 *
 * What a recording can't show (who else was in a search's pool, who owns a cited quote) is checked against the
 * database by publicSearchProblems in src/server/recorder.ts before `npm run record -- --public` writes a file.
 *
 * Pure, so the homepage runs it on the saved file at import and a wrong file fails the build, not the visitor.
 * Running it on its own output gives the same output.
 */
import { clearBlockedTerms, PRIVATE_SOURCE_TYPE } from "./private-evidence";
import { Recording, type RecCited, type RecPerson, type Step } from "./recording";

export class NotPublic extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotPublic";
  }
}

/** The run id a public recording carries. The player doesn't read it. */
export const PUBLIC_RUN_ID = "public";
/** The student id a public profile carries. The player doesn't read it. */
export const PUBLIC_STUDENT_ID = "student";
/** The id of the nth person in a public search, from 1. Stable within one file. */
export const publicPersonId = (n: number) => `person-${n}`;

const PROFILE_STEPS = new Set<Step["kind"]>(["start", "source", "artifact", "quote", "source.done", "grouping", "node", "edge", "summary", "suggestion", "end"]);
const SEARCH_STEPS = new Set<Step["kind"]>(["role", "filter", "retrieval", "judging", "level", "judged", "second_look", "explain", "shortlist", "end"]);

/** Fields that hold ids or fixed words, not text anyone wrote. The blocked-term check skips them. */
const NOT_TEXT = new Set(["version", "kind", "runId", "status", "startedAt", "finishedAt", "id", "sourceId", "artifactId", "workId", "studentId", "evidenceId", "evidenceIds", "requirementId", "shortOn", "trust", "actor", "type", "signalKey", "alias", "aliases"]);
const notText = (_path: string, key: string, parent: unknown) => NOT_TEXT.has(key) || ((key === "from" || key === "to") && (parent as { kind?: string } | null)?.kind === "edge");

const isPrivateCite = (c: RecCited) => c.private === true || c.from === PRIVATE_SOURCE_TYPE;

/**
 * The public copy of a recording, or NotPublic with the reason it can't be one. `input` may be the parsed JSON of a
 * file. `allowReal` lets a real student's profile build through; it is never allowed for a search.
 */
export function publicRecording(input: unknown, opts: { allowReal?: boolean } = {}): Recording {
  const parsed = Recording.safeParse(input);
  if (!parsed.success) throw new NotPublic(`This isn't a recording Patron can play: ${parsed.error.issues[0]?.message ?? "it doesn't match the format"}.`);
  const rec = structuredClone(parsed.data);
  if (rec.status !== "done") throw new NotPublic(`This run ${rec.status === "running" ? "is still going" : "failed"}. Only a finished run can be public.`);
  const out = rec.kind === "search" ? publicSearch(rec, opts) : publicProfile(rec, opts);

  // The last check, on the whole result: no blocked term anywhere. A public file is tracked, so it fails loudly.
  const blocked = clearBlockedTerms(out, notText);
  if (blocked.fixed.length) throw new NotPublic(`This recording names a blocked term in ${blocked.fixed.length === 1 ? "one field" : `${blocked.fixed.length} fields`} (${blocked.fixed.slice(0, 4).join(", ")}).`);
  return Recording.parse(out);
}

function publicProfile(rec: Recording, opts: { allowReal?: boolean }): Recording {
  const stu = rec.student;
  if (!stu) throw new NotPublic("This profile build has no student in it.");
  if (!stu.isSample && !opts.allowReal) throw new NotPublic("This is a real student's profile build. Only a sample student's can be public, unless you pass allowReal on purpose.");
  if (rec.people.length || rec.role || rec.startup || rec.pool) throw new NotPublic("This profile build carries search data (people, a role, a startup or a pool).");
  const odd = rec.steps.find((s) => !PROFILE_STEPS.has(s.kind));
  if (odd) throw new NotPublic(`This profile build has a "${odd.kind}" step, which only a search has.`);
  const privateSources = new Set(rec.sources.filter((s) => s.private).map((s) => s.id));
  if (privateSources.size) throw new NotPublic("This profile build read a private repo. A recording with a private repo in it can't be public.");
  const known = new Set(rec.sources.map((s) => s.id));
  for (const s of rec.steps) {
    const sourceId = s.kind === "quote" ? s.quote.sourceId : s.kind === "artifact" ? s.artifact.sourceId : s.kind === "source" || s.kind === "source.done" ? s.sourceId : null;
    if (sourceId !== null && !known.has(sourceId)) throw new NotPublic("This profile build has a step from a source it doesn't list, so it can't be checked.");
    if (s.kind === "artifact" && s.artifact.title === PRIVATE_SOURCE_TYPE) throw new NotPublic("This profile build has something read in a private repo.");
    if (s.kind === "suggestion" && s.private) throw new NotPublic("This re-check suggests a change found in a private repo.");
  }
  return {
    ...rec,
    runId: PUBLIC_RUN_ID,
    student: { ...stu, studentId: PUBLIC_STUDENT_ID, terms: [] },
    people: [],
    startup: null,
    role: null,
    pool: 0,
  };
}

function publicSearch(rec: Recording, opts: { allowReal?: boolean }): Recording {
  if (opts.allowReal) throw new NotPublic("A search can't be made public with a real student in it, so allowReal doesn't apply to one.");
  if (!rec.startup || !rec.role) throw new NotPublic("This search has no startup or role in it.");
  if (rec.startup.copy) throw new NotPublic("This search ran in a visitor's copy of a sample startup. Only a search by a sample startup itself can be public.");
  if (!rec.startup.isSample) throw new NotPublic("This search is a real startup's. Only a sample startup's search can be public.");
  if (rec.student || rec.sources.length) throw new NotPublic("This search carries profile data (a student or sources).");
  const odd = rec.steps.find((s) => !SEARCH_STEPS.has(s.kind));
  if (odd) throw new NotPublic(`This search has a "${odd.kind}" step, which only a profile build has.`);
  const real = rec.people.filter((p) => !p.isSample);
  if (real.length) throw new NotPublic(`This search judged ${real.length === 1 ? "a real student" : `${real.length} real students`}. A search with any real student in it can never be public.`);

  // Everyone a step names must be someone the search lists, or their words can't be checked.
  const aliases = new Set(rec.people.map((p) => p.alias));
  for (const s of rec.steps) {
    const named = "alias" in s ? [s.alias] : s.kind === "shortlist" ? s.aliases : [];
    for (const a of named) if (!aliases.has(a)) throw new NotPublic(`This search names ${a} in a step but doesn't list who that is, so their words can't be checked.`);
    const cited = s.kind === "level" ? s.cited : s.kind === "second_look" ? s.lifted.flatMap((l) => l.cited) : [];
    if (cited.some(isPrivateCite)) throw new NotPublic("This search cites evidence from a private repo. A recording with private evidence in it can't be public.");
  }

  // The words that name each person, replaced with their alias in the text itself. A word two people share becomes
  // "someone". The list stays here and is never written out.
  const swap = swapper(rec.people);
  const people: RecPerson[] = rec.people.map((p, i) => ({ studentId: publicPersonId(i + 1), name: p.alias, alias: p.alias, isSample: true, terms: [] }));
  const cite = (c: RecCited): RecCited => ({ ...c, quote: swap(c.quote), claim: swap(c.claim), where: swap(c.where), from: swap(c.from) });
  const steps: Step[] = rec.steps.map((s) => {
    switch (s.kind) {
      case "level":
        return { ...s, note: swap(s.note), cited: s.cited.map(cite) };
      case "second_look":
        return { ...s, lifted: s.lifted.map((l) => ({ ...l, passage: swap(l.passage), cited: l.cited.map(cite) })) };
      case "end":
        return { ...s, message: s.message === null ? null : swap(s.message) };
      default:
        return s;
    }
  });
  const out: Recording = {
    ...rec,
    runId: PUBLIC_RUN_ID,
    startup: { ...rec.startup, id: "startup" },
    role: { ...rec.role, id: "role" },
    people,
    steps,
    notes: rec.notes.map(swap),
  };

  // Check the swap took: no name, masking word or id of anyone in the search is left in what came from their work.
  // `people` was rebuilt from aliases above. The startup and the role are the founder's words and stay as recorded,
  // so they aren't part of this check.
  const theirs = JSON.stringify({ steps: out.steps.map((s) => (s.kind === "role" ? { ...s, requirements: [] } : s)), notes: out.notes });
  for (const p of rec.people) {
    if (theirs.includes(p.studentId)) throw new NotPublic(`A student id is still in this search after making it public.`);
    if (p.terms.length && swapper([{ ...p, alias: "" }])(theirs) !== theirs) throw new NotPublic(`A word that names ${p.alias} is still in this search after making it public.`);
  }
  return out;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * A function that replaces, in any text, each person's masking words (their name, its parts, handles, email's local
 * part) with their alias: whole words, any case, longest first. A word two people share becomes "someone".
 */
function swapper(people: RecPerson[]): (text: string) => string {
  const to = new Map<string, string>();
  for (const p of people)
    for (const t of p.terms) {
      if (t.trim().length < 3) continue;
      const k = t.toLowerCase();
      to.set(k, to.has(k) && to.get(k) !== p.alias ? "someone" : p.alias);
    }
  if (!to.size) return (text) => text;
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(${[...to.keys()].sort((a, b) => b.length - a.length).map(escapeRe).join("|")})(?![\\p{L}\\p{N}])`, "giu");
  return (text) => (text ? text.replace(re, (m) => to.get(m.toLowerCase()) ?? "someone") : text);
}
