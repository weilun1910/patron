/** The note writer's checks, with a stubbed model and no database. */
import { describe, expect, it } from "vitest";
import type { Requirement } from "../../src/core/types";
import { BUSY_WHY, DROPPED_WHY, reasonLine, VAGUE_WHY, type FounderNoteView } from "../../src/learning/lines";
import { checkNote, notePrompt, NOTE_SYSTEM, writeNotes, type NoteInput } from "../../src/learning/writer";
import { buildIdentityTerms } from "../../src/match/lint";
import { draft, learnStub } from "./helpers";

const reqs: Requirement[] = [
  { id: "r1", text: "Has built data pipelines that ran on a schedule", kind: "must", weight: 3, evidenceHint: "" },
  { id: "r2", text: "Has shipped a product that real people used", kind: "nice", weight: 2, evidenceHint: "" },
];
const terms = buildIdentityTerms({ name: "Quinn Zephyrine", email: "quinn@example.edu", handles: ["qzeph"], hosts: [], workLabels: ["Ledgerbot"], artifactTitles: [], extra: [] });
const ctx = { requirements: reqs, tag: {}, terms, existingIds: new Set(["note_old"]) };
const GOOD = "This founder doesn't count a class project as shipped unless people outside the class used it.";
const input: NoteInput = {
  roleTitle: "Data Engineer",
  requirements: reqs,
  moment: "ended",
  stage: "interviewed",
  tag: { requirementId: "r2" },
  reason: "Quinn only shipped Ledgerbot to classmates",
  existing: [{ id: "note_old", text: GOOD }],
  nameTerms: ["Quinn", "Zephyrine", "quinn@example.edu"],
  avoid: ["Ledgerbot"],
};

describe("checkNote", () => {
  it("keeps a plain note about a kind of work", () => {
    const r = checkNote(draft({ text: GOOD, requirementId: "r2" }) as never, ctx);
    expect(r).toEqual({ ok: true, note: expect.objectContaining({ kind: "reading", requirementId: "r2", text: GOOD }) });
  });

  it("refuses a note that names the person or their project, so it's written again or dropped", () => {
    for (const text of ["This founder didn't think Quinn had shipped anything people used.", "This founder doesn't count Ledgerbot as shipped work."]) {
      expect(checkNote(draft({ text }) as never, ctx).ok).toBe(false);
    }
  });

  it("refuses a note about who someone is, even when the model wrote it", () => {
    for (const text of ["This founder prefers people who are young and hungry for the work.", "This founder only reads work from top schools as serious."]) {
      const r = checkNote(draft({ text }) as never, ctx);
      expect(r.ok).toBe(false);
    }
  });

  it("refuses a note that isn't one plain sentence starting with This founder", () => {
    for (const text of ["Short.", "They never shipped anything to real users at all, which mattered.", `${GOOD} It also wants tests.`, "x".repeat(260)]) {
      expect(checkNote(draft({ text }) as never, ctx).ok).toBe(false);
    }
  });

  it("drops a requirement the role doesn't have, and the founder's tag wins over the model's", () => {
    const unknown = checkNote(draft({ text: GOOD, requirementId: "r9" }) as never, ctx);
    expect(unknown.ok && unknown.note.requirementId).toBeNull();
    const tagged = checkNote(draft({ text: GOOD, requirementId: "r1" }) as never, { ...ctx, tag: { requirementId: "r2" } });
    expect(tagged.ok && tagged.note.requirementId).toBe("r2");
    const notListed = checkNote(draft({ text: GOOD, requirementId: "r1" }) as never, { ...ctx, tag: { notListed: true } });
    expect(notListed.ok && notListed.note.requirementId).toBeNull();
  });

  it("keeps a repeat only when it names one of this company's notes", () => {
    const known = checkNote(draft({ text: GOOD, repeats: "note_old" }) as never, ctx);
    expect(known.ok && known.note.repeats).toBe("note_old");
    const other = checkNote(draft({ text: GOOD, repeats: "note_elsewhere" }) as never, ctx);
    expect(other.ok && other.note.repeats).toBeNull();
  });

  it("needs a requirement to suggest for a missing note, written like the role's own", () => {
    const text = "This founder needs people who have written tests for data jobs.";
    expect(checkNote(draft({ kind: "missing", text, suggestion: { action: "add", text: "Has written tests for data jobs" } }) as never, ctx)).toMatchObject({ ok: true, note: { suggestion: { action: "add", text: "Has written tests for data jobs" }, requirementId: null } });
    expect(checkNote(draft({ kind: "missing", text, suggestion: { action: "add", text: "Tests" } }) as never, ctx).ok).toBe(false);
    expect(checkNote(draft({ kind: "missing", text, suggestion: { action: "add", text: "Has worked on Ledgerbot" } }) as never, ctx).ok).toBe(false);
  });

  it("only suggests a change the role can still take", () => {
    const text = "This founder treats shipping to real users as essential for this role.";
    expect(checkNote(draft({ kind: "emphasis", text, requirementId: "r2", suggestion: { action: "must", text: null } }) as never, ctx).ok).toBe(true);
    expect(checkNote(draft({ kind: "emphasis", text, requirementId: "r1", suggestion: { action: "must", text: null } }) as never, ctx).ok).toBe(false);
    expect(checkNote(draft({ kind: "emphasis", text, requirementId: "r1", suggestion: { action: "weight", text: null } }) as never, ctx).ok).toBe(false);
  });
});

