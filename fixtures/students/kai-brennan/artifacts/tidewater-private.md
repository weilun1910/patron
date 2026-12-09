---
kind: repo
title: tidewater
url: null
trust: verified
private: true
meta: { "languages": { "TypeScript": 81, "Swift": 14, "SQL": 5 }, "studentCommits": 142, "totalCommits": 142, "commitShare": 1.0, "contributors": 1, "filesRead": ["README.md", "package.json", "src/sync/ledger.ts", "src/sync/webhooks.ts"], "identifying": ["Tidewater", "Hollis Gray Credit Union", "sync.tidewater.lan"] }
---

# Private repository tidewater
Languages: TypeScript 81%, Swift 14%, SQL 5%
Created 2026-03-02, last pushed 2026-11-28.
Contributors: 1. The student wrote all 142 commits.

## README.md
# Tidewater

Tidewater is a shared budget app for roommates that I'm building on my own. It pulls card transactions in through a bank data API, guesses which ones are shared (groceries, utilities, the internet bill), and keeps a running balance of who owes whom. Hollis Gray Credit Union let me demo it to their student members in October, so the repo is private until I clean up their sandbox credentials.

The sync worker runs at sync.tidewater.lan on a small VM.

### How it's built

- A TypeScript worker that syncs transactions, a Postgres database, and an iOS app in SwiftUI.
- Money is stored as integer cents everywhere, never floats, and every split is rounded so the parts always add back up to the total (the leftover cent goes to the person who paid).
- Syncing is idempotent. Each transaction is upserted on the bank's transaction id, so a webhook that arrives twice, or a sync that reruns after a crash, never counts a charge twice.
- Webhooks are verified with the provider's signature before anything is written, and a nightly job reconciles balances against the provider's own totals and alerts me if they drift by even one cent.
- Pending charges are kept apart from posted ones, and a pending charge that posts with a different amount (tips, gas station holds) updates the split instead of adding a new row.

### Tests

Property tests generate thousands of random splits and check that the parts always sum to the total. Replay tests feed a recorded month of webhooks in random order, with duplicates, and check the final balances match.

## Commits by the student (most recent first)
- Nightly reconcile job that alerts on any drift
- Update splits when a pending charge posts with a new amount
- Verify webhook signatures before writing anything
- Upsert transactions on the provider id so replays are safe
- Property tests for splits summing to the total
- Store money as integer cents
- SwiftUI balance screen
- First sync worker

## File tree (12 files)
README.md
package.json
src/sync/ledger.ts
src/sync/webhooks.ts
src/sync/reconcile.ts
src/split/split.ts
src/db/schema.sql
test/split.property.test.ts
test/replay.test.ts
ios/Tidewater/BalanceView.swift
ios/Tidewater/SplitSheet.swift
scripts/replay-month.ts

## package.json
{"name":"tidewater","private":true,"scripts":{"test":"vitest run"},"dependencies":{"pg":"^8","zod":"^3"},"devDependencies":{"vitest":"^3","fast-check":"^4"}}

## src/sync/ledger.ts
// Writes one transaction from the provider. Upserting on provider_txn_id makes a duplicate
// webhook or a rerun sync harmless. Amounts are integer cents.
export async function recordTransaction(db: Db, t: ProviderTxn) {
  await db.query(
    `insert into transactions (provider_txn_id, account_id, amount_cents, status, posted_at)
     values ($1, $2, $3, $4, $5)
     on conflict (provider_txn_id) do update
       set amount_cents = excluded.amount_cents, status = excluded.status, posted_at = excluded.posted_at`,
    [t.id, t.accountId, t.amountCents, t.status, t.postedAt],
  );
}
