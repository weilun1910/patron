/** Where a company's notes go in a search, and who they reach. Pure: no database, stubbed model. */
import { createHash } from "node:crypto";
import { getTableColumns } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { learningNotes } from "../../src/db/schema/matching";
import { notesForRole } from "../../src/learning/notes";
import { buildJudgeInput, runPipeline } from "../../src/match/pipeline";
import { COMPANY_NOTES_LEAD } from "../../src/match/prompts";
import { designer, lookCtx, lookStub, pinCtx, pinRetrieval, pinStudent } from "./helpers";

const sha = (x: string) => createHash("sha256").update(x).digest("hex");
const role = {
  id: "role_a",
  spec: {
    requirements: [
      { id: "r1", text: "Has built data pipelines that ran on a schedule", kind: "must" as const, weight: 3, evidenceHint: "" },
      { id: "r2", text: "Has shipped a product that real people used", kind: "nice" as const, weight: 2, evidenceHint: "" },
    ],
  },
};
let seq = 0;
const note = (p: Partial<Parameters<typeof notesForRole>[0][number]>) => ({
  id: `note_${String(++seq).padStart(2, "0")}`,
  roleId: "role_a",
  requirementId: null,
  requirementText: null,
  text: "This founder doesn't count a class project as shipped unless people outside the class used it.",
  sources: [{ kind: "feedback", id: "fb_1" }],
  createdAt: new Date(Date.UTC(2026, 11, 9, 0, seq)),
  kind: "reading",
  status: "on",
  ...p,
});

describe("where a company's notes go", () => {
  it("puts a same-role note under its requirement while the requirement still says the same thing", () => {
    const n = [
      note({ requirementId: "r1", requirementText: "Has built data pipelines that ran on a schedule", text: "Under r1." }),
      note({ requirementId: "r2", requirementText: "Has shipped a product", text: "r2 was edited since." }),
      note({ requirementId: "r9", requirementText: "Gone", text: "r9 was removed." }),
      note({ text: "No requirement." }),
      note({ roleId: "role_b", requirementId: "r1", requirementText: "Has built data pipelines that ran on a schedule", text: "Another role." }),
      note({ roleId: null, text: "A deleted role." }),
      note({ status: "off", text: "Switched off." }),
      note({ kind: "missing", status: "open", text: "A suggestion." }),
    ];
    const out = notesForRole(n, role);
    expect(out.feedback).toEqual([
      { requirementId: "r1", reason: "Under r1.", sample: false },
      { requirementId: null, reason: "r2 was edited since.", sample: false },
      { requirementId: null, reason: "r9 was removed.", sample: false },
      { requirementId: null, reason: "No requirement.", sample: false },
    ]);
    expect(out.companyNotes).toEqual([
      { text: "Another role.", sample: false },
      { text: "A deleted role.", sample: false },
    ]);
    expect(out.ids).toHaveLength(6);
  });

  it("orders notes by when they were made, then by id, whatever order they come in", () => {
    const at = new Date(Date.UTC(2026, 11, 9));
    const a = note({ id: "note_b", roleId: "role_b", text: "B", createdAt: at });
    const b = note({ id: "note_a", roleId: "role_b", text: "A", createdAt: at });
    const c = note({ id: "note_0", roleId: "role_b", text: "Earlier", createdAt: new Date(at.getTime() - 1000) });
    expect(notesForRole([a, b, c], role).companyNotes.map((x) => x.text)).toEqual(["Earlier", "A", "B"]);
  });

  it("marks a note the seed made up as sample", () => {
    const out = notesForRole([note({ roleId: "role_b", sources: [{ kind: "seed", id: "seed_1" }] })], role);
    expect(out.companyNotes[0].sample).toBe(true);
  });

  it("has no student column, so a note can't follow a student anywhere", () => {
    expect(Object.keys(getTableColumns(learningNotes)).filter((k) => /student/i.test(k))).toEqual([]);
  });
});

describe("what the judge reads", () => {
  const s = pinStudent();
  const base = buildJudgeInput(pinCtx, s, pinRetrieval(s)).prompt;
  const TEXT = "This founder doesn't count a benchmark as measured unless it compares against a named baseline.";

  it("reads a company's notes after the role's feedback and before the evidence", () => {
    const p = buildJudgeInput({ ...pinCtx, companyNotes: [{ text: TEXT, sample: false }] }, s, pinRetrieval(s)).prompt;
    const at = p.indexOf(COMPANY_NOTES_LEAD);
    expect(at).toBeGreaterThan(p.indexOf("Prefer people who wrote the code themselves"));
    expect(at).toBeLessThan(p.indexOf("Candidate's evidence (anonymous):"));
    expect(p).toContain(`${COMPANY_NOTES_LEAD}\n- ${TEXT}\n`);
    // Taking the block out gives back the prompt with no notes, byte for byte.
    expect(p.replace(`\n${COMPANY_NOTES_LEAD}\n- ${TEXT}\n`, "")).toBe(base);
  });

  it("reads notes the seed made up only for sample students, so a real student's prompt is the same as with no notes", () => {
    const ctx = { ...pinCtx, feedback: [...pinCtx.feedback, { requirementId: "r1", reason: "A made-up line", sample: true }], companyNotes: [{ text: TEXT, sample: true }] };
    const real = buildJudgeInput(ctx, s, pinRetrieval(s)).prompt;
    expect(sha(real)).toBe(sha(base));
    const sample = buildJudgeInput(ctx, { ...s, isSample: true }, pinRetrieval(s)).prompt;
    expect(sample).toContain(TEXT);
    expect(sample).toContain("A made-up line");
  });

  it("gives two students with the same work the same notes, whatever their names", () => {
    const ctx = { ...pinCtx, companyNotes: [{ text: TEXT, sample: false }] };
    const other = { ...s, name: "Robin Avery", email: "robin@example.edu", nameTerms: ["Robin", "Avery"] };
    const block = (p: string) => p.slice(p.indexOf(COMPANY_NOTES_LEAD), p.indexOf("Candidate's evidence (anonymous):"));
    expect(block(buildJudgeInput(ctx, other, pinRetrieval(other)).prompt)).toBe(block(buildJudgeInput(ctx, s, pinRetrieval(s)).prompt));
  });

  it("gives the second look the same company notes, filtered the same way", async () => {
    const run = async (isSample: boolean) => {
      const { ai, looks } = lookStub();
      const d = designer("stu_tok", "Tess Arden", "teal");
      await runPipeline(lookCtx([{ ...d, isSample }], { companyNotes: [{ text: TEXT, sample: true }, { text: "A real note.", sample: false }] }), { ai, emit: async () => {} });
      return looks[0].prompt;
    };
    const real = await run(false);
    expect(real).toContain(`${COMPANY_NOTES_LEAD}\n- A real note.`);
    expect(real).not.toContain(TEXT);
    expect(await run(true)).toContain(`- ${TEXT}\n- A real note.`);
  });
});
