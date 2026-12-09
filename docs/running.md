# Running Patron

This is for the team. It assumes Node 26 and npm.

## Start it

Patron needs two things running: the database and the app.

```bash
npm install
```

```bash
npm run db
```

`npm run db` starts a local Postgres (the database) on port 5433 and keeps running, so leave that terminal open. Its files live in `data/pg`, which git ignores.

```bash
npm run dev
```

`npm run dev` starts the app at http://localhost:3000.

The first time, do two more things before opening it:

- Copy `.env.example` to `.env.local` and put a Gemini API key in `GEMINI_API_KEY`. The key never goes in git.
- Create the tables in the new database:

```bash
npm run db:push
```

A new database is empty, so the next step is the sample data.

## Fill it with sample data

```bash
npm run seed
```

This builds the sample students (and Felix's real profile, if his private fixture folder is present) and then the sample startups, roles and searches. Finished model calls are cached in the database, so running it a second time is fast and nearly free.

Running it again searches every sample role from scratch. Each sample role ends with one search, and an intro on a sample role is kept only if that student is still on the new shortlist (the seed prints the ones it drops). Roles and startups you added yourself are left alone.

## Who am I?

There is no login. Pick a side in the top bar (Student, Startup, Yale OCS), then pick who you are in "Viewing as". The app remembers your choice in the browser.

## The model key and its limits

The key in `.env.local` is on a paid Gemini tier since 9 Dec 2026, with prepaid credit. The app keeps its own count of what the calls cost and stops at `GEMINI_SPEND_CAP_USD`.

```bash
npm run spend
```

`npm run spend` shows how many calls each model has taken and what they cost.

The models and limits in use are listed under "WHEN BILLING IS TURNED ON" in `.env.example`, with the reason for each choice. On a free-tier key, leave those lines out: the app then uses the small models, waits when a per-minute cap is hit, and says the model is busy when a daily cap runs out.

### Rebuilding on different models

The app saves every model answer and replays it when the same question comes up, and a saved answer is not tied to the model that gave it. So after changing models, `npm run seed` would replay the old answers.

```bash
npm run seed:fresh
```

`npm run seed:fresh` asks the models again for every profile and every search, and saves the new answers over the old ones. On the paid settings it takes about half an hour and costs roughly $20.

## Checks

```bash
npm run typecheck
```

```bash
npm test
```

```bash
npm run eval
```

- `npm test` runs the unit tests with the model stubbed out, so it needs no key and makes no calls.
- `npm run eval` runs real searches against the real model and writes a report to `docs/eval/latest.md`. `npm run eval -- --stub` is a dry run that makes no calls.

## Working on the animations

http://localhost:3000/dev replays a recorded search and a recorded profile build with no model calls. Use it to change the funnel, the shortlist or the reveal without waiting on a real run.

## Putting it online (not done yet)

`npm run build` passes, and the pages that read data are rendered on each request. Three things only work on this laptop and need replacing before a deploy:

- **The database.** `npm run db` starts a Postgres that lives in `data/pg`. A host like Vercel needs a hosted Postgres (Neon or Supabase both work). Set `DATABASE_URL` to it, then run `npm run db:push` and `npm run seed` against it.
- **Uploaded PDFs.** They are saved under `data/uploads`, a local folder. A serverless host throws that folder away, so uploads need file storage (Vercel Blob or S3) before students can add PDFs online.
- **Long jobs.** Reading a student's work and running a search happen in the web server's own process and can take a minute or more on the free model tier. On a serverless host that needs a longer function timeout, or a paid model tier so the job finishes in seconds.

There is also no login yet (see "Known limits" in [architecture.md](architecture.md)), so anyone with the link can act as any student or startup. Keep a deployed copy to sample data.
