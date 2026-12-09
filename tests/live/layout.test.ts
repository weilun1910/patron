/**
 * The player's picture is laid out from the recording alone: the same recording always gives the same picture, and
 * everything stays on the stage at the sizes the brief asks for (6 sources, 80 quotes, 40 nodes). The picture rests
 * on a path made of real edges and evidence, and the homepage band reaches its first piece of work quickly. No
 * database.
 */
import { describe, expect, it } from "vitest";
import { BAND, LEAD_SHOWS, PHONE, ROOM, describeProfile, keptProof, layoutProfile, layoutSearch, leadShows, profileCast, shortTitle, spreadSized, type Box, type Stage } from "../../src/components/live/layout";
import { Recording as RecordingSchema, isWorkNode, pace, type RecNode, type RecQuote, type Recording, type Step } from "../../src/core/recording";
import saved from "../../src/components/home/replay/sample-build.json";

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
    // Each edge cites the quotes of its work that come from the first source, so the kept path has real evidence.
    const work = s % WORKS;
    const evidence = Array.from({ length: PER_SOURCE }, (_, k) => k).filter((k) => k % WORKS === work).map((k) => `ev_${k}`);
    steps.push({ kind: "edge", at: null, from: `work_${work}`, to: `show_${s}`, strength: s === 4 ? 0.9 : 0.5, evidenceIds: evidence });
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
      for (const k of ["sources", "dots", "works", "shows", "tally"] as const) expect(plain(a[k])).toBe(plain(b[k]));
      // A phone's picture is as tall as what it holds; everything else keeps the stage it was given.
      const S = a.stage;
      if (!stage.tall) expect(S).toEqual(stage);
      expect(S.w).toBe(stage.w);

      expect(a.dots.size).toBe(SOURCES * PER_SOURCE);
      for (const d of a.dots.values()) expect(d.x >= 0 && d.x <= S.w && d.y >= 0 && d.y <= S.h).toBe(true);
      const out = [...a.sources.entries(), ...a.works.entries(), ...a.shows.entries()].filter(([, box]) => !inside(box, S)).map(([id, box]) => `${id} ${Math.round(box.x)},${Math.round(box.y)} ${Math.round(box.w)}x${Math.round(box.h)}`);
      expect(out).toEqual([]);
      // Six pieces of work on cards, the three hidden from matching on one card.
      expect(a.works.size).toBe(7);
      const cards = [...a.works.values()];
      for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) expect(overlap(cards[i], cards[j])).toBe(false);
      if (stage.tall) {
        // A phone counts what the work shows as a row of dots under the work instead of naming each one.
        expect(a.shows.size).toBe(0);
        expect(a.tally.size).toBe(SHOWS);
        for (const p of a.tally.values()) expect(p.x >= 0 && p.x <= S.w && p.y >= 0 && p.y <= S.h).toBe(true);
        expect(a.tallyLabel && a.tallyLabel.y < S.h).toBeTruthy();
      } else if (stage.brief) {
        // The band names the first few things the kept work shows and counts the rest as dots.
        expect(a.shows.size).toBeGreaterThan(0);
        expect(a.shows.size).toBeLessThanOrEqual(LEAD_SHOWS);
        expect(a.shows.size + a.tally.size).toBe(SHOWS);
        for (const p of a.tally.values()) expect(p.x >= 0 && p.x <= S.w && p.y >= 0 && p.y <= S.h).toBe(true);
        expect(a.tallyLabel && a.tallyLabel.y < S.h - 10).toBeTruthy();
      } else {
        expect(a.shows.size).toBe(SHOWS);
      }
      // The sentence being read sits in the same place whichever quote it is.
      const first = a.words("ev_0");
      expect(inside(first, S)).toBe(true);
      if (!stage.tall) expect(a.words("ev_70")).toEqual(first);
    });
  }

  for (const stage of [ROOM, BAND]) {
    it(`keeps the resting sentence on the stage and clear of the cards, at ${stage.w} by ${stage.h}`, () => {
      const rec = busyProfile();
      const a = layoutProfile(rec, stage);
      const proof = keptProof(rec)!;
      const note = a.note(proof.quote.id);
      expect(inside(note, stage)).toBe(true);
      if (!note.backed) for (const box of [...a.sources.values(), ...a.works.values()]) expect(overlap(note, box)).toBe(false);
    });
  }

  it("draws everything in the room and leads with one path on the band", () => {
    const rec = busyProfile();
    expect(layoutProfile(rec, ROOM).lead).toBeNull();
    expect(layoutProfile(rec, PHONE).lead).toBeNull();
    expect(layoutProfile(rec, BAND).lead).toEqual(keptProof(rec));
    // A profile with no path to lead with is drawn whole on the band too.
    rec.sources[0].private = true;
    const whole = layoutProfile(rec, BAND);
    expect(whole.lead).toBeNull();
    expect(whole.shows.size).toBe(SHOWS);
  });

  for (const [name, make] of [["a busy profile", busyProfile], ["the sample build", () => RecordingSchema.parse(saved)]] as const) {
    it(`reads the band's sentence where it rests, with room of its own, for ${name}`, () => {
      const rec = make();
      const a = layoutProfile(rec, BAND);
      const proof = keptProof(rec)!;
      const note = a.note(proof.quote.id);
      expect(a.words(proof.quote.id)).toEqual(note);
      expect(note.backed).toBe(false);
      expect(inside(note, BAND)).toBe(true);
      // Nothing is under the sentence: no source, no piece of work, no dot.
      for (const box of [...a.sources.values(), ...a.works.values()]) expect(overlap(note, box)).toBe(false);
      for (const d of a.dots.values()) expect(d.x + d.r > note.x && d.x - d.r < note.x + note.w && d.y + d.r > note.y && d.y - d.r < note.y + note.h).toBe(false);
      // It sits under its own source, above the next one.
      const order = rec.sources.map((s) => a.sources.get(s.id)!);
      const row = rec.sources.findIndex((s) => s.id === proof.quote.sourceId);
      expect(note.y).toBeGreaterThan(order[row].y + order[row].h);
      if (order[row + 1]) expect(note.y + note.h).toBeLessThanOrEqual(order[row + 1].y);
    });

    it(`gives the band's kept work the one card, level with its sentence's dot, for ${name}`, () => {
      const rec = make();
      const a = layoutProfile(rec, BAND);
      const proof = keptProof(rec)!;
      const card = a.works.get(proof.work.id)!;
      for (const [id, b] of a.works) if (id !== proof.work.id) expect(b.h).toBeLessThan(card.h / 2);
      const dot = a.dots.get(proof.quote.id)!;
      // Level, unless the dot is so near an edge that a level card would leave the stage.
      expect(Math.abs(card.in.y - Math.max(22 + card.h / 2, Math.min(BAND.h - 22 - card.h / 2, dot.y)))).toBeLessThan(0.5);
      expect(a.threadEnd(proof.quote.id)).toEqual(card.in);
      // The kept thing it shows is the first label, level with the card when there is room under it.
      const first = [...a.shows.entries()][0];
      expect(first[0]).toBe(proof.show!.id);
      expect(first[1].dot.y).toBeGreaterThanOrEqual(card.in.y - 0.5);
    });
  }

  it("names the kept thing first on the band, then the strongest others from the same work, never the same words twice", () => {
    const rec = RecordingSchema.parse(saved);
    const proof = keptProof(rec)!;
    const cast = profileCast(rec);
    const named = leadShows(cast, proof);
    expect(named[0].id).toBe(proof.show!.id);
    expect(named.length).toBe(LEAD_SHOWS);
    expect(new Set(named.map((n) => n.label)).size).toBe(named.length);
    for (const n of named) expect(cast.edges.some((e) => e.from === proof.work.id && e.to === n.id)).toBe(true);
    // Strengths and skills come before the things someone keeps coming back to.
    expect(named.slice(1).every((n) => n.type !== "interest")).toBe(true);
    expect(layoutProfile(rec, BAND).shows.size).toBe(LEAD_SHOWS);
  });

  it("spreads items of different sizes without overlap, in order, between the edges", () => {
    const sizes = [66, 28, 28, 28, 28, 28];
    const pos = spreadSized([45, 300, 310, 320, 500, 505], sizes, 9, 22, 498);
    for (let i = 0; i < pos.length; i++) {
      expect(pos[i] - sizes[i] / 2).toBeGreaterThanOrEqual(22 - 0.01);
      expect(pos[i] + sizes[i] / 2).toBeLessThanOrEqual(498 + 0.01);
      if (i) expect(pos[i] - sizes[i] / 2).toBeGreaterThanOrEqual(pos[i - 1] + sizes[i - 1] / 2 + 9 - 0.01);
    }
    // An item with room stays where it wants to be.
    expect(pos[0]).toBe(55);
    expect(pos[1]).toBe(300);
    // Results come back in the order they were asked for.
    expect(spreadSized([300, 45], [28, 66], 9, 22, 498)).toEqual([300, 55]);
  });

  it("says the profile's picture in sentences for a screen reader", () => {
    const rec = RecordingSchema.parse(saved);
    const proof = keptProof(rec)!;
    const said = describeProfile(rec, proof);
    expect(said[0]).toMatch(/^This profile has 6 pieces of work, backed by 42 quotes from 3 sources\.$/);
    expect(said[1]).toContain(proof.work.label);
    expect(said[1]).toContain(`which shows ${proof.show!.label}`);
    expect(said[1]).toContain("On our 40 scripted test calls");
    expect(said[2]).toMatch(/^It also shows .+ and .+\. The profile names 22 more things like these\.$/);
    expect(said[3]).toContain("syllabot, syllabus-to-calendar web app; ");
    // A page that hides names passes its own mask, and every sentence goes through it.
    expect(describeProfile(rec, proof, (t) => t.replace(/Wrench/g, "a name")).join(" ")).not.toContain("Wrench");
    expect(describeProfile({ ...rec, steps: [] }, null)).toEqual([]);
  });

  it("shortens a source's title by its trailing aside, and only that", () => {
    expect(shortTitle("Devpost: Wrench (Elm City AI Buildathon)")).toBe("Devpost: Wrench");
    expect(shortTitle("syllabot")).toBe("syllabot");
    expect(shortTitle("Notes (draft) on agents")).toBe("Notes (draft) on agents");
    expect(shortTitle("(untitled)")).toBe("(untitled)");
  });

  it("rests on a path made of a real edge and a sentence that edge cites", () => {
    const rec = busyProfile();
    const proof = keptProof(rec)!;
    expect(proof).not.toBeNull();
    const edge = rec.steps.find((s) => s.kind === "edge" && s.from === proof.work.id && s.to === proof.show?.id);
    expect(edge?.kind === "edge" && edge.evidenceIds.includes(proof.quote.id)).toBe(true);
    expect(proof.quote.workId).toBe(proof.work.id);
    expect(proof.work.visible).toBe(true);
    // The strongest edge wins.
    expect(proof.show?.id).toBe("show_4");
    expect(keptProof(structuredClone(rec))).toEqual(proof);
  });

  it("follows a hovered piece of work or thing it shows, and never picks a sentence from a private source", () => {
    const rec = busyProfile();
    expect(keptProof(rec, { work: "work_2" })?.work.id).toBe("work_2");
    const viaShow = keptProof(rec, { show: "show_10" });
    expect(viaShow?.show?.id).toBe("show_10");
    rec.sources[0].private = true;
    expect(keptProof(rec)).toBeNull();
  });

  it("rests the sample build on a sentence with a number in it, which the band also reads aloud", () => {
    const rec = RecordingSchema.parse(saved);
    const proof = keptProof(rec)!;
    expect(proof.quote.quote).toMatch(/\d/);
    const tl = pace(rec, { compact: true, read: [proof.quote.id] });
    expect(tl.beats.find((b) => b.step.kind === "quote" && b.step.quote.id === proof.quote.id)?.spoken).toBe(true);
  });
  for (const stage of [ROOM, BAND, PHONE]) {
    it(`draws the same search the same way every time, on the stage, at ${stage.w} by ${stage.h}`, () => {
      const a = layoutSearch(busySearch(), stage);
      const b = layoutSearch(busySearch(), stage);
      expect(plain(a.requirements)).toBe(plain(b.requirements));
      expect(plain(a.candidates)).toBe(plain(b.candidates));
      expect(a.requirements.size).toBe(6);
      expect(a.candidates.size).toBe(14);
      for (const box of [...a.requirements.values(), ...a.candidates.values()]) expect(inside(box, stage)).toBe(true);
    });

    it(`puts the reason for a level where it covers no requirement, person or thread, at ${stage.w} by ${stage.h}`, () => {
      const a = layoutSearch(busySearch(), stage);
      const strip = a.card("r0", "Candidate A");
      expect(inside(strip, stage)).toBe(true);
      for (const box of [...a.requirements.values(), ...a.candidates.values()]) expect(overlap(strip, box)).toBe(false);
      // Every thread runs between a requirement and a person, all of them above the strip.
      const lowest = Math.max(...[...a.requirements.values(), ...a.candidates.values()].map((box) => box.anchor.y));
      expect(lowest).toBeLessThan(strip.y);
      // The same place for every pair.
      expect(a.card("r5", "Candidate N")).toEqual(strip);
    });
  }
});

