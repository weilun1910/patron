/**
 * What a founder reads about a student before that student says yes, in the demo and the sample dashboards.
 *
 * Each line on a sample card has a second version written for this moment. It has no name, no title, no link, no
 * exact quote and no exact count. The card keeps the same reasons in the same order, the same kind and trust of
 * evidence under each one, and the same levels. So a founder still sees which requirements and claims rest on work
 * Patron read, even while the work itself stays locked.
 *
 * Nothing here edits prose. Each line is looked up whole in the tables below. A line with no written version never
 * passes through. It becomes a plain sentence built from the card's own fields, and a gap with no written version is
 * left off.
 *
 * Pure, and it never changes the card it is given. The search keeps Candidate A's full card for after a yes.
 */
import type { FitLevel, Trust } from "@/core/types";
import type { SampleCandidate, SampleEvidence } from "../home/sample";

type Pairs = Array<[identified: string, anonymous: string]>;

interface Written {
  headline: Pairs;
  why: Pairs;
  evidence: Pairs;
  levels: Pairs;
  gaps: Pairs;
}

const NOT_SHOWN = "Nothing in the work Patron read.";
const NO_OUTSIDE_SYSTEM = "No sign yet of connecting a product to an EHR, a billing system or another outside system.";

/** Every line each sample card can carry, by card id, with the words a founder reads before a yes. */
const WRITTEN: Record<string, Written> = {
  // Candidate A. Maya in the demo, Jane in the sample.
  c1: {
    headline: [
      ["Built a scheduling tool that three clinics run every shift on, and kept improving it after launch.", "Built a scheduling tool that several clinics run every shift on, and kept improving it after launch."],
      ["Watched volunteers use a scheduling tool for six shifts and wrote down every place they got stuck.", "Watched volunteers use a scheduling tool over several shifts and noted where they had trouble."],
    ],
    why: [
      ["Built and launched a scheduling tool that three clinics have run every shift on for more than a year.", "Built and launched a scheduling tool that several clinics run every shift on."],
      ["Sat with the people using it for six shifts and wrote down every place they got stuck.", "Sat with the people using it over several shifts and noted where they had trouble."],
      ["Added text reminders and measured the change, with no-shows falling from 18% to 7%.", "Added text reminders and measured the drop in no-shows that followed."],
    ],
    evidence: [
      ["A TypeScript repo with 300+ commits over a year, most of them the candidate's", "A TypeScript repo with steady commits since launch, most of them the candidate's"],
      ["A post on the candidate's own site about a year of running the tool", "A post on the candidate's own site about running the tool"],
      ["The same TypeScript repo, in a section on what changed after launch", "The same TypeScript repo, in a section on what changed after launch"],
    ],
    levels: [
      ["A launched tool that three clinics use, with a year of commits after launch.", "A launched tool that several clinics use, with steady commits after launch."],
      ["A post describes six shifts spent watching volunteers use it.", "A post describes shifts spent watching volunteers use it."],
      ["The shift picker was rewritten after double-booking showed up in use.", "Part of the tool was rewritten after double-booking showed up in use."],
      ["A post on the candidate's own site describes building the tool and volunteers using it at a front desk.", "A post on the candidate's own site describes building the tool and volunteers using it at a front desk."],
      ["A resume line describes a scheduling tool in use. It is self-described, so it can show some sign at most.", "A resume line describes a scheduling tool in use. It is self-described, so it can show some sign at most."],
      ["The repo shows a change made to stop double-booking. Nothing Patron read shows time spent watching people use it.", "The repo shows a change made to stop double-booking. Nothing Patron read shows time spent watching people use it."],
      ["A post describes where volunteers got stuck after launch. Nothing Patron read shows the fixes that followed.", "A post describes where volunteers got stuck after launch. Nothing Patron read shows the fixes that followed."],
      [NOT_SHOWN, NOT_SHOWN],
    ],
    gaps: [
      [NO_OUTSIDE_SYSTEM, NO_OUTSIDE_SYSTEM],
      ["A summer at an endowment office is described in the candidate's own words, with nothing Patron could open.", "A summer job is described in the candidate's own words, with nothing Patron could open."],
    ],
  },
  // Candidate B.
  c2: {
    headline: [["Redesigned the ordering flow of a campus dining app and shipped it with the team that runs it.", "Redesigned the ordering flow of a campus app and shipped it with the team that runs it."]],
    why: [
      ["Redesigned the ordering flow of an app that about 900 students use each week, and shipped it with the team.", "Redesigned the ordering flow of an app that many students use each week, and shipped it with the team."],
      ["Ran hallway tests with 20 students and cut the order flow from seven taps to three.", "Ran hallway tests with students and cut the order flow down to fewer taps."],
    ],
    evidence: [
      ["A live web app with a public changelog that names the candidate's releases", "A live web app with a public changelog that names the candidate's releases"],
      ["A design case study with test notes and before-and-after screens", "A design case study with test notes and before-and-after screens"],
    ],
    levels: [
      ["A team product, with the candidate's own releases named in the changelog.", "A team product, with the candidate's own releases named in the changelog."],
      ["Test notes from 20 sessions and the redesign that followed.", "Test notes from many sessions and the redesign that followed."],
      ["The changelog lists fixes the candidate shipped after the new flow went live.", "The changelog lists fixes the candidate shipped after the new flow went live."],
      [NOT_SHOWN, NOT_SHOWN],
    ],
    gaps: [
      ["Most of the code is a team's. Patron could confirm the design work and 40 of the repo's commits as the candidate's.", "Most of the code is a team's. Patron could confirm the design work and some of the repo's commits as the candidate's."],
      [NO_OUTSIDE_SYSTEM, NO_OUTSIDE_SYSTEM],
    ],
  },
  // Candidate C.
  c3: {
    headline: [["Built a shift-swap bot for a hospital volunteer program and ran it for two semesters.", "Built a shift-swap bot for a hospital volunteer program and kept it running across semesters."]],
    why: [
      ["Built a shift-swap bot that 60 hospital volunteers used for two semesters, and fixed it as problems came up.", "Built a shift-swap bot that many hospital volunteers used, and fixed it as problems came up."],
      ["Connected the bot to the hospital's scheduling export and handled the weeks when the export was wrong.", "Connected the bot to the hospital's scheduling export and handled the weeks when the export was wrong."],
    ],
    evidence: [
      ["A Python repo with 150+ commits, all of them the candidate's", "A Python repo whose commits are all the candidate's"],
      ["Described in the candidate's own words. There was nothing for Patron to open.", "Described in the candidate's own words. There was nothing for Patron to open."],
    ],
    levels: [
      ["A bot with a stated number of users, though not a web app.", "A bot with a stated number of users, though not a web app."],
      ["Commit messages cite volunteer requests behind several changes.", "Commit messages cite volunteer requests behind several changes."],
      ["Fixes continue across both semesters it ran.", "Fixes continue for as long as it ran."],
      ["The integration is self-described, so it can show some sign at most.", "The integration is self-described, so it can show some sign at most."],
    ],
    gaps: [["The link to the hospital's scheduling export is self-described. Ask to see it.", "The link to the hospital's scheduling export is self-described. Ask to see it."]],
  },
  // Candidate D, the course project the founder's note is about.
  c4: {
    headline: [["Built a room-booking web app for a course and reworked it after watching classmates use it.", "Built a room-booking web app for a course and reworked it after watching classmates use it."]],
    why: [
      ["Built a room-booking web app for a course, and classmates booked rooms on it through the whole term.", "Built a room-booking web app for a course, and classmates booked rooms on it through the whole term."],
      ["Watched classmates book rooms in two lab sessions and shortened the booking form where they stalled.", "Watched classmates book rooms in lab sessions and shortened the booking form where they stalled."],
    ],
    evidence: [
      ["A TypeScript repo from a course project, with 100+ commits that are all the candidate's", "A TypeScript repo from a course project, with commits that are all the candidate's"],
      ["A project report with notes from both sessions and the form before and after", "A project report with session notes and the form before and after"],
    ],
    levels: [
      ["A working web app built for a course. Only classmates used it, and your note doesn't count use inside a course.", "A working web app built for a course. Only classmates used it, and your note doesn't count use inside a course."],
      ["A working web app that classmates used through a whole term. With your note off, use inside a course counts as people using it.", "A working web app that classmates used through a whole term. With your note off, use inside a course counts as people using it."],
      ["A report describes two sessions spent watching classmates use it, and the change that followed.", "A report describes sessions spent watching classmates use it, and the change that followed."],
      ["A few fixes went in during the term. Nothing Patron read shows it running after the course ended.", "A few fixes went in during the term. Nothing Patron read shows it running after the course ended."],
      [NOT_SHOWN, NOT_SHOWN],
    ],
    gaps: [
      ["Everyone who used it was in the same course. Ask whether anyone outside the course has used it.", "Everyone who used it was in the same course. Ask whether anyone outside the course has used it."],
      [NO_OUTSIDE_SYSTEM, NO_OUTSIDE_SYSTEM],
    ],
  },
};

