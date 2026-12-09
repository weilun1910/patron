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

