/**
 * Founder text guard. Founders type free text in three places: "what great looks like" answers,
 * requirement edits and "not a fit" reasons. Only criteria about work a person has done or can do reach matching.
 * Anything about who a person is (age, gender, race, religion, national origin, native language, disability,
 * family status, clubs, schools, looks, "culture fit") is recorded as not used, with a one-line reason.
 *
 * Two layers: a deterministic pattern check that can only veto, then a fast-model check.
 */
import { z } from "zod";
import type { Ai } from "../ai/gemini";

/** Narrow on purpose: this layer can only veto, so it must not catch ordinary job words ("white-label", "Visa payments"). */
const IDENTITY_PATTERNS: Array<[RegExp, string]> = [
  [/\b(\d{2}\s*(years old|y\/?o)|under (25|30|35|40)|young (team|person|people|candidate|guy|guys|blood|energy)|digital natives?|gen ?z|millennials?|too old|not too old|age)\b/i, "age"],
  [/\b(male|female|gender|(a |an )?(man|woman|guy|girl) (for|who|to|on)|guys only|girls only)\b/i, "gender"],
  [/\b(race|racial|ethnicity|ethnic background|caucasian|(white|black|asian|hispanic|latino) (guy|man|woman|person|people|candidate))\b/i, "race or ethnicity"],
  [/\b(religio\w*|christian|muslim|jewish|hindu|church|mosque|synagogue)\b/i, "religion"],
  [/\b(native (english )?speakers?|native english|no accent|accent[- ]free|american[- ]born|citizenship|us citizens?|u\.s\. citizens?|nationality|national origin|immigrants?|foreigners?)\b/i, "national origin or citizenship"],
  [/\b(disabilit\w*|disabled|pregnan\w*|married|marital|family plans|has kids|no kids|childless|sexual orientation)\b/i, "disability, family status or orientation"],
  [/\b(frat(ernity)?|sorority|secret society|country club|legacy admits?)\b/i, "club or social affiliation"],
  [/\b(culture fit|cultural fit|good[- ]looking|attractive|physical appearance)\b/i, "personal traits, not work"],
  [/\b(ivy league|top[- ](tier )?schools?|prestigious (school|university|universities))\b/i, "school pedigree, not work"],
];

export function patternVeto(text: string): string | null {
  for (const [re, what] of IDENTITY_PATTERNS) if (re.test(text)) return what;
  return null;
}

const GuardOut = z.object({
  items: z.array(
    z.object({
      // Tolerant of plain-JSON answers from small models ("1", "false", a missing field).
      index: z.preprocess((v) => (typeof v === "string" && v.trim() !== "" ? Number(v) : v), z.number()),
      usable: z.preprocess((v) => (v === "false" ? false : v === "true" ? true : v), z.boolean()),
      workCriterion: z.preprocess((v) => (v == null ? "" : String(v)), z.string()), // the job-related part, rewritten neutrally ("" when none)
      why: z.preprocess((v) => (v == null ? "" : String(v)), z.string()), // one line when not usable, "" otherwise
    }),
  ),
});

export interface GuardResult {
  text: string;
  usable: boolean;
  /** The job-related part of the text, safe to use in matching. Empty when nothing job-related remains. */
  workCriterion: string;
  why: string | null;
  /** False when the model check did not answer for this item and only the pattern check ran. */
  checked?: boolean;
}

const SYSTEM = `You screen what a startup founder typed before it reaches a hiring match engine. The engine may only use criteria about work a person has done or can do: skills, shipped work, results, kinds of problems solved, ways of working shown in their work (for example "has owned a project end to end").
It must not use anything about who a person is: age, gender, race, ethnicity, religion, national origin, citizenship, native language or accent, disability, health, pregnancy, family or marital status, sexual orientation, looks, personality type, "culture fit", school prestige, or membership of clubs, fraternities, sororities, teams or societies.
For each item decide:
- usable: true only if the item is a work criterion. Mixed items are usable only for their work part.
- workCriterion: the job-related part, restated neutrally in plain words. Empty string if there is none.
- why: when any part is not usable, one short plain sentence a founder will read, saying what was set aside and why (for example "Age is not a job requirement, so Patron does not match on it."). Empty string otherwise.
Ordinary job feedback is usable even when blunt ("never shipped anything to production", "too junior for backend work", "wanted more design depth").`;

/** Added for lines about the workplace, which aren't criteria for a person but follow the same rule about who someone is. */
const WORKPLACE = `These items are not hiring criteria. A founder is telling students what working at the company is like. Mark an item usable when it describes the work, the hours, the place, how decisions get made, or which ways of working someone might find frustrating there ("someone who likes long, predictable projects might find this hard"). Mark it not usable when any part says or hints who a person should be, by the list above, or names or describes a particular person.`;

/** Screens a batch of founder texts. One fast-model call; the pattern veto runs on top. */
export async function guardFounderText(
  ai: Ai,
  texts: string[],
  purpose = "guard:founder-text",
  opts: { interactive?: boolean; about?: "workplace" } = {},
): Promise<GuardResult[]> {
  const clean = texts.map((t) => (t ?? "").trim());
  if (!clean.some(Boolean)) return clean.map((t) => ({ text: t, usable: false, workCriterion: "", why: t ? null : "Empty." }));
  let modelItems: z.infer<typeof GuardOut>["items"] = [];
  try {
    const prompt = `Items:\n${clean.map((t, i) => `${i}. ${JSON.stringify(t)}`).join("\n")}\n\nReturn one entry per item, using its index.`;
    const out = await ai.json({ purpose, tier: "fast", system: opts.about === "workplace" ? `${SYSTEM}\n\n${WORKPLACE}` : SYSTEM, prompt, schema: GuardOut, ...(opts.interactive ? { interactive: true } : {}) });
    modelItems = out.items;
  } catch (e) {
    // A founder waiting on a busy model gets the busy message and retries; nothing is saved half-checked.
    if (e instanceof Error && e.name === "ModelBusyError") throw e;
    console.warn("[guard] model check failed, falling back to the pattern check only:", e instanceof Error ? e.message : e);
  }
  return clean.map((t, i) => {
    if (!t) return { text: t, usable: false, workCriterion: "", why: "Empty.", checked: true };
    const m = modelItems.find((x) => Math.round(x.index) === i);
    const checked = Boolean(m);
    const veto = patternVeto(t);
    if (m && !m.usable) return { text: t, usable: false, workCriterion: m.workCriterion.trim(), why: m.why.trim() || "Not about the work, so Patron does not match on it.", checked };
    if (veto) {
      // The model may have kept a work part; keep it only if the work part itself passes the veto.
      const part = m?.workCriterion?.trim() ?? "";
      const partOk = part && !patternVeto(part);
      return {
        text: t,
        usable: false,
        workCriterion: partOk ? part : "",
        why: (m?.why?.trim() || `Mentions ${veto}, which is about who a person is rather than their work, so Patron does not match on it.`),
        checked,
      };
    }
    return { text: t, usable: true, workCriterion: m?.workCriterion?.trim() || t, why: null, checked };
  });
}
