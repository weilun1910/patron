/**
 * The public form of a recording (src/core/public-recording.ts): what the homepage may ship to any browser. Pure: no
 * database, no model. The database-side checks for a search (publicSearchProblems) are in recorder.test.ts.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NotPublic, PUBLIC_RUN_ID, PUBLIC_STUDENT_ID, publicRecording } from "../../src/core/public-recording";
import { nameTerms, type RecCited, type RecPerson, type Recording, type Step } from "../../src/core/recording";

afterEach(() => vi.unstubAllEnvs());

function profile(over: Partial<Recording> = {}): Recording {
  return {
    version: 1,
    kind: "profile",
    runId: "run_profile_1",
    status: "done",
    startedAt: "2026-12-09T14:14:00.000Z",
    finishedAt: "2026-12-09T14:15:40.000Z",
    ms: 100_000,
    student: { studentId: "stu_quinn-zephyrine", name: "Quinn Zephyrine", alias: "Student A", isSample: true, terms: nameTerms({ name: "Quinn Zephyrine", email: "qzeph@yale.edu", handles: ["quinnz"] }) },
    startup: null,
    role: null,
    people: [],
    sources: [{ id: "src_1", kind: "github_repo", title: "ledger", private: false }],
    pool: 0,
    steps: [
      { kind: "start", at: 0 },
      { kind: "source", at: null, sourceId: "src_1" },
      { kind: "artifact", at: null, artifact: { id: "art_1", sourceId: "src_1", kind: "repo", title: "ledger", trust: "verified" } },
      { kind: "quote", at: null, quote: { id: "ev_1", artifactId: "art_1", sourceId: "src_1", claim: "Imports bank feeds nightly", quote: "First it imports bank feeds every night.", where: "README", kind: "built", trust: "verified", status: "done", actor: "student", workId: "n_1", code: false } },
      { kind: "source.done", at: null, sourceId: "src_1", quotes: 1, unchanged: false, failed: null },
      { kind: "grouping", at: null, quotes: 1 },
      { kind: "node", at: null, node: { id: "n_1", type: "project", label: "Ledger", summary: "A bookkeeping app.", visible: true, signalKey: null }, evidenceIds: ["ev_1"] },
      { kind: "summary", at: null },
      { kind: "end", at: 100_000, ok: true, message: null },
    ],
    notes: [],
    ...over,
  };
}

const quinn: RecPerson = { studentId: "stu_quinn-zephyrine", name: "Quinn Zephyrine", alias: "Candidate A", isSample: true, terms: nameTerms({ name: "Quinn Zephyrine", email: "qzeph@yale.edu", handles: ["quinnz"] }) };
const rowan: RecPerson = { studentId: "stu_rowan-alder", name: "Rowan Alder", alias: "Candidate B", isSample: true, terms: nameTerms({ name: "Rowan Alder", email: "ralder@yale.edu", handles: ["rowanalder"] }) };

const cited = (over: Partial<RecCited> = {}): RecCited => ({ evidenceId: "ev_q1", quote: "quinnz wrote the nightly import, Quinn says.", claim: "Quinn built the importer", where: "quinnz/ledger/src/import.ts", from: "quinnz/ledger", trust: "verified", code: true, private: false, ...over });

function search(over: Partial<Recording> = {}, people: RecPerson[] = [quinn, rowan], cite: RecCited = cited()): Recording {
  const steps: Step[] = [
    { kind: "role", at: 0, requirements: [{ id: "r1", text: "Has built data pipelines that ran on a schedule", kind: "must", weight: 3 }], pool: 4 },
    { kind: "filter", at: 10, eligible: 3, left: [{ reason: "Not open to this kind of role", count: 1 }] },
    { kind: "retrieval", at: 20, considered: 3, kept: 2 },
    { kind: "judging", at: 30, alias: "Candidate A" },
    { kind: "level", at: 40, alias: "Candidate A", requirementId: "r1", level: 3, note: "Quinn Zephyrine's importer runs every night.", cited: [cite] },
    { kind: "judged", at: 50, alias: "Candidate A", clears: true, shortOn: [] },
    { kind: "judging", at: 60, alias: "Candidate B" },
    { kind: "level", at: 70, alias: "Candidate B", requirementId: "r1", level: 1, note: "Rowan scheduled one job.", cited: [] },
    { kind: "judged", at: 80, alias: "Candidate B", clears: false, shortOn: ["r1"] },
    { kind: "second_look", at: 90, alias: "Candidate B", lifted: [{ requirementId: "r1", level: 2, passage: "rowanalder set up the cron job for the whole lab.", cited: [cited({ evidenceId: "ev_r1", quote: "Rowan Alder set up cron.", claim: "Set up cron", where: "rowanalder/lab-tools/cron.md", from: "lab-tools" })] }], clears: false },
    { kind: "shortlist", at: 100, aliases: ["Candidate A"] },
    { kind: "end", at: 110, ok: true, message: null },
  ];
  return {
    version: 1,
    kind: "search",
    runId: "run_search_1",
    status: "done",
    startedAt: "2026-12-09T15:00:00.000Z",
    finishedAt: "2026-12-09T15:00:01.400Z",
    ms: 1400,
    student: null,
    startup: { id: "su_letta", name: "Letta", isSample: true, copy: false },
    role: { id: "role_letta_data", title: "Data Engineer" },
    people,
    sources: [],
    pool: 4,
    steps,
    notes: ["This search kept no step-by-step timings, so the steps follow its results in rank order."],
    ...over,
  };
}

describe("a public profile build", () => {
  it("keeps the work and the sample's name, and drops the masking words and ids", () => {
    const out = publicRecording(profile());
    expect(out.student).toEqual({ studentId: PUBLIC_STUDENT_ID, name: "Quinn Zephyrine", alias: "Student A", isSample: true, terms: [] });
    expect(out.runId).toBe(PUBLIC_RUN_ID);
    expect(out.steps).toEqual(profile().steps);
    const json = JSON.stringify(out);
    expect(json).not.toContain("stu_quinn-zephyrine");
    expect(json).not.toContain("run_profile_1");
    expect(json).not.toContain("qzeph");
    // Its own output passes again unchanged, which is what the homepage does with the saved file.
    expect(publicRecording(out)).toEqual(out);
  });

  it("refuses a real student's build unless allowReal is passed on purpose", () => {
    const real = profile({ student: { ...profile().student!, isSample: false } });
    expect(() => publicRecording(real)).toThrow(NotPublic);
    expect(() => publicRecording(real)).toThrow(/real student/);
    const out = publicRecording(real, { allowReal: true });
    expect(out.student).toMatchObject({ name: "Quinn Zephyrine", isSample: false, terms: [], studentId: PUBLIC_STUDENT_ID });
  });

  it("refuses a profile build carrying a search step", () => {
    const steps = [...profile().steps];
    steps.splice(-1, 0, { kind: "level", at: null, alias: "Candidate A", requirementId: "r1", level: 2, note: "x", cited: [] });
    expect(() => publicRecording(profile({ steps }))).toThrow(/"level" step/);
  });

  it("refuses a profile build with search data, a private repo, or one that didn't finish", () => {
    expect(() => publicRecording(profile({ people: [quinn] }))).toThrow(/search data/);
    expect(() => publicRecording(profile({ pool: 3 }))).toThrow(/search data/);
    expect(() => publicRecording(profile({ sources: [{ id: "src_1", kind: "github_repo", title: "Private repo", private: true }] }))).toThrow(/private repo/);
    expect(() => publicRecording(profile({ status: "running" }))).toThrow(/still going/);
    expect(() => publicRecording(profile({ status: "failed" }))).toThrow(/failed/);
    expect(() => publicRecording({ hello: "world" })).toThrow(/isn't a recording/);
    const steps = [...profile().steps];
    steps.splice(-1, 0, { kind: "suggestion", at: null, title: "New work found in a private repo", change: "new_work", private: true });
    expect(() => publicRecording(profile({ kind: "recheck", steps }))).toThrow(/private repo/);
  });

  it("refuses a file that names a blocked term", () => {
    vi.stubEnv("PATRON_PRIVATE_TERMS", "Halcyonbrook");
    const steps = profile().steps.map((s) => (s.kind === "node" ? { ...s, node: { ...s.node, label: "Halcyonbrook ledger" } } : s));
    expect(() => publicRecording(profile({ steps }))).toThrow(/blocked term/);
    expect(() => publicRecording(profile({ steps }))).not.toThrow(/Halcyonbrook/);
  });
});

describe("a public search", () => {
  it("passes for a sample startup with only sample students, as aliases with no name, handle or id left", () => {
    const out = publicRecording(search());
    expect(out.people).toEqual([
      { studentId: "person-1", name: "Candidate A", alias: "Candidate A", isSample: true, terms: [] },
      { studentId: "person-2", name: "Candidate B", alias: "Candidate B", isSample: true, terms: [] },
    ]);
    const json = JSON.stringify(out).toLowerCase();
    for (const word of ["quinn", "zephyrine", "quinnz", "qzeph", "rowan", "alder", "rowanalder", "ralder", "stu_", "run_search_1"]) expect(json).not.toContain(word);
    // The words that named them are replaced in the text itself, with their alias.
    const level = out.steps.find((s) => s.kind === "level" && s.alias === "Candidate A");
    expect(level?.kind === "level" && level.note).toBe("Candidate A's importer runs every night.");
    expect(level?.kind === "level" && level.cited[0]).toMatchObject({ quote: "Candidate A wrote the nightly import, Candidate A says.", where: "Candidate A/ledger/src/import.ts", from: "Candidate A/ledger" });
    const look = out.steps.find((s) => s.kind === "second_look");
    expect(look?.kind === "second_look" && look.lifted[0].passage).toBe("Candidate B set up the cron job for the whole lab.");
    // The startup, the role and its requirements stay as recorded.
    expect(out.startup?.name).toBe("Letta");
    expect(out.role?.title).toBe("Data Engineer");
    const role = out.steps[0];
    expect(role.kind === "role" && role.requirements[0].text).toBe("Has built data pipelines that ran on a schedule");
    expect(publicRecording(out)).toEqual(out);
  });

  it("refuses a search with one real student in it, and has no allowReal", () => {
    expect(() => publicRecording(search({}, [quinn, { ...rowan, isSample: false }]))).toThrow(/real student/);
    expect(() => publicRecording(search(), { allowReal: true })).toThrow(/allowReal/);
  });

  it("refuses a search in a visitor's copy, or by a real startup", () => {
    expect(() => publicRecording(search({ startup: { id: "su_copy", name: "Letta", isSample: false, copy: true } }))).toThrow(/visitor's copy/);
    expect(() => publicRecording(search({ startup: { id: "su_real", name: "Acme", isSample: false, copy: false } }))).toThrow(/real startup/);
  });

  it("refuses a search citing private evidence", () => {
    expect(() => publicRecording(search({}, undefined, cited({ quote: "", claim: "", where: "", from: "Private repo", private: true })))).toThrow(/private repo/);
    // An older recording without the flag is caught by its label.
    expect(() => publicRecording(search({}, undefined, cited({ quote: "", claim: "", where: "", from: "Private repo", private: undefined })))).toThrow(/private repo/);
  });

  it("refuses a search that names someone it doesn't list, or one that didn't finish", () => {
    expect(() => publicRecording(search({}, [quinn]))).toThrow(/Candidate B/);
    expect(() => publicRecording(search({ status: "running" }))).toThrow(/still going/);
  });
});

describe("the homepage's saved file", () => {
  it("is already in public form: a sample's finished build, with no masking words or ids", () => {
    const file = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../../src/components/home/replay/sample-build.json"), "utf8"));
    const out = publicRecording(file);
    expect(out).toEqual(file);
    expect(out.student?.isSample).toBe(true);
    expect(out.student?.terms).toEqual([]);
  });
});
