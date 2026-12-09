/**
 * The check on what Patron found in a private repo, before anything is stored. This is the last time a private quote
 * meets a model: every later model sees only the claim (src/core/private-evidence.ts), so the claim has to be checked
 * against its quote here.
 *
 * 1. Plain code drops any claim that names the repo, its owner, a path segment, a file name or a private term, and
 *    turns a work label or summary that does into a general one.
 * 2. One fast model call per artifact asks, for each claim and its quote, whether the quote backs the claim and
 *    whether the claim names a product, company, client, person, internal tool or unreleased feature. Anything not
 *    backed, or that names something, is dropped. An item the answer leaves out is dropped too.
 */
import { z } from "zod";
import type { Ai } from "../ai/gemini";
import { leaksPrivate, type PrivateIdentity } from "../core/private-evidence";
import type { ExtractResult } from "./extract";

export const PRIVATE_WORK_LABEL = "A private project";

export const PRIVATE_CHECK_SYSTEM = `You check lines a hiring tool wrote about a student's private code repository. A founder will read each claim, but never the quote, the code or the repository's name. The student shared the repository on the condition that nothing gives the project away.

For each item you get a claim and the exact quote from the repository it came from. Answer two questions per item.
- supported: true only if the quote by itself shows what the claim says. A claim that adds a result, a scale or a detail the quote doesn't show is not supported.
- namesSomething: true if the claim names, or would let someone guess, a specific product, project, company, client, person, internal tool, codename, server, customer or a feature that hasn't shipped, or gives a business number like revenue, prices or user counts. General technical words are fine: languages, frameworks, libraries, databases, kinds of systems ("a payments backend", "a Postgres schema", "integration tests").

Answer for every item, by its number.`;

const CheckOutput = z.object({
  items: z.array(z.object({ i: z.number(), supported: z.boolean(), namesSomething: z.boolean() })),
});

export function privateCheckPrompt(items: Array<{ claim: string; quote: string }>): string {
  return ["ITEMS (number | claim | quote):", ...items.map((it, i) => `${i + 1} | ${it.claim} | ${it.quote.replace(/\s+/g, " ")}`), "", "Return supported and namesSomething for every item."].join("\n");
}

/**
 * Applies both checks to one artifact's extraction. `identity` names the repo, owner, paths and private terms; its
 * quotes are ignored here (a claim may share words with its own quote).
 */
export async function checkPrivateExtraction(ai: Ai, res: ExtractResult, opts: { identity: PrivateIdentity; cacheOwner?: string }): Promise<ExtractResult> {
  const names: PrivateIdentity = { terms: opts.identity.terms, quotes: [] };
  const leaks = (s: string | null | undefined) => !!s && leaksPrivate(s, names);
  const dropped = [...res.dropped];

  // Works: a label, summary or role that names the repo becomes general. Never an organisation.
  const relabel = new Map<string, string>();
  const works = res.works.map((w) => {
    const label = leaks(w.label) ? PRIVATE_WORK_LABEL : w.label;
    if (label !== w.label) relabel.set(w.label, label);
    return { ...w, label, summary: leaks(w.summary) ? "" : w.summary, role: leaks(w.role) ? null : w.role, org: null };
  });

  // Items: plain code first, so a claim naming the repo never even reaches the model.
  const plain = res.items.filter((it) => {
    if (leaks(it.claim)) {
      dropped.push({ reason: "names_private", claim: "" });
      return false;
    }
    return true;
  });
  let kept = plain;
  if (plain.length) {
    const out = await ai.json({
      purpose: "private:check",
      tier: "fast",
      system: PRIVATE_CHECK_SYSTEM,
      prompt: privateCheckPrompt(plain),
      schema: CheckOutput,
      temperature: 0,
      ...(opts.cacheOwner ? { cacheOwner: opts.cacheOwner } : {}),
    });
    const verdict = new Map(out.items.map((v) => [v.i, v]));
    kept = plain.filter((_, i) => {
      const v = verdict.get(i + 1);
      const ok = !!v && v.supported && !v.namesSomething;
      if (!ok) dropped.push({ reason: !v ? "unchecked" : !v.supported ? "unsupported" : "names_something", claim: "" });
      return ok;
    });
  }
  const items = kept.map((it) => {
    const workLabel = relabel.get(it.workLabel) ?? (leaks(it.workLabel) ? PRIVATE_WORK_LABEL : it.workLabel);
    // The claim is already general, so the founder-safe version is the claim itself.
    return { ...it, workLabel, anonClaim: it.claim };
  });
  return { ...res, works, items, dropped, grounded: res.grounded };
}
