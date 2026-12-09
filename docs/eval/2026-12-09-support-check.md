# Stricter support check: offline gate, not adopted (9 Dec 2026, 04:00)

Astra graded 94 founder-facing lines blind and found 26 overstated. I tried two stricter support prompts by replaying them over the stored headlines and why lines of the 23 shortlisted cards. Each prompt got one fast-tier call per card, against the evidence the pipeline cites. Kit: tmp/support-replay/ (replay.mts, labels.json, both prompts, both outputs).

Gate: flag at least 13 of the 26, and at most about 1 in 10 of the 64 lines Astra called accurate.

| Variant | Astra's 26 | Accurate lines flagged | Lines with no answer |
|---|---|---|---|
| v1: the quote is the only support, eight named failure types, exact-words problem | 7 | 9 of 64 | 11 |
| v2: v1 plus splitting each line into parts with the source words for each, lines numbered from 1 | 5 | 2 of 64 | 0 |

Neither passed, so behaviour is unchanged. The calls were 47 live, all on the lite models.

## Labels
Five of Astra's 26 are supported by the cited quote or the text around it. Astra read only the extracted claims.
- "before they're sent" and "became my team's standard" are in the quote. That covers four of the real student's lines.
- "setting component and hierarchy standards" is in the text around the quote.

On the 21 remaining overstated lines, v1 caught 6 and v2 caught 5.

## What the lite model misses
It passes the setting's scale ("handling millions of requests"), merged versions ("93% on 200 documents") and a scripted demo called "shipped". It does this even with the failure types named and the source words required. v2 cut false flags to 2, but the model still says "same" when the words differ. A stronger model is the likely fix. The scarce models have 13 to 17 calls left today and cannot cover a seed.

## Found on the way (not changed)
- The live support prompt numbers the headline -1. In v1, which used that numbering, the model left 11 of 94 lines unanswered, including 3 headlines. A line with no answer passes, so some lines go unchecked today. v2 numbered from 1 and got no omissions.
- Two why lines on one card are bare "about" phrases: "an automated customer service system" and "a high-traffic retail store". No check catches a why line that is not a sentence.

## What changed afterwards (04:06)
Both things found on the way are now fixed in `src/match/pipeline.ts`, with tests in `tests/matching/pipeline.test.ts`.
- The support call numbers its lines from 1, and a line that gets no answer is asked about once more in a call of its own.
- A why line has to be a sentence. One that starts in lower case or has fewer than six words goes back to the fix round and is dropped if it never comes back as a sentence.

One live search checked both on the small models: Eragon's product design role, re-run at 04:06 (6 live calls, 38 seconds).
- The support check answered every line. It flagged three, and one line on the designer's card was dropped: it credited her with an opt-in increase that came from the whole release. Astra had flagged the same line.
- The real student is no longer on that shortlist. His judge call ran fresh, because the prompt now words a double major differently, and two requirements came back one level lower. His fit went from 61.1 to 52.8 on the same evidence, and the bar is 60. Borderline results move between runs on the small judge.

The other 14 searched roles still hold cards written before these fixes. `npm run seed` rewrites them.


## With billing on (11:20)
The key moved to a paid tier on the morning of 9 Dec, so the same 94 labelled lines were replayed on the stronger models. Each row is one run, with the cache off.

| Model and prompt | Overstated lines caught (of 26) | Accurate lines flagged (of 64) |
|---|---|---|
| Lite models, old prompt (overnight) | 7 at best | 9 |
| Gemini 3.8 Flash, old prompt | 18 | 24 |
| Gemini 3.6 Flash, strict prompt | 16 | 13 |
| **Gemini 3.8 Flash, strict prompt** | **19, 18 and 19 in three runs** | **5, 6 and 6** |
| Gemini 4 Hydrogen, strict prompt, low thinking | 19 | 17 |
| Gemini 4 Hydrogen, strict prompt, medium thinking | 23 | 30 |
| Gemini 4 Neon, strict prompt | 22 | 29 |

The strict prompt is the "v1" from the overnight test: it names the eight kinds of overstatement the grader found and makes the model quote the words that overreach.

What the table says:
- The strict prompt on Gemini 3.8 Flash is the one to use. It catches about three in four of the overstated lines and rarely flags a good one. The old prompt on the same model flags four times as many good lines.
- The seven lines it misses are all on the real student's cards, where the cited evidence is a short portfolio extract. Five of those are the lines that turned out to be supported by the fuller source (see "Labels" above).
- Its five or six "wrong" flags are mostly fair. One example: a line said a test rubric was "derived from property management handbooks", and no source mentions handbooks.
- Hydrogen and Neon catch a few more, but they flag nearly half of the good lines, mostly for small things: "design files" when the source has one file, "language models" when the source says which model. Each flag sends a line back to be rewritten, so that much strictness would strip the cards.

So the pipeline now uses the strict prompt (`SUPPORT_SYSTEM` in `src/match/prompts.ts`), and Gemini 3.8 Flash is first in the fast chain. One check of a whole card costs about half a cent.

## After the second blind grade (13:10)
The cards were rewritten by Gemini 4 Hydrogen during the rebuild, and Astra graded them blind again ([its report](2026-12-09-blind-grade-2.md)). It flagged 28 of 99 lines. Six of those are backed by the quote or the text around it, which the report it read did not print. That leaves 22 lines that say more than their source.

They are a different kind of mistake from last night's. Most of them credit a real result to the wrong change. One card says an interrupt fix cut current to 2.6 mA, when the source gives that figure for three changes together. Another credits a redesign's drop in support tickets to one named screen. The rest move a number to a different thing: "90% accuracy" on 500K invoices, when a reviewer found 90% of the first real flags right, or a commit share written as a share of the app.

The eight-problem wording had let all of these through, because none of the eight names them. So the check got two more problems, "a result credited to the wrong cause" and "a number moved to a different thing", and the writer got the same two rules.

| Prompt, on Gemini 3.8 Flash | Overstated lines caught (of 22) | Accurate lines flagged (of 71) | Backed lines flagged (of 6) |
|---|---|---|---|
| Eight problems (in use until 13:10) | 1 | 4 | 0 |
| **Ten problems (in use now)** | **11** | **4** | **0** |

The eleven it still misses are the subtle ones, where the line is true sentence by sentence and only the joining word ("cutting", "lifting") makes the wrong link. The writer's new rule is aimed at those: two evidence items in one line are joined by "and", never as cause and effect. Whether that works shows up in the next grade.

