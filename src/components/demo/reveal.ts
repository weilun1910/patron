/**
 * What can be said about Maya right now. Candidate A on a founder's shortlist is Maya, so every reason a founder
 * reads about her has to rest on a quote she still lets Patron use. Switch off the repo and the reasons that quote
 * the repo leave with it.
 *
 * Her card is written by the sample scorer (./matching.ts) from the work that is visible. This file adds the two
 * things the screens need around it: the card with nothing to open, for a founder before a yes, and a second check
 * of every card against her own profile graph, so a reason can't outlive the quote behind it.
 *
 * Pure, so the student's preview, the founder's card and the tests all read the same answer.
 */
import { CANDIDATES, WORK_IDS, type SampleCandidate } from "../home/sample";
import { demoGraph } from "./graph";
import { anonymousCard, candidateCard } from "./matching";

/** Maya's card as the sample wrote it, before any switch is applied. */
export const MAYA_CARD = CANDIDATES[0];

export interface MayaVisible {
  /** Her card with the titles and quotes that open after a yes. null when none of her work is visible. */
  card: SampleCandidate | null;
  /** The same card with nothing to open, which is all a founder gets before she approves. */
  anonymous: SampleCandidate | null;
  headline: string;
  /** The reasons whose quotes are still in work she left visible. */
  reasons: SampleCandidate["why"];
  /** What Patron couldn't confirm, without anything about work she has hidden. */
  gaps: string[];
  /** The work a founder can open after a yes. */
  work: Array<{ id: string; type: string; label: string }>;
  /** Every quote behind her visible work, read from her profile graph. */
  quotes: Set<string>;
}

type Seen = Pick<MayaVisible, "quotes" | "work">;

/** A gap that describes one piece of work only makes sense while that work is visible. */
const aboutHiddenWork = (gap: string, work: MayaVisible["work"]) => /endowment/i.test(gap) && !work.some((w) => w.id === WORK_IDS.endowment);

/**
 * A second check on Maya's card before anyone reads it. It drops any reason whose quote isn't in her visible work
 * and any gap about work she has hidden. Other candidates have no switches in the demo, so their cards pass through
 * unchanged.
 */
export function onlyVisible(candidate: SampleCandidate, seen: Seen): SampleCandidate {
  if (candidate.id !== MAYA_CARD.id) return candidate;
  // A card may arrive with its quotes already taken off. The sample's own wording finds the quote behind each line.
  const known = new Map(MAYA_CARD.why.flatMap((line) => line.evidence).map((e) => [e.description, e.quote]));
  const shows = (e: SampleCandidate["why"][number]["evidence"][number]) => {
    const quote = e.quote ?? known.get(e.description) ?? null;
    return quote === null || seen.quotes.has(quote);
  };
  const why = candidate.why.map((line) => ({ ...line, evidence: line.evidence.filter(shows) })).filter((line) => line.evidence.length > 0);
  return {
    ...candidate,
    // A headline can lean on a reason that just left, so it falls back to the first reason still standing.
    headline: why.length === candidate.why.length ? candidate.headline : (why[0]?.text ?? candidate.headline),
    why,
    gaps: candidate.gaps.filter((gap) => !aboutHiddenWork(gap, seen.work)),
  };
}

export function mayaVisible(off: readonly string[], excluded: readonly string[]): MayaVisible {
  const { model, hidden } = demoGraph("maya", new Set(off), new Set(excluded));
  const ids = model.edges.filter((edge) => !hidden.has(edge.from)).flatMap((edge) => edge.evidenceIds);
  const quotes = new Set(ids.flatMap((id) => model.evidence.get(id)?.quote ?? []));
  const work = model.work.filter((node) => !hidden.has(node.id)).map((node) => ({ id: node.id, type: node.type, label: node.label }));
  const written = candidateCard({ excludedSources: [...off], excludedWork: [...excluded] });
  const card = written ? onlyVisible(written, { quotes, work }) : null;
  return {
    card,
    anonymous: card ? anonymousCard(card) : null,
    headline: card?.headline ?? "No work is included in matching right now.",
    reasons: card?.why ?? [],
    gaps: card?.gaps ?? [],
    work,
    quotes,
  };
}

/**
 * The shortlist as a founder may read it. Maya is on it only while she is published and at least one reason still
 * rests on work she left visible. Her card has nothing to open until `revealed`, which is an approved intro for
 * this role. Nobody else can say yes, so every other card is the anonymous one. Nobody is added and the order is kept.
 */
export function founderShortlist(shortlist: SampleCandidate[], published: boolean, seen: Seen, revealed = false): SampleCandidate[] {
  return shortlist.flatMap((candidate) => {
    if (candidate.id !== MAYA_CARD.id) return [anonymousCard(candidate)];
    if (!published) return [];
    const card = onlyVisible(candidate, seen);
    if (!card.why.length) return [];
    return [revealed ? card : anonymousCard(card)];
  });
}
