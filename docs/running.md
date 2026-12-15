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

The seed also gives a few made-up founder reasons about sample students, so "What Patron learned" has something to show. Their notes are fixed in `fixtures/learning/sample-notes.json`, carry the Sample tag, and are only used when judging sample students. A fresh seed makes three more fast calls for them, to screen each new reason, and a re-run makes none.

## Who am I?

Choose Students, Startups or OCS on the homepage and sign in with a verified Yale or company email. OCS also needs approval on the official list. Follow [Pilot sign-in](pilot-sign-in.md) to configure email and invitations locally or on Vercel. The older browser-key and admin instructions below describe the pre-pilot deployment.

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

## Putting it online

The team's copy runs on **Vercel**, a service that runs Next.js apps. Next to the app, it uses two Vercel storage add-ons. **Neon** is a hosted Postgres, the same kind of database `npm run db` runs on a laptop. A **Blob store** holds the PDFs people upload. If you only use the site, all you need is the link. The rest of this section is for whoever sets it up.

### Previous deployment behavior

The online copy is shared, so it keeps people's things apart. On a laptop none of this happens, because the settings below are left unset.

- **Your profile is yours.** When you make a profile or a startup, Patron gives it a secret key and keeps the key in a cookie in your browser. Everyone else gets the anonymous preview of your profile, which is what a startup sees before you say yes. Nobody else can open your startup.
- **Your edit link is the way back in.** A box at the top of your profile offers it. Open the link in another browser, or after clearing your cookies, and the profile is yours there too. Anyone with the link can change your profile, so keep it to yourself.
- **Sample students are shared.** Everyone can read them, and nobody can change them.
- **A sample startup opens as your own copy.** The first time you open one, Patron copies it and its roles for your browser, and you work there. Your searches, edits, feedback and intro requests stay in your copy, and nobody else sees them. If your copy asks a sample student for an intro, only you see the request, and you can answer it as that student. What Patron learns from your reasons in a copy only changes that copy's searches. Start over, on the copy's home page, deletes the copy with everything you did in it and gives you a fresh one. A copy has no edit link, so clearing your cookies loses it. All of this needs `PATRON_REQUIRE_OWNER=1`. Without it, as on a laptop, Patron makes no copies and everyone works on the samples themselves.
- **A sample the admin page removed makes no new copies.** Copies people already have still open for them.
- **"Viewing as" lists the samples and what you made,** since nothing else would open for you. Each sample shows once, and opens your copy.
- **A search on a copy replays the sample's saved answers,** so it costs nothing, as long as the host has the same `PATRON_JUDGE_*` settings the samples were searched with (the paid-tier lines below).
- **PDFs can be up to 4 MB,** because Vercel takes at most 4.5 MB in one request. On a laptop the limit stays at 15 MB.
- **A profile build or a search gets 300 seconds at a time,** which is the most the free Hobby plan allows. On Vercel Pro you can raise `maxDuration` to 800 in `src/app/student/[id]/page.tsx`, `src/app/startup/[id]/roles/[roleId]/page.tsx` and `src/app/api/runs/[runId]/route.ts`.
- **The admin page has its own passcode.** On a laptop, `/admin` is open to anyone at the keyboard. Online, it only exists when `PATRON_ADMIN_KEY` is set, and without it every admin page is a "not found". A browser types the passcode once and remembers it for 30 days, and changing the key signs every admin browser out. With the owner check on, Open on a student or startup there lets that browser edit it for two hours, and the activity feed logs it.
- **The privacy page at `/privacy` reads two settings.** It shows `PATRON_PRIVACY_EMAIL` as the contact for questions, and until that's set it says the contact isn't set up yet. Its part on where students' text goes says Google doesn't train on it only when `PATRON_GEMINI_BILLED=1`. Otherwise it says Google's unpaid terms apply.

### Setting it up

This is done once, in the Vercel dashboard.

1. Import the GitHub repo as a new Vercel project.
2. Keep strangers out. On Pro, go to Settings, then Deployment Protection, and set Vercel Authentication to cover all deployments. Each teammate then needs a free Vercel account and a free Viewer seat on the team. On Hobby, see the next part.
3. In the project's Storage tab, create a Neon database in US East and connect it to Production. That adds `DATABASE_URL`, which goes through Neon's connection pooler, and `DATABASE_URL_UNPOOLED`, which is a direct connection.
4. In the same tab, create a Blob store with private access and connect it to the project. That adds `BLOB_STORE_ID`, and Patron then saves uploads there instead of on disk.
5. In Settings, then Environment Variables, add the rest. Mark the keys Sensitive.
   - `GEMINI_API_KEY`, `GEMINI_SPEND_CAP_USD`, and the paid-tier lines from `.env.example`.
   - `GITHUB_TOKEN`, so reading GitHub repos isn't cut off at 60 calls an hour. A fine-grained token with read-only access to public repos is enough.
   - `PATRON_PRIVATE_TERMS`, the same value as on the laptop.
   - `PATRON_REQUIRE_OWNER` set to `1`. This turns on the owner keys described above.
   - `PATRON_ADMIN_KEY`, a long passcode for the admin page, different from the site's.
   - `PATRON_PRIVACY_EMAIL`, the address the privacy page gives for questions.
   - `PATRON_GEMINI_BILLED` set to `1`, but only once you've checked in AI Studio that the key's project is on the paid tier. Google doesn't train on text sent with a paid key, and Patron can't ask Google which kind of key it has, so a person has to say so here.
   - The `PATRON_GITHUB_APP_*` lines, if private repos should be on. "Private repos" below explains them.
