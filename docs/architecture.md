# Patron architecture

Patron matches Yale juniors and seniors to small startups using evidence of work they have actually done. This file explains how the code does that, in the order data moves through it. It is for whoever opens the repo next to change something.

Read [product-spec.md](product-spec.md) for the product decisions, [design.md](design.md) for the look, and [running.md](running.md) to start the app. The shared types are in `src/core/types.ts`. They are written as zod schemas, which means each type can also check data at runtime. Add a new field there as optional, so older rows still parse.

The sample startup workspace uses a responsive split view for its candidate list and profile. On narrow screens the profile has a back control. The live startup home uses an expandable details section below roles. `CandidateShortlist` opens the existing consent-filtered candidate detail in a native dialog, which closes with the back control, Escape or a backdrop click.

## Pilot sign-in

The public landing page links to three role sign-in pages. `src/server/pilot-auth.ts` issues single-use email links, stores only token hashes, and resolves current role and workspace access on the server. Live dashboard data and actions require a verified session cookie. Students and OCS use Yale email, with OCS access checked against the approved list. Startup access follows the verified company email domain. The first-time setup pages use `SignedIn` to show the verified address and offer a way to switch emails. `PilotHeaderNav` shows Dashboard only for OCS or an account with a `subjectId`. On sample pages the sample and signed-in dashboards have separate links.

`ProfileExplorer` opens on a simple work list and can expand into the `ProfileFlow` map. The sample graph reflects source and work switches without server calls. Live work switches use the existing visibility action. Live source switches use the existing read permission action, which clears evidence when reading is turned off. The configured app origin controls request checks and sign-in links. In Vercel production, an unset `PATRON_APP_URL` falls back to the system-provided project production domain. See [Pilot sign-in](pilot-sign-in.md) for setup. Older sections below describe the previous browser-key and admin flows, which the pilot disables.

Student and startup sign-up starts at `/signup/students` and `/signup/startups`. Students and startups verify their email with a single-use link, then set a salted scrypt password. Password sign-in has database-backed attempt limits. Company sessions resolve by exact email domain. The one allowed Gmail test mailbox resolves through `pilot_startup_accounts` instead. Fictional fixture sources can be staged unpublished, then built with the existing profile pipeline and published for matching. Sample intro approval can be simulated only by the owning startup for a fictional student.

The confirmation page checks the email link before offering a password reset. This check leaves the link unused. Resetting requires the original unexpired link and an explicit reset request. In one transaction, Patron consumes the link, replaces the existing password, revokes prior sessions and unused links for that email and role, and starts a new session. Password sign-in checks the stored hash again under the same account lock. A session alone can only set the first password. OCS uses email links only.

Startup sign-in looks for one active workspace at the verified domain. It ignores removed workspaces if an active one exists. If only removed workspaces exist, sign-up stops before creating a duplicate.

Interview feedback stays with the startup. After approval, the live scheduling form prepares a `mailto` draft with a proposed time and time zone. The founder sends it through their email client.

### The two fictional workspaces

Sign-in and both ends of the walkthrough use `src/components/demo-entry.ts`. The student and startup routes each open setup with `?tab=setup`. The shortcuts open Maya’s work with `?tab=work` and the startup’s sample shortlist with `?tab=role`. The demo’s top bar has no role tabs. The setup choices on `/demo` lead in, buttons such as “Answer as the student” and “See what Yale OCS sees” move between sides, and each dashboard links back to the demo home. Picking Maya under “Viewing as” with a request waiting opens Maya’s intros.

`DemoWorkspace` passes the sample role’s search to `StartupSetup`. Both setup forms keep unfinished changes in the component until the student publishes or the founder chooses “Find people”. Reset increments the component key so the open form starts over even if the saved demo hasn’t changed.

The demo keeps its state in `src/components/demo/state.ts` and `store.ts`. The sample accounts open `/sample/[role]` and use `src/core/patron-sample.ts` and `src/components/sample/store.ts`. Each workspace saves all three views together in the browser. Reset clears only that workspace. Neither needs a pilot session, a model call or live data.

Both use recorded evidence in `src/components/demo/matching.ts`. Live searches get judgments from the model. All three use `scoreJudgement` and `rankAndSelect` in `src/match/score.ts`. Hiding work or switching off a source removes its evidence from the browser search and the quotes a founder can open.

- In the demo, Maya’s activity overlap with a role can reorder qualified candidates. A dealbreaker can rule out a startup based on a practice it reports doing now. Maya’s priorities shape her view of the company card. Omar’s switches only affect his own profile.
- In the sample, Jane can add a prepared resume. Mutual fit stays neutral. `src/components/sample-startup/model.ts` turns description lines into qualities. A shortened match keeps its recorded ID, including when an older save loads. A new claim gets a fresh ID and starts without evidence. The sample passes the IDs of qualities marked “Required” separately to the scorer.

A request belongs to a candidate and role. A founder’s private feedback grants no access. Approval opens only the work the student still shares, and unpublishing closes access. Both workspaces use `ProposalForm` to save proposals locally without sending invitations. Only the recipient can accept the current proposal. `demo/ocs-counts.ts` adds the visit to fictional history. `sample/workflow.ts` counts the sample’s own requests, approvals and confirmed times.

## The stack

- **Next.js 16** with the App Router, TypeScript, Tailwind and `motion` for animation, on Node 26.
- **Postgres** runs locally from the `embedded-postgres` package on port 5433, with its files in `data/pg`. Code talks to it through Drizzle, an ORM (a library that turns TypeScript calls into SQL). `npm run db:push` applies the schema in `src/db/schema/`. There are no migration files.
- **Gemini** through `@google/genai`. Every model call goes through `src/ai/gemini.ts`.
- **vitest** for tests. Tests stub the model, so they make no calls.

The dev server, the seed scripts, the eval and the tests can all use the database at once. `src/db/push.ts` holds a Postgres advisory lock (a named lock kept inside the database) while it pushes the schema, so two scripts starting together don't collide. Inside Next, `ready()` in `src/db/client.ts` only checks that the tables exist, and asks you to run `npm run db:push` if they don't.

## The flow in one picture

```
student sources -> read (src/ingest) -> evidence with exact quotes -> profile graph (src/profile)
                                                                   -> anonymous summary + lint
job post -> requirements (src/roles)
search (src/match): eligibility -> retrieval -> judge -> score and bar -> explain -> shortlist
founder requests an intro -> student approves -> founder sees who it is (src/intros)
```

## Reading a source

A student adds sources: a GitHub repo, a URL, a PDF or a short text. `readSource` in `src/profile/build.ts` picks a reader from `src/ingest/` by the source's `kind`. Each reader returns plain text plus facts about it, and every result carries a **trust** level: `verified` (Patron read it at the source), `document` or `self_reported`. Trust decides how much a piece of evidence can count later.

- `github.ts` reads public repos, and private repos a student picked through Patron's GitHub App (see Reading a private repo). For a public repo it collects the README, languages, file tree, manifests, up to 40 of the student's own commit messages and six telling source files. It also works out `commitShare`, the part of the commits the student wrote, so a team project credits only their part. `GITHUB_TOKEN` is used only to lift GitHub's rate limit.
- `url.ts` pulls the readable text out of a page with Readability. When a page looks like a portfolio hub, it follows up to 8 links on the same site, one level deep. A page that needs a browser to render comes back nearly empty and is flagged with `THIN_PAGE_NOTE`.
- `pdf.ts` extracts text with `unpdf`. A PDF that looks like a resume gets trust `self_reported`, and any other PDF gets `document`.
- `text.ts` keeps up to 600 characters of the student's own description, always as `self_reported`.
- `samplePack.ts` reads the invented students' fixture files. It runs only when `allowFixtures` is set, which only the seed does.

Before any text reaches a model, `scrubContacts` in `src/ingest/scrub.ts` removes emails, phone numbers and street addresses. It also drops any line containing a term from `PATRON_PRIVATE_TERMS`, a list of private project names kept in `.env.local`. A source whose name is on that list is never read.

PDFs arrive through `POST /api/upload`, which saves them to `data/uploads/<studentId>/`. `isOwnUploadLocator` in `src/ingest/paths.ts` makes sure a student can only add a PDF from their own folder.

A public source keeps its ID when the student edits it. Add and edit use the same input rules. A rename keeps the last read and its evidence. Replacing the content clears its artifacts, quotes and suggestions in the same transaction as the edit. Work that still has quotes from another source stays on the graph. Generated wording that depended on the old source comes back after the next read.

The drawer starts a profile build with the source ID in the run's saved stats. The reader and its cleanup cover just that source, including when a worker resumes the run. The final graph and founder summary use all the evidence that remains.

## Reading a private repo

A student can add a private repo they pick on GitHub. Patron pulls out general skills and ways of working from it, the student checks every line, and a founder only ever sees a general claim with a "Private repo" label.

**When it's on.** `privateReposState` in `src/ingest/github-app.ts` turns it on only when all four `PATRON_GITHUB_APP_*` vars are set (client ID, client secret, private key, slug), `PATRON_GEMINI_BILLED=1` says the Gemini key is on a paid project (Google doesn't train on paid-tier text), and, on Vercel, `PATRON_REQUIRE_OWNER=1` so only the student can connect their own GitHub. With any of them missing, no private-repo screen, route or prompt changes anything, and every page works as before.

**Access goes through a GitHub App and nothing else.** Felix registers two apps by hand, one for local and one for the hosted site, each with read-only Contents and Metadata and nothing else. The student installs the app on their personal account with "Only select repositories". `/api/github/connect` sets a short signed cookie (signed with the client secret) and sends the student to GitHub. `/api/github/callback` (`finishConnect` in `src/profile/private-repos.ts`) swaps the code for a user token, checks the install is in that user's `/user/installations`, refuses an organization, an "All repositories" install, a pending request and a second GitHub account on a profile that already has private repos, revokes the user token, and stores one `github_connections` row with no token in it. Each read mints a one-hour installation token cut down to the one repo, with only Contents and Metadata read.