describe("writeNotes", () => {
  it("never shows the model the person's name or email", () => {
    const p = notePrompt(input);
    expect(p).not.toMatch(/Quinn|Zephyrine|quinn@/);
    expect(p).toContain("What they said: the candidate only shipped Ledgerbot to classmates");
    expect(p).toContain('Never use these words in a note, because they point to the candidate: "Ledgerbot".');
    expect(p).toContain("note_old: " + GOOD);
    expect(NOTE_SYSTEM).not.toMatch(/[^\x00-\x7F]/);
  });

  it("writes a failed note again once with the problem named, then drops it", async () => {
    const { ai, calls, count } = learnStub(() => ({ vague: false, notes: [draft({ text: "This founder didn't think Quinn had shipped anything people used." })] }));
    const out = await writeNotes(ai, input, terms);
    expect(count("learn:note")).toBe(2);
    expect(calls[1].prompt).toContain("Your last answer had problems.");
    expect(out).toEqual({ vague: false, notes: [], dropped: [expect.stringContaining("identifying term")] });
  });

  it("keeps a note that passes after one rewrite", async () => {
    const { ai, count } = learnStub((_p, n) => ({ vague: false, notes: [draft({ text: n === 1 ? "This founder doesn't count Ledgerbot as shipped." : GOOD })] }));
    const out = await writeNotes(ai, input, terms);
    expect(count("learn:note")).toBe(2);
    expect(out.notes.map((n) => n.text)).toEqual([GOOD]);
  });

  it("asks once and writes nothing when the reason is too vague", async () => {
    const { ai, count } = learnStub();
    expect(await writeNotes(ai, { ...input, reason: "Not strong enough" }, terms)).toEqual({ vague: true, notes: [], dropped: [] });
    expect(count("learn:note")).toBe(1);
  });

  it("keeps at most two notes", async () => {
    const { ai } = learnStub(() => ({ vague: false, notes: [draft({ text: GOOD }), draft({ text: GOOD, requirementId: "r2" }), draft({ text: GOOD, requirementId: "r1" })] }));
    expect((await writeNotes(ai, input, terms)).notes).toHaveLength(2);
  });
});

