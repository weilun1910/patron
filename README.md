# Patron

"Built a scheduling app" could mean a weekend prototype or a tool three clinics use for every shift. A founder wants to know which. A student without a warm intro may never get the chance to show them.

Patron is our proof of concept for matching Yale juniors and seniors with early-stage tech startups. A student links their work once. A founder gets up to three people whose work fits the role, and each student decides whether to meet them.

The public homepage now offers sign-in for students, startups and the Yale career office (OCS). The previous homepage and sample screens remain at `/demo`. See [Pilot sign-in](docs/pilot-sign-in.md) for invitations and email setup.

![The original Patron demo homepage has a student entrance and a hiring entrance beside a clinic scheduler excerpt and the anonymous card it supports.](docs/screenshots/home.png)

The demo opens with a short film behind two ways in, one for students and one for founders. The panel beside them walks through the four steps, from linking work to the student deciding whether a founder learns their name.

Scroll down to follow Maya's clinic scheduler through seven steps, from linking her work to saying yes to an intro. Each step plays as it comes into view and has its own replay button. You can change the sample founder's requirements and see who makes the shortlist.

![Step six of the walkthrough shows a sample shortlist of three anonymous candidates, with the reasons Patron sent the first one.](docs/screenshots/home-shortlist.png)

"Watch Patron do the reading" plays back a real profile build and a real startup search, both recorded on sample data.

![A recorded run draws quotes from three sources into the projects on a sample student's profile.](docs/screenshots/home-runs.png)

## What your work shows

Add a GitHub repo, a portfolio link, a PDF or a few lines about work you can't link. Patron groups what it finds into projects. Open one and you can read the exact words behind each claim. Work you describe yourself is labeled so a founder knows how much Patron could check. If a link changes, you can edit that source and have Patron read just that one again.

![Omar's sample profile connects his sources to projects, including a syllabus-to-calendar app, and shows which skills each project supports.](docs/screenshots/student-work.png)

You choose which projects count and which startups can see you. Before publishing, you can preview your anonymous card. If a founder asks to meet, you see the role and the work that caught their eye. Saying yes gives that startup your name, Yale email and the links to work you've shared. You can withdraw later.

![Omar's preview shows his anonymous card, the details that stay hidden until he approves and the startups that have received his summary.](docs/screenshots/student-preview.png)

## Who a founder gets back

Paste a job post and Patron turns it into requirements you can edit. It sets aside requests about grades, school prestige or culture fit. Each shortlisted person comes with reasons tied to their work and a list of things Patron couldn't verify. If nobody meets the requirements, the shortlist is empty. When the role is filled, the founder closes it, and anyone who hadn't answered yet is told.

![A sample hardware role at Phinity Labs. Patron started from 12 published profiles and sent the founder two people, with a note under each step saying why.](docs/screenshots/shortlist.png)

In the demo, a founder tells Patron that a student project only counts as shipped if someone outside the course used it. Patron remembers that for this company's searches. The founder can edit the note or switch it off.

![A sample founder note about who used a project sits beside a proposed role requirement that the founder can add or dismiss.](docs/screenshots/learned.png)

## What the career office sees

Yale's Office of Career Strategy can see which startups have open roles and how many introductions led to interviews, offers or hires. After the first conversation, the student and the founder each say whether they'd like to keep talking. The dashboard counts those answers without naming students. The students pictured here are made up. We used real companies' public job posts for the demo, and their hiring outcomes are fictional.

![Yale's career office dashboard shows the steps from shortlist to hire, answers after first conversations and activity by startup.](docs/screenshots/ocs.png)

## Who can see a profile

The pilot requires a verified Yale email. Students manage their own profiles. Invited startups see anonymous work summaries until a student approves an intro. The [privacy page](src/app/privacy/page.tsx) explains how Patron handles data.

## How it's built

Patron runs on Next.js and Postgres.

- Gemini proposes a claim with **an exact quote**. Patron looks for those words in the source and drops the claim if it can't find them. When matching a role, it looks for passages with a similar meaning and checks them against each requirement.
- The server checks **what the student has shared** every time a founder opens a card. With private repo reading enabled, the student reviews each general claim first. The repo name, code, quotes and links stay private even after an intro.

[Product decisions](docs/product-spec.md) | [Architecture](docs/architecture.md) | [Design guide](docs/design.md) | [Running Patron](docs/running.md)

## What's not built yet

The pilot uses verified Yale email sign-in. Email notifications and payments are still to come. Students check intro requests in Patron, and the founder's email button opens their own mail app.
