---
kind: repo
title: syllabot
url: null
trust: verified
meta: { "languages": { "TypeScript": 68, "Python": 27, "CSS": 5 }, "studentCommits": 61, "totalCommits": 87, "commitShare": 0.7, "liveUsers": 60, "stars": 9 }
---

# syllabot

drop in your syllabus PDFs, get every due date, exam and reading in your Google Calendar, plus a week-by-week workload chart so you can see which weeks are going to hurt.

built in 24 hours at Hack the Stacks (Jan 2026). we didn't win (top 8 of 41 teams). i kept it running after because people in my suite actually used it.

**status: hackathon code. works for most Yale syllabi. a lot is hardcoded. read Known issues before you trust it with your midterm dates.**

## what it does

1. upload 1 to 8 syllabus PDFs
2. the backend pulls the text (pdfplumber), sends it to Gemini 2.0 Flash with a JSON schema, and gets back a list of events: `{course, title, type, date, weight}`
3. you review them in a table and edit or delete anything wrong
4. one click adds them to a new "syllabot" calendar in your Google Calendar
5. the workload chart stacks events by week, weighted by grade %

## usage

since the fall launch (Aug 25, 2026): 97 people have access (the cap is 100, see below), 640 syllabi uploaded. about 60 people used it in a typical week in September. it's more like 25 a week now that everyone's calendars are set up. no marketing besides a post in my college's GroupMe and one reddit thread.

## stack

- frontend: Next.js 14 (app router), Tailwind, recharts
- backend: FastAPI on Railway (python because of pdfplumber)
- LLM: Gemini 2.0 Flash through google-genai, structured output
- auth + calendar: Google OAuth, Calendar API
- db: barely. session in a signed cookie, extracted events in Postgres only for the review step, deleted after 7 days

## running locally

```
# backend
cd api && pip install -r requirements.txt
cp .env.example .env   # GEMINI_API_KEY, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
uvicorn main:app --reload

# frontend
cd web && npm i && npm run dev
```

## known issues

- **term dates are hardcoded** for Yale Fall 2026 (`TERM_START`, `READING_PERIOD`, holidays) in `api/terms.py`. "week 5" in a syllabus gets resolved using those. any other school or semester = wrong dates. will fix for spring. probably.
- **the Google OAuth app is still in testing mode**, which caps it at 100 test users. i add people by hand when they DM me. verification needs a privacy policy page and a demo video and i haven't done it. honestly this is why usage is capped.
- scanned PDFs (images) return nothing. no OCR.
- recurring items ("quiz every Friday") get expanded to every Friday, including Thanksgiving break.
- extraction accuracy: on 30 syllabi i checked by hand, 91% of events were right, 6% had the wrong date, 3% were made up (mostly a "final exam" for courses that have a final paper). that's why the review step exists. don't skip it.
- no tests. there is one test file and it's empty.
- the workload weighting is made up (grade % times a type multiplier i picked).
- the Gemini key got committed in the first 3 hours of the hackathon. it's rotated. please don't open an issue about it.

## changelog

- 2026-09-08 - fix: courses with two sections no longer get merged into one
- 2026-08-25 - fall relaunch: updated term dates, review table, deploy moved to Railway
- 2026-01-25 - hackathon build (Hack the Stacks)

## team

- @ohaddad - extraction pipeline, Gemini prompt and schema, calendar sync, deployment, everything since the hackathon (61 commits)
- @nina-v - frontend and the workload chart (19 commits)
- @bwu - PDF parsing and the first version of term dates (7 commits)

three of us built it at the hackathon. i've maintained it since.