type Table = ReadonlyMap<string, string>;
type Tables = Record<keyof Written, Table>;

/** A written line maps to itself as well, so a card that was already made safe comes through the same. */
function table(pairs: Pairs): Table {
  const map = new Map(pairs);
  for (const [, safe] of pairs) if (!map.has(safe)) map.set(safe, safe);
  return map;
}

const TABLES = new Map<string, Tables>(
  Object.entries(WRITTEN).map(([id, w]) => [id, { headline: table(w.headline), why: table(w.why), evidence: table(w.evidence), levels: table(w.levels), gaps: table(w.gaps) }]),
);

/* ---------- plain sentences for a line nobody wrote a version of ---------- */

const PLAIN_REASON = "Work Patron read backs this reason.";
const PLAIN_EVIDENCE: Record<Trust, string> = {
  verified: "Work Patron read at the source",
  document: "A document the candidate uploaded",
  self_reported: "Described in the candidate's own words",
};
const PLAIN_LEVEL: Record<FitLevel, string> = {
  0: NOT_SHOWN,
  1: "Some sign of this in the work Patron read.",
  2: "Work Patron read shows this.",
  3: "Work Patron read shows this clearly.",
};

/** The search's own fallback headline. It counts requirements, never anything about the person. */
const plainHeadline = (levels: SampleCandidate["levels"]) => `Shows ${levels.filter((l) => l.level >= 2).length} of ${levels.length} requirements in work Patron read.`;

