---
kind: document
title: Second Shelf Operations Handbook and Year-End Post-Mortem 2025-26
url: null
trust: document
meta: { "format": "PDF", "pages": 11, "date": "2026-05-15" }
---

Second Shelf
Operations Handbook and Year-End Post-Mortem, 2025-26
Prepared by the Head of Operations for the 2026-27 leads. Last updated May 15, 2026.

## 1. What Second Shelf is

Second Shelf is a student-run consignment shop for used textbooks and dorm goods (mini fridges, lamps, rugs, storage bins, small furniture). Students drop items off, we price and store them, and when an item sells the consignor gets 65% of the sale price. The shop keeps 35% for fees, supplies and the reserve. We run out of a basement room in Saybrook, open three afternoons a week plus extended hours at move-in and move-out.

I took over operations in May 2025. This is what I wish I had been handed: the numbers, how the system works, what broke and what I changed.

## 2. The year in numbers (Aug 18, 2025 to May 9, 2026)

| Metric | 2024-25 | 2025-26 |
|---|---|---|
| Consignors | 241 | 388 |
| Items offered at intake | 1,370 | 2,214 |
| Items accepted (SKUs) | 1,105 | 1,846 |
| Items sold | 774 | 1,402 |
| Sell-through | 70% | 76% |
| Gross sales | $23,960 | $41,870 |
| Paid to consignors (65%) | $15,574 | $27,215 |
| Square processing fees | $703 | $1,214 |
| Volunteers | 29 | 46 |
| Shifts scheduled | 340 | 618 |
| Shift no-show rate (Sept / Feb) | not tracked | 17% / 5% |

After payouts, fees and $1,050 in supplies, the shop cleared $12,391. $8,000 went to the college's student activities fund and $4,391 stays in reserve for next August.

## 3. How the system works

Everything lives in one Airtable base, "Second Shelf Ops," with five tables:

- **Consignors**: name, college, Venmo handle, agreement signed.
- **Items**: SKU, consignor, category, condition grade (A/B/C), list price, intake date, status (intake, priced, on floor, sold, returned, donated), sold date, sale amount.
- **Shifts**: date, role, volunteer, confirmed, checked in.
- **Payouts**: consignor, period, amount owed, amount sent, sent date.
- **Exceptions**: anything that doesn't reconcile. Description, amount, owner, opened, closed, cause.

Five Zapier automations connect it to the rest of the world:

1. **Intake.** A Google Form submission creates or finds the Consignor and one draft Item per line.
2. **SKU and label.** When an item is set to "priced," Airtable generates the SKU (two-letter category, four-digit sequence, one check digit) and adds a row to the label print queue.
3. **Sale.** A Square sale webhook finds the Item by SKU and marks it sold with the sale amount.
4. **Payout notice.** On payout days, each consignor gets an email listing what sold and what they're owed.
5. **Shift reminder.** 18 hours before a shift, an email and GroupMe ping with a swap link.

## 4. What broke, and what I changed

**4.1 Duplicate items during move-in.** In the first week of September the intake Zap fired on form edits as well as new submissions, creating 212 duplicate Item records. I changed the trigger to new responses only and added a dedupe key (consignor ID plus line number) with a flag on repeats. Zero duplicates after September 12.

**4.2 The $1,140 gap.** On October 19, while preparing a payout, I found that Square showed $1,140 more in September sales than Airtable had marked sold. During the rush, volunteers keyed sales as "custom amount" instead of scanning tags, so about 9% of September sales never matched an item and those consignors weren't owed anything on paper. Three of us spent two weekends rebuilding September from receipts, Square line items and bank deposits. We matched all but $38, which I paid out of the reserve.

Changes: custom amount is now disabled for everyone except leads, and **every Sunday the Square export, the Airtable sold view and the bank deposits get reconciled.** Every break goes in the Exceptions table with an owner. From November to May we logged 31 exceptions. The longest stayed open 6 days.

**4.3 Volunteer no-shows.** In September 17% of shifts had a no-show, mostly because swaps happened in DMs and nobody updated the schedule. I added the reminder Zap with a swap link that rewrites the Shifts record. February no-show rate: 5%.

**4.4 Storage overflow.** By March we were at roughly 140% of shelf capacity. New policy: items unsold after 60 days get a reminder email at day 45 and are returned or donated at day 60. We donated 203 items in April.

**4.5 Payout runs.** Weekly Venmo payouts by hand took about 6 hours a week in the fall. I moved to twice-monthly payouts with a batch view and a checklist. Spring average: 1.8 hours per run.

## 5. Open problems for next year

- Square's item library and Airtable still don't share a source of truth for prices. A price change has to be made in both.
- Textbook demand drops 80% after week two of each term. We over-accepted textbooks in January.
- We hit Zapier's task limit twice during move-in. Budget for the next tier.

## 6. Handoff checklist

- [ ] Transfer Airtable, Zapier, Square and GroupMe ownership to the new Head of Ops.
- [ ] Run one Sunday reconciliation together before I leave.
- [ ] Review open Exceptions (currently 2, total $64).
