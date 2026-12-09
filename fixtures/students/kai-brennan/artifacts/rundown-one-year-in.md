---
kind: writing
title: Rundown, one year in
url: null
trust: verified
meta: { "platform": "personal blog", "published": "2026-11-16", "readingTime": "7 min" }
---

# Rundown, one year in

Rundown turned one in September and I'm late writing this up. It's a pickup sports app I started building the summer after sophomore year, because I was tired of showing up to Payne Whitney with three people for a 5v5. A year later it's at four campuses, with 4,100 signups and about 2,300 people who open it in a given month. Here's what actually happened, including the parts I'd rather not write down.

## Launch numbers

I launched at Yale on September 2, 2025 with 40 flyers, posts in three residential college group chats, and one email to the intramural secretaries, who were nice enough to forward it.

- Week 1: 612 signups, 94 games created
- Week 4: 1,050 signups
- D7 retention (opened the app 7 days after signing up): 38%
- D30: 19%

A 38% D7 felt great until I split it by whether you'd actually played. People who joined a game in their first week retained at 61%. People who didn't retained at 9%. So the whole product was really one question: can we get you into a real game in your first week?

## The growth loop

I didn't plan a growth loop. It found me.

When you create a game, the app hands you a link to drop in your group chat. The link opens a web page with the game, the headcount and an "I'm in" button that needs the app. Around October I noticed every game created brought in 2.6 new installs on average, almost all through that link. Organizers were doing my marketing because they needed bodies.

So I spent most of that fall on that one page. The iMessage preview now shows the sport, the time and "3 spots left". After signing up you land straight back on the game (a deferred deep link) instead of the home feed. That second change alone took first-week game joins from 44% to 57% of new signups.

Brown, Tufts and Wesleyan all started the same way: someone who'd used it at Yale had a friend there. I've never paid for an install.

## The outage

October 14, 2025, 6:58am. Every user in New Haven, about 1,900 people, got "Your game starts in 15 minutes" six times in two minutes, for games they weren't in.

The reminder cron ran every minute and called an Edge Function that sends pushes. That morning the function was slow (cold start plus a big batch), the cron didn't wait, and the next run picked up the same reminders. On top of that, a bug in my query dropped the `user_id` filter when a game had no RSVPs yet, so it fell through to everyone on campus.

We lost 140 users to uninstalls that day, and I got about 60 texts, a few of them creative.

The fix shipped that night as 1.3.2. A `notifications_sent` table with a unique constraint on game, user and kind, so the same push can never go out twice. A Postgres advisory lock so cron runs can't overlap. A pgTAP test for the exact empty-RSVP case. And a hard cap: no single run sends more than 500 pushes without me approving it. It hasn't tripped since, but I sleep better.

The lesson I keep coming back to: retries are fine, side effects that aren't idempotent are not. Anything that talks to a phone needs a key.

## What people asked for

I tagged every piece of feedback (in-app form, App Store reviews, texts to me) in a spreadsheet. 411 items so far. The top asks:

1. **Recurring games** (73 requests). Shipped as Regulars on October 6. In the five weeks since, D7 retention for new users who follow a regular game is 41%, against 24% for those who don't.
2. **Skill levels** (58). I tried a 1 to 5 self rating first and everyone picked 3. Shipped a plain casual / competitive tag instead.
3. **Waitlists** (49). Not built. It's next.
4. **Women's and nonbinary runs** (31). Shipped in March as an organizer setting.
5. **Court fees** (22). Some indoor courts in Providence and Boston charge. Paid runs with Stripe shipped in April: 180 paid games, $6,400 processed, 14 refunds, zero chargebacks.

## What I cut

- **In-app chat.** I built it in a weekend and it got used for about two weeks. Everyone already has a group chat. Deleting it took out 1,900 lines and the app got faster.
- **Player ratings.** I prototyped "rate your teammates" in TestFlight. Two of five testers said it would make them stop showing up. Killed before launch.
- **An Android home screen widget.** Half built, then I checked and 81% of active users are on iOS. Paused.

## What's next

Waitlists, then a different kind of expansion test. Every campus so far came through a friend of a friend. I want to see whether Rundown works at a school where nobody knows me. If it only grows through my network, that's a real limit and I'd rather learn it now than in two years.

Thanks to everyone who got six pushes at 6:58am and kept the app anyway.
