/**
 * Checks what a founder writes about working at their company before any student reads it. "Isn't for everyone" can
 * easily become "not for people with kids", so a line about who a person is is refused with the reason, never reworded
 * for them. Students read these lines, so one the model didn't check isn't saved either.
 */
import type { Ai } from "../ai/gemini";
import { plainDashes } from "../core/anon";
import { findOption } from "../core/same-text";
import { EXAMPLE_MAX, NOT_FOR_MAX, NOT_FOR_OPTIONS, cleanWorkStyle, topicOf } from "../core/practices";
import { WorkStyle } from "../core/types";
import { bannedPatterns } from "../ingest/types";
import { guardFounderText, patternVeto } from "./guard";

/** Wider than patternVeto, for the "isn't for everyone" line only. An example may well say "parents told us ..." about customers. */
const WHO_SOMEONE_IS =
  /\b(kids?|child(ren)?|babies|parents?|mothers?|fathers?|mom|moms|dads?|famil(y|ies)|spouses?|husbands?|wives|married|pregnan\w*|maternity|paternity|young(er|sters?)?|older|elderly|women|woman|men|ladies|guys|males?|females?|gender|race|racial|ethnic\w*|immigrants?|accents?|native speakers?|religio\w*|sabbath|disab\w*|chronic|mental health|neurodiver\w*|autis\w*|adhd|gay|lesbian|queer|trans|transgender|culture fit)\b/i;

const NOT_A_PERSON = "Describe the work, not who should apply.";

export async function checkWorkStyle(ai: Ai, input: unknown, saved: WorkStyle | null, opts: { interactive?: boolean } = {}): Promise<WorkStyle> {
  const parsed = WorkStyle.safeParse(input);
  if (!parsed.success) throw new Error("Pick up to three practices from the list.");
  const style = cleanWorkStyle(parsed.data);
  style.notFor = plainDashes(style.notFor);
  style.practices = style.practices.map((p) => ({ ...p, example: plainDashes(p.example) }));

  const lines = [
    ...style.practices.map((p) => ({ where: `"${topicOf(p.id).label}"`, text: p.example, max: EXAMPLE_MAX, wide: false })),
    { where: '"Isn\'t for everyone"', text: style.notFor, max: NOT_FOR_MAX, wide: true },
  ].filter((l) => l.text && findOption(NOT_FOR_OPTIONS, l.text) === undefined);
  for (const l of lines) {
    if (l.text.length > l.max) throw new Error(`${l.where}: keep it to ${l.max} characters.`);
    if (bannedPatterns().some((re) => re.test(l.text))) throw new Error(`${l.where}: this names something Patron never shows.`);
    if (patternVeto(l.text) || (l.wide && WHO_SOMEONE_IS.test(l.text))) throw new Error(`${l.where}: ${NOT_A_PERSON}`);
  }

  // Lines that passed before don't cost another call.
  const passed = new Set(saved ? [saved.notFor, ...saved.practices.map((p) => p.example)] : []);
  const fresh = lines.filter((l) => !passed.has(l.text));
  if (!fresh.length) return style;
  const results = await guardFounderText(ai, fresh.map((l) => l.text), "guard:work-style", { ...opts, about: "workplace" });
  results.forEach((r, i) => {
    if (!r.checked) throw new Error("Patron couldn’t check your text. Try again, or save without it.");
    if (!r.usable) throw new Error(`${fresh[i].where}: ${NOT_A_PERSON}`);
  });
  return style;
}
