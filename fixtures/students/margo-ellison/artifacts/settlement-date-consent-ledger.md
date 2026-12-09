---
kind: writing
title: Your consent screen is now a ledger
url: null
trust: verified
meta: { "platform": "Substack", "publication": "Settlement Date", "published": "2026-02-17", "subscribers": 1400, "likes": 86, "comments": 14 }
---

# Your consent screen is now a ledger

### What the CFPB's open-banking rule actually asks of a 10-person fintech, and why the expensive part isn't the API

Margo Ellison | Feb 17, 2026 | Settlement Date

Most coverage of the CFPB's personal financial data rights rule (the "1033 rule," after the section of Dodd-Frank it implements) has been about banks. Will banks charge aggregators per call? Will the lawsuit or the Bureau's rewrite kill it? Fair questions. But after a month reading the final rule next to the onboarding flows of a dozen small fintech apps, I think the people who should care most are the ten-person companies on the receiving end of the data.

My argument in one line: for a small data recipient, 1033 is not an engineering problem. It's a recordkeeping problem. The rule turns your consent screen into a ledger you have to reconcile.

## What the rule asks of you, minus the preamble

Banks, card issuers and digital wallets (the rule calls them data providers) have to give a consumer's balances, transactions and payment-initiation details to the consumer and to any third party the consumer authorizes, through a developer interface, without charging for it. Depository institutions at or under $850 million in assets are exempt. Compliance was supposed to start with the largest institutions in April 2026 and run down to the smallest by 2030. Those dates are now in limbo while the Bureau rewrites the rule.

If you're the third party, here is what you sign up for:

- An authorization disclosure that names you, the data provider, the product the consumer asked for, and the categories of data you'll pull, plus a certification that you'll follow the rule.
- Collection, use and retention limited to what is "reasonably necessary" to provide that product. Targeted advertising, cross-selling and selling the data are spelled out as not reasonably necessary.
- A maximum authorization of one year. After that you get reauthorization or you stop collecting.
- A revocation method at least as easy as the one used to sign up.
- When authorization ends, you stop collecting and you delete what you no longer need.
- A security program at Gramm-Leach-Bliley level.

## Where a small company actually feels it

Take an invented but realistic company: a paycheck-advance app, 10 people, 30,000 active users, bank connections through an aggregator. Three costs show up. None of them is "build an API."

**The reauthorization cliff.** Every connection now has a 12-month clock. If you add 2,500 users a month, then from month 13 you have 2,500 renewals due every month, forever. Assume 20% of people ignore the renewal prompt (borrowed from email reconfirmation campaigns, since nobody has 1033 data yet) and that is 500 connections a month you used to keep by default. For an app that underwrites by watching paychecks land, a dead connection is a dead customer.

**The purpose audit.** "Reasonably necessary for the product" means you should be able to say, for every data category you pull, which feature uses it. Most small apps request every scope the aggregator offers. I went through the authorization screens of 12 apps in January. Nine requested categories they didn't visibly use. The most common were transaction history going back further than 24 months and account and routing numbers in apps that never move money.

**Deletion.** When a user revokes, or a year lapses without renewal, the data has to stop flowing and the parts you don't need have to go. In a 10-person company, transaction data lives in at least four places: production, the analytics warehouse, backups, and the CSV someone exported for the board deck. Deletion is a reconciliation job across all four.

## What I'd build first

If I were the first ops hire, I'd build a consent ledger before anything else. One append-only table: user, data provider, scopes, the product purpose for each scope, authorized_at, expires_at, revoked_at, and a deletion_confirmed_at column for each system that holds the data. Reconcile it every week against the aggregator's list of live connections. Every row where the two disagree goes into an exception queue with a named owner.

That's about two weeks of engineering and an hour a week of someone's time. It's also the first thing a partner bank's due diligence team will ask to see.

## A history major's aside

This has happened before. When Congress passed the Electronic Fund Transfer Act in 1978 and the Fed wrote Regulation E, the expensive part for banks wasn't the ATMs. It was error resolution: the 10-business-day investigation clock, provisional credit, the paper trail behind every disputed withdrawal. A rule that sounded like it was about technology was really about records. So is 1033.

## What could still change

The rule was challenged in court within days of being finalized in October 2024, and in 2025 the Bureau said it would reconsider it. The live fights are over fees, liability and timelines. Nobody is seriously arguing you shouldn't need a consumer's permission, or that you should keep data after it's revoked. Those are the parts that bite a small recipient.

So build the ledger now. If the rule dies, you've built the thing your bank partner was going to ask for anyway.

*If you run ops at a small fintech and want the consent-ledger schema as a spreadsheet, reply and I'll send it.*
