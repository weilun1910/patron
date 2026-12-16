/**
 * The numbers on the demo's career office page, worked out in one place so the tiles and the funnel always agree.
 *
 * The history is made up for the demo and leaves out whoever is visiting. What the visitor does in the demo (publish
 * the sample student, request an intro, approve it) is added on top. With nothing done yet the page shows 13 intros
 * requested and 9 approved. The first request makes it 14 and the first approval 10. The visitor can only add a
 * request and a student's yes, so the steps after that stay as history and never move. Pure: no state, no storage.
 */

/** The made-up history from before this visit. */
export const OCS_HISTORY = {
  /** Students open to matching, not counting the demo's own sample student. */
  published: 25,
  startups: 8,
  shortlisted: 26,
  requested: 13,
  approved: 9,
  conversations: 6,
  interviews: 4,
  offers: 2,
  hires: 1,
  worth: { students: { yes: 5, no: 1 }, startups: { yes: 4, no: 2 } },
} as const;

/** What happened in this visit, as the demo workspace passes it in. */
export interface DemoVisit {
  /** Whether the demo's sample student is published. */
  published: boolean;
  /** Intros the visitor requested, whatever became of them, so approved and declined ones count too. */
  requested: number;
  /** Of those, how many the student approved. */
  approved: number;
}

export interface OcsStep {
  label: string;
  value: number;
  /** `yes` is the student's yes, drawn in moss. */
  tone?: "yes";
}

export interface OcsCounts {
  published: number;
  startups: number;
  requested: number;
  approved: number;
  funnel: OcsStep[];
  /** This visit's own part of the counts, after cleaning. */
  visit: DemoVisit;
}

/** A count from the browser's saved state could be anything. Anything that isn't a whole number of at least one is zero. */
function whole(n: unknown): number {
  return typeof n === "number" && Number.isFinite(n) && n >= 1 ? Math.floor(n) : 0;
}

export function ocsCounts(visit: DemoVisit): OcsCounts {
  const approved = whole(visit.approved);
  // An approved intro was requested first. A student who said yes is in both steps once, never added twice.
  const requested = Math.max(whole(visit.requested), approved);
  const published = visit.published === true;
  const h = OCS_HISTORY;
  const total = { requested: h.requested + requested, approved: h.approved + approved };
  return {
    published: h.published + (published ? 1 : 0),
    startups: h.startups,
    requested: total.requested,
    approved: total.approved,
    funnel: [
      // Only someone on a shortlist can be asked, so the first step is never smaller than the second.
      { label: "Shortlisted", value: Math.max(h.shortlisted, total.requested) },
      { label: "Intros requested", value: total.requested },
      { label: "Approved by the student", value: total.approved, tone: "yes" },
      { label: "First conversations", value: h.conversations },
      { label: "Interviews", value: h.interviews },
      { label: "Offers", value: h.offers },
      { label: "Hires", value: h.hires },
    ],
    visit: { published, requested, approved },
  };
}

/** "1 intro request", "2 approvals". */
function counted(n: number, one: string): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? one : `${one}s`}`;
}

/** The one line over the tiles: what these numbers are, and what this visit has added to them so far. */
export function visitLine(c: OcsCounts): string {
  const { published, requested, approved } = c.visit;
  const lines = [
    requested
      ? `Your visit added ${counted(requested, "intro request")}${approved ? ` and ${counted(approved, "approval")}` : ""} to these sample counts.`
      : "These are sample counts from before your visit. When you request an intro as the startup, it's added here.",
  ];
  if (!published) lines.push("The demo student isn't published right now, so they're not in the published count.");
  return lines.join(" ");
}
