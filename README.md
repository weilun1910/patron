# Patron

Patron matches Yale juniors and seniors with small startups based on the work they've already done. This repo is its proof of concept, and the students and startups in it are sample data.

![A founder's shortlist: a few people, each with reasons tied to real work. A name opens only after that student says yes](docs/screenshots/shortlist.png)

## Why we're building it

- **Students can't get in front of the people hiring.** Startup recruiting runs on who you know, and most students don't know which early-stage startups exist.
- **A resume is a weak signal.** It gives three to six lines per role, it's often embellished or AI-written, and keyword filters miss the same skill described in different words.
- **Finding people is expensive for a small startup.** Agencies charge 15 to 25% of first-year salary, and a 12-person company has no time to build a presence on campus.
- **Students won't hand their portfolio to companies they didn't choose,** and neither side wants a flood of poor matches.

## What it does

### For students

A student links their work once: GitHub repos, a portfolio, a paper, a resume, or a description of work that can't be linked. Patron reads each source and builds a profile where every claim keeps the exact words it came from.

![A student's profile: sources on the left, the work Patron found in the middle, and what it shows on the right](docs/screenshots/student-work.png)

- **Every claim has a quote behind it.** If Patron can't find the quote in the source, the claim is dropped.
- **The student decides what counts.** Any source or piece of work can be switched off, and it stops being used for matching right away.
- **They see what founders see.** The preview shows the anonymous card a founder gets, with names, schools and project names removed.

![The anonymous preview a student checks before publishing](docs/screenshots/student-preview.png)

There is no job feed and no apply button. Startups come to the student, and the student approves or declines each intro.

### For startups

A founder pastes a job post. Patron turns it into requirements written as things a person has done, so each one can be checked against real work. The founder edits them until they sound right, then searches.

![The role editor: requirements the founder can rewrite, weigh and mark as must haves](docs/screenshots/role-editor.png)

The search shows its own work. It starts with every published student, sets aside the ones whose preferences don't fit the role or the company, reads the closest few closely, and sends at most three.

![The search narrowing from every published profile down to the people it sends](docs/screenshots/search.png)

- **Each reason points at evidence.** A founder sees what kind of work backs each line (a repo Patron read, a live site, a document) before they see a name.
- **It says what it couldn't find.** Each card lists what to ask about in a first conversation.
- **It doesn't pad.** If fewer than three people clear the bar, the shortlist is shorter. Sometimes it's empty.

A founder asks for an intro, and the student sees who is asking and which of their work caught the founder's eye. The name, email and full profile open only after the student says yes.

![After the student approves: the name and the work behind each reason open up](docs/screenshots/revealed.png)

### For the career office

Yale's career office gets a dashboard of what happened: startups, roles, intros, approvals, interviews and hires. Students never appear by name.

![The career office dashboard](docs/screenshots/ocs.png)

## How it's built

- **Reading work.** Each source is fetched, turned into plain text and scrubbed of contact details. A model pulls out claims with quotes, and any claim whose quote isn't in the text is thrown away. A second pass merges everything into one graph of work, skills and signals.
- **Matching.** Preferences filter first, in both directions. An embedding search picks the closest few students, and a model judges each of them against every requirement using only their evidence. Reasons are written only for the people who are sent.
- **Consent.** One access check sits behind every founder view and runs on every read. Hiding a project, unpublishing or blocking a company changes what a founder sees on cards that already exist.
- **Stack.** Next.js, Postgres with Drizzle, Gemini for extraction, judging and embeddings, and Motion for animation.

[docs/architecture.md](docs/architecture.md) has the full picture, [docs/product-spec.md](docs/product-spec.md) has the product decisions, and [docs/design.md](docs/design.md) has the design system.

## What's not built yet

- **Login.** A "Viewing as" picker stands in for one, so this is a demo for one laptop. Real use needs Yale sign-in for students and work-email sign-in for founders.
- **Payments.** Pricing only appears in copy.
- **Real students.** Everyone marked Sample was written for the demo.
