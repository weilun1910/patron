# Startup fixtures: sources and caveats

Written 9 Dec 2026. 10 startups, 16 roles. All are real companies with real public postings, labeled `isSample: true` (they have not joined Patron) and `verified: true`.

## How the postings were fetched

Every `rawText` is the posting text from the company's public applicant-tracking feed, fetched 9 Dec 2026 (`fetchedAt` 2026-12-09T05:20:00Z):
- Ashby: `https://api.ashbyhq.com/posting-api/job-board/<org>` (`descriptionPlain`)
- Greenhouse: `https://boards-api.greenhouse.io/v1/boards/<org>/jobs?content=true` (HTML stripped to plain text)

Each role's `sourceUrl` is the public posting page. Only typographic punctuation was normalized (curly quotes and long dashes to ASCII). No LinkedIn, no scraping of any site. Nothing was invented.

## The 10 startups

| id | Size | Stage | Roles | Facts from |
|---|---|---|---|---|
| phinity-labs | 7 | seed | Research Engineer - Hardware, Data | gunder.com and traded.co (seed $5.2M, Oct 2026), builtin.com (headcount) |
| sapien | 11-50 (null in JSON) | series_a (see below) | Product Engineer, Customer Engineer, Chief of Staff | fortune.com 2024-10-29 and 2026-09-08, LinkedIn range from search snippet |
| morphlabs | unknown, small | pre_seed | Electrical Engineering Intern, Research Intern | its own Greenhouse board only |
| sola | about 39 | series_a | Forward Deployed Engineer | sola.ai Series A post, fortune.com 2025-08-14, builtin.com |
| magic-patterns | 10 | series_a | Product Engineer, Product Designer | magicpatterns.com blog, YC company page |
| eragon | about 7 | seed | Member of Technical Staff - Product, Member of Design Staff - Product Design | techcrunch.com 2026-03-18, startuphub.ai |
| letta | 17 | seed | Research Engineer / Scientist (Memory), Software Engineer (Agent Harness) | prnewswire, techcrunch.com 2024-09-23, dealroom.co |
| extend | 25 | series_a | Founding GTM Ops Lead | businesswire 2025-06-17, YC company page |
| laurel | about 189 | growth | Enterprise Business Development Representative | fortune.com 2025-06-10, Revelio Labs |
| harvey | about 1,479 | growth | Associate Legal Engineer (New York) | harvey.ai blog, siliconangle 2026-09-09, Revelio Labs |

Full source URLs are in each `startup.json` `sourceNote`.

Role kinds covered: product engineer (Sapien, Magic Patterns, Eragon), forward deployed and customer-facing engineering (Sola, Sapien Customer Engineer), design (Magic Patterns, Eragon), generalist and operations (Sapien Chief of Staff, Extend GTM Ops, Laurel BDR), research and data (Phinity, MorphLabs Research Intern, Letta Research Engineer), hardware (MorphLabs EE Intern), backend and dev tools (Letta Agent Harness), legal (Harvey).

## The team doc's examples

- **Phinity Labs: real.** Seed-stage AI chip-design lab, 7 people, public Ashby board.
- **Sapien: real.** It matches the doc's "enterprise finance startup" (agents for finance and operations teams, NYC). The "Series A" label is the doc's. Public sources show an $8.7M seed (Oct 2024) and an undisclosed round at a $180M valuation (Sep 2026) that no source calls a Series A. I kept `series_a` to match the doc and said so in `sourceNote`. Careful: a different Sapien (sapien.io, data labeling) has its own "Series A" records.
- **Ledgerline: not used.** No public company called Ledgerline with a careers page or ATS board turned up (probed Ashby, Greenhouse and Lever for `ledgerline`). It looks like an illustrative example in the doc, so I skipped it.

## Well-known names

- **Laurel** (the professor is its head of product) is about 189 people at Series C, well above the target. Its public board had only experienced sales and GTM roles. I used the Enterprise BDR posting because it is the closest to early career, but it still asks for 12+ months of outbound sales, so expect few or no clear matches.
- **Harvey** instead of Runway. Runway's public board had only 3 roles, all senior or staff. Harvey is about 1,479 people. Its Associate Legal Engineer role requires a J.D. and 1-3 years of practice, so no undergraduate should clear the bar. Use it to show the engine sending nobody and saying what was missing.

## Gaps and uncertainties

- **Few true early-career postings at small startups.** Only MorphLabs (two internships, open to students) and Sola (FDE, "open to early-career engineers, new graduates") say so outright. Most of the rest list no years (Sapien Product and Customer Engineer, Magic Patterns, Eragon, Letta, Extend GTM Ops). Sapien Chief of Staff asks for 4-7 years, so it is a stretch for any student and tests the bar.
- **Data or analyst roles.** No small startup in the set had a junior data analyst posting. The closest are Extend GTM Ops (forecasting, pipeline data) and Phinity (hardware data). Real data-science postings found (Greptile, e2b) asked for 3+ years at companies of uncertain size.
- **Sizes.** Sola (39 on Built In, 51-200 on Simplify) and Extend (25 on YC, other estimates higher) are borderline. Sapien's headcount is not published (`null`). MorphLabs' website, email domain and headcount were not found, so its `domain` is an empty string on purpose.
- **Eragon's funding** on its own board ($26M seed) is higher than the public record ($12M, Mar 2026). I kept the posting text as published and noted the gap.
- Some postings are old but still live on their boards (Magic Patterns Product Engineer from Oct 2025, Letta roles from Sep 2025).
