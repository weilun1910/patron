---
kind: writing
title: Your onboarding checklist is a to-do list nobody asked for
url: null
trust: verified
meta: { "platform": "Personal blog", "published": "2026-06-02", "readingTime": "5 min" }
---

# Your onboarding checklist is a to-do list nobody asked for

*June 2, 2026*

I've now redesigned onboarding twice, once for a campus app and once for a small B2B startup, and I've watched a lot of people sign up for things. Here's an unpopular opinion from someone who is supposed to love onboarding: most onboarding patterns exist to make the product team feel better, not the user.

Three patterns in particular.

## 1. The progress checklist

You know the one. A little card in the corner: "Get started! 2 of 7 complete." Upload a photo. Invite your team. Connect your calendar. Pick a theme.

The checklist is a to-do list the product hands you before it has done anything for you. It also quietly tells you that the product doesn't work yet, and that making it work is your job.

The worst part is that the items are usually ordered by what the company wants (invites, integrations) rather than what gets the user to a good moment fastest. On the B2B project, the invite step was the third screen. Nobody had anything to show their colleagues yet. Moving it after the first real result was one of the changes that helped activation the most.

If you must have a checklist, it should have one item, and that item should be the thing the user came to do.

## 2. The tooltip tour

"Hi! This is your dashboard." Next. "This is where your files live." Next. Skip.

In the session recordings I watched for that same project, 6 out of 7 people dismissed the tour within three seconds. In laundry app testing, nobody read a tooltip all the way through. Not one person.

Tours fail because they explain the interface at the exact moment the user has the least reason to care about the interface. You don't need a map of a room you haven't decided to walk into.

What works better is the boring answer: empty states. When a screen has nothing on it, that's the moment someone is actually looking at it and wondering what goes there. Tell them in one sentence, give them one button, and get out of the way.

## 3. The "personalize your experience" quiz

"What's your role? What brings you here today? How big is your team?" Five screens of radio buttons before you've seen anything.

Sometimes this is real. If the answers change what you see, fine. But I suspect a lot of these quizzes exist because marketing wants the segment data. The user pays for it in time and in doubt. Every extra field is another moment to wonder if this is worth it.

During testing on the B2B project, removing a single "lab name" field from signup made a visible difference. People stopped and thought about what to call their lab. That pause was pure cost.

## What I do instead

My rule of thumb now: **find the first moment the product is useful, then delete everything between signup and that moment that isn't strictly needed to get there.**

In practice that means:

- Ask what "useful" means in one sentence. For a laundry app, it's "I know when to go downstairs." For lab inventory, it's "I can find the antibody in freezer B."
- Count the screens between signup and that moment. Then count again, because you missed some.
- Make the first task small. Not "import your inventory," but "add one shelf."
- Use real data or obviously fake sample data. Never a blank grid.
- Put asks (invites, notifications, integrations) right after a win, when people actually want more of it.

None of this is new. But I keep seeing products, including good ones, ship the checklist and the tour anyway. I think it's because those patterns are easy to point at in a review. "Look, we have onboarding." Deleting screens is harder to show off in a design crit.

## A small confession

My first portfolio piece had a five-step tooltip tour in it. I was proud of the illustrations. If you find the old version, please don't send it to me.
