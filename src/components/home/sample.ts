/**
 * Everything the homepage shows is made up for it: one student, one startup and one job post,
 * followed from a repo to an intro. Nothing here is read from the database, so the page keeps working
 * while the data is rebuilt.
 */
import type { FitLevel, GraphEdge, GraphNode, Requirement, Source, Trust } from "@/core/types";
import type { ArtifactLite, EvidenceLite } from "@/components/student/profile-model";

const SID = "sample_maya";

export const STUDENT = {
  name: "Maya Ferreira",
  first: "Maya",
  email: "maya.ferreira@yale.edu",
  major: "Computer Science",
  classYear: 2027,
};

export const STARTUP = {
  name: "Patron",
  oneLiner: "Scheduling software for outpatient clinics.",
  stage: "Seed",
  people: "14 people",
  industry: "Healthcare software",
  employerNote: "This fictional startup builds scheduling software for clinics. It shares its name with the Patron platform.",
  message: "Patron, the fictional healthcare startup, wants to meet you.",
};

export const ROLE = {
  title: "Product Engineer",
  type: "Full-time",
  location: "New York",
  summary: "Patron builds scheduling software for outpatient clinics. This role owns features end to end, from time with front-desk staff to the release.",
};

/* ---------- step 1: what the student links ---------- */

export type LinkKind = "repo" | "link" | "pdf" | "describe";

export const LINKED: Array<{ kind: LinkKind; typed: string; title: string; status: string }> = [
  { kind: "repo", typed: "maya-f/clinic-scheduler", title: "clinic-scheduler", status: "GitHub, not read yet" },
  { kind: "link", typed: "maya-ferreira.example", title: "maya-ferreira.example", status: "Personal site, not read yet" },
  { kind: "pdf", typed: "Resume.pdf", title: "Resume.pdf", status: "Not read yet" },
  {
    kind: "describe",
    typed: "Summer 2026 at a university endowment office. I rebuilt the quarterly performance report so it runs from one spreadsheet model.",
    title: "Note on a summer job",
    status: "In her own words",
  },
];

/* ---------- step 2: the README Patron reads, and what it keeps ---------- */

export type ReadmePart = string | { quote: string; text: string };

export const README: Array<{ kind: "h1" | "h2" | "p"; parts: ReadmePart[] }> = [
  { kind: "h1", parts: ["# clinic-scheduler"] },
  { kind: "p", parts: ["Scheduling for student-run free clinics. Volunteers pick shifts, patients book visits, and the front desk sees the whole day on one screen."] },
  { kind: "h2", parts: ["## Status"] },
  { kind: "p", parts: [{ quote: "q1", text: "Three clinics have run every shift on it since September 2025." }, " It handled 4,100 patient visits in its first year."] },
  { kind: "h2", parts: ["## What changed after launch"] },
  {
    kind: "p",
    parts: [
      "Volunteers kept double-booking, so ",
      { quote: "q2", text: "I rewrote the shift picker to lock a slot the moment someone opens it." },
      " ",
      { quote: "q3", text: "No-shows dropped from 18% to 7% after I added text reminders." },
    ],
  },
];

export const KEPT: Array<{ quote: string; claim: string; text: string; shows: string; where: string }> = [
  { quote: "q1", claim: "Shipped a scheduling tool that three clinics run every shift on.", text: "Three clinics have run every shift on it since September 2025.", shows: "Shipped to real users", where: "README.md, Status" },
  { quote: "q2", claim: "Rewrote the shift picker to stop double-booking.", text: "I rewrote the shift picker to lock a slot the moment someone opens it.", shows: "TypeScript", where: "README.md, What changed after launch" },
  { quote: "q3", claim: "Added text reminders and measured the drop in no-shows.", text: "No-shows dropped from 18% to 7% after I added text reminders.", shows: "Measured the result", where: "README.md, What changed after launch" },
];

export const DROPPED = { claim: "Led a team of five engineers.", why: "These words aren’t anywhere in the README, so the claim was dropped." };

/* ---------- step 3: the profile, in the shape the real profile view takes ---------- */

