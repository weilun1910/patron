---
kind: document
title: Kessler-Dunn Logistics - Carrier Invoice Intake (Engagement Write-up)
url: null
trust: document
meta: { "format": "PDF", "pages": 9, "organization": "Crown Street Advisors", "engagementDates": "2025-09-15 to 2025-12-05", "resultsPulled": "2026-03-13", "teamSize": 4 }
---

# Kessler-Dunn Logistics: Carrier Invoice Intake

Crown Street Advisors, Fall 2025 engagement. Final write-up, revised March 2026 with 8-week results.
Engagement lead: C. Nakamura. Associates: R. Abiodun, M. Feldstein, J. Ortiz-Grant.

## 1. Client and question

Kessler-Dunn is a 210-person freight brokerage in Bridgeport, Connecticut, moving about 4,100 truckloads a month. A six-person accounts payable team pays the carriers. The controller came to us with one question: why does it take 41 days to pay a carrier when our terms say 30, and what would it take to get under 30 without hiring?

## 2. What we did

- 12 discovery interviews over three weeks. I ran 9 of them: the controller, the AP manager, four AP specialists, the carrier relations lead, two dispatchers and the IT director. M. Feldstein ran three more with carriers, by phone.
- Two half-day sits with the AP team, timing every invoice they touched (n = 311).
- 90 days of AP data from their TMS export (19,870 invoice lines).

## 3. Current state, step by step

1. A carrier emails an invoice PDF and a proof of delivery to a shared AP inbox. About 38% arrive as scans or phone photos. The rest are text PDFs in more than 140 different layouts.
2. A specialist renames the files and files them by load number. When the load number is missing (17% of invoices), they search the TMS by carrier and pickup date.
3. The specialist types 9 fields into the TMS by hand: load number, carrier MC number, invoice number, invoice date, line haul, fuel surcharge, accessorials, total and remit-to address.
4. The TMS checks the invoice against the rate confirmation. A mismatch over $25 goes onto an exceptions spreadsheet.
5. Each exception waits for a dispatcher to confirm the extra charge by email. The median wait was 6 business days.
6. Approved invoices are paid in twice-weekly batches.

What we measured: median touch time was 7.4 minutes per invoice. 22% of the invoices we timed were handled by two or more specialists. The exceptions spreadsheet had 486 open rows the day we arrived, and 14% of all invoices passed through it.

## 4. What we found

The typing was not the main delay. The exception loop was. Invoices that hit the spreadsheet took 23 days longer to pay than invoices that didn't.

61% of exceptions came from three charge types: detention, lumper fees and layovers. In almost every case a dispatcher had already approved the charge with the driver by phone or text and never recorded it in the TMS.

Carriers notice. Two of the three carriers we interviewed said they put Kessler-Dunn loads behind faster-paying brokers when they can.

## 5. Options and recommendation

We presented three options to the controller and CFO on 20 November 2025:

- **Buy an AP automation suite.** Two vendors quoted $38,000 to $52,000 a year. Neither fixes the dispatch approval gap.
- **Hire a seventh AP specialist,** about $58,000 a year loaded. It adds capacity to a loop broken upstream.
- **Fix the exception loop first, then automate data entry in phases.** This is what we recommended.

The recommendation had three parts:

1. Dispatchers log an accessorial approval in a required two-field TMS form at the moment they approve it. I designed the form with two dispatchers so it takes under 20 seconds.
2. The exceptions spreadsheet becomes a queue in the ticketing tool they already pay for, with a named owner and a 48-hour target.
3. A pilot of automated field extraction on the 20 carriers that send the most invoices (44% of volume). I built a Python prototype that pulled the 9 fields from 60 sample invoices at 88% field-level accuracy. Not enough to trust alone, so we framed it as review-first: the script fills the fields and a specialist confirms them.

## 6. What the client adopted

- **Adopted:** the dispatch approval form (live 15 December 2025) and the exception queue (live 5 January 2026).
- **Adopted with changes:** the extraction pilot, cut to 12 carriers because the IT director wanted to review the LLM provider's data terms first. Live 19 January 2026.
- **Declined:** asking the top 20 carriers to move to a standard invoice template. The carrier relations lead did not want to ask carriers for anything during peak season.

## 7. Results, 8 weeks after go-live

Pulled with the AP manager on 13 March 2026:

- Days to pay went from 41 to 31.
- The exception rate fell from 14% to 6%, and open exceptions from 486 to 52.
- Median touch time on the 12 pilot carriers fell from 7.4 to 3.9 minutes. Non-pilot carriers stayed at about 7.2.
- No seventh hire. The AP manager moved one specialist to carrier onboarding.

What didn't work: the prototype read phone photos badly, at about 61% accuracy, so photos still go to manual entry. The extraction script is the piece I would rebuild from scratch.

## 8. My role

I scoped the engagement with the controller, ran 9 of the 12 interviews, ran the timing study with J. Ortiz-Grant, wrote the process map, built the extraction prototype and presented the recommendation. R. Abiodun built the cost model behind the three options. J. Ortiz-Grant set up the queue in the ticketing tool with the IT director.