6. Create the tables from a laptop. Copy `DATABASE_URL_UNPOOLED` from the Neon page and run the command below. It needs the direct connection, because the push holds a lock that doesn't work through the pooler.

```bash
DATABASE_URL="<the unpooled Neon URL>" npm run db:push
```

7. Redeploy from the Deployments tab, so the new settings take effect.

### On the free Hobby plan

Two things are different from Pro.

- **Vercel's login can't let the whole team in.** On Hobby it lets in the account owner and only one other person. Set `PATRON_SITE_PASSCODE` to a long passcode instead, like four random words, and send it with the link. Anyone without it lands on a page that asks for it, and their browser remembers it for 90 days. Changing the passcode signs everyone out.
- **Functions can run for 300 seconds at most.** The two pages whose buttons start builds and searches are already set to that. A build as big as Felix's (15 sources) needs about six minutes, so Vercel cuts it off partway. When that happens, the page following it notices within about 40 seconds and starts it again under the same run, with nobody pressing anything. The second pass reuses every model answer the first one finished, so it gets through that part quickly and only pays for what was left. On screen, the build starts over from the top and runs to its end. A run that keeps getting cut off stops after six passes and says so. Nothing picks a run back up while nobody has it open, though. If the tab was closed, a search starts again once someone opens its role page, and a build once someone presses the button again.

### Private repos

Students can add private repos from their own GitHub account, and Patron reads them with stricter rules ([architecture.md](architecture.md), "Reading a private repo"). It's built and tested against a stand-in for GitHub, and it stays off until all three of these are true.

- A GitHub App is registered and its four settings are in place (below).
- `PATRON_GEMINI_BILLED` is `1`.
- Online, `PATRON_REQUIRE_OWNER` is `1` too, so only a student can connect GitHub to their own profile.

Until then, a student sees that private repos aren't turned on for this copy of Patron, and nothing else changes.

A GitHub App is an add-on a person installs on their GitHub account. It can only reach the repos they pick, with the permissions the app asked for. Patron needs one app for each address it runs at, because GitHub sends people back to the app's first callback URL once they've installed it. So the online copy needs its own app, and a laptop needs a second one if you want private repos there too. The research behind this is in [docs/research/2026-12-09-private-repo-access.md](research/2026-12-09-private-repo-access.md).

To register an app, open GitHub's Settings, then Developer settings, then GitHub Apps, and make a new one.

1. Set the callback URL to `https://<your-site>/api/github/callback`, or `http://localhost:3000/api/github/callback` for a laptop, and tick "Request user authorization (OAuth) during installation".
2. Untick Active under Webhook.
3. Give it two repository permissions, Contents and Metadata, both Read-only. Leave every other permission at No access, including all organization and account ones.
4. Let it be installed on any account, so students can install it on their own.
5. Create it, then generate a client secret and a private key. The key downloads as a `.pem` file.

Then add these, on Vercel for the online app or in `.env.local` for the laptop one, and delete the downloaded `.pem` once it's pasted.

- `PATRON_GITHUB_APP_CLIENT_ID`, the app's client ID.
- `PATRON_GITHUB_APP_SLUG`, the app's short name from its address on GitHub. Patron builds the install link from it.
- `PATRON_GITHUB_APP_CLIENT_SECRET`, the client secret. Mark it Sensitive.
- `PATRON_GITHUB_APP_PRIVATE_KEY`, the whole `.pem` file. Mark it Sensitive. In `.env.local`, write its line breaks as `\n`.
- `PATRON_GITHUB_APP_ID`, the app's number. It's optional and only there for reference.

`GITHUB_TOKEN` stays as it is. It's only for public repos, and private repos never use it.

### After an update that adds tables or columns

`npm run db:push` adds new tables and columns and leaves your data alone. Run it on every database after an update that changes `src/db/schema/`, using the unpooled URL online, as in step 6 above.

The update that added what Patron learns from founders (the tables `outcome_reasons` and `learning_notes`, and the column `founder_feedback.not_listed`) needs one more step. Searches now read founder reasons only as notes, so copy the "not a fit" reasons searches already used into notes, word for word, with no model call:

```bash
npm run convert:feedback -- --dry   # says what it would copy
npm run convert:feedback
```

It's safe to run again. Online, point it at the same unpooled URL you pushed with.

### A profile made before the keys

A profile copied from a laptop has no key yet, so it belongs to nobody, and even its maker only sees the preview. This makes a key for it and prints its edit link once.

```bash
DATABASE_URL="<the unpooled Neon URL>" npm run owner-link -- stu_xxxx --url https://<your-site>.vercel.app
```

It also works for someone who lost their link and cleared their cookies. The old link stops working.

### What it has spent

The online copy keeps its own count of model spend, and stops at its own `GEMINI_SPEND_CAP_USD`.

```bash
DATABASE_URL="<the pooled Neon URL>" npm run spend
```
