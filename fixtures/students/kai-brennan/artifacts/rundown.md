---
kind: repo
title: rundown
url: null
trust: verified
meta: { "languages": { "TypeScript": 84, "PLpgSQL": 11, "JavaScript": 3, "Shell": 2 }, "studentCommits": 1138, "totalCommits": 1211, "commitShare": 0.94, "liveUsers": 2300, "stars": 46 }
---

# Rundown

Find a pickup game in the next two hours, or start one and get enough people to show up.

Rundown is an iOS and Android app for pickup sports on college campuses. You open it, see games near you (basketball, soccer, volleyball, ultimate, spikeball), tap "I'm in", and get a push when the game is about to start or is short on players. Starting a game takes about 15 seconds. It's live at Yale, Brown, Tufts and Wesleyan, with roughly 2,300 monthly active users as of November 2026.

- App Store: "Rundown - Pickup Games", iOS 16+, version 2.4.1, 4.7 stars (212 ratings)
- Google Play: Android 9+, version 2.4.1, 4.5 stars (61 ratings)
- Web: game pages open without the app (`/web`), so invite links work in group chats

## Stack

- **App:** React Native with Expo (SDK 52), Expo Router, TypeScript, TanStack Query, Zustand for a little local state
- **Backend:** Supabase (Postgres 15 with PostGIS, Auth, Row Level Security, Edge Functions in Deno)
- **Push:** Expo Push Service, sent from an Edge Function, fanned out in batches of 100
- **Payments:** Stripe Checkout plus Stripe Connect Express for paid runs (court fees)
- **Jobs:** pg_cron for reminders and closing stale games
- **CI:** GitHub Actions runs typecheck, lint, Jest and the SQL tests (pgTAP). EAS Build and EAS Update for releases.

## Running it locally

```
pnpm install
supabase start             # local Postgres + auth on :54321
supabase db reset          # migrations + seed (40 fake games around New Haven)
cp .env.example .env.local # EXPO_PUBLIC_SUPABASE_URL / ANON_KEY from `supabase status`
pnpm ios                   # or pnpm android
```

Push doesn't work in the iOS simulator. Use a dev build on a device (`eas build --profile development`). Paid runs need `STRIPE_SECRET_KEY` (test mode) in `supabase/functions/.env`.

## Architecture

```
app (Expo)  ->  Supabase Postgres (RLS)  <-  pg_cron
     |                  |
     |                  +-- edge fn: notify   -> Expo Push
     +-- edge fn: checkout -> Stripe Checkout / Connect
     +-- deep links (rundown://game/:id, /g/:id on the web)
```

The whole "nearby games" screen is one RPC, `games_near(lat, lng, radius_m, sport)`. It does a PostGIS `ST_DWithin` on a GiST index and returns games starting in the next 6 hours with headcounts. p95 is about 9 ms on the production database (~31k games).

Notifications are the part that bit me (see 1.3.2). Every send now goes through a `notifications_sent` table with a unique key on `(game_id, user_id, kind)`, so retries can't double-send, and the reminder cron takes a Postgres advisory lock so two runs can't overlap.

RLS does all authorization. The app never ships the service role key. A game's organizer can edit or cancel it, and anyone signed in with an allowlisted campus email (`campuses` table) can join.

## Changelog

- **2.4.1** (2026-11-03) - Fix headcount going negative when someone leaves and rejoins quickly. Android back button closes the sheet instead of the app.
- **2.4.0** (2026-10-06) - Regulars: follow a recurring game (say, Tuesday 9pm at Payne Whitney) and get an RSVP prompt every week. Biggest retention change so far.
- **2.3.0** (2026-08-25) - Tufts and Wesleyan launch. Campus picker. Casual / competitive tag on games.
- **2.2.0** (2026-04-12) - Paid runs. Organizers can charge a court fee through Stripe Checkout, payouts via Connect Express. Automatic refund if the organizer cancels or the game is under its minimum an hour before start.
- **2.1.1** (2026-03-08) - Women's and nonbinary runs (organizer setting).
- **2.1.0** (2026-02-09) - Brown launch. Rain prompts for outdoor games (cancel suggestion when forecast is over 70%).
- **2.0.0** (2026-01-12) - Feed rewritten on the `games_near` RPC, client-side filtering dropped. Cold start 2.8s to 1.1s on an iPhone 12.
- **1.3.2** (2025-10-15) - Hotfix for the duplicate push incident: idempotency table, advisory lock, 500-push cap per run.
- **1.0.0** (2025-09-02) - Yale launch.

## Known issues

- iOS "Allow once" location means the feed falls back to campus center on the next launch. Annoying, not fixed.
- Android push can lag 30 to 60 seconds on some Samsung phones with battery optimization on.
- No waitlists. If a game is full you can't join, and people complain about it. Next up.
- The Stripe refund path is covered in test mode plus 14 real refunds. Partial refunds aren't supported.
- Moderation is just the organizer removing someone. Reports go to my email.
- App-side test coverage is thin (~38% of lines). The SQL functions are much better covered.

## Contributors

- @kbrennan - everything not listed below (1,138 commits)
- @mtorrance - app icon, onboarding illustrations, the original Figma file (31 commits, mostly assets)
- @jpak-dev - Android notification channels and the Samsung battery workaround (42 commits)

Issues and PRs welcome. Campus requests go in Discussions.