**What the student can add.** The picker lists the repos the install can see. Forks, public repos and repos on another account can't be added, and a name on `PATRON_PRIVATE_TERMS` is never listed. Before anything is sent to a model, the file list (`private-file-list.tsx`, from `listPrivateRepoFiles`) shows which files Patron would read, with skipped ones greyed and the reason. The student can untick any, and unticked paths are stored in `sources.skip_paths`, so a re-check honours them. Patron asks GitHub at most every 10 minutes whether the install and the repo are still there. A repo it can no longer open is marked `no_access`, and its evidence leaves matching and founder views until it's back. A suspended install pauses every private repo the same way.

**Reading with care.** `readPrivateRepo` in `src/ingest/github.ts` reads the README, up to 40 of the student's own commit messages (credited by the connected login), manifests and a few key files. `src/ingest/private-files.ts` skips keys, env files, data dumps, notebooks and anything over the size caps, and caps the tree at 120 entries. `scrub.ts` in private mode runs `src/ingest/secrets.ts` on top of the usual contact scrub, which takes out anything that still looks like a key, a token or a password, plus links, IP addresses and host names. The artifact has no URL, and the text is never stored: `storeArtifact` saves `text: ""` and keeps only the counts and words a card needs in `meta`.

**General claims and one check.** `extract.ts` adds the private rules to the prompt for a private artifact: claims about skills and ways of working, never the project, the client, a product or a result that would name it. `src/profile/private-check.ts` then drops any claim that names the repo, the owner, a path segment, a file name or a private term in plain code, and asks one model call whether each remaining claim is backed by its quote and names nothing. Model answers about private text carry `cacheOwner`, which writes the source id to `llm_cache.source_id` so removing the source deletes them, and keeps error text out of `llm_calls` and out of thrown errors.

**The student checks first.** Private evidence is stored with `review = "pending"`. The review drawer (`private-review.tsx`) shows each claim with its quote and file, and the student approves them or leaves any out. Only approved rows reach the graph, the summary, matching and founder views. A rebuild keeps the student's choices, and re-check suggestions for private sources never apply on their own.

**What a founder sees.** Every founder-facing model call and view goes through `founderFace` in `src/core/private-evidence.ts`, which empties the quote, context, locator, title and URL of a private row and leaves the claim. Matching caps a private row at level 2, since its result can't be shown. `assertNoPrivate` serializes each finished founder view and blanks any field that holds a quote run, the repo name, the owner, a path or a file name. Removing the source or disconnecting GitHub deletes its artifacts, evidence, cached answers and open suggestions, and calls GitHub's uninstall when the student disconnects.

## Evidence and the profile

`buildProfile` in `src/profile/build.ts` runs a whole profile build. It reads up to 4 sources at once and extracts up to 3 artifacts at once.

**Extraction** (`src/profile/extract.ts`) asks the model what the student did, one artifact at a time. Each evidence item has a one-sentence claim, a quote copied from the text, a locator, a kind and the skills it shows. It also records `status` (did it happen: done, planned, unclear) and `actor` (who did it: student, team, unclear). "We plan to launch", "the team built" and "I built" mean three different things to Patron. The schema sent to the model has no length limits (`ExtractOutputSent`), because Gemini rejects a schema that repeats a large object up to a fixed count. `capExtract` applies the limits in code afterwards, and chooses works and evidence together: a work that a kept quote cites is always kept, so a quote is never filed under the wrong project. If a line in the artifact names the student by name, initials or GitHub handle, `studentHeader` in `src/profile/credits.ts` puts those lines at the top of the prompt, so a note like "L.F. built the evaluation harness" is read as the student's own work. An artifact that never names the student keeps its old prompt, and with it its cached answer. A chunk of 3,000 or more characters that keeps 2 or fewer items after grounding is asked once more, with one added line that lists the quotes it already has and says an empty answer is fine (`REASK_MIN_CHARS` and `REASK_MAX_ITEMS`). Both answers go through the same grounding and dedupe, a chunk is never asked a third time, and the build log says when it happened. Long artifacts go to the stronger tier:

```ts
export function extractTier(a: ArtifactForExtract): "fast" | "smart" {
  const forced = process.env.PATRON_EXTRACT_TIER;
  if (forced === "fast" || forced === "smart") return forced;
  return a.text.length > 3000 ? "smart" : "fast";
}
```

**Grounding** (`src/profile/ground.ts`) is why the quotes can be trusted. `groundQuote` looks for each quote in the artifact text after evening out curly quotes, dashes and Markdown marks, and returns the exact original span. An item whose quote isn't in the text is dropped, along with generic claims and duplicates. The build logs its grounding rate.

**Consolidation** (`src/profile/consolidate.ts`) turns the evidence into a graph of work nodes (projects, jobs, writing), skill nodes and signal nodes, joined by edges. One smart call groups evidence into works and marks items that describe the same accomplishment. Those items share a `claimKey`, so a README, a portfolio page and a resume line about one launch count once. The prompt asks for one work per project inside a job, so two projects at the same company stay separate works. A student with 3 or fewer items from a single artifact skips the call. When the prompt changes, `acceptCachedFrom` lets answers cached under the earlier wording still count, so a reseed only pays for the students whose answer would differ. Then `buildGraph` builds the graph by fixed rules, with no model:

- Only done work by the student, or team work where the student's own part shows, can back a skill or signal. Team items count at 0.6.
- Edge strength counts each `claimKey` once at its best trust, then grows with diminishing returns as `1 - exp(-0.9 * sum)`.
- A profile shows at most 8 works (12 for a student with 60 or more items), 16 skills, 6 signals and 4 interests. Works past the cap start hidden.
- Works are ranked by the evidence behind them and by how many separate accomplishments they hold (`workWeight`). A label that only says the student took part, like "Participant in X", ranks last.
- Two jobs whose names nest are merged into the one with more items. A project label in full title case, like "Billing SDK For Acme", is put in sentence case.
- A work summary never names its subject, so "The student built..." is saved as "Built..." (`dropSubject`). Long dashes are replaced with plain hyphens at save (`plainDashes` in `src/core/anon.ts`).
- Node ids are stable hashes, so a rebuild keeps the student's renames and hidden nodes.

```ts
export const TRUST_WEIGHT: Record<Trust, number> = { verified: 1.0, document: 0.7, self_reported: 0.35 };
```

After the graph is saved, each evidence item gets an **embedding**: a list of 768 numbers that places a piece of text so that texts with similar meanings sit close together. Matching relies on these. A failed embedding is logged and the build carries on.

Evidence from a private repo also carries `review` (pending, approved or hidden). Only approved rows are used, and anything sent toward a founder or a founder-facing model goes through `founderFace` first, so a private row reaches it as the claim alone (see Reading a private repo).

Students can hide, rename or remove nodes. Those edits and every other student-side function live in `src/profile/service.ts`, which `src/server/students.ts` re-exports for the pages. A re-check (`src/profile/recheck.ts`) reads each source again, compares content hashes and turns what changed into suggestions the student accepts or rejects. A student has one live build and one live re-check at a time: starting a second returns the one already running, and a run that has been silent for 5 minutes is marked failed (`runIsStalled`) so the page can offer to start again.

## The anonymous summary and its lint

Before a student approves an intro, a founder sees a headline, a few bullets and short descriptions of the evidence, with nothing that identifies the student. `refreshSummary` in `src/profile/build.ts` picks up to 8 evidence items to preview, and `writeFounderText` in `src/profile/summary.ts` writes the text with one smart call.

A **lint** is an automatic check that flags text breaking a rule. The founder-text rules live in `src/core/anon.ts`:

- `anonymityLint` flags the student's name, email, handles, source hosts, work labels, organisations and URLs.
- `exactCountHits` flags exact counts over 20 that aren't round, because "212 commits" can point to one person. `broadenNumbers` rewrites them first, to "200+".
- `readabilityHits` catches broken sentences, such as a doubled "the the".
- `checkHeadline` wants the sentence after the class year to run 4 to 24 words, open with a verb, and never say where the student studies (Yale, Ivy League, university, college or campus).
- A double major is an identifying term, as the full phrase and as the pair in either order (`majorTerms` in `src/core/anon.ts`). A single major never is, because the headline already gives the broad field.

When the lint finds a problem, the model gets up to 2 rounds to fix it and is told the exact words to remove. If the text still fails, Patron writes that line from structured data instead (`structuredTail`, `structuredBullet`, `structuredEvidenceDescription`). Bullets are the exception: a bullet that still fails is dropped when at least two good ones remain, and structured bullets only fill in up to two. A repeated bullet counts once. Every structured sentence goes through the same anonymity lint before it is saved, and one that fails is skipped. There is no find-and-replace anywhere in founder text, because swapping a name for a placeholder leaves sentences that read wrong. The headline always opens with a class year and a broad field from `headlinePrefix`, like "Junior, engineering." The field comes from one list, `broadField` in `src/core/anon.ts`, which the student's own preview and the founder's card both use. For a double major the first major decides, so the combination never shows.

## Turning a job post into requirements

`parseRole` in `src/roles/parse.ts` turns a posting into a `RoleSpec`. Given a link, `fetchPosting` in `src/roles/fetch.ts` reads Greenhouse, Lever and Ashby through their APIs, and anything else with Readability. One smart call drafts the requirements, and code tidies them.

