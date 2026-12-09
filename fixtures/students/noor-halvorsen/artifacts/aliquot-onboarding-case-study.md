---
kind: page
title: Aliquot - onboarding redesign for a seed-stage lab software startup
url: null
trust: verified
meta: { "platform": "Portfolio", "published": "2026-05-20", "role": "Freelance product designer", "timeline": "Jan to Apr 2026", "client": "6-person seed-stage startup" }
---

# Aliquot: onboarding a lab in 40 minutes instead of 3 days

**Client:** Aliquot, a 6-person seed-stage startup making inventory software for small biotech and academic labs.
**My role:** freelance product designer, about 10 hours a week, paid. Onboarding flow, a small design system, empty states.
**Worked with:** the CEO, the head of product and two engineers.
**Timeline:** January to April 2026. Launched March 9, 2026.

## The problem

Labs signed up, then didn't stick. Aliquot defines an activated lab as one that has imported at least 25 inventory items and invited at least one labmate within 7 days of signing up. In Q4 2025 only 18% of 143 new labs got there.

The team's guess was that the invite step needed better copy. I wanted to see the whole path first.

## Research

- Watched 7 recorded onboarding sessions of new labs, start to drop-off.
- Interviewed 5 lab managers: three who activated and two who churned.
- Mapped every screen from signup to first useful moment. There were 11.

What I found:

1. **The import step was a wall.** To bring in their inventory, labs uploaded a spreadsheet and then had to map 14 columns by hand before seeing anything. 5 of the 7 sessions stalled here. One lab manager said her spreadsheet "has been inherited by four postdocs" and has columns nobody can explain.
2. **The invite came before any value.** We asked people to invite labmates on screen 3, before there was anything in the app worth showing them.
3. **The product tour got skipped.** 6 of 7 dismissed the tooltip tour within 3 seconds.

## The redesign

**Start with one shelf.** Instead of importing everything, the first screen asks you to add the contents of one shelf or one freezer box: paste rows, scan barcodes, or type. Ten items is enough to see the inventory view working.

**Guess the columns.** When you do upload a full spreadsheet, the app guesses the mapping and shows a preview with the guesses highlighted. You fix the wrong ones instead of filling in all 14. I prototyped this interaction in Framer so the engineers could feel the timing before building it.

**Invite after the first win.** The invite prompt now appears after your first 10 items are in, with a preview of what your labmate will see.

**Empty states that teach.** I replaced the tour with empty states on each main screen that explain what goes there and offer one action. No tooltips.

## The design system

Aliquot had no design system. Every screen had been built one at a time with slightly different buttons. I built a small one in Figma:

- Color and spacing tokens, plus a type ramp with two families.
- 16 components: buttons, inputs, select, table row, item card, toast, modal, empty state, and a few others.
- Usage notes for each component, kept short.

I also wrote the color and spacing tokens as a Tailwind config file that the engineers dropped into their existing codebase. The engineers built everything else.

## Testing

Before launch I ran remote moderated tests with 8 lab managers and grad students on the new prototype. Task: "Get your first freezer box into Aliquot." 8 of 8 completed it, median 6 minutes. In the old flow, the equivalent task in the 7 recordings never finished in under 30 minutes.

Two changes came out of testing: the barcode option moved up (grad students used it first every time), and I removed a "lab name" field from signup because people stopped to think about it.

## Results

Six weeks after launch, compared with Q4 2025:

| Metric | Before | After |
|---|---|---|
| Activation (25 items + 1 invite in 7 days) | 18% of 143 labs | 31% of 97 labs |
| Median time to first 25 items | 3.2 days | 40 minutes |
| Import-related support tickets per month | 22 | 6 |

Caveats: the two cohorts are different sizes and different seasons, and a conference in March brought in a burst of signups. The head of product and I agreed the time-to-first-items change is the cleaner signal.

## What I learned

The team asked for better invite copy. The real problem was eight screens earlier. Watching the recordings before designing anything saved us from polishing the wrong step.
