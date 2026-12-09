---
kind: writing
title: The ledger was the product
url: null
trust: verified
meta: { "platform": "Substack", "publication": "Settlement Date", "published": "2025-11-04", "subscribers": 1400, "likes": 112, "comments": 23 }
---

# The ledger was the product

### A close read of the Synapse collapse, and why reconciliation is the boring heart of every fintech

Margo Ellison | Nov 4, 2025 | Settlement Date

Here is the sentence I keep coming back to from the Synapse bankruptcy: the court-appointed trustee found a gap of somewhere between $65 million and $96 million between what the records said customers were owed and what the partner banks actually held. Not a number. A range. Thirty million dollars wide.

People usually retell this as a fraud story or a technology story. I think it's a reconciliation story first, and the most useful case study anyone going into fintech can read.

## How the money was supposed to work

Synapse was banking-as-a-service middleware. A consumer app (a savings app, a debit card for teenagers, a business account for freelancers) didn't hold a banking charter. It plugged into Synapse, and Synapse plugged into a handful of partner banks, the best known being Evolve Bank & Trust.

The customer money sat at the banks in pooled "for benefit of" (FBO) accounts. That word, pooled, is the whole problem. The bank sees one big balance. It knows the total. It does not necessarily know which end user owns which slice. That split lived in Synapse's ledger. So there were always two sets of books describing the same money: the bank's, which knew the total, and the middleware's, which knew the parts.

That arrangement is fine as long as someone checks, often, that the parts add up to the total. Every day, ideally, at the level of individual end users. When Synapse filed for Chapter 11 in April 2024 and Evolve froze access in May, it turned out nobody could produce a version of the parts that matched the total. Somewhere north of 100,000 people couldn't reach their money, some for months.

## Why "reconciliation" sounds boring and isn't

Reconciliation is a dull word for a simple act: take two records of the same thing and make them agree, or explain exactly why they don't. A bank statement against your checkbook. A processor's settlement file against your ledger. Your ledger against the bank's FBO balance.

Each break, each line where the two disagree, has a cause. A transfer that left one system and hasn't landed in the other. A fee booked twice. A reversal that only one side saw. Any single break is small and boring. Unresolved breaks compound. Six months of unresolved breaks become a mess that nobody can untangle, because the people who knew what each one meant have moved on and the files they'd need have been overwritten.

That's how you get a range instead of a number.

## I learned this at a much smaller scale

I run operations for a student consignment shop on campus. We do about $41,000 a year in sales of used textbooks, mini fridges and desk lamps, and pay most of it back out to the students who consigned the items. In October 2025 I found a $1,140 gap between what our Square sales export said we'd sold and what our Airtable inventory said we owed consignors.

The cause was dull. During the move-in rush, volunteers keyed sales in as custom amounts instead of scanning the item tags, so about 9% of September's sales never matched an item. It took three of us two weekends to rebuild September from receipts and bank deposits. We closed all but $38 of it.

The fix wasn't a better tool. It was a habit: every Sunday, the Square export, the Airtable sold-items view and the bank deposits get compared, and every break goes into a table with a name next to it. Since we started, no break has lived longer than a week.

Our shop is about five orders of magnitude smaller than Synapse. The failure mode was identical.

## What I'd ask a BaaS provider before signing

If I were running operations at a small fintech today, these are the questions I'd want answered in writing:

1. **Who holds the end-user sub-ledger, and can I get a copy every day?** Not a dashboard. The raw file.
2. **How often is the sub-ledger reconciled to the bank's FBO balance, and at what level?** Total balance once a month is not reconciliation. End-user level, daily, is.
3. **What happens to a break?** Who owns it, how long can it stay open, and who gets told when it ages past a week?
4. **If you disappear tomorrow, can my partner bank tell which of my customers owns which dollars without you?**

The FDIC asked a version of question 4 itself. In September 2024 it proposed requiring banks to keep their own records of who owns the money in these pooled accounts and to reconcile them, instead of trusting the middleware's word. That's a regulator writing down the lesson in rule form.

## The unglamorous job

Fintech decks are about the app. The thing that actually decides whether customers get their money back is a spreadsheet, a file transfer and someone who checks that two numbers agree every single morning. If you're a student wondering where the leverage is in a small fintech, it's there. The ledger was the product all along.

*Corrections welcome. I've tried to stick to the public court record and press coverage.*