```ts
export const Requirement = z.object({
  id: z.string(), // "r1", "r2"
  text: z.string(), // "Has shipped a product real people used"
  kind: z.enum(["must", "nice"]),
  weight: z.number().int().min(1).max(3), // 1..3
  evidenceHint: z.string(), // what would prove it: "a live app, user counts, feedback from users"
});
```

Every requirement starts with "Has" and describes something a person did. The same skill shows up in many different words, so a keyword like "React" makes a poor requirement. `requirementIssues` in `src/roles/clean.ts` rejects keyword openers, years of experience and boilerplate, and `normalizeRequirements` keeps at most 7 requirements with 1 to 3 must haves.

Founders type free text in a few places: "what great looks like" answers, edits to requirements, the reasons they give about people, and edits to the notes Patron learns from those reasons. `guardFounderText` in `src/roles/guard.ts` screens each one with a fast call. Anything about who a person is (age, gender, nationality, clubs and similar) is set aside with a one-line reason and never reaches matching. For requirements and answers it goes to `spec.notUsed`, and a reason is saved with `usedInMatching: false` (see "Notes from founder feedback"). When the founder opens the role, `foldGreatLooksLike` folds the usable answers into the requirements.

## A search

`updateStartup` accepts the same name, description and stage as the creation form. The verification domain stays fixed. A rename also saves the old name in `startups.previous_names` under the startup's row lock. Eligibility and founder reads check those names against the student's company blocks.

Closing a role saves its status in `roles.status_before_close`, stops running searches and withdraws unanswered requests in one transaction. Creating a run, saving its final shortlist and closing the role all lock the role row first. Late results cannot replace the last finished shortlist. Reopening restores the saved status. For an older closed role with no saved status, a completed search restores matched and any other role reopens as open.

`startMatch` in `src/match/run.ts` creates a `match_runs` row and runs `runPipeline` from `src/match/pipeline.ts` in the background. It first takes a lock for the role and checks two things. An unverified startup gets "Verify your work email before searching." A running search on the same requirement list that has been heard from in the last 5 minutes is returned instead of starting a second one. A silent run, or one judging a list the founder has since changed, is marked failed and replaced. Scripts call `runMatch`, which skips both checks. Each run saves the list it judged in `stats.requirements` and the shortlist size it was asked for, so later edits never relabel its results. When the latest search failed, the role page shows the last one that finished, with a note (`getShortlist` returns both, and `role-workspace.tsx` picks).

**Eligibility** (`src/match/eligibility.ts`) applies fixed rules in both directions. The student's own choices come first: role type, blocked companies, stage and industry preferences, and startups they withdrew from or declined. Patron's rules come next: the intro cap, a founder who already passed on them for this role, an intro that already exists for this role, and no visible work. Each excluded student is counted under one reason from `FILTER_REASONS`.

**Retrieval** (`src/match/retrieval.ts`) narrows the pool before anything expensive happens. Each requirement is embedded as its text followed by its evidence hint. **Cosine similarity**, a measure of how closely two embeddings point the same way, then ranks each student's visible evidence against it. A keyword search would miss "wrote the nightly ETL jobs" for "Has built data pipelines", and embeddings catch it. The top 4 items per requirement are kept, one per `claimKey`. A student's coarse score is the sum, over requirements, of weight times their best similarity. On the free tier only a few students get a judge call:

```ts
export const JUDGE_ALL_THRESHOLD = envInt("PATRON_JUDGE_ALL_THRESHOLD", 5);
export const KEEP_TOP = envInt("PATRON_JUDGE_KEEP_TOP", 4);
export const BEST_PER_MUST = envInt("PATRON_JUDGE_BEST_PER_MUST", 1);
export const MAX_JUDGED = envInt("PATRON_JUDGE_MAX", 5);
```

With 5 or fewer eligible students, everyone is read closely. Otherwise `selectForJudging` takes the top 4 by coarse score, adds the best student for each must have so a specialist isn't cut by a low total, and fills up to 5. With billing on, the intended values are 16, 12, 3 and 18.

**Judging** makes one model call per student, 6 at a time, on the smart tier unless `PATRON_JUDGE_TIER` says otherwise. The judge sees the requirements, the retrieved evidence under short refs like `E1`, and the company's notes from founder feedback (see "Notes from founder feedback"). Names are replaced with "the candidate" in everything it reads. It returns a level from 0 to 3 for each requirement and the refs it relied on. Then `enforceLevels` in `src/match/levels.ts` applies ceilings in code, whatever the judge said:

- Self-reported, planned or unclear evidence, and team work without the student's own part, reach level 1 at most.
- Evidence from a repo where the student wrote under 25% of the commits reaches level 2 at most.
- Level 3 needs done work of their own with a concrete observed result, such as users, numbers, a launch or a publication. The judge's prompt (`src/match/prompts.ts`) also asks for the requirement itself at the depth asked: something next to it done thoroughly isn't level 3. Analysing feedback forms is not "worked directly with users".
- A requirement built around a regulated field (legal, clinical, accounting) is capped at 1 unless the cited work is in that field.
- A level with no valid cited evidence becomes 0.

**Score and the bar** live in `src/match/score.ts`.

```ts
export const BAR = 60;
export const MUST_MIN_LEVEL = 2;
```

`workFit` is 100 times the weighted average of level divided by 3. A candidate qualifies when work fit is at least 60 and every must have is at level 2 or higher. Preferences never decide who qualifies. `mutualFit` compares the student's stated role kinds and preference note with the role, and it only orders qualified candidates through `orderingScore`. `rankAndSelect` shortlists the best `shortlistSize` qualified candidates (1 to 3) and never pads, so if two qualify the founder gets two. When a shortlist comes up short, `shortfall` records the must have that blocked the most people, so the role page can offer to relax it. `relaxRequirement` in `src/server/startups.ts` turns that must have into a nice to have and starts a new search in one step, returning `{ runId, role }`.

**A second look** comes between the bar and the explanations, for near misses. A near miss is someone who would qualify if one or two requirements went from level 1 to level 2, with no must have at 0. `nearMiss` in `src/match/score.ts` always picks those requirements the same way. Missing must haves go first, then level-1 requirements by weight until work fit clears the bar. Up to `PATRON_SECOND_LOOK_MAX` near misses per search (6 by default, and 0 turns it off) get one smart call each, closest to qualifying first. The call (`SECOND_LOOK_SYSTEM`) reads only those requirements, each with the judge's note, over the same rows under the same refs the judge read. It asks whether any item shows the candidate doing that activity as their own work, at any scale, and it has to copy the exact words that show it. `checkLift` in `src/match/pipeline.ts` then raises a requirement to 2, never 3, only if those words really are in a cited row's quote or the text around it (`passageIn` in `src/match/ground.ts`) and the level rules allow 2 for that row, so self-described, planned and unclear rows still stop at 1. Work fit and the bar are then worked out again. A second look never lowers a level, a failed call leaves the judge's result alone, and someone whose rows could never reach 2 is skipped without a call. Each look is saved in the candidate's `debug.secondLook`. The judge's own prompt didn't change, so its cached answers still apply. The second look reads the same founder feedback as the judge: lines tagged to a requirement it reads again sit under that requirement, and untagged lines and the company's notes go in blocks after the list. So it can't lift a requirement past the way the founder said they read it. With no feedback the prompt is byte for byte what it was before, so cached second looks still apply (`tests/learning/pins.test.ts`).

**Explanations** come from one smart call per qualified candidate, in rank order, until the shortlist is full. Each why-line must cite evidence, and `explainOne` checks every line:

- Every cited ref must be one the explainer was given (`checkIds` in `src/match/ground.ts`).
- The line must pass the founder lint in `src/match/lint.ts`, which builds the student's identifying terms from their sources, work and organisations. A double major counts as identifying ("Physics and Philosophy"), and a single major doesn't.
- Every number must be backed by a number in the cited evidence (`ungroundedNumbers`).
- The line may not use two or more words from the requirement that the evidence never says (`requirementEcho`), or the founder would expect work the candidate hasn't shown.
- The line must be a sentence about what the person did. A bare label for the work ("a high-traffic retail store") fails: it starts in lower case or has fewer than six words.
- A fast "support" call confirms that the evidence shows this person did it, that it happened and that any result was observed. "We plan to roll out to 400 clinics" does not support "shipped to 400 clinics". The call numbers its lines from 1. A line the model gives no answer for is asked about once more, in a call of its own, so no line passes because it was skipped. If the call itself fails, lines that passed the checks above are kept.

Failing lines get up to 2 fix rounds (`PATRON_FIX_ROUNDS`) and are then dropped. A headline that never comes clean is replaced by the student's own anonymous profile headline, checked again with the same lint, or by a plain count ("Shows 4 of 5 requirements in work Patron read") when there isn't one. A candidate left with no line moves off the shortlist with "Patron could not write a grounded explanation for this candidate", and the next qualified candidate is explained instead.

`persist` saves every candidate, the run's counts and a `view_logs` row for each shortlisted student in one transaction. It writes only while the run is still "running", so a replaced run's late results are thrown away. Founder cards refer to evidence through `evidenceRef`, a hash scoped to the role, so two cards for one student on two roles can't be linked.

## Kinds of work, pins, the guide and reasons

