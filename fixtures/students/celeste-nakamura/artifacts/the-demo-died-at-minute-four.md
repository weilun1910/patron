---
kind: writing
title: The demo died at minute four
url: null
trust: verified
meta: { "platform": "Substack", "publication": "Back Office Notes", "published": "2026-04-23", "subscribers": 520 }
---

# The demo died at minute four

*Back Office Notes, 23 April 2026*

Two weeks ago I stood in a conference room in front of fourteen people from a community health network's billing office and watched my own tool get a number wrong, live, on a projector.

This is what happened, what I did in the ninety seconds after, and what I changed so it doesn't happen the same way again.

## The setup

Our club had been working with the network's revenue cycle team since February. Their problem was explanation-of-benefits letters from insurers. Billing specialists read each one and key the patient responsibility, the allowed amount and the denial codes into their billing system by hand, about 1,900 of them a month.

I'd been building pluck, a little Python tool that pulls fields out of PDFs with an LLM and checks its own work. The plan for the workshop was simple. Show the team ten de-identified letters going in, a clean spreadsheet coming out, and an exceptions file for anything the tool wasn't sure about. Then hand them a laptop and let them try their own.

The revenue cycle director was in the front row. So was the specialist with 19 years on the team, who had told me in our first interview that she'd "seen three of these come and go."

## Minute four

Letter number six was a two-page EOB where the claim table runs onto the second page. pluck pulled a patient responsibility of $48.20. The real number was $312.75.

The validator caught it, because the line items didn't add up to the total, and it did exactly what I built it to do. It retried. The retry was wrong the same way. Then it wrote the letter to the exceptions file. On the projector that looked like a spinner, a spinner, and then a red row.

Somebody in the back laughed, not unkindly. The specialist with 19 years crossed her arms.

## The ninety seconds

I had a recorded backup video. I didn't use it, because everyone had just watched the live version fail, and switching to a perfect recording would have looked like hiding.

What I said was roughly: "Okay, this is actually the part I most wanted to show you, just not this early. When it isn't sure, it doesn't guess. It puts the letter here. So what would you do with this one?"

Then I asked the specialist with 19 years to walk us through it. She came up, looked at the PDF and said, "Page two. It always continues on page two for this payer." She knew in four seconds what had taken my tool two calls and a retry to get wrong.

The next twenty minutes went better than any clean demo could have. The team started calling out which payers do what. I wrote them all on the whiteboard. By the end we had a list of eleven payer quirks that nobody had ever written down, and the director asked for a three-week pilot.

## What actually broke

When I got home I traced it. A month earlier I had shipped page selection: only send the pages that look relevant, to cut cost. It cut cost per document from about 4 cents to about 1, and accuracy on my eval set went up. But my eval set had no multi-page tables. Page two of that letter had no words like "patient responsibility" on it, just the rest of the table, so the filter threw it away.

My eval looked great because I had only tested what I'd thought to test.

## What I changed

- **The fix.** Continuation pages now stay in when a table header repeats or the page says "continued." I added 25 multi-page documents to the eval set. Overall accuracy is 93.8% on the bigger set, up from 92.3% on the old one. More importantly, the case that burned me is now a test.
- **Demo files go through the release the night before.** I'd tested letters 1 to 10 on an older version, before page selection. Now I run the exact files through the exact tagged version I'll present, and I pin it.
- **I show a failure on purpose.** Every demo now includes one letter I know will go to exceptions. It's the most convincing part. People who process paper for a living don't trust a tool that is never unsure.
- **I bring the payer list.** The eleven quirks from that whiteboard are becoming per-payer config in the tool. Two of the people in that room use it daily in the pilot.

The specialist with 19 years still crosses her arms when I come in. But she sends me the letters it gets wrong, and that is the most useful eval data I have.