const READ_AT = "2026-11-30T15:00:00.000Z";
const source = (id: string, kind: Source["kind"], label: string, locator: string): Source => ({ id, studentId: SID, kind, label, locator, readAllowed: true, status: "read", error: null, contentHash: null, lastReadAt: READ_AT });

/**
 * Four places, three pieces of work, on purpose: her site has a page on the project and a page on her seminar study,
 * and her resume has a line on all three. So no source is one piece of work, and no piece of work has one source.
 */
export const SOURCES: Source[] = [
  source("s1", "sample_pack", "clinic-scheduler (GitHub repo)", "A made-up repo, written for this page"),
  source("s2", "url", "maya-ferreira.example", "maya-ferreira.example"),
  source("s3", "pdf", "Resume.pdf", "Resume.pdf"),
  source("s4", "text", "Note on a summer job", "Summer 2026 at a university endowment office. I rebuilt the quarterly performance report so it runs from one spreadsheet model."),
];

export const ARTIFACTS: ArtifactLite[] = [
  { id: "a1", sourceId: "s1", title: "README.md", url: null, kind: "repo", trust: "verified" },
  { id: "a2", sourceId: "s2", title: "A year of clinic-scheduler", url: null, kind: "page", trust: "verified" },
  { id: "a3", sourceId: "s2", title: "Triage notes study", url: null, kind: "page", trust: "verified" },
  { id: "a5", sourceId: "s3", title: "Resume.pdf", url: null, kind: "document", trust: "self_reported" },
  { id: "a4", sourceId: "s4", title: "In her words", url: null, kind: "note", trust: "self_reported" },
];

const ev = (id: string, artifactId: string, trust: Trust, kind: EvidenceLite["kind"], claim: string, quote: string, locator: string): EvidenceLite => ({ id, studentId: SID, artifactId, trust, kind, claim, quote, locator, status: "done", actor: "student", claimKey: null });

export const EVIDENCE: EvidenceLite[] = [
  ev("e1", "a1", "verified", "shipped", KEPT[0].claim, KEPT[0].text, "Status"),
  ev("e2", "a1", "verified", "built", KEPT[1].claim, KEPT[1].text, "What changed after launch"),
  ev("e3", "a1", "verified", "measured_result", KEPT[2].claim, KEPT[2].text, "What changed after launch"),
  ev("e4", "a2", "verified", "customer_work", "Watched volunteers use the tool for six shifts and wrote down where they got stuck.", "I sat at the front desk for six Saturday shifts and wrote down every place a volunteer got stuck.", "What I learned at the desk"),
  ev("e5", "a2", "verified", "built", "Started the project on her own while volunteering at a clinic.", "I started it after my second month volunteering, when the paper sign-up sheet went missing twice in one week.", "Why I built it"),
  ev("e9", "a2", "verified", "built", "Built it in TypeScript and React on Postgres.", "The whole thing is TypeScript and React, with Postgres underneath.", "How it’s built"),
  ev("e6", "a3", "verified", "measured_result", "Tested a tagging scheme on 600 triage notes and measured how often two readers agreed.", "Two readers agreed on 91% of the 600 notes after the second round of tagging.", "Results"),
  ev("e7", "a3", "verified", "researched", "Interviewed fourteen volunteers about how they write triage notes.", "I interviewed fourteen volunteers about what they write down and what they leave out.", "Method"),
  ev("e8", "a4", "self_reported", "built", "Rebuilt a quarterly performance report as one spreadsheet model.", "I rebuilt the quarterly performance report so it runs from one spreadsheet model.", ""),
  ev("e10", "a5", "self_reported", "shipped", "Built a scheduling tool that three free clinics use.", "Built clinic-scheduler, a scheduling tool three student-run free clinics use for every shift.", "Projects"),
  ev("e11", "a5", "self_reported", "researched", "Ran a seminar study of how clinic volunteers write triage notes.", "Seminar study: designed a tagging scheme for clinic triage notes and tested it on 600 notes.", "Research"),
  ev("e12", "a5", "self_reported", "built", "Spent a summer as an analyst at a university endowment office.", "Summer analyst, university endowment office. Rebuilt the quarterly performance report.", "Experience"),
];