**Kinds of work.** `Activity` in `src/core/types.ts` is one list for both sides. `StudentPreferences.activities` and `RoleSpec.activities` are optional, at most three, and cleaned on save (`cleanActivities` in `src/core/activities.ts`, called from `updatePreferences` and `updateRole`). `suggestActivities` guesses a role's from its outcomes (counted twice), summary and requirements by keyword, with no model call. `mutualFit` in `src/match/score.ts` adds `activityOverlap(...).share`, the part of the student's picks the role covers, as one more part of its average, only when both sides picked some. Prompts read named spec fields, so the new field changes no cached prompt. Each search saves the kinds of work it asked about and the shared ones in `candidates.debug.wants` (`wantsToSave`). `persist` in `src/match/run.ts` keeps that within what the first search that shortlisted the student for this role asked (`withinFirstAsked`), so a founder can't learn a student's other picks by editing the role or searching again. `cardViewFor` in `src/intros/intros.ts` sets `FounderCandidate.wants` from the saved ones, minus any pick the student or the role has since dropped, only when there's no consent problem. It's null when nothing is shared, so "picked nothing" and "picked other things" look the same, and no count reaches the browser.

**What it's like there.** `Practice` in `src/core/types.ts` is one list for both sides, grouped into topics in `src/core/practices.ts`. A founder's answers are `startups.work_style`, a nullable jsonb column, so a database from before it needs `npm run db:push`. `updateWorkStyle` in `src/server/startups.ts` cleans them (one per topic, three at most) and runs the written lines through `checkWorkStyle` in `src/roles/work-style.ts`: word checks first, then one `guardFounderText` call, purpose `guard:work-style`, only for lines that changed. It fails closed, so a line the model didn't check isn't saved. A student's side is three optional fields in `preferences`: `priorities`, `dealbreakers` and `blockedDomains`. `eligibility` is the only part of matching that reads them. It returns `blocked_company` for a dealbreaker or a ruled-out industry, because the counts per reason reach the founder's browser. `studentAccess` checks the industry on every read but not the dealbreakers, so an edit to `work_style` can't be used to find one out. `companyCard` in `src/core/company-card.ts` compares the two sides with no model call, and only `getIntrosForStudent` calls it. `sharedGraph` and `getRevealedProfile` leave all three fields out.

**Pins.** `setNodePinned` in `src/profile/service.ts` keeps `meta.userPinned` on a visible work node, at most three shown works per student, and schedules the summary rewrite. Hidden work keeps its pin, and `setNodeVisible` drops it on the way back if three others are pinned by then. Both lock the student's row, so two presses at once can't pass the limit. A rebuild, or a change to one of the work's sources, carries `userPinned` over like `userVisible`. `refreshSummary` sorts pinned works first, and pinned works' evidence first, with a comparator that gives the old order when nothing is pinned, so unpinned students keep their cached summary.

**The guide.** `getConversationGuide` in `src/server/startups.ts` loads the founder's own intro view and refuses anything not approved, not revealed or unavailable. `writeGuide` in `src/intros/guide.ts` makes one fast call, purpose `intro:guide`, from the role and the intro's why-lines and gaps only. `questionProblem` checks each question in code (one sentence, a question mark, 6 to 40 words, `NOTE_VETO` and `patternVeto`, plain hyphens), one rewrite names what failed, and what still fails is dropped. The browser imports only `src/intros/guide-lines.ts`. `tests/private/no-leak-to-founder.test.ts` calls it on a private-repo intro.

**Reasons.** `src/learning/reasons.ts` holds the reasons a founder picks from, and "Other" opens a text box (`ReasonPicker`). The stored reason is the text either way. A picked reason with no requirement beside it costs no model call, and the line under it asks which part of the role it was about.

## Intros and the access check

A founder requests an intro from a shortlisted card through `requestIntro` in `src/intros/intros.ts`. A second request for the same student and role returns the first one. The student approves or declines, and identity is revealed only after approval.

A request holds a shared lock on the role through its consent check and insert. Once the role closes, it refuses even a repeat request. A pending request that closes this way is stored as withdrawn with the reason "role closed". Only the student's inbox groups it with closed entries so it can show the founder's action in Earlier. The founder still sees an anonymous card. Approved intros keep their status, and the student can continue with them.

A student can have at most 5 active intros (`INTRO_CAP` in `src/match/eligibility.ts`), and active means approved. `respondToIntro` locks the student's row while it counts, so two approvals at the same moment can't pass the cap. An approved intro closes when either side says the first conversation wasn't worth continuing, when the outcome reaches hired, or when the student withdraws from the startup.

A founder records hiring stages (conversation, interviewed, offer, hired) with `recordOutcome`, and both sides answer "worth continuing?" with `submitCheckIn`. Each of these writes, and `undoOutcome`, runs in one transaction under a lock on the intro's row, so two tabs can't leave the stage and its history disagreeing. `undoOutcome` takes back the latest stage for a founder who clicked the wrong one. The page sends the stage and the outcome row it was showing (`FounderIntro.stageOutcomeId`), and the undo does nothing if that row is no longer the current one, so a stale tab can't remove a newer outcome. Each intro can hold one row per stage (a unique index on `outcomes`), and a check-in keeps its first answer if a second one arrives. `requestIntro` makes its last availability check and its insert in one transaction under a lock on the student's row, the same lock `respondToIntro` takes, so a decline can't slip in between. It never goes below "conversation" once either side has checked in. Undoing a hire reopens the intro unless the student has since withdrawn, said the conversation wasn't worth continuing, or filled their five intros. In those cases the history is still corrected and the intro stays closed.

An approved intro can also end before a hire. Under "Where it stands" the founder picks "It didn't go further" and says what happened: they decided not to go ahead, the student did, or the role was filled or closed. `endIntro` closes the intro under its row lock, which frees one of the student's five, and writes one `outcome_reasons` row (kind `ended`) with the stage it had reached. Only the founder's own decision keeps a reason and a requirement tag. A student's decision never gets a reason from the founder, so it can't count against them. The founder sees their reason in "Earlier". The student's view gets only who ended it and at which stage (`StudentIntro.ending`, built field by field), and the lines both sides read are in `src/intros/lines.ts`. `undoEnding` takes it back with the same rules as undoing a hire. The career office sees how many intros ended at each stage, never who ended them or why.

Every founder view goes through one check, `studentAccess` in `src/intros/access.ts`. It runs on every read, so a change the student makes applies at once to cards that already exist.

```ts
export function studentAccess(
  b: StudentBundle | undefined,
  startup: EligibilityStartup,
  role: { type: RoleType } | null,
  withdrawnFrom: Set<string>,
): StudentAccess {
```

- A student is **barred** when they withdrew from or blocked the startup, or left Patron. The founder gets nothing about them, even on intros approved earlier. A bar is the only result written back to the card, as verdict `withdrawn`.
- A student is **unavailable** when they unpublished, their preferences no longer fit, or they declined this startup on another role. Cards and pending intros lose their reasons and can't be requested. One case is left alone on purpose: a request already pending on one role keeps its reasons after the student declines the same startup on another role, because the student still has that request to answer. Approved intros keep the contact details the student agreed to share.
- The **visible** set is the evidence under visible work from sources the student still allows. `visibleOnly` drops any line that cites anything outside it.