/* ---------- the card ---------- */

/**
 * The card a founder may read before a yes. Titles become the kind of source, quotes go, and every line is swapped
 * for the version written for this moment. Ids, aliases, levels, trust and source types stay as they are.
 */
export function founderCard(card: SampleCandidate): SampleCandidate {
  const tables = TABLES.get(card.id);
  const pick = (field: keyof Written, text: string) => tables?.[field].get(text);
  const levels = card.levels.map((l) => ({ requirementId: l.requirementId, level: l.level, note: pick("levels", l.note) ?? PLAIN_LEVEL[l.level] ?? NOT_SHOWN }));
  const evidence = (e: SampleEvidence): SampleEvidence => ({ trust: e.trust, sourceType: e.sourceType, description: pick("evidence", e.description) ?? PLAIN_EVIDENCE[e.trust] ?? PLAIN_EVIDENCE.self_reported, title: e.sourceType, quote: null });
  return {
    id: card.id,
    alias: card.alias,
    // A headline can be the first reason still standing, so it is looked for among the reasons too.
    headline: pick("headline", card.headline) ?? pick("why", card.headline) ?? plainHeadline(levels),
    why: card.why.map((line) => ({ text: pick("why", line.text) ?? PLAIN_REASON, evidence: line.evidence.map(evidence) })),
    levels,
    gaps: card.gaps.flatMap((gap) => pick("gaps", gap) ?? []),
  };
}

/** Lines on a card with no written version. Empty for every card the sample can produce, which a test checks. */
export function unwritten(card: SampleCandidate): string[] {
  const tables = TABLES.get(card.id);
  const has = (field: keyof Written, text: string) => Boolean(tables?.[field].has(text));
  return [
    ...(has("headline", card.headline) || has("why", card.headline) || card.headline === plainHeadline(card.levels) ? [] : [card.headline]),
    ...card.why.flatMap((line) => [...(has("why", line.text) ? [] : [line.text]), ...line.evidence.filter((e) => !has("evidence", e.description)).map((e) => e.description)]),
    ...card.levels.filter((l) => !has("levels", l.note)).map((l) => l.note),
    ...card.gaps.filter((gap) => !has("gaps", gap)),
  ];
}