describe("the homepage band's pace", () => {
  const firstWork = (tl: ReturnType<typeof pace>) => tl.beats.find((b) => b.step.kind === "node" && isWorkNode(b.step.node))!.start;
  const recs: Array<[string, Recording]> = [
    ["the sample build", RecordingSchema.parse(saved)],
    ["a busy profile", busyProfile()],
  ];
  for (const [name, rec] of recs) {
    it(`reaches the first piece of work within 8 seconds and loops in under half a minute, for ${name}`, () => {
      const tl = pace(rec, { compact: true });
      expect(firstWork(tl)).toBeLessThanOrEqual(8000);
      expect(tl.total).toBeGreaterThanOrEqual(18_000);
      expect(tl.total).toBeLessThanOrEqual(32_000);
      // The longest hold is the finished picture, long enough to read the sentence it keeps.
      const end = tl.beats[tl.beats.length - 1];
      expect(end.step.kind).toBe("end");
      expect(end.dur).toBeGreaterThanOrEqual(4000);
      expect(Math.max(...tl.beats.map((b) => b.dur))).toBe(end.dur);
      expect(pace(structuredClone(rec), { compact: true })).toEqual(tl);
    });
  }

  it("keeps the room's pace for a search and for the admin page", () => {
    const search = busySearch();
    expect(pace(search, { compact: true })).toEqual(pace(search));
    const rec = RecordingSchema.parse(saved);
    expect(pace(rec).total).toBeGreaterThanOrEqual(40_000);
  });
});
