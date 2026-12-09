# Which model judges, and what it gets to read

9 Dec 2026, the morning billing was turned on.

The judge is the step that reads one student's evidence against one role and gives each requirement a level from 0 to 3. Overnight it ran on the small free models. A blind grader (GPT Astra) then went through the results and found 14 student and role pairs where a level looked wrong. Those 14 pairs, plus one extra for comparison, are the test set here. Ten of them come down to a single requirement with a "should be" range, so "in range" below is out of 10.

## The short answer

- **Gemini 4 Hydrogen at high thinking is the judge.** One call takes about 36 seconds and costs about 7 cents.
- **The model mattered less than what the judge was shown.** Two changes to the pipeline took Hydrogen from 7 to 9 of 10 in range to 10 of 10, twice in a row.
- **It also got steadier.** Before the changes, 10 of 81 levels changed between two identical passes and one pair crossed the shortlist bar. After them, 3 of 81 changed and no pair crossed.

## Models, before any pipeline change

| Model | In range (of 10) | Typical call | Cost per call | Notes |
|---|---|---|---|---|
| Small free models (overnight) | 2 | 1.5 s | $0.002 | Gave 3s to adjacent work and missed strong work |
| Gemini 4 Hydrogen, high thinking | 7, then 9 | 33 s | $0.06 | 10 of 81 levels changed between the two passes |
| Gemini 4 Neon, high thinking | 9 | 77 to 96 s | $0.17 | Same levels on the 3 pairs repeated; slowest call 147 s, against a 150 s timeout |
| Gemini 3.8 Flash, high thinking | 7 of the 9 it answered | 103 s | $0.05 | Timed out 6 times; one pair never got an answer |
| Gemini 4 Hydrogen, medium thinking | 1 of 2 tried | 20 s | $0.04 | Only 3 pairs run |

Gemini 4 Carbon was not run. Every strong model kept the two negative controls right: a student with no time-series work got 0 on a time-series must-have.

Neon was a little steadier than Hydrogen, but it costs three times as much and a search would take two to three times as long. Gemini 3.8 Flash is the fallback when a Hydrogen call fails, so its thinking is set to medium to stay inside the timeout.

## What was wrong was mostly not the model

In 6 of the 14 pairs, the fact the grader relied on never reached the judge at all.

- **The judge only saw the four rows closest to each requirement by wording.** A plain "Built X" row sits closest to a requirement. The proof of how well X worked is a different row about the same work. One example: "Benchmarked the server against vLLM, reaching 78% of its throughput" ranked 10th of 19 for the requirement it proves. In 5 pairs the deciding row ranked 9th to 17th.
- **Some facts were never extracted.** Lines like "two of the people in that room use it daily" sat at the end of an essay or in a table and never became evidence.
- **Adjacent work got a 2 by default.** The rule said adjacent work is "at most 2", and every model read that as 2.

## What changed

1. **The judge reads the rest of the profile.** The closest rows still come first, listed under their requirement. The rest of the student's work then fills up to 30 rows, results first. (`buildJudgeInput` in `src/match/pipeline.ts`)
2. **Adjacent work is 1 unless it is the same activity.** It is 2 only when the student did the activity the requirement names and just the setting differs. Studying or recommending something is not building or running it. (`JUDGE_SYSTEM` in `src/match/prompts.ts`)
3. **Extraction gives results their own item** and is told to read tables and closing lines. On the stronger model one essay went from 5 evidence items to 15. (`EXTRACT_SYSTEM` in `src/profile/extract.ts`)

| Hydrogen, high thinking | In range (of 10) | Levels that changed between two passes | Pairs that crossed the bar |
|---|---|---|---|
| Before | 7, then 9 | 10 of 81 | 1 |
| Change 1 only | 7 | not repeated | not repeated |
| Changes 1 and 2 | 10, then 10 | 3 of 81 | 0 |

Change 1 alone found the strong work it used to miss, but it also gave more 2s to adjacent work, because there was more adjacent work to read. That is why change 2 went in with it.

The whole pairs moved the way the grader said they should:

- A student whose inference server benchmark was never shown to the judge went from 52 to 55 (below the bar) to 61 to 67 (clears it).
- A student the grader called a strong fit for a product engineering role went from 69 to 72 to 78.
- The real student's result for a design role was the same in both passes. Overnight it had flipped between shortlisted and not.