Approved and closed cards and intros run through `dropRemovedPrivate` in `src/intros/intros.ts`. When a private source the card cited is removed, hidden or can no longer be opened, its lines leave the card, the headline falls back to class year and field, and the founder sees one plain line saying a source was removed (or can't be opened right now). After an intro, a private item still shows as "Private repo" with no title, link, quote or file, and `guardPrivate` runs `assertNoPrivate` on every founder view, approved ones and the full profile included.

The founder only ever reads `NOT_AVAILABLE`, "This student is no longer available to your startup.", and never the reason. Founder views are assembled field by field in `src/match/views.ts`, with nothing spread from a database row, so a new column can't leak by accident. As a last step, `guardCard` and `guardIntro` serialize the finished view and blank any Patron-written field that contains an identifying string.

## Logos and photos

`src/components/faces.tsx` draws the small mark beside a name. `StartupLogo` is a rounded square and `Avatar` is a circle, so a company and a person read differently at a glance. Both come in five fixed sizes (20, 24, 28, 40 and 64 px), load lazily with their size set, and fall back to a monogram on a paper tile with a hairline edge when there is no file. The mark is hidden from screen readers because the name is always written next to it.

Logos are static files in `public/logos/`, about 256 px. The list is `LOGOS` in `src/core/logos.ts`, keyed by the sample's email domain, so a visitor's copy (which keeps the domain) finds its sample's logo with no extra query. `logoOf` returns nothing for a startup that isn't a sample or a copy of one, so a startup someone adds never borrows a sample's logo by typing its domain. `toStartup` in `src/intros/intros.ts` sets `Startup.logo`, and the student's intro views and view log carry it from there. A logo is `fit: "bleed"` when the file is already a full square icon and `"inset"` when it's a mark that needs room around it, and `tile` says whether it sits on a light or a dark square. `tests/ui/logos.test.ts` checks that every file in the list exists and has a line in `public/logos/CREDITS.md`.

Student photos are static files in `public/people/`, listed in `PHOTOS` in `src/core/photos.ts` by student id. The file names are random, so nothing a founder sees before an intro leads to one. `photoOf` is called only by code that already returns the student's name: the student's own pages and the chooser (`src/app/student`), the picker's list (`loadStudentDirectory` in `src/lib/directory.ts`), the admin page (`src/server/admin.ts`), and `identityOf` in `src/intros/intros.ts`, which builds `RevealedIdentity` for an approved intro. `buildFounderCandidate` and `buildFounderIntro` copy the photo field by field with the name, so it follows every rule the name follows, and `identifyingStrings` lists the photo's path and file name so the final guard treats them like the name. In the browser, `RevealFace` (`src/components/face-reveal.tsx`) shows a dark disc that lifts with the redaction bars, and is given no photo before approval. `tests/private/photos.test.ts` checks the pure builders and that only those files import `src/core/photos.ts` and no client component reaches it, and `tests/private/photos-db.test.ts` searches every founder and career office read on the test database for the file name before and after approval.

A photo a student uploads from Edit details is different. It's saved under a random 32-character key (`src/core/photo-keys.ts`) at `data/photos/<key>` on disk, or at the same path in the private Blob store, and the key goes in `students.photo_key`. `photoOf` takes the student row and turns the key into `/api/photo/<key>`, so the address says nothing about who it is. An empty `photo_key` means the student removed their photo, and the hand-kept list no longer applies to them. The route (`src/app/api/photo/[key]/route.ts`) asks `mayServePhoto` in `src/core/student-details.ts`, which lets in only someone who may already see the student's name, and answers anyone else with the same 404 as a missing file. The browser crops and shrinks the picture before it's sent, and the server still checks the file's first bytes and caps it at 512 KB. A new photo gets a new key and the old file is deleted, so a saved address stops working once the photo changes.

## Notes from founder feedback

A founder gives reasons in three places: a shortlist answer (either way), an intro they ended themselves, and a hire. Each is saved first, in `founder_feedback` or `outcome_reasons`, and then `learnFrom` in `src/learning/learn.ts` turns it into what Patron learns.

1. An empty reason teaches nothing and makes no model call. The founder is asked what was missing, or what stood out.
2. The founder text guard (`guardFounderText`) screens it, as it screens requirement edits. A reason about who someone is is saved and not used. A mixed reason keeps its work part, and the founder is told what was set aside. A reason the model couldn't screen is saved unused, with the busy line.
3. A reason about grades, test scores or age is set aside even when the guard lets it through.
4. The writer (`writeNotes` in `src/learning/writer.ts`) makes one fast call, purpose `learn:note`, and returns at most two notes. The person the reason was about is "the candidate" in what it reads, and their project names, employers and handles are listed as words it may not use.
5. `checkNote` checks each note in code: one sentence that starts with "This founder", no identifying word for that person (`lintFounderText`), no private term, nothing the guard's pattern check catches, and no word about age, grades, schools or who someone is (`NOTE_VETO`). The founder's own requirement tag wins over the writer's. A note that fails is written again once with the problem named, and dropped if it fails again. No text is patched.
6. A note that says the same thing as one the company already has adds its reason to that note instead of making another.

There are three kinds of note. A **reading** note says how this founder reads work, like "This founder doesn't count a class project as shipped unless people outside the class used it.", and is used as soon as it's made. A **missing** note suggests a requirement the role doesn't list yet, and an **emphasis** note suggests making a nice to have a must have, or making it matter a lot. Suggestions change nothing until the founder adds one, which goes through `updateRole` like any other edit, so new words are screened by the guard. The role editor lists a role's open suggestions under "Suggested from your feedback", where "Add it" puts the change in the founder's draft. After every save, `settleSuggestions` in `src/learning/learn.ts` marks a suggestion added once the saved role does what it asks, however the founder got there. If the guard sets the words aside, the role doesn't change and the suggestion stays open.

`learning_notes` has a startup, a role and a requirement, and no student column. A note only ever reaches that startup's searches. `searchInputs` in `src/learning/notes.ts` loads the startup's reading notes that are on. A note from the role being searched sits under the requirement it's about, while that requirement still says the same thing, and notes from the company's other roles go in one block the judge uses only for a requirement about the same activity. The second look reads them the same way. Notes the seed made up are read only when judging a sample student (`feedbackFor` in `src/match/pipeline.ts`), so a real student's results never depend on them. With no notes the judge and second-look prompts are byte for byte what they were before notes existed, so cached answers still apply (`tests/learning/pins.test.ts`). The search saves the ids of the notes it read in its stats.

Shortlist reasons reach a search only as notes. `founder_feedback` is the record of what the founder said, and it still keeps a "not a fit" student off that role's next shortlist. `npm run convert:feedback` copies reasons that searches used before notes existed into notes, word for word, so those roles read the same lines as before.

The founder sees each note under the reason that made it, with Edit and "Don't use this", and a suggestion with "Add it to the role" and "Not now" (`src/components/startup/note-card.tsx`). The "What Patron learned" tab (`/startup/[id]/learned`, loaded by `learnedFor` in `src/learning/learned.ts`) lists them all: the notes in use, the open suggestions, the ones switched off, and any reason Patron couldn't read when it was given, with "Learn from this now". What the founder wrote shows under each note, except about someone who has since withdrawn from, blocked or left, the same as the rest of what the founder sees (`barredStudents` in `src/intros/intros.ts`). A finished search says how many notes it read (`MatchRunRecord.noteIds`), and when one must have stopped a search and a note from that role was read for it, the blocker panel shows the note with "Switch the note off and search again". An edit goes through the guard and the same checks, against everyone whose reasons fed that note. Taking a reason back, by changing it or undoing the ending or the hire, takes it out of every note it fed, and a note left with no reason is deleted unless the founder edited it. The student never sees a reason or a note. Each reason costs one fast call on top of the guard call, well under a cent.

## The career office numbers

`getOcsStats` in `src/server/ocs.ts` loads the rows, and `computeOcsStats` does the arithmetic as a pure function so it can be tested. It counts students who signed up, connected work and published, active and verified startups, open and matched roles, the intro funnel from shortlisted to hired, and how many intros ended at each stage before a hire. Shortlisted counts only each role's latest finished search, so re-running a search doesn't double count. The activity feed names startups, which are customers, and never students. It describes roles by type ("an internship") because founder-written titles never reach the career office.

## The model client

`src/ai/gemini.ts` is the only way into Gemini. Everything else receives an `Ai`, which tests replace with a stub.

```ts
export interface Ai {
  json<T>(o: JsonRequest<T>): Promise<T>;
  embed(texts: string[], opts?: { interactive?: boolean }): Promise<number[][]>; // 768-d, unit length, batched
}
```

`json` sends the zod schema as the response format and checks the answer against it. A bad answer gets one repair attempt with the error attached. `embed` sends up to 100 texts per request. Around every call the client keeps five pieces of machinery.

- The **ledger** is the `llm_calls` table. It records every call with its model, purpose, tokens, cost and time, and cache hits at cost 0. `npm run spend` reads it.
- The **cache** is the `llm_cache` table. Its **cache key** is a fingerprint of the request: a hash of the cache version, purpose, system prompt, prompt, schema and temperature. The model isn't part of the key, so an answer from any model in the chain is reused, and re-running a seed or the eval replays from the cache. A request can pass `cacheSchema` to key the cache on a different schema from the one it sends, which is how extraction changed its sent schema without losing its cached answers. `GEMINI_CACHE_READ=off` skips reading it and `GEMINI_CACHE_WRITE=replace` overwrites old entries.
- The **spend stop** throws `BudgetExceededError` once the ledger's total reaches `GEMINI_SPEND_CAP_USD` (default 45). On the free tier, cost means what the calls would have cost on a paid project.
- The **rate limiter** holds calls back so they stay under Google's per-model limits. It keeps its state in Postgres (`llm_slots`), so the dev server, the seeds and the eval share one budget. Before each call the client takes a slot under an advisory lock and checks calls in the last minute, calls since midnight Pacific and tokens in the last minute. A model that runs out for the day goes into `llm_model_state` and every process skips it until midnight Pacific. At most 8 calls run at once in one process.
- The **model chain** is the list of models each tier tries in order. A model that is out for the day, missing or failing repeatedly hands the call to the next one. A per-minute limit only makes the call wait.

| Tier | Default chain | Used for |
|---|---|---|
| fast | gemini-3.5-flash-lite, gemini-3.1-flash-lite, gemma-4-31b-it | short extractions, founder text guards, support checks |
| smart | gemini-4-hydrogen, then the fast chain | long extractions, consolidation, summaries, role parsing, judging, explanations |
| embed | gemini-embedding-2 | evidence, requirements and roles |

`GEMINI_FAST_MODELS` and `GEMINI_SMART_MODELS` replace the chains. Models with a daily cap under 100 (gemini-4-hydrogen allows 18) are called **scarce**. Interactive calls may use them and background calls skip them. The one exception is consolidation and the summary for students listed in `PATRON_SCARCE_STUDENTS`.

Each call runs in one of two modes. An **interactive** call is one a person waits on, like parsing a job post or screening a "not a fit" reason. It gets one pass through the chain and gives up after about 45 seconds with `ModelBusyError`, which the UI shows as `BUSY_MESSAGE`. A **background** call (profile builds, searches, seeds) waits as long as it needs, with up to 4 passes through the chain. The founder-side functions `draftRole`, `updateRole`, `openRole`, `submitFeedback`, `endIntro`, `saveHireReason` and `editNote` take `mode?: CallMode`, and seeds pass `{ batch: true }`.

## Runs and live progress

Profile builds and searches take a minute or more, so the page shows them as they happen. Each job writes events to `run_events` with `emit(runId, type, data)` from `src/server/events.ts`, numbered 1, 2, 3 within the run. Match events are checked against a strict schema in `src/match/events.ts` before they're stored, and may only carry aliases, counts and scores.

The page polls `GET /api/runs/[runId]?after=<seq>&owner=<id>` every 600 ms through `useRun` in `src/components/use-run.ts`. `owner` must be the student id for a profile build or the role id for a search, or the route answers 404. `useRun` plays the events back at a readable pace, and stops when the route reports the run finished, failed, missing, or silent for 5 minutes. When it reaches a `run.resumed` event it empties what it was showing, so the screen replays the new pass from the start (next section). `reduceMatch` in `src/components/startup/match-funnel.tsx` turns match events into the funnel animation. A profile build always ends with `run.finished` or `run.failed` from `finishRun`, and a search ends with the same pair from `src/match/run.ts`.

Both kinds of job run inside the Next.js server process, and their promises are kept on `globalThis` so they survive hot reloads. Both also register with Next's `after()` (profile jobs through `keepAlive` in `src/core/keep-alive.ts`), which keeps the request alive until the job finishes. Without it, a host like Vercel could freeze the function as soon as the page had its answer. The pages whose buttons start jobs, and the poll route, set `maxDuration = 300`, the most Vercel's free Hobby plan allows.

## Picking up a job that was cut off

A host can stop a function partway through a job. Vercel's Hobby plan stops one after 300 seconds, and a build with many sources can need about six minutes. So every job started from the app holds a **lease** on its run, which is a row in `run_leases` that the job renews every 10 seconds while it works. The functions are in `src/server/run-lease.ts`, and `leased(runId, worker, job)` runs a job inside one.

When a poll of a running run brings nothing new, `GET /api/runs/[runId]` calls `resumeIfAbandoned` in `src/server/resume.ts`. If the lease has gone 35 seconds without a beat, the job is gone, and the poll takes the lease over. That's one SQL statement on the database clock, so when two tabs poll at once only one of them wins. The poll then checks that the run is still running, and for a search that the requirements haven't changed since it started. It writes a `run.resumed` event and starts the same job again under the same run id, in the background of that poll. The new pass starts from the beginning. Every model answer the first pass finished is in the cache, so the second pass gets through that part at once and only pays for what was left. Artifacts, evidence and nodes have stable ids, so it writes the same rows again instead of adding new ones.

A run gets six passes in all, counting the first. After that, the poll marks it failed and the page says it kept getting cut off. Runs with no lease row are never picked up. Scripts (the seeds, the eval, `runMatch`) hold none, so a seed rebuilding a student can't start a second job from someone's open page, and runs from before leases existed still go stalled after 5 minutes as before. Leases are best effort. If the table is missing or the database hiccups, jobs run as they did before, and the log says so.

A host might freeze a function instead of stopping it, so an old pass can wake up after a new one has taken it over. Every event, and every write that ends a run, checks in the same SQL statement that its pass still holds the lease. A pass that finds it gone writes nothing more to that run. Its other writes still land, which is harmless for a build (both passes write the same rows) and can show a re-check suggestion twice. The comment at the top of `run-lease.ts` goes through each case.

Nothing polls while the tab is closed. A search is picked up again when someone opens its role page, which follows a running search on its own. A build is picked up when someone presses the button again, because the student page only follows a build it started in the same tab.

## The data model

The tables are defined in `src/db/schema/`. JSON columns hold structured fields such as preferences, role specs and run stats.

| File | Tables | What they hold |
|---|---|---|
| core.ts | llm_calls | the ledger |
| core.ts | llm_cache | cached model answers, with `source_id` set for answers about a private repo |
| core.ts | llm_slots, llm_model_state | the shared rate limiter |
| core.ts | run_events | progress events, keyed by run and seq |
| core.ts | owner_keys | the hash of each profile's or startup's owner key (online only) |
| leases.ts | run_leases | which pass of a job holds each run, its last beat and how many passes it has had |
| profile.ts | students | profile, preferences, published flag and the saved summary |
| profile.ts | sources | what the student added, and whether Patron may read it. A private repo has `access = private`, its `repo_id`, the `skip_paths` the student unticked, and status `no_access` when GitHub no longer lets Patron open it |
| profile.ts | artifacts | the text read from each source, with a content hash |
| profile.ts | evidence | claims, quotes, status, actor, claim key, work node and embedding, plus `review` for evidence from a private repo |
| github.ts | github_connections | one row per student who connected GitHub: the install, their GitHub id and login, consent time, status and when Patron last checked. No token |
| profile.ts | graph_nodes, graph_edges | the profile graph |
| profile.ts | suggestions | changes found by a re-check |
| profile.ts | profile_runs | each build or re-check, with its stats |
| matching.ts | startups, roles | startups and their roles, including the role spec. `sample_of` marks a visitor's own copy of a sample startup (online only) |
| matching.ts | match_runs | each search, with its counts, note and stats |
| matching.ts | candidates | every judged student per search, with verdict, levels and why-lines |
| matching.ts | founder_feedback | one verdict and reason per candidate, the record of what the founder said |
| matching.ts | intros, check_ins, outcomes | intro status, first-conversation answers and stages reached |
| matching.ts | outcome_reasons | why an intro ended before a hire, or what made a hire, read only by that startup |
| matching.ts | learning_notes | what Patron learned from one company's reasons, with no student column |
| matching.ts | view_logs | each time a founder saw a summary or a full profile |
| matching.ts | withdrawals | students who withdrew from a startup |

## Pages and actions

Pages live in `src/app/`. The student side is under `/student`, the founder side under `/startup` and the career office at `/ocs`. `/dev` replays recorded runs with no model calls, for work on the animations, and is switched off in production. Pages are server components, which means they run on the server and call `src/server/*.ts` directly.

Every write goes through a **server action**, a function marked `"use server"` that the browser calls like an ordinary function. They all sit in `src/app/server-actions.ts`. Each returns a problem as a value instead of throwing it, because a production build hides the message of a thrown error. Client components import the wrappers in `src/app/actions.ts`, which turn that value back into an error the UI can show. A new action needs a line in both files. `publicMessage` in `src/lib/action-result.ts` keeps database and stack details off the page.

On the shared online copy, `PATRON_REQUIRE_OWNER=1` makes each profile and startup belong to the browser that made it. Creating one makes a random key, stores only its SHA-256 hash in `owner_keys`, and puts the key in an httpOnly cookie named for that one profile or startup. `src/server/ownership.ts` holds the checks. Every action that changes a student, startup, role, candidate, intro, note or reason calls one first, and so does the upload route. The run route answers 404 for a run the visitor can't watch. Every page under `/student/[id]` and `/startup/[id]` calls `studentPage` or `startupPage` itself, since a check in a layout alone doesn't protect the page under it. Someone else's profile sends the visitor to its anonymous preview, and someone else's startup back to the list. The edit link, `/claim/<id>#<key>`, carries the key after the `#`, which browsers never send to the server. With the setting off, every check returns at once and reads no cookie.

Nobody works on a sample startup directly online. Opening one goes through `GET /startup/[id]/open`, which finds this browser's copy of it or makes one: the startup and its roles with new ids, verified, with no searches, and `sample_of` set to the sample's id (`copySample` in `src/server/copies.ts`). The copy gets an owner key like any startup, but every copy one browser opens shares the same key, so the copies with one key are that visitor's sandbox. Any page under `/startup/<sample id>`, or under someone else's copy, sends the visitor to the open route, and a role page lands on the copy's role with the same title. Lists show each sample once and never a copy, and the sample's row leads straight to the visitor's copy once there is one. Links to the open route are plain `<a>` tags, so nothing prefetches it, and it answers a request marked as a prefetch with nothing. On the copy's home, Start over deletes the copy with everything under it and opens a fresh one. It finds those rows the same way Delete for good on the admin page does (`deleteRowsOf` in `src/server/rows-of.ts`), so the copy's searches and their leases, cards, feedback, intros with their check-ins, outcomes and endings, and the reasons and notes Patron learned in it all go, and a table added later is covered too. A copy has no edit link. The rules are pure functions in `src/core/sample-copies.ts`, and `isCopy` is the one to call before anything learns from what happened on a startup, so a sandbox never feeds anything shared.

`copySample` takes a lock on the owner key and the sample (`pg_advisory_xact_lock`, held until its transaction ends) and looks for an existing copy before making one, so two opens of the same sample at the same instant with the same key make one copy. A browser holds no key until its first copy, so two first-ever opens at the same instant can't be told apart from two visitors and make two copies. The browser keeps both cookies and opens the newer one. A sample the admin page removed makes no new copies, though a copy a browser already has still opens. A copy the admin page removed drops out of its browser's copies, so the next open makes a fresh one.

Notes are filed by startup (`learning_notes.startup_id`), so a reason given in a copy teaches that copy only, and `copySample` copies no notes, feedback or reasons. A fresh copy's first search sends what a search sent before notes existed, byte for byte, and replays the sample's saved answers.

In this older flow, copies share the same read-only student records in the database. An intro from a copy to a sample student belongs to that copy's sandbox: only its owner sees it, on the student's pages, and only they may answer it or check in as the student. `src/intros/sandbox.ts` applies this everywhere a sample student's intros are listed or counted: the intros page and its badge, "Who has your summary", the five-at-once limit when approving and when undoing a hire, the match pool's at-capacity and already-asked rules (a search on a copy counts that visitor's intros, any other search counts none from copies), and the career office page, which leaves out other visitors' copies with their check-ins, outcomes and endings. An ending on an intro from a copy (`outcome_reasons`) shows only where the intro itself shows. An intro from a copy to a real student is an ordinary intro. With the setting off no copies are made and the pages filter nothing. Searches and approvals leave copies' intros out either way, so a seed or eval run with the setting off against a database that has copies still gives the samples their usual results, and the career office numbers leave out every copy, since there is no visitor to show one to.

`PATRON_SITE_PASSCODE` is a second, separate gate for the free Hobby plan, where Vercel's own login can't let a whole team in. `src/proxy.ts` sends anyone without the passcode cookie to `/enter`, and `guard` checks it again in every action.

## Fixtures, seeds and the eval

- `fixtures/students/<id>/student.json` describes one student, with sources pointing at files in that folder's `artifacts/`. The `felix` fixture is the one real student. Its file carries a placeholder email, and the real one comes from a gitignored `private/identity.json`, next to the resume PDF. The other 11 are invented, and two of them are built to trip the matcher up.
- `fixtures/startups/<id>/startup.json` holds 10 startups with 16 roles taken from real postings.
- `fixtures/eval/expectations.json` says who should and shouldn't make each role's shortlist, and why.
- `fixtures/learning/sample-notes.json` holds the made-up founder reasons the seed gives about sample students, each with the notes Patron keeps from it. The notes go through the writer's own checks with no writer call (`cannedWriter` in `src/learning/writer.ts`) and are marked as samples, so they're only read when judging sample students.
- `scripts/seed-students.ts` creates the students and builds each profile with the real model. It estimates the calls first and stops once today's quota would run out, unless given `--yes`.
- `scripts/seed-startups.ts` creates the startups, parses and opens each role, runs searches one role at a time in demo order, and adds intros in several states for sample students. After every search has finished, it gives a few reasons from the sample notes fixture: shortlist answers, an intro one founder ended after the interview, a hire, and a "yes" on another of that startup's roles. So no seeded search reads a sample note. A re-run takes the fixture startups' notes off before searching and puts them back after, keeping only notes whose reasons came back, and adds sample notes only when none are there, so it makes no model call for them. The real student only ever gets real search results, and never a reason or a note.
- `scripts/eval.ts` runs every role in the expectations file through the real pipeline on a clean pool, saves nothing, and writes `docs/eval/latest.md`. Its six checks include a buzzword-only student never making a shortlist and a student who describes a skill in different words still being found. Its "Notes from founder feedback" section checks that a company with no notes gets byte-for-byte the judge prompts it had before, while another company has a note, and fails the eval if not. It reports what one note changes on one role, including anyone wrongly shown or wrongly missed because of it. It checks that a reason about who someone is teaches nothing, and that the note writer never names the person a reason was about. Notes there are held in memory. `npm run eval -- --stub` runs it with a scripted model and no calls.
- Tests live in `tests/profile`, `tests/matching` and `tests/ui`, and use the `patron_test` database.

## Where to change things

- To change **a prompt**, edit the constant beside the code that sends it: `EXTRACT_SYSTEM` in `src/profile/extract.ts`, `CONSOLIDATE_SYSTEM` in `src/profile/consolidate.ts`, `SUMMARY_SYSTEM` in `src/profile/summary.ts`, `PARSE_SYSTEM` and `FOLD_SYSTEM` in `src/roles/parse.ts`, `SYSTEM` in `src/roles/guard.ts`, and `JUDGE_SYSTEM`, `SECOND_LOOK_SYSTEM`, `EXPLAIN_SYSTEM` and `SUPPORT_SYSTEM` in `src/match/prompts.ts`. A changed prompt has a new cache key, so the next run pays for fresh calls.
- To move **the bar**, change `BAR` or `MUST_MIN_LEVEL` in `src/match/score.ts`.
- To read **more or fewer people closely**, set the `PATRON_JUDGE_*` variables in `.env.local` or change their defaults in `src/match/retrieval.ts`. `PER_REQUIREMENT` in the same file sets how much evidence the judge sees per requirement.
- To change **what a level needs**, edit `evidenceCeiling` and `SMALL_SHARE` in `src/match/levels.ts`.
- To change **the intro cap**, edit `INTRO_CAP` in `src/match/eligibility.ts`. The word "five" is also written into `FILTER_REASONS.at_intro_cap` in the same file.
- To change **the shortlist size limit** of 3, edit `Role` in `src/core/types.ts`, `updateRole` in `src/server/startups.ts`, `runPipeline` in `src/match/pipeline.ts` and `rankAndSelect` in `src/match/score.ts`.
- To show **more works or skills on a profile**, edit the `caps` object in `buildGraph` in `src/profile/consolidate.ts`.
- To add **a source type**, add the kind to `SourceKind` in `src/core/types.ts`, write a reader in `src/ingest/`, add a case to `readSource` in `src/profile/build.ts`, add the kind to `PUBLIC_SOURCE_KINDS` in `src/app/server-actions.ts`, and add it to the add-source form (`Kind` in `src/components/student/workspace.tsx`) and `SOURCE_ICON` in `src/components/student/profile-flow.tsx`.
- To add **a page**, add a `page.tsx` under `src/app/` that reads through `src/server/*.ts`. If it writes anything, add the action to both action files.
- To change **how a reason becomes a note**, edit `NOTE_SYSTEM` and `checkNote` in `src/learning/writer.ts`. The lines a founder reads under a reason are in `src/learning/lines.ts`.
- To add **a startup's logo**, save its own icon as a square file of about 256 px in `public/logos/`, add a line to `LOGOS` in `src/core/logos.ts` keyed by its domain, and say where it came from in `public/logos/CREDITS.md`.
- To add **a student's photo**, save a square JPEG or WebP of about 256 px in `public/people/` under a random name, add a line to `PHOTOS` in `src/core/photos.ts` keyed by the student's id, and credit it in `public/people/CREDITS.md` with its source, author and licence. `tests/ui/people.test.ts` checks that every sample student has a file of their own, that each file is a 256 px JPEG with a credit line, and that real students have none.
- To change **the colours**, edit the `@theme` block at the top of `src/app/globals.css`. [design.md](design.md) says where each colour may be used.
- To change **how long a replay on the Live tab takes**, edit `REPLAY_MIN_MS`, `REPLAY_MAX_MS`, `QUOTES_READ_ALOUD` and `naturalBeat` in `src/core/recording.ts`. The picture's columns and sizes are constants at the top of each layout in `src/components/live/layout.ts`.
- To change **the models or their limits**, set `GEMINI_FAST_MODELS`, `GEMINI_SMART_MODELS`, `GEMINI_RPM`, `GEMINI_RPD` or `GEMINI_TPM` in `.env.local`, or edit `DEFAULT_CHAINS` and the default limits in `src/ai/gemini.ts`.

## Known limits

- Students and the career office verify Yale email. Startups verify a company address, with one test mailbox exception. Patron can't tell whether a domain really belongs to a startup, and everyone at one domain shares its workspace. See "Pilot sign-in" above. The "Viewing as" picker and owner keys described elsewhere in this file come from before sign-in.
- **A copy of a sample startup lives in one browser.** Clearing cookies loses it, since a copy has no edit link, and the next visit makes a fresh one. A real student who approves an intro from someone's copy shows their full profile to that visitor only. If `npm run seed:startups -- --reparse` recreates the sample startups, existing copies keep pointing at the old sample ids. Start over fails on those, and opening the sample from the list makes a fresh copy.
- There are **no payments**.
- Profile builds and searches run **inside the Next.js server process**, kept alive with `after()`. On Vercel that's up to 800 seconds on Pro and 300 on Hobby. A job that runs longer is cut off and started again by the page following it, which only happens while someone has that page open ("Picking up a job that was cut off" above). None of this has been tried on Vercel itself yet.
- **Uploads go to a Vercel Blob store** when one is connected (`BLOB_STORE_ID` or `BLOB_READ_WRITE_TOKEN`), and to `data/uploads` on disk otherwise. Online they're capped at 4 MB, because Vercel takes at most 4.5 MB in one request.
- **Private repos come from personal GitHub accounts only.** Patron notices a repo taken away on GitHub only when it next reads or checks it, since there are no webhooks. Google keeps the text it reads for up to 55 days for abuse checks.
- The Gemini key is on the **free tier**, which caps calls per minute and per day. [running.md](running.md) explains what that means and how to lift it.

## The admin page

`/admin` is where Felix sees every student and startup on Patron and takes one off. The pages are in `src/app/admin`, the reads and writes in `src/server/admin.ts`, and who may use it in `src/server/admin-access.ts`. On a laptop the page is open. A hosted copy has no admin page.

- **Remove** sets `removed_at` on the student or startup. Nothing is deleted, so Put back brings it back as it was.
- These reads leave a removed row out:
  - `listStudents` and `listStartups`, which feed the persona pickers, the lists and the directory.
  - `loadBundles`, so matching never sees a removed student, and neither does any founder view of them.
  - `getOcsStats`, through `withoutRemoved`, so the career office numbers drop the row and everything that hangs off it.
  - `createRun`, so a removed startup's roles can't be searched.
  - `getIntrosForStudent` and `getViewLog`, so a removed startup leaves the student's intros and view log.
- `studentPage`, `studentPreviewAccess` and `startupPage` treat a removed row as not found, and `requireStudentEdit` and `requireStartupEdit` refuse any change to it.
- A removed student's bundle is missing, so a founder's shortlist treats them like a student who left. `recheckConsent` retires the card as "Student no longer on Patron" the next time the shortlist is read. Put back returns exactly those cards to the shortlist.
- Every admin action is written to `admin_actions`, with the name as it was at the time.
- The seeds leave removed rows alone. `seed:students` skips a removed sample student, and `seed:startups` doesn't reset, reparse or search a removed sample startup.
- **Delete for good** (`deleteForGood`) is offered only on a removed row, and only once the admin types the name. It finds the rows by column (`src/server/rows-of.ts`, which Start over on a visitor's copy uses too), so a table added later is covered without a change here. For a student, that's every table with a `student_id` for them, plus the check-ins and outcomes of their intros, anything keyed to their shortlist cards, their profile builds' progress events and leases (any table with a `run_id`), their owner key and the row itself. For a startup, it's every table with its `startup_id`, its roles' `role_id`, its searches' `match_run_id`, its cards' `candidate_id` and its intros' `intro_id`, plus the searches' progress events and leases, the owner key and the row. It all runs in one transaction. Then the student's uploaded PDFs are deleted, from Blob when one is connected and from `data/uploads` otherwise.
- Delete for good leaves three things. The model cache (`llm_cache`) and the spend ledger (`llm_calls`) aren't filed by person or startup, so Patron can't pick out the rows about one. The exception is cached answers about a student's private repo, which carry its source id and go with the student, along with Patron's install on their GitHub account. `admin_actions` keeps the name, so the admin's own history still says who it was. A sample deleted for good comes back on the next seed, because its fixture is still in `fixtures/`.
- **Delete my profile** (`deleteStudent` in `src/server/student-details.ts`) is the student's own version. It needs the edit check, the owner's key when the owner check is on, and the name typed again, and it refuses while a profile build is running. In one transaction, it withdraws the intros still waiting on the student and closes the approved ones with the reason "student left Patron", so the founder keeps the row and sees "They left Patron." with the name stripped. It withdraws their shortlist cards, then deletes their rows with `deleteRowsOf(tx, "leaving", id)`, which skips the founder's side (`intros`, `candidates`, `founder_feedback`). Then it deletes their PDFs and photo, and Patron's install on their GitHub account.
- **Visitors' copies of sample startups** don't show as more startups. The Startups list shows each sample once, with how many visitors' copies it has, and the sample's page lists them, each named "A visitor's copy of Letta" with its own page. A copy can be opened, removed and deleted for good like any startup, and Open the workspace on one shows its note without Start over. The student pages name a card or intro from a copy the same way.
- **Recent activity** (`src/server/admin-feed.ts`, page `/admin/activity`) is built from rows Patron already keeps, so it adds no write anywhere else and goes back to the first row. It reads `students`, `sources`, `profile_runs`, `startups`, `roles`, `match_runs`, `intros` (asked, answered and closed are three moments of one row), `check_ins`, `outcomes`, `founder_feedback` (the verdict only), `owner_keys` and `admin_actions`. Each kind is its own query, already narrowed by the kind and person filters and cut at the cursor, and the newest `limit + 1` of all of them are merged. The cursor is the last line's time to the millisecond plus a key (`<kind>:<row id>`, compared byte by byte), so rows at the same moment page without gaps or repeats. A line in a visitor's copy names it "a visitor's copy of Letta". Making a copy is one line, "A visitor opened Letta and got their own copy", with no line for its edit key or for the roles it was made with, and copies aren't in the "about" filter.
- The feed never reads source text, artifacts, evidence, prompts, founder notes, feedback reasons or check-in notes. A private source shows as "a private repo" with no label (it checks for the `sources.access` column, so it works before and after that change lands). A failure shows only the short sentence the person saw (`publicMessage`, or a search's founder-facing `note`).
- Publishing has a line ("X published their profile."), from the `profile_publications` table, which `setPublished` writes to each time a profile goes from hidden to published. It starts on 9 Dec 2026, so earlier publications have no line. Unpublishing has none.
- **Who gets in** (`src/core/admin-key.ts`, `src/server/admin-access.ts`). On a laptop (no `VERCEL`) the admin page is open. Online it exists only when `PATRON_ADMIN_KEY` is set. Then `/admin/enter` asks for the key once, `/api/admin/enter` compares hashes in constant time (a wrong key waits a second), and the browser keeps a hash of the key in an httpOnly cookie for 30 days. Changing the key ends every old cookie. Online with no key, every admin page, the passcode page, the passcode route and every admin action is not found. Each page and layout calls `adminPage()`, and each action calls `requireAdmin()` itself. Nothing links to `/admin`, and its pages ask search engines not to list them. The team passcode (`PATRON_SITE_PASSCODE`), when set, still comes first.
- **Opening a workspace** (`openWorkspace`). Online with `PATRON_REQUIRE_OWNER=1`, "Open the profile" or "Open the workspace" on an admin detail page logs an `open_workspace` action and puts a grant in the browser: one id at a time, hashed with the admin key, for two hours (`patron_admin_open`). `src/server/ownership.ts` counts it as edit access only next to a valid admin cookie (`mayEdit`), and never as owning it, so no edit link is offered and `ownerLink` still refuses. The grant leaves database fixtures read-only, removed rows stay closed, and on a laptop the button just goes to the page, since nothing is locked there.

## The Live tab and recordings

`/admin/live` plays Patron at work: a profile build or a re-check reading a student's sources, or a search judging people against a role. It's built as a player, not a monitor, so the same picture can play a saved file anywhere, like a band on the homepage. Three parts:

- **A recording** (`src/core/recording.ts`) is one plain JSON object that fully describes a run, checked by the `Recording` zod schema (version 1). It holds the kind, who or what it's for, when, the sources, and an ordered list of steps. Each step has `at`, its time in milliseconds from the start, or null when the run kept no time for it.
  - Profile steps: `source`, `artifact`, `quote` (the real words, where they came from, and the piece of work they back), `source.done`, `grouping`, `node` (work, strengths, skills, interests), `edge` (work to what it shows), `summary`, `suggestion` (re-checks) and `end`.
  - Search steps: `role` (the requirements and the pool), `filter` (who was left out and why, in `FILTER_REASONS` words), `retrieval`, `judging`, `level` (one requirement for one candidate, with the evidence the judge cited), `judged`, `second_look`, `explain`, `shortlist` and `end`. Students appear only as aliases ("Candidate A"). Startups keep their names, and a visitor's copy of a sample is named the way the admin feed names it (`startupName`).
  - `pace` turns the steps into beats. Each kind has a natural length (`naturalBeat`). A replay is then scaled to 40 to 60 seconds, and 16 quotes at most are shown as words, spread evenly, while the rest settle straight into dots. A run still going keeps its natural pace and catches up when it falls behind.
- **The recorder** (`src/server/recorder.ts`) builds a recording from rows Patron already keeps: `sources`, `artifacts`, `evidence`, `graph_nodes`, `graph_edges`, `profile_runs`, `match_runs`, `candidates`, `suggestions` and `run_events`. Nothing new is stored, and a recording is rebuilt on every request. The run's events give the order and timing when it has them. The seed's profile builds keep no events, so their steps follow Patron's reading order instead: sources as they were added, artifacts as they were read, quotes in the order they appear in the text, work before strengths, skills and interests, and each edge after both its ends. A profile is overwritten by the next build, so an older build replays the profile as it is now, and the recording says so in `notes`. `recentRuns` lists runs with running ones first, and counts a run silent for 5 minutes as failed. `resolveRun` turns a student id into their latest finished build and a role id into its latest finished search.
- **The player** (`src/components/live/`). `RunPlayer` (`run-player.tsx`) takes a recording and four options, `hideNames` (on by default), `autoplay`, `loop` and `compact`, and nothing else, so it never touches the database. `layout.ts` places everything from the recording alone, on a fixed stage (1000 by 600 in the room, 1000 by 520 as a band, 400 by 620 on a phone) scaled to fit, so the same recording always gives the same picture. `frame.tsx` turns the playhead into what's visible, `script.ts` writes the steps column, and `profile-web.tsx` and `search-web.tsx` draw the two pictures. With reduced motion the picture shows each step finished, with no movement. Space plays and pauses, and the arrow keys move 5 seconds.
  - Compact is the band: it fills its container's width at the stage's shape, starts when it scrolls into view, loops with a pause at the end, and shows only play and pause. Below 640 px wide it switches to the phone stage. `/admin/live/band` shows it with a sample student's latest build (or `?run=`).

The admin side:

- `/admin/live` (`src/app/admin/(portal)/live/page.tsx`, `src/components/admin/live-room.tsx`) plays the run going now if there is one, else replays the latest finished run, labelled like "Replay of Lena's profile build, 2:14 PM". `?run=` opens a run id, a student's latest build or a role's latest search. The list of recent runs refreshes every 4 seconds and opens a new running run unless the admin picked one. A running run's recording is fetched again every 1.5 seconds, so its evidence fills in as rows land. Full screen uses the browser's Fullscreen API on the player and its controls, which leaves the site's top bar, the admin tabs and the entry notice behind.
- `GET /api/admin/live` (the list) and `GET /api/admin/live/[runId]` (one recording) answer not found without the admin grant, the same as every admin route, and a search recording never leaves the admin page. It holds evidence for people who never made a shortlist.
- **Hide names**, on by default, shows students as "Student A" or "Candidate A" and blacks out their name, email and handles wherever they appear in quoted text (`nameTerms`, `maskParts`). The recording still carries the names, so the switch is instant. Startups keep their names.
- **Private repos.** A quote from a private repo never goes into a recording, in the admin page or in a file. The recorder empties its words, claim and place, keeps it as a dot, and names its source "Private repo" with no file name. Anything matching `PATRON_PRIVATE_TERMS` is left out, and before a recording is returned `assertNoPrivate` (`src/core/private-evidence.ts`) checks it against the student's stored private repo names and file paths.
- **`npm run record -- <studentId or runId> --out <file>`** (`scripts/record.ts`) writes a finished profile build or re-check to a file for `RunPlayer` to play with no database. It refuses a run that hasn't finished, and it refuses a search in its admin form, because that holds evidence for people who never made the shortlist. With `--public` it writes the narrow public form (`src/core/public-recording.ts`): a sample student's profile build, or a search by run id or role id whose startup and whole pool are samples, with people renamed "Candidate A" in the data itself. A real student's profile build needs `--allow-real` as well. A search has no such override. No real student's recording is kept in the repo.

What a search shows live. Since 9 Dec 2026 a search saves each person's levels and cited evidence as soon as their judge returns (`saveJudgement` in `src/match/run.ts`, one short transaction that checks the run is still running and still holds its lease). So the Live tab shows a running search's threads and quotes as they arrive. The ranks and the shortlist are written in one transaction at the end, which replaces the rows saved on the way. Progress events still carry only aliases, counts and scores, because founders poll the same events route.

For local development, an opt-in verification inbox captures single-use
links under the ignored `data/dev-inbox` directory. It requires development
mode, a loopback app origin and a loopback database. See
[pilot sign-in](pilot-sign-in.md) for the local-only security restrictions.
