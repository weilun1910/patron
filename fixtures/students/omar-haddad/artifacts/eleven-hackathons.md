---
kind: writing
title: 11 hackathons in 18 months
url: null
trust: verified
meta: { "platform": "Substack", "publication": "shipping at 4am", "published": "2026-11-22", "subscribers": 310 }
---

# 11 hackathons in 18 months

I did my first hackathon in June 2025, the summer after freshman year, mostly for the free food. Since then I've done ten more. Two wins, three placings, six nothings. Here's every one, and what I'd tell myself before the first.

## The list

1. **June 2025, Agents on the Hudson (NYC, 24h).** "Inbox Zero Agent," a LangChain agent that drafted email replies. Didn't place. It answered the judges' test email with "As an AI language model." Died that night.
2. **Sept 2025, Elm City Fall Hack (24h).** "DiningPal," read the dining hall menus and suggested meals for your macros. 3rd place. Died a week later when the menu site changed its HTML.
3. **Oct 2025, Boston Voice Jam (36h).** My first voice project, a fake restaurant reservation line on Vapi. Didn't place. Learned what latency feels like.
4. **Nov 2025, Multi-Agent Mayhem (online, 48h).** A five-agent "startup in a box" that wrote a business plan, landing page and pitch. Didn't place. The agents mostly agreed with each other for 40 minutes.
5. **Jan 2026, Hack the Stacks (24h).** syllabot, syllabus PDFs into your calendar. Top 8. Still alive, about 25 people a week. The only one on this list anyone uses.
6. **Feb 2026, Lakeshore Hacks (online, 36h).** "ShelfLife," a photo of your fridge turns into recipes before stuff expires. Didn't place. Great on our fridge, bad on anyone else's.
7. **Mar 2026, Elm City AI Buildathon (36h).** Wrench, a voice agent for apartment maintenance calls. **2nd overall and Best Use of Voice AI.** Talked to one property manager afterwards. Haven't built the real calendar integration. Paused.
8. **Apr 2026, Hack Health New England (24h).** "PillPal," medication reminder calls for elderly relatives. 2nd in the health track. I stopped because I had no idea how to handle HIPAA and didn't want to pretend.
9. **June 2026, Agents on the Hudson again (24h).** "PR Pilot," a GitHub app that reviewed pull requests with Claude and suggested missing tests. **1st place.** 14 installs from the demo. I stopped paying for the server in August, so it's dead.
10. **Sept 2026, GPU Poor Hackathon (SF, 24h).** Fine-tuned a small model on course reviews to answer "is this class easy." Didn't place. Confidently wrong.
11. **Nov 2026, Boston Voice Jam again (36h).** "Interviewer," a mock interview voice agent with live feedback. Didn't place. The demo died on stage because the venue wifi blocked websockets.

Tools I've used at least once: LangChain, LlamaIndex, CrewAI, Vapi, Retell, Twilio, Deepgram, ElevenLabs, OpenAI, Claude, Gemini, Modal, Replicate, Supabase, Vercel, v0, Cursor. Probably too many.

## What I learned about scoping

**Pick the demo moment first.** Every project that placed had one moment where the judges went "oh." A judge calling Wrench from their own phone. PR Pilot commenting on a real PR live. The ones that lost had five features and no moment. Now I write the 30-second demo script before I write any code.

**Fake everything the judges won't touch.** Wrench's technician calendar was a JSON file and nobody cared. I used to spend six hours on auth. Now auth is one hardcoded user until hour 30.

**Cut at hour 12, not hour 30.** At midnight I write a list of what's not happening. Cutting at the last minute is how you end up demoing half a feature.

**Voice and vision demo better than text.** Unfair but true. A chatbot looks like every other chatbot.

**Scope to what one tired person can debug at 4am.** When Multi-Agent Mayhem broke, I couldn't tell which of the five agents did it.

## What I haven't figured out

The honest part: I'm really good at the first 36 hours and bad at the next 36 days. One of these eleven projects has users today, and it's capped at 100 because I never did Google's verification paperwork. PR Pilot had 14 installs and real people asking for features, and I let it die because school started and hosting was $40 a month.

Hackathons reward building something that looks finished. Users reward something that keeps working. I've gotten good at the first one.

So next semester I'm doing zero hackathons and trying to take one thing past the demo, probably Wrench if that property manager is still interested. We'll see. I've said this before.