describe("the line under a saved reason", () => {
  const note = (p: Partial<FounderNoteView>): FounderNoteView => ({ id: "n", kind: "reading", direction: "stricter", text: GOOD, status: "on", requirementId: null, requirementText: "Has shipped a product that real people used", suggestion: null, timesSaid: 1, sample: false, edited: false, roleId: "r", roleTitle: "Data Engineer", from: { kind: "feedback", stage: null }, createdAt: new Date().toISOString(), ...p });
  const line = (o: Partial<Parameters<typeof reasonLine>[0]>) => reasonLine({ moment: "pass", reason: "x", usedInMatching: true, why: null, notes: [note({})], ...o });

  it("says what Patron will do, in each case", () => {
    expect(line({})).toBe("Patron will read work this way in your searches from now on.");
    expect(line({ notes: [note({ direction: "broader" })] })).toBe("Patron will count work like this in your searches from now on.");
    expect(line({ repeated: true })).toBe("You've told Patron this before, so it's already using it.");
    expect(line({ notes: [note({ kind: "missing", status: "open", suggestion: { action: "add", text: "Has written tests" } })] })).toBe("Your role doesn't ask for this yet. Add it as a requirement?");
    expect(line({ notes: [note({ kind: "emphasis", status: "open", suggestion: { action: "must", text: null } })] })).toBe('You\'ve said this matters more than a nice to have. Make "Has shipped a product that real people used" a must have?');
    expect(line({ usedInMatching: false, why: VAGUE_WHY, notes: [] })).toContain("couldn't tell which part of their work fell short");
    expect(line({ moment: "yes", usedInMatching: false, why: VAGUE_WHY, notes: [] })).toContain("couldn't tell which part of their work stood out");
    expect(line({ usedInMatching: false, why: DROPPED_WHY, notes: [] })).toBe("Saved. Patron couldn't write a note from this without details that point to this person, so it won't use it.");
    expect(line({ usedInMatching: false, why: BUSY_WHY, notes: [] })).toBe(BUSY_WHY);
    expect(line({ reason: "", usedInMatching: false, notes: [] })).toBe("Saved. Add what was missing in their work and Patron will learn from it.");
    expect(line({ notes: [note({ status: "off" })] })).toBe("Saved. You switched off the note below, so Patron isn't using it.");
  });

  it("uses only plain hyphens and no middle dots", () => {
    const all = [line({}), line({ repeated: true }), line({ usedInMatching: false, why: VAGUE_WHY, notes: [] })].join(" ");
    expect(all).not.toMatch(/[‐-―·]/);
  });
});

describe("the seed's sample notes", () => {
  it("every fixed note passes the writer's own checks, and every reason has the words to tag it", async () => {
    const { loadSampleNotes, sampleTag } = await import("../../src/learning/samples");
    const fx = loadSampleNotes();
    const reqs = [
      { id: "r1", text: "Has shipped software that real users relied on", kind: "must" as const, weight: 3, evidenceHint: "" },
      { id: "r2", text: "Has owned a production system and kept it running", kind: "nice" as const, weight: 2, evidenceHint: "" },
    ];
    const none = { phrases: [], exactTokens: [], looseTokens: [] };
    const all = [...fx.shortlist, fx.ended, fx.hired, fx.yes];
    for (const x of all) {
      expect(x.reason).toMatch(/^[\x20-\x7e]+$/);
      for (const n of x.answer.notes) {
        const r = checkNote({ ...n, appliesTo: n.appliesTo ?? "" } as never, { requirements: reqs, tag: { requirementId: sampleTag(x.about, reqs) }, terms: none, existingIds: new Set() });
        expect(r.ok ? null : r.problem).toBeNull();
      }
    }
    expect(fx.shortlist.map((x) => x.verdict)).toEqual(["would_interview", "not_a_fit", "not_a_fit"]);
    expect(sampleTag(fx.ended.about, reqs)).toBe("r1");
    expect(sampleTag(fx.hired.about, reqs)).toBe("r2");
    expect(sampleTag(undefined, reqs)).toBeNull();
  });
});
