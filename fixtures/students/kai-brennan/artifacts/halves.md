---
kind: repo
title: halves
url: null
trust: verified
meta: { "languages": { "TypeScript": 91, "CSS": 6, "HTML": 3 }, "studentCommits": 203, "totalCommits": 203, "commitShare": 1.0, "liveUsers": 600, "stars": 18 }
---

# Halves

A Chrome extension that splits a group food order fairly and writes the Venmo requests for you.

Open a DoorDash, Uber Eats or Instacart receipt, click the Halves icon, and assign each item to a person (or mark it shared). Halves works out each person's share with tax, fees and tip split in proportion to what they ordered, not evenly. Then it gives you one Venmo request link per person with the amount and a note already filled in.

About 600 weekly users on the Chrome Web Store (4.6 stars, 38 reviews). Built over winter break 2025.

## Why proportional

An even split is unfair when one person got a $7 side and someone else got a $24 entree. Halves spreads every fee in proportion to each person's item subtotal:

```
share_i = items_i + (fees + tax + tip) * items_i / subtotal
```

Then it rounds with the largest-remainder method so the shares always add up to the exact order total: floor everyone to the cent, then hand the leftover cents to the people with the largest fractional parts. Totals that came out a cent off were the top complaint in the first week, so this is covered by fast-check property tests (the sum always equals the total, and no share moves more than 1 cent from exact).

## How it works

- Manifest V3. One content script per site (`sites/doordash.ts`, `sites/ubereats.ts`, `sites/instacart.ts`) parses the receipt page into a common `Order` type.
- Popup UI in Preact to keep the bundle small (~38 KB).
- Nothing leaves your browser. There's no backend and no analytics beyond the Web Store's own user count. Saved groups live in `chrome.storage.sync`.
- Venmo requests are prefilled charge links. Halves can't send a request itself and never asks for your Venmo login.

## Setup

```
pnpm install
pnpm dev        # builds to dist/ in watch mode
pnpm test       # parser + rounding tests
```

Load `dist/` as an unpacked extension from chrome://extensions. Parser tests run against 23 saved receipt pages in `fixtures/receipts/` with personal details scrubbed.

## Changelog

- **0.6.0** (2026-05-02) - Instacart. Shared items can be split among a subset of the group (3 of 5 people, say).
- **0.5.1** (2026-03-19) - DoorDash changed their receipt markup again. The parser now keys off `data-testid` attributes instead of class names, which has held up so far.
- **0.5.0** (2026-02-14) - Uber Eats. Saved groups ("suite", "IM team").
- **0.4.0** (2026-01-20) - Largest-remainder rounding and property tests.
- **0.1.0** (2025-12-28) - First Web Store release, DoorDash only.

## Known issues

- Delivery sites change their markup every 4 to 8 weeks and the parser breaks until I push a fix. I usually find out from 1-star reviews. A daily smoke test against a logged-in session would catch it first. Haven't built it.
- A promo code that applies to one item gets spread across everyone.
- On some Android phones the Venmo deep link drops the note.
- No Firefox build.

Solo project. The ~600 weekly users figure is from the Web Store dashboard; I don't track anything myself.