const node = (id: string, type: GraphNode["type"], label: string, summary: string, extra: Partial<GraphNode> = {}): GraphNode => ({ id, studentId: SID, type, label, summary, visible: true, signalKey: null, meta: {}, ...extra });

export const WORK_IDS = { scheduler: "w1", study: "w2", endowment: "w3" } as const;

export const NODES: GraphNode[] = [
  node("w1", "project", "clinic-scheduler", "A scheduling tool for student-run free clinics. Volunteers pick shifts, patients book visits, and the front desk sees the whole day on one screen.", { meta: { timeframe: "Sep 2025 - Present" } }),
  node("w2", "course", "Triage notes study", "A seminar study of how clinic volunteers write triage notes, with a tagging scheme tested on 600 notes.", { meta: { timeframe: "Spring 2026" } }),
  node("w3", "experience", "Endowment office, summer analyst", "Rebuilt the quarterly performance report at a university endowment office so it runs from one spreadsheet model.", { meta: { timeframe: "Summer 2026" } }),
  node("g1", "signal", "Shipped to real users", "Something this person built is in use by people who depend on it.", { signalKey: "shipped_to_users" }),
  node("g2", "signal", "Measured the result", "Checked what a change did, with a number.", { signalKey: "measured_impact" }),
  node("g3", "signal", "Worked with customers", "Spent time with the people using the work.", { signalKey: "customer_facing" }),
  node("g4", "signal", "Started it on their own", "Began the work without being asked to.", { signalKey: "self_started" }),
  node("k1", "skill", "TypeScript", ""),
  node("k2", "skill", "React", ""),
  node("k3", "skill", "Postgres", ""),
  node("k4", "skill", "User research", ""),
  node("k5", "skill", "Qualitative analysis", ""),
  node("k6", "skill", "Spreadsheet modelling", ""),
];

const edge = (from: string, to: string, strength: number, evidenceIds: string[]): GraphEdge => ({ id: `${from}-${to}`, studentId: SID, from, to, type: to.startsWith("g") ? "shows" : "demonstrates", strength, evidenceIds });

export const EDGES: GraphEdge[] = [
  edge("w1", "g1", 0.85, ["e1", "e10"]),
  edge("w1", "g2", 0.8, ["e3"]),
  edge("w1", "g3", 0.7, ["e4"]),
  edge("w1", "g4", 0.6, ["e5"]),
  edge("w1", "k1", 0.72, ["e9", "e2"]),
  edge("w1", "k2", 0.56, ["e9"]),
  edge("w1", "k3", 0.5, ["e9"]),
  edge("w1", "k4", 0.6, ["e4"]),
  edge("w2", "g2", 0.55, ["e6"]),
  edge("w2", "k4", 0.5, ["e7"]),
  edge("w2", "k5", 0.5, ["e6", "e11"]),
  edge("w3", "k6", 0.3, ["e8", "e12"]),
];

/* ---------- step 4: the job post and what Patron makes of it ---------- */

export const POST_INTRO = ["Product Engineer at Patron", "Seed, 14 people, New York. We build scheduling software for outpatient clinics."];

/** Each line of the post either becomes a requirement or is set aside. */
export const POST_LINES: Array<{ text: string; to: { req: string } | { out: number } }> = [
  { text: "Ship production features in TypeScript and React, from first sketch to release", to: { req: "r1" } },
  { text: "Spend time with front-desk staff at our clinics and turn what you see into fixes", to: { req: "r2" } },
  { text: "Own what you ship, including when it breaks at 7am on a Monday", to: { req: "r3" } },
  { text: "Bonus: you’ve integrated with an EHR or a billing system", to: { req: "r4" } },
  { text: "Degree from a top-tier CS program, 3.5+ GPA", to: { out: 0 } },
  { text: "A culture fit for a scrappy, fast-moving team", to: { out: 1 } },
];