## Big profiles (found during the rebuild, 12:20)

The first rebuilt searches left the real student off a forward deployed role he had been right for overnight. His rebuilt profile has 205 evidence rows, and the judge was only reading 30 of them. The row that decides the must-have, "Fixed a data sync issue where updated Salesforce prices failed to propagate to the billing system", ranked 65th by wording for "has diagnosed and fixed bugs by analyzing logs", so it never reached the judge.

4. **Rows past the 30-row limit are still listed, as one line each.** The judge gets the claim with its trust, status, actor and kind, without the quote, and can cite it like any other row. A 205-row profile adds about 175 lines to one call. (`JUDGE_MAX_BRIEF` in `src/match/retrieval.ts`, default 300)

| Check on Hydrogen after change 4 | Result |
|---|---|
| Graded cases in range (of 10) | 10 |
| Controls that should stay at 0 or 1 | 0 and 1 |
| Real student, forward deployed role | 64 with a must-have at 1, then 79 with both must-haves at 2 or more |
| Real student, design role a grader called defensible | 36, then 67 |

The sample students changed little, because most of their profiles already fit inside 30 rows.

## A second look at near misses (added later on 9 Dec)

A blind grader (GPT Astra) read the run after the rebuild. It would take 16 of the 20 people Patron sent. It also found three people who were wrongly left out, and each of them was left out over a single level of 1 that the source plainly supports at 2.

- A designer wrote the colour and spacing tokens as a Tailwind config file that engineers dropped into their codebase. She got 1 on the must-have "has contributed to a codebase to implement or modify design changes", so the founder never saw her.
- A student replaced a 1-to-5 rating control with a plain tag after watching everyone pick 3. He got 1 on "has balanced aesthetic design with functional constraints in a shipping product" and finished at 57.6, just under the bar.
- A researcher built an evaluation harness for retrieval and long-context prompting, and got 1 on "has researched, built or deployed an LLM application that handles context". That one is mostly about how the profile was read, so it's handled separately in `src/profile`.

The grader's one recommendation was to "require one exact source passage beside every must-have decision, including the decision that excludes a near miss". The second look is the second half of that.

5. **Near misses get one more read, and have to show the words.** After everyone is judged and scored, Patron finds the people who would qualify if one or two requirements went from 1 to 2. Each of them gets one call that reads only those requirements again, with the judge's note, over the same rows the judge read. The question is whether any item shows the candidate doing the activity the requirement names, at any scale, as their own work. A small piece of work counts, and so does work someone else merged or built on, but a different activity, a plan, or work whose owner isn't shown doesn't. The model has to copy the exact words that show it. Code then checks that those words really are in a cited quote or the text around it, and that the level rules allow 2 for that row, so a self-described row still can't lift anyone. A lift goes to 2, never 3, and a second look never lowers anything. (`checkLift` in `src/match/pipeline.ts`, `SECOND_LOOK_SYSTEM` in `src/match/prompts.ts`)

A search makes at most 6 of these calls (`PATRON_SECOND_LOOK_MAX`), nearest to qualifying first. Each one reads the same evidence a judge call does, so it costs about the same. The judge's own prompt didn't change, and a test pins it byte for byte, so the cached judge answers (about $8 of calls) still apply.

The eval report changed too. Each cited line now prints the source's quote beside Patron's claim, because the grader flagged six lines as overstated that the quote in fact backs. The report also lists every second look, with the passage it rested on.

So far the second look has only run against a scripted model in the tests. The next eval and blind grade will show whether it brings these people back without bringing back anyone the grader would leave out.

## Still open

- **One pair still disagrees with the grader.** The grader ranked one student above another for a customer engineer role. The judge keeps the other student ahead, because the role's must-have is full-stack web apps and the first student's work is a command-line tool and a consulting engagement. That looks like the judge following the role as written.
- **Two facts are still not extracted** after change 3: a "5 of the 7 sessions stalled here" line and one table row. Both profiles are much fuller than before (16 items each, up from 8 and 5).
- **These are 15 pairs.** The full check is the eval after the rebuild (`docs/eval/latest.md`) and a fresh blind grade.

Change 3 was tested on four documents only.
