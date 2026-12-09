---
kind: page
title: Wrench - a voice agent that triages apartment maintenance calls
url: null
trust: verified
meta: { "platform": "Devpost", "published": "2026-03-29", "event": "Elm City AI Buildathon 2026", "prize": "Best Use of Voice AI; 2nd place overall of 64 teams", "teamSize": 2 }
---

# Wrench

Call one number, describe what's broken, and Wrench figures out how urgent it is, asks the right follow-ups and books a maintenance slot. No hold music.

## Inspiration

In January the heat in my off-campus apartment died at 11pm. The landlord's line went to voicemail and the "emergency" option was a web form. My teammate Rafael had a leaking ceiling for nine days because his request got filed as non-urgent. Property managers aren't evil. They're drowning in calls that all sound the same until somebody asks the right three questions.

## What it does

- A tenant calls a phone number and just talks ("there's water coming out of my ceiling light")
- Wrench asks follow-ups based on the issue type: is the water near anything electrical, is it actively dripping, is the heat fully out or just low, what's the indoor temperature
- It classifies urgency as Emergency, 24 hours, This week or Routine, using a rubric we wrote from two property management handbooks
- Emergencies text the on-call tech immediately
- Everything else gets a slot booked and a ticket with a summary, the transcript and photos (it texts the tenant an upload link)
- The property manager sees a live dashboard of tickets sorted by urgency

## How we built it

36 hours, two people.

**What I built:** the whole voice pipeline. Twilio Media Streams sends the call audio over a websocket to our Node server, which streams it to Deepgram for transcription, sends the text to GPT-4o-mini with function calling (tools: `ask_followup`, `classify_urgency`, `book_slot`, `escalate_emergency`, `request_photo`), and streams the reply through ElevenLabs back into the call. I also wrote the triage prompt and rubric, the barge-in handling so you can interrupt it, and the 40-call test script.

**What Rafael built:** the property manager dashboard in Next.js and Tailwind, the Supabase schema and realtime ticket feed, the photo upload page, and the deck.

## Challenges we ran into

Latency. Our first version took 3.5 seconds from the tenant finishing a sentence to Wrench answering, which feels broken on a phone. We got median turn latency to about 1.1s by streaming everything: partial transcripts, streamed LLM tokens, and TTS that starts on the first complete sentence instead of waiting for the whole reply. Endpointing was the hardest part. The default settings cut people off when they paused to look at the leak.

Barge-in broke at 3am and we almost cut it. I fixed it at 7am by clearing Twilio's outbound audio buffer the moment Deepgram detects new speech.

## Accomplishments we're proud of

- Live demo on stage with a judge calling in from their own phone. Wrench flagged "water dripping onto an outlet" as an emergency and texted the on-call tech (my phone) in about 4 seconds.
- On our 40 scripted test calls, urgency matched our rubric labels on 34 (85%). 4 of the 6 misses were This week vs Routine.
- Median turn latency 1.1s, p90 1.8s across those 40 calls.

## What's fake (being honest)

- The maintenance tech calendar is a hardcoded JSON file with three made-up techs and fixed availability.
- No integration with real property management software. Tickets only live in our Supabase.
- The 40 test calls were scripted and performed by us, not real tenants. Real calls will be messier.
- No actual property manager has reviewed the rubric.
- Photo upload works, but nothing looks at the photos.

## What we learned

Voice is a latency problem first and an AI problem second. And a narrow rubric beat a clever prompt. When we let the model decide urgency freely, it called almost everything "24 hours."

## What's next for Wrench

After the event we talked to a property manager in New Haven who runs about 140 units. She said she'd try it on her after-hours line once the calendar is real. That's the next step.

## Built with

twilio, deepgram, openai, gpt-4o-mini, elevenlabs, node.js, websockets, next.js, tailwind, supabase, vercel, railway