export const REQUIREMENTS: Requirement[] = [
  { id: "r1", text: "Has built and shipped a web app that real people use", kind: "must", weight: 3, evidenceHint: "a live product with a stated number of users" },
  { id: "r2", text: "Has watched people use what they built and changed it from what they saw", kind: "must", weight: 2, evidenceHint: "a write-up of time with users and what changed after" },
  { id: "r3", text: "Has kept a product running after launch and fixed it when it broke", kind: "nice", weight: 2, evidenceHint: "commits after launch, or a note on what broke and the fix" },
  { id: "r4", text: "Has connected a product to an outside system such as an EHR or billing", kind: "nice", weight: 1, evidenceHint: "an integration in a repo or a live product" },
];

/** Sits under "Left out of matching", so the crossed-out lines read as a choice and not an error. */
export const LEFT_OUT_NOTE = "These were in your job post, but Patron doesn’t use them to find people.";

export const LEFT_OUT = [
  { text: "Degree from a top-tier CS program, 3.5+ GPA", why: "Patron matches on what someone has built, so it leaves out school and GPA." },
  { text: "A culture fit for a scrappy, fast-moving team", why: "Culture fit is not something a piece of work can show, so Patron does not match on it." },
];

export const WEIGHT_WORD: Record<number, string> = { 1: "Matters a little", 2: "Matters", 3: "Matters a lot" };

/* ---------- step 5: the search ---------- */

/**
 * Everyone Patron reads closely for Patron's role, in the order it reads them. Candidates A to C are on the
 * shortlist below. D to F are never sent, however step 4 is set: none of them is Solid or better on more than two
 * requirements, and that can't average out to the bar at any weights (walkthrough.ts works out who clears it).
 */
export const OTHERS: Array<{ alias: string; levels: Array<{ requirementId: string; level: FitLevel }> }> = [
  { alias: "Candidate D", levels: [{ requirementId: "r1", level: 2 }, { requirementId: "r2", level: 2 }, { requirementId: "r3", level: 1 }, { requirementId: "r4", level: 0 }] },
  { alias: "Candidate E", levels: [{ requirementId: "r1", level: 2 }, { requirementId: "r2", level: 1 }, { requirementId: "r3", level: 1 }, { requirementId: "r4", level: 0 }] },
  { alias: "Candidate F", levels: [{ requirementId: "r1", level: 1 }, { requirementId: "r2", level: 0 }, { requirementId: "r3", level: 1 }, { requirementId: "r4", level: 1 }] },
];

/* ---------- step 6: the shortlist ---------- */

export interface SampleEvidence {
  trust: Trust;
  sourceType: string;
  description: string;
  /** What opens after the student says yes. */
  title: string;
  quote: string | null;
}

export interface SampleCandidate {
  id: string;
  alias: string;
  headline: string;
  why: Array<{ text: string; evidence: SampleEvidence[] }>;
  levels: Array<{ requirementId: string; level: FitLevel; note: string }>;
  gaps: string[];
}

