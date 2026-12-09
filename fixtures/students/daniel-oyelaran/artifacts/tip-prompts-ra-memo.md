---
kind: document
title: Default tip prompts and tipping at small cafes - RA memo
url: null
trust: document
meta: { "format": "PDF", "pages": 6, "date": "2026-04-06", "languages": ["R"] }
---

MEMO

To: Prof. Ilse Varga
From: Daniel Oyelaran, research assistant
Date: April 6, 2026
Re: Default tip prompts and tipping at small cafes, preliminary results

## 1. Question

Does switching a cafe's card checkout screen to show default tip options (18%, 20%, 25%) change how much customers tip, and does it cost the cafe customers? This memo reports first estimates from the POS panel and flags what I think we need before this goes into a draft.

## 2. Data

- Card transactions from 14 independent cafes in Connecticut, January 2023 to December 2025, provided by a POS reseller under the data use agreement. 1,271,904 transactions after cleaning.
- I dropped refunds, transactions over $100 (catering orders) and days a cafe was open under 4 hours. That removed 2.3% of rows.
- Treatment: 9 cafes turned on default tip prompts at different dates between March 2024 and June 2025. 5 cafes never did during the sample.
- Cash is not observed. Owners estimate cash at 8% to 15% of sales.

## 3. Method

Because cafes adopted at different times and effects may differ across cafes, two-way fixed effects can be biased, so the main estimates use the Callaway and Sant'Anna (2021) staggered difference-in-differences estimator with never-adopters as the control group (R package `did`). I report TWFE alongside it for comparison (`fixest`). Outcomes are aggregated to the cafe-week. Standard errors are clustered by cafe, and with 14 clusters I also report wild cluster bootstrap p-values.

Outcomes:
- tip rate: tips divided by pre-tip amount
- share of transactions with any tip
- weekly transaction count (log)
- average pre-tip ticket

## 4. Results

| Outcome | Baseline (pre, treated cafes) | CS estimate | SE | Wild bootstrap p | TWFE |
|---|---|---|---|---|---|
| Tip rate | 11.9% | +4.6 pp | 0.8 | <0.01 | +3.9 pp |
| Share tipping | 58.3% | +9.1 pp | 2.2 | <0.01 | +7.7 pp |
| Log weekly transactions | - | -0.014 | 0.020 | 0.51 | -0.009 |
| Avg pre-tip ticket | $7.42 | -$0.08 | 0.11 | 0.47 | -$0.05 |

Tip rates rise by about 4.6 percentage points, a 39% increase on the baseline. More people tip at all, and the people who already tipped tip more. I find no detectable drop in transaction counts or ticket size. The confidence interval on transactions runs from about -5% to +2.5%, so a modest loss of customers can't be ruled out.

**Pre-trends.** In the event study, the 8 pre-period coefficients on tip rate are all within 0.4 pp of zero. A joint test gives p = 0.62.

**Heterogeneity.** The effect is larger on small tickets: +6.2 pp for tickets under $5 vs +3.1 pp over $10. That fits the idea that a percentage default looks bigger relative to a cheap drink, so some customers anchor on it, but I haven't tested that formally.

**TWFE vs CS.** TWFE is about 15% smaller. That's consistent with early adopters having larger effects that grow over time, which TWFE partly uses as controls for later adopters.

## 5. Limitations

1. **Selection into adoption.** Owners chose when to switch. If they switched expecting higher tips (for example after hiring more staff), the estimate is biased up. Pre-trends look flat, which helps, but that doesn't rule this out.
2. **14 cafes.** Few clusters. The bootstrap p-values agree with the analytic ones, but the inference is fragile.
3. **Cash.** If prompts push some tippers to pay cash, we'd miss it.
4. **No customer panel.** Card tokens rotate, so I can't follow repeat customers or test whether people stop coming back.

## 6. Proposed next steps

- Ask the reseller whether 6 to 10 more cafes can be added, including some that turned prompts off.
- Get exact adoption dates from screen configuration logs instead of owner recall (two dates differ by a few weeks between sources).
- Try a placebo using a fake adoption date 6 months early.

Code: `analysis/02_did.R` and `analysis/03_event_study.R` in the lab repo. Estimates in this memo come from commit `a41c9e2`.
