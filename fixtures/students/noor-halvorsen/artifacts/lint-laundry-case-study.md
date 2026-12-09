---
kind: page
title: Lint - making laundry status worth checking
url: null
trust: verified
meta: { "platform": "Portfolio", "published": "2026-01-08", "role": "Sole designer", "timeline": "Sept to Nov 2025", "team": "1 designer, 3 student engineers" }
---

# Lint: making laundry status worth checking

**Role:** sole product designer. Research, flows, UI, notification copy.
**Team:** me plus three engineers from the Elm Lab, a student software club.
**Timeline:** September to November 2025. Shipped October 27, 2025.
**Tools:** Figma, Maze, Google Forms, the app's Mixpanel dashboard.

## The problem

Lint is a student-built app that shows which washers and dryers are free in four residential college laundry rooms. The machines report their status, the app displays it. Simple.

Except people still walked down three flights and found every machine taken, or found a machine "free" that was full of someone else's finished laundry. The app had about 1,200 weekly users, but 71% of sessions lasted under 10 seconds. People opened it, saw a grid of red and green, and closed it. Only 22% had notifications turned on.

The club asked me to "make it look better." I asked if I could spend two weeks figuring out why nobody stayed first.

## Research

- **Laundry room intercepts.** Four evenings, 38 short conversations with people actually doing laundry. I asked what they checked before coming down and what went wrong last time.
- **Survey.** 214 responses through college newsletters.
- **Analytics.** Session length, screen flow and notification settings from Mixpanel.

What came out of it:

1. Nobody wants to know the status. They want to know **when** to come down. Status is only useful at the exact moment you check it.
2. The worst part of laundry isn't waiting for a machine. It's finding one full of someone's done clothes. 64% of survey respondents had moved someone's laundry in the past month, and most felt bad about it.
3. People ignored the bell icon in the corner because they didn't know what it did. Several thought it was an announcements feed.

## Iterations

**Round 1: reservations.** My first concept let you reserve the next free machine for 10 minutes. I tested it with 6 students in Figma prototypes, and had the same 6 try the current app's notification feature as a baseline. They hated reservations. Three said it was unfair to people standing in the room. One asked, reasonably, what happens when someone reserves and never shows up. I dropped it.

**Round 2: "tell me when."** Two primary actions on every room screen: *Notify me when a washer frees up* and *Notify me when a dryer frees up*. When your own cycle ends, you get a notification, and a second one 5 minutes later that says "Someone's waiting for your machine" if the room is full. I rewrote every notification so it says what to do, not what happened.

I ran a second round of tests with 6 new students, using the same task in both rounds: "Get notified when a dryer frees up in your building."

| | Round 1 (current app) | Round 2 (new flow) |
|---|---|---|
| Task success | 3 of 6 | 6 of 6 |
| Median time on task | 41 s | 12 s |
| Tapped the bell expecting news | 4 of 6 | n/a, bell removed |

**Round 3: cut it down.** I had added a "favorite machines" feature in round 2. Nobody in testing used it, so I took it out before handoff.

## What shipped

- A room screen with the two "notify me" buttons at the top and the machine grid below.
- Cycle-done and someone's-waiting notifications, opt-in at the first natural moment (right after you start a machine), not on first launch.
- A rewritten empty state for rooms with no data, which used to just show a blank grid.

I handed off a Figma file with components and a flow map, and sat with the engineers for two build sessions to answer questions. They built it in React Native.

## Results, six weeks after launch

- Notification opt-in went from **22% to 61%**.
- Median time finished laundry sat in a machine before someone opened it dropped from **27 minutes to 11 minutes** (from machine door events).
- Weekly active users went from about **1,180 to 1,640**. Some of that is midterms, so I'd call it suggestive.
- Sessions under 10 seconds went from 71% to 48%. Fewer pointless check-ins.

## What I'd do differently

I should have tested the reservation idea with a paper sketch in week one instead of building a polished prototype. I lost about four days. I also never solved the people who turn off all notifications on principle, about 30% of survey respondents. For them the grid is still the whole app.
