# Patron

Patron matches Yale juniors and seniors to small startups from evidence of real work. A student links their work once, Patron reads it and builds a profile where every claim points at an exact quote, and a startup that posts a role gets back up to three people with reasons it can check. A student's name reaches a startup only after the student says yes. It began as a proof of concept for a class project (ENAS 3110), where you picked who you were from a menu. The Yale pilot replaces that menu with email sign-in for each role. `/demo` and `/sample` are fictional prototypes that keep their changes in the browser.

Read these before changing anything:
- [docs/product-spec.md](docs/product-spec.md) - what the product promises each side, and the rules that follow from it.
- [docs/architecture.md](docs/architecture.md) - the pipeline, the data model and the contracts between parts.
- [docs/design.md](docs/design.md) - the design guide every screen follows: colours, type, motion and copy rules.
- [docs/running.md](docs/running.md) - how to start it, seed it, and what the free-tier model limits mean.

## Run it

```bash
npm run db          # starts the local Postgres (embedded, port 5433, data in data/pg). Safe to run twice.
npm run db:push     # creates or updates the tables
npm run seed        # builds the sample students and startups (uses the Gemini key, replays from cache after the first run)
npm run dev         # http://localhost:3000
```

Checks: `npm run typecheck`, `npx eslint src`, `npm test`. `npm run spend` shows what the model calls have cost. `npm run eval` scores the matching against `fixtures/eval/expectations.json`.

`.env.local` holds the Gemini key and is never committed. Copy `.env.example` to start.

## Where things are

- `src/app` - pages (server components), `server-actions.ts` (every write the UI can make) and `actions.ts` (what client components import: it calls the server action and restores its error message). A new action needs a line in both.
- `src/components` - `ui.tsx` is the shared kit. `student/`, `startup/` and `ocs/` hold each portal's screens.
- `src/server` - the functions pages and actions call: `students.ts`, `startups.ts`, `ocs.ts`, `events.ts`.
- `src/ingest` - reads a source (GitHub repo, web page, PDF, typed description) into text.
- `src/profile` - turns that text into evidence, work, and what the work shows.
- `src/roles`, `src/match`, `src/intros` - parses a job post, runs a match, and handles intros and consent.
- `src/ai/gemini.ts` - the only place that calls the model. It keeps a ledger, a cache, a spend stop and the rate limiter.
- `src/db` - Drizzle schema and client. `scripts/` - seeds, eval and helpers. `fixtures/` - sample students, startups and eval expectations.

## Rules that must hold

- **Consent first.** Nothing a founder's browser receives may identify a student before that student approves the intro: no name, email, handle, link, exact project name or exact count. Check props, action results, API JSON and error text. After approval, only that startup sees them.
- **Every claim has a quote.** A profile line with no evidence row behind it does not ship. Quotes are exact substrings of what was read.
- **Anonymous text is written, never patched.** The model writes it without identifying words, a lint checks it, a failed check regenerates it, and the last resort is a plain sentence built from structured fields. No find-and-replace in prose.
- **Matching is on work.** School prestige, GPA, culture fit and anything about who someone is get set aside and shown to the founder as left out.
- **No padding.** If nobody clears the bar, the shortlist is empty and the screen says so.
- **A verdict stays with the company that gave it.** What a founder says about a student, and how an intro ended, only ever changes that company's own searches. It never changes how Patron reads that student for any other company, and no student has a score that follows them. Patron learns from the reasons a founder gives about work, as notes that founder can read, edit or switch off. A note describes a kind of work, never one person's. Counts of interviews, offers and hires teach nothing.
- **Never fabricate for a real person.** Only sample students (`isSample`) get made-up intros, approvals, outcomes or reasons. A real student only ever gets real results, so notes the seed makes up are only read when judging sample students.
- **Private terms.** Names in `PATRON_PRIVATE_TERMS` (set only in `.env.local`) must never be read, named or shown, even in a private repo a student picked. Never write one into a tracked file.
- **Private repos.** Patron reads a private repo only when the student picked it on GitHub through Patron's GitHub App, on a personal account, with a billed Gemini key. A founder never gets a quote, file path, repo name or link from a private repo, before or after an intro, and no model that writes what a founder reads ever sees a private quote. Anything a founder sees goes through `founderFace` and `assertNoPrivate` in `src/core/private-evidence.ts`. Patron keeps no copy of private code, and removing a source deletes everything found in it, cached model answers included. See docs/architecture.md, "Reading a private repo".
- **Sample data is labelled.** Anything made up for the demo carries the Sample tag in the UI.

