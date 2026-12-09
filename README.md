# Patron

Patron matches Yale juniors and seniors with small startups based on the work they've already done. This repo is its proof of concept. It runs on a laptop, and our team also keeps a copy online behind a passcode we share. Startups and roles marked Sample come from public job posts, and sample students are made up.

![A founder's shortlist, with a few people and the reasons tied to their real work. A name opens only after that student says yes](docs/screenshots/shortlist.png)

## Why we're building it

- Students can't get in front of the people hiring. Startup recruiting runs on **who you know**, and most students don't know which early-stage startups exist.
- A resume doesn't tell a founder much. It gives **three to six lines per role**, it's often embellished or AI-written, and keyword filters miss the same skill described in different words.
- Finding people is expensive for a small startup. Agencies charge **15 to 25% of first-year salary**, and a 12-person company has no time to build a presence on campus.
- Students won't hand their portfolio to **companies they didn't choose**, and neither side wants a flood of poor matches.

## What it does

### For students

A student links their work once: GitHub repos, a portfolio, a paper, a resume, or a description of work that can't be linked. Patron reads each source and builds a profile where every claim keeps the exact words it came from.

![A student's profile, with sources on the left, the work Patron found in the middle, and what it shows on the right](docs/screenshots/student-work.png)

- Every claim has **a quote behind it**. If Patron can't find the quote in the source, it drops the claim.
- The student decides **what counts**. They can switch off any source or piece of work, and Patron stops using it for matching right away.
- They see **what founders see**. The preview shows the anonymous card a founder gets, with names, schools and project names removed.
- They can see **who has their summary**, which is every startup Patron put them in front of, and withdraw from any of them. A startup they withdraw from loses their card.

![The anonymous card a student checks, next to what stays hidden and which startups have their summary](docs/screenshots/student-preview.png)

There is no job feed and no apply button. Startups come to the student, and the student approves or declines each intro.

### Private repos

A student can also add private repos from their own GitHub account. Patron reads them through a GitHub App, which is an add-on a person installs on their GitHub account that can only reach the repos they pick. Patron's app asks for read-only access and nothing else, and each read uses a temporary key from GitHub that lasts an hour and opens only that repo.

A private repo gets read with more care than a public one.

- Patron only takes **general skills and ways of working** from it. A claim never names the project or anything else that would give the repo away.
- The student **checks every line** before it goes into their profile, and can leave any of them out.
- A founder never sees **a quote, a file name, the repo's name or a link** from a private repo, even after an intro. They see the general claim with a "Private repo" label.
- A private claim can show that someone has done a kind of work, but it never counts as **a proven result** in matching, because nothing behind it can be shown.
- Removing the repo **deletes what Patron read** from it. Disconnecting GitHub does that for every private repo and uninstalls the app.

We built this and tested it against a stand-in for GitHub. It stays off until we register a GitHub App and set its keys.

### For startups

A founder pastes a job post. Patron turns it into requirements written as things a person has done, so each one can be checked against real work. The founder edits them until they sound right, picks how many people they want to meet, then searches.

![The role editor, with requirements the founder can rewrite, weigh and mark as must haves, and a change Patron suggested from their feedback](docs/screenshots/role-editor.png)

The search shows its own work. It starts with every published student, sets aside the ones whose preferences don't fit the role or the company, reads the closest ones against each requirement, and sends at most three.

![The search narrowing from every published profile down to the people it sends](docs/screenshots/search.png)

- Each reason **points at evidence**. A founder sees what kind of work backs each line, like a repo Patron read, a live site or a document, before they see a name.
- It says **what it couldn't find**, so each card lists what to ask about in a first conversation.
- It **doesn't pad the shortlist**. If fewer than three people clear the bar, it sends fewer, and sometimes it sends nobody.

A founder asks for an intro, and the student sees who is asking and which of their work caught the founder's eye. The name, email and full profile open only after the student says yes.

![After the student approves, the name and the work behind each reason open up](docs/screenshots/revealed.png)

### What Patron learns from founders

Founders can tell Patron why someone was or wasn't right. Each card on a shortlist asks "Would you interview them?" and leaves room for a line on what stood out or what was missing. Later, a founder can mark an intro "It didn't go further" and say why, or say what made the person they hired the right one. The student never sees any of it.

Patron turns the part of each reason that's about the work into a short note, and uses it in every later search for that company's roles.

- A note stays with **the company that gave it**. It never changes another startup's searches, and it never points back to the person the reason was about.
- Patron only learns from what a reason says about **the work**. It drops anything about who someone is, and anything about grades or test scores.
- When a reason asks for something the role doesn't mention yet, it becomes **a suggested change** that waits in the role editor until the founder adds it or says not now.
- A founder can **edit or switch off** any note on the "What Patron learned" tab, and their next search follows.

![What Patron learned from one founder, with the note it's using and a change it suggested for a role](docs/screenshots/learned.png)

### For the career office

Yale's career office gets a dashboard with the number of students, startups and roles, and every step from shortlist to hire. After a first conversation, the student and the startup each say whether it was worth continuing, and the dashboard shows that too. Students never appear by name.

![The career office dashboard](docs/screenshots/ocs.png)

### For our team

The first time anyone opens Patron, a notice opens with "Patron is a student project, not a real hiring service." It goes on to say the sample startups are real companies whose public job posts we used as examples, that they aren't involved, and that the sample students are made up.

![The notice a visitor sees the first time they open Patron](docs/screenshots/entry-notice.png)

Online, opening a sample startup gives each visitor their own copy of it, so their roles, searches and intro requests stay theirs. Start over deletes the copy with everything done in it and makes a fresh one.

![A visitor's own copy of the sample startup Letta, with Start over](docs/screenshots/copy-note.png)

A build or a search can get cut off partway, since Vercel's free plan stops a request after 300 seconds. When that happens, the page following it starts the run again within about 40 seconds, and the second pass reuses every model answer the first one finished. This only happens while someone has the page open.

The admin page lists every student and startup. Removing one takes it out of every list and search until someone puts it back, and Delete for good only works on something already removed, after you type its name. An activity feed shows everything that happened on Patron, without anything students wrote or uploaded. On a laptop the admin page is open, and online it has its own passcode.

![The admin page's list of startups, each with a Remove button](docs/screenshots/admin.png)

## How it's built

- To **read work**, Patron fetches each source, turns it into plain text and strips out contact details. A model pulls out claims with quotes, and Patron throws away any claim whose quote isn't in the text. A second pass merges everything into one graph of work, skills and strengths.
- **Matching** starts with preferences, which filter in both directions. An embedding search picks the closest students, and a model judges each of them against every requirement using only their evidence and the notes Patron learned from that company. Patron writes reasons only for the people it sends.
- **Consent** rests on one access check that sits behind every founder view and runs on every read. So hiding a project, unpublishing or blocking a company changes what a founder sees, even on cards they already have.
- Each build and search holds a **lease**, which is a row in the database that it renews every 10 seconds while it works. When a lease goes quiet for 35 seconds, the run gets picked up again, for up to six passes in all.
- The **stack** is Next.js, Postgres with Drizzle, Gemini for extraction, judging and embeddings, and Motion for animation. Online it runs on Vercel, with a Neon database and Vercel Blob storage for uploaded PDFs.

[docs/architecture.md](docs/architecture.md) has the full picture, [docs/product-spec.md](docs/product-spec.md) has the product decisions, [docs/design.md](docs/design.md) has the design system, and [docs/running.md](docs/running.md) explains how to run it and put it online.

## What's not built yet

- There's no **login**. A "Viewing as" picker stands in for one. Online, whatever you make belongs to your browser, and an edit link gets you back in from another one. Real use needs Yale sign-in for students and work-email sign-in for founders.
- There are no **payments**. Pricing only shows up as text on the pages.
- Patron doesn't send **email**. A student finds an intro request by opening Patron, and a founder's Email button opens their own mail app.
- Real students haven't **signed up** yet. Everyone marked Sample was written for the demo.