export const CANDIDATES: SampleCandidate[] = [
  {
    id: "c1",
    alias: "Candidate A",
    headline: "Built a scheduling tool that three clinics run every shift on, and kept improving it after launch.",
    why: [
      {
        text: "Built and launched a scheduling tool that three clinics have run every shift on for more than a year.",
        evidence: [{ trust: "verified", sourceType: "GitHub repo", description: "A TypeScript repo with 300+ commits over a year, most of them the candidate’s", title: "clinic-scheduler", quote: "Three clinics have run every shift on it since September 2025." }],
      },
      {
        text: "Sat with the people using it for six shifts and wrote down every place they got stuck.",
        evidence: [{ trust: "verified", sourceType: "Blog post", description: "A post on the candidate’s own site about a year of running the tool", title: "A year of clinic-scheduler", quote: "I sat at the front desk for six Saturday shifts and wrote down every place a volunteer got stuck." }],
      },
      {
        text: "Added text reminders and measured the change, with no-shows falling from 18% to 7%.",
        evidence: [{ trust: "verified", sourceType: "GitHub repo", description: "The same TypeScript repo, in a section on what changed after launch", title: "clinic-scheduler", quote: "No-shows dropped from 18% to 7% after I added text reminders." }],
      },
    ],
    levels: [
      { requirementId: "r1", level: 3, note: "A launched tool that three clinics use, with a year of commits after launch." },
      { requirementId: "r2", level: 2, note: "A post describes six shifts spent watching volunteers use it." },
      { requirementId: "r3", level: 2, note: "The shift picker was rewritten after double-booking showed up in use." },
      { requirementId: "r4", level: 0, note: "Nothing in the work Patron read." },
    ],
    gaps: ["No sign yet of connecting a product to an EHR, a billing system or another outside system.", "A summer at an endowment office is described in the candidate’s own words, with nothing Patron could open."],
  },
  {
    id: "c2",
    alias: "Candidate B",
    headline: "Redesigned the ordering flow of a campus dining app and shipped it with the team that runs it.",
    why: [
      {
        text: "Redesigned the ordering flow of an app that about 900 students use each week, and shipped it with the team.",
        evidence: [{ trust: "verified", sourceType: "Live site", description: "A live web app with a public changelog that names the candidate’s releases", title: "dining.example changelog", quote: "Version 3.2 ships the new order flow, used by about 900 students a week." }],
      },
      {
        text: "Ran hallway tests with 20 students and cut the order flow from seven taps to three.",
        evidence: [{ trust: "document", sourceType: "Case study", description: "A design case study with test notes and before-and-after screens", title: "Ordering flow case study.pdf", quote: "After 20 hallway tests the order flow went from seven taps to three." }],
      },
    ],
    levels: [
      { requirementId: "r1", level: 2, note: "A team product, with the candidate’s own releases named in the changelog." },
      { requirementId: "r2", level: 3, note: "Test notes from 20 sessions and the redesign that followed." },
      { requirementId: "r3", level: 2, note: "The changelog lists fixes the candidate shipped after the new flow went live." },
      { requirementId: "r4", level: 0, note: "Nothing in the work Patron read." },
    ],
    gaps: ["Most of the code is a team’s. Patron could confirm the design work and 40 of the repo’s commits as the candidate’s.", "No sign yet of connecting a product to an EHR, a billing system or another outside system."],
  },
  {
    id: "c3",
    alias: "Candidate C",
    headline: "Built a shift-swap bot for a hospital volunteer program and ran it for two semesters.",
    why: [
      {
        text: "Built a shift-swap bot that 60 hospital volunteers used for two semesters, and fixed it as problems came up.",
        evidence: [{ trust: "verified", sourceType: "GitHub repo", description: "A Python repo with 150+ commits, all of them the candidate’s", title: "swapbot", quote: "60 volunteers swapped 410 shifts through the bot across two semesters." }],
      },
      {
        text: "Connected the bot to the hospital’s scheduling export and handled the weeks when the export was wrong.",
        evidence: [{ trust: "self_reported", sourceType: "Self-described", description: "Described in the candidate’s own words. There was nothing for Patron to open.", title: "In their words", quote: "I wrote the import from the hospital’s weekly scheduling export and a check for weeks when it was wrong." }],
      },
    ],
    levels: [
      { requirementId: "r1", level: 2, note: "A bot with a stated number of users, though not a web app." },
      { requirementId: "r2", level: 2, note: "Commit messages cite volunteer requests behind several changes." },
      { requirementId: "r3", level: 2, note: "Fixes continue across both semesters it ran." },
      { requirementId: "r4", level: 1, note: "The integration is self-described, so it can show some sign at most." },
    ],
    gaps: ["The link to the hospital’s scheduling export is self-described. Ask to see it."],
  },
];

/* ---------- after the intro: what the career office sees ---------- */

/** The career office demo as it opens (../demo/ocs-counts.ts), so both pages show the same numbers. */
export const OUTCOMES = [
  { label: "Shortlisted", value: 26 },
  { label: "Intros requested", value: 13 },
  { label: "Approved by the student", value: 9 },
  { label: "First conversations", value: 6 },
  { label: "Interviews", value: 4 },
  { label: "Offers", value: 2 },
  { label: "Hires", value: 1, tone: "moss" as const },
];
