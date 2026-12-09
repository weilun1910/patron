/**
 * The player's picture is laid out from the recording alone: the same recording always gives the same picture, and
 * everything stays on the stage at the sizes the brief asks for (6 sources, 80 quotes, 40 nodes). No database.
 */
import { describe, expect, it } from "vitest";
import { BAND, PHONE, ROOM, layoutProfile, layoutSearch, type Box, type Stage } from "../../src/components/live/layout";
import type { RecNode, RecQuote, Recording, Step } from "../../src/core/recording";

const SOURCES = 6;
const PER_SOURCE = 13;
const WORKS = 9;
const SHOWS = 31;

function busyProfile(): Recording {
  const steps: Step[] = [{ kind: "start", at: null }];
  const sources = Array.from({ length: SOURCES }, (_, i) => ({ id: `src_${i}`, kind: "github_repo" as const, title: `repo-number-${i}`, private: false }));
  for (const s of sources) {
    steps.push({ kind: "source", at: null, sourceId: s.id });
    for (let k = 0; k < PER_SOURCE; k++) {
      const n = Number(s.id.slice(4)) * PER_SOURCE + k;
      const q: RecQuote = { id: `ev_${n}`, artifactId: `art_${s.id}`, sourceId: s.id, claim: `Claim ${n}`, quote: `Quote ${n} about what was built and how.`, where: "README", kind: "built", trust: "verified", status: "done", actor: "student", workId: `work_${n % WORKS}`, code: false };
      steps.push({ kind: "quote", at: null, quote: q });
    }
    steps.push({ kind: "source.done", at: null, sourceId: s.id, quotes: PER_SOURCE, unchanged: false, failed: null });
  }
  steps.push({ kind: "grouping", at: null, quotes: SOURCES * PER_SOURCE });
  const node = (id: string, type: RecNode["type"], label: string, visible = true): RecNode => ({ id, type, label, summary: "", visible, signalKey: null });
  for (let w = 0; w < WORKS; w++) steps.push({ kind: "node", at: null, node: node(`work_${w}`, "project", `A project with a fairly long name, number ${w}`, w < 6), evidenceIds: [] });
  const types: RecNode["type"][] = ["signal", "skill", "interest"];
  for (let s = 0; s < SHOWS; s++) {
    steps.push({ kind: "node", at: null, node: node(`show_${s}`, types[s < 6 ? 0 : s < 26 ? 1 : 2], `Something it shows ${s}`), evidenceIds: [] });
    steps.push({ kind: "edge", at: null, from: `work_${s % WORKS}`, to: `show_${s}`, strength: 0.5, evidenceIds: [] });
  }
  steps.push({ kind: "end", at: 2000, ok: true, message: null });
  return { version: 1, kind: "profile", runId: "run_busy", status: "done", startedAt: "2026-12-09T15:00:00.000Z", finishedAt: "2026-12-09T15:00:02.000Z", ms: 2000, student: null, startup: null, role: null, people: [], sources, pool: 0, steps, notes: [] };
}

function busySearch(): Recording {
  const requirements = Array.from({ length: 6 }, (_, i) => ({ id: `r${i}`, text: `Requirement ${i}, written out the way a founder would write it in a role`, kind: i < 2 ? ("must" as const) : ("nice" as const), weight: 1 }));
  const aliases = Array.from({ length: 14 }, (_, i) => `Candidate ${String.fromCharCode(65 + i)}`);
  const steps: Step[] = [
    { kind: "role", at: 0, requirements, pool: 20 },
    { kind: "filter", at: 10, eligible: 18, left: [{ reason: "Location", count: 2 }] },
    { kind: "retrieval", at: 20, considered: 18, kept: 14 },
  ];
  for (const a of aliases) {
    steps.push({ kind: "judging", at: 30, alias: a });
    for (const r of requirements) steps.push({ kind: "level", at: 40, alias: a, requirementId: r.id, level: 2, note: "A note", cited: [] });
    steps.push({ kind: "judged", at: 50, alias: a, clears: true, shortOn: [] });
  }
  steps.push({ kind: "shortlist", at: 60, aliases: aliases.slice(0, 4) }, { kind: "end", at: 70, ok: true, message: null });
  return { version: 1, kind: "search", runId: "run_search", status: "done", startedAt: "2026-12-09T15:00:00.000Z", finishedAt: null, ms: 70, student: null, startup: { id: "su", name: "Letta", isSample: true, copy: false }, role: { id: "role", title: "Engineer" }, people: [], sources: [], pool: 20, steps, notes: [] };
}

const plain = (m: Map<string, unknown>) => JSON.stringify([...m.entries()]);
const inside = (b: Box, s: Stage) => b.x >= -0.5 && b.y >= -0.5 && b.x + b.w <= s.w + 0.5 && b.y + b.h <= s.h + 0.5;
const overlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe("the player's layout", () => {
  for (const stage of [ROOM, BAND, PHONE]) {
    it(`draws the same profile the same way every time, on the stage, at ${stage.w} by ${stage.h}`, () => {
      const rec = busyProfile();
      const a = layoutProfile(rec, stage);
      const b = layoutProfile(structuredClone(rec), stage);
      for (const k of ["sources", "dots", "works", "shows"] as const) expect(plain(a[k])).toBe(plain(b[k]));

      expect(a.dots.size).toBe(SOURCES * PER_SOURCE);
      for (const d of a.dots.values()) expect(d.x >= 0 && d.x <= stage.w && d.y >= 0 && d.y <= stage.h).toBe(true);
      const out = [...a.sources.entries(), ...a.works.entries(), ...a.shows.entries()].filter(([, box]) => !inside(box, stage)).map(([id, box]) => `${id} ${Math.round(box.x)},${Math.round(box.y)} ${Math.round(box.w)}x${Math.round(box.h)}`);
      expect(out).toEqual([]);
      // Six pieces of work on cards, the three hidden from matching on one card.
      expect(a.works.size).toBe(7);
      const cards = [...a.works.values()];
      for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) expect(overlap(cards[i], cards[j])).toBe(false);
      expect(a.shows.size).toBe(SHOWS);
    });
  }

  for (const stage of [ROOM, PHONE]) {
    it(`draws the same search the same way every time, on the stage, at ${stage.w} by ${stage.h}`, () => {
      const a = layoutSearch(busySearch(), stage);
      const b = layoutSearch(busySearch(), stage);
      expect(plain(a.requirements)).toBe(plain(b.requirements));
      expect(plain(a.candidates)).toBe(plain(b.candidates));
      expect(a.requirements.size).toBe(6);
      expect(a.candidates.size).toBe(14);
      for (const box of [...a.requirements.values(), ...a.candidates.values()]) expect(inside(box, stage)).toBe(true);
    });
  }
});
