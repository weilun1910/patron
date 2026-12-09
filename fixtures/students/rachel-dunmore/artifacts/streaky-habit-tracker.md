---
kind: repo
title: streaky
url: null
trust: verified
meta: { "languages": { "TypeScript": 94, "JavaScript": 6 }, "studentCommits": 64, "totalCommits": 64, "commitShare": 1.0, "stars": 1, "liveUsers": 0 }
---

# streaky

A simple habit tracker for iOS and Android. Add habits, check them off each day, and see your streaks.

I built this over summer 2025 to learn React Native. I started from the Expo tabs template and followed a YouTube tutorial series for the first week (the habit list and add-habit screen are pretty close to the tutorial). After that I added the streak logic, the weekly view, streak freezes, and Firebase sync on my own.

It isn't on the App Store. I use it on my phone through Expo Go, and my roommate tried it for a couple of weeks.

## Screens

- **Today:** list of habits with a checkbox for each.
- **Week:** a 7-day grid per habit.
- **Habit detail:** current streak, longest streak, and a calendar of completed days.
- **Settings:** reminder time, sign out.

## Features

- Daily and weekly habits ("3 times a week").
- Streak counting, including weekly habits.
- Streak freeze: one skipped day per week that doesn't break your streak.
- Daily reminder notification.
- Sign in with email (Firebase Auth) and sync across devices (Firestore).
- Light and dark mode.

## Tech

- Expo SDK 54, React Native, TypeScript
- Expo Router for navigation
- Firebase Auth and Firestore
- Zustand for local state
- date-fns for date math

## Running it

```
npm install
cp .env.example .env    # add your Firebase config
npx expo start
```

Scan the QR code with Expo Go. You need your own Firebase project. The Firestore collections are `users/{uid}/habits` and `users/{uid}/completions`.

## How streaks work

Each completion is stored as a document with the habit ID and a date string (`yyyy-MM-dd`). The streak is computed on the client by walking backwards from today until a day is missing. Freezes are stored as completions with `frozen: true`, and you can only have one per ISO week.

For weekly habits, a week counts if the number of completions in that week meets the target.

## Known issues

- **Midnight bug.** Dates are saved in the device's local time zone. If you check off a habit, fly somewhere, and check it off again, you can get two completions on one day or a gap. I haven't fixed this.
- **Notifications** only work reliably on Android. On iOS through Expo Go they sometimes don't fire.
- **No offline mode.** If you're offline, check-offs fail silently.
- **Firestore security rules** are still the permissive dev rules. Don't use this with real data until I fix that.
- **No tests.**
- Streaks are recomputed on every render, which is slow with lots of history. It's fine for a few months of data.

## What I'd do next

- Store dates as UTC plus the user's time zone at check-off.
- Write security rules.
- Add some unit tests for the streak logic, since that's where the bugs have been.
- Maybe put it on TestFlight.

## Changelog

- **2026-01-14:** Updated to Expo SDK 54. Fixed dark mode colors on the week view.
- **2025-08-20:** Streak freezes.
- **2025-08-02:** Weekly habits.
- **2025-07-18:** Firebase Auth and Firestore sync. Before this everything was in AsyncStorage.
- **2025-07-03:** Week view and habit detail screen.
- **2025-06-21:** Initial version from the Expo template and tutorial. Today screen and add habit.

## License

MIT