## Working here

- Next.js 16: `params` are Promises, and the React Compiler lint rules apply (no ref writes during render, no synchronous `setState` in an effect).
- Client components call server actions through `useAct()` and follow long jobs with `useRun(runId, { owner })`, which polls `/api/runs/[runId]`. `owner` is the student id or role id the run belongs to, and the route returns 404 without it.
- Owner keys (`PATRON_REQUIRE_OWNER=1`, on the shared online copy only). Every server action that changes a student, startup, role or intro starts with a check from `src/server/ownership.ts`, and every page under `/student/[id]` and `/startup/[id]` calls `studentPage` or `startupPage` itself, since a layout check alone doesn't protect a page. A new action or page needs the same. With the setting off, every check returns at once.
- There is no class merging. Add a variant to a kit component instead of overriding its box classes from outside.
- Copy: plain hyphens only, no middle dots, sentence case, fit shown as words (Not shown, Some sign, Solid, Strong) and never as a percentage.
- Words a person reads (screens, the homepage, the README, anything shown to the team or the class) are written in Felix's voice. On his machine the guide is `~/.claude/voice/README.md`, with samples next to it. Read it before writing or changing that text, and tell any agent you brief to do the same. The copy rules in [docs/design.md](docs/design.md) still apply on top.
- The look, decided by Felix on 9 Dec 2026. The demo story page (`/demo`, the old home page) opens on a full-width film behind white words and dark panels, and the film is atmosphere, never the main thing on screen. Inner pages use "the mix": each page opens on the dark ground with its title in white, a paper sheet rises over it, things you can act on are raised cards, and counts are big serif numerals. Felix chose a slightly warm dark ground for the original design on 9 Dec 2026. In the Yale pilot, use `--color-night` (`#101b2b`) for the dark ground and Yale Blue (`#00356b`) for the logo. One set of tokens in `src/app/globals.css` serves the story page and the inner pages. Don't define a second dark. The one exception is the film's warm charcoal, `--color-film` (`#1a1611`), set in `src/components/home/home.css` for the story page only. It covers that page's grounds, dark bands and transitions, so no navy shows around the film. In this local comparison version the film hero on `/demo` also has smoked glass (`--hv2-smoke`, `#131820`) with pale mineral blue details (`--hv2-mineral`, `#a9c0d4`) and copper on the one lit step, set in the same file and used nowhere else (docs/design.md, "The film hero's glass"). Dashboards keep `--color-night`. The checked colours are in the Figma frame "Patron Blue and Copper / Design guide", next to the original and blue versions, which stay as they are. In this local variant the film hero's colours come from "Patron Film Light / Demo guide" instead, and Blue and Copper stays the source for everything else.
- The Yale pilot signs people in by email for each role ([docs/pilot-sign-in.md](docs/pilot-sign-in.md)), and dashboard data and actions need a verified session checked on the server. The "Viewing as" picker that trusts any id belongs to the earlier class build. In `/demo` it only switches between fictional people and never signs anyone in. Read "Known limits" in docs/architecture.md before adding anything a real user would touch.
- `/dev` replays a recorded search with no model calls. Use it for animation and layout work.
- Commit feature by feature with a message that names the feature. Do not push or deploy unless asked.
- A feature change is done only when the team's FigJam board says what the app now does. Each part of the product has a section there with its functional requirements, non-functional requirements and flow. Update the bullets and flow boxes the change touches in the same pass, and update [docs/product-spec.md](docs/product-spec.md) and [docs/architecture.md](docs/architecture.md) with them. Leave anything a teammate wrote on the board alone.
- The model key may be on a free tier with small daily limits. All calls go through the limiter in `src/ai/gemini.ts`; do not call the API any other way, and do not tune prompts against the live API when a cached result will do.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
