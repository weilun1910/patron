# Patron - product spec

Digest of the team's PIVOT doc (Problem, Solution, Launch, Roadmap and "for felix" tabs, read 8 Dec 2026) plus Felix's calls for the build. When this file and your own instinct disagree, this file wins.

The sample shortlist shows candidates beside their profile on wider screens and offers a back control on smaller screens. The signed-in startup home centers roles and keeps company details in an expandable section. Candidate cards open a profile dialog with a return to the shortlist. Role and source navigation use compact controls.

## Yale sign-in pilot

The public landing page offers Students, Startups and OCS in that order, with a separate demo panel. Visitors can try student or startup setup, skip to Maya’s sample profile or the startup’s shortlist, or open the OCS dashboard. The full walkthrough offers the same choices at the top and bottom of the page. Each role has its own email sign-in page. Students and OCS verify an `@yale.edu` inbox. OCS additionally requires approval on the official list. Startups verify a company email and share their domain’s workspace. A verified account opens its existing role dashboard or the appropriate first-time setup. Live dashboard data and actions require server-side authorization. The setup pages show which email is signed in and offer a way to sign out and use another one. The top bar shows Dashboard only once the account has one, so a new student or startup is never sent back to setup. OCS always has one. Signed-in student profiles open in a simple view with switches to include work in matching. “See how it works” opens the map there. Turning off source reading clears that source’s evidence in a live workspace, and reading it again requires a new check. See [Pilot sign-in](pilot-sign-in.md) for setup.

Students and startups verify their email and set a password. A new workspace starts with the person's own details and work or role postings. Verified company colleagues share a workspace by exact email domain. The designated Gmail test mailbox has its own workspace. Fictional student recommendations carry the Sample tag and can be used to simulate an intro.

Students and startups can reset their password when they open a fresh sign-in link. Choosing “Confirm sign-in” keeps their current password. A reset signs them out on their other devices and cancels their other links for that account. If the only workspace for a domain was removed, the pilot administrator has to help before anyone can sign up there again.

### Demo and sample dashboards

Both run on fictional work in the browser. They have separate saves. Reset restores the student, startup and OCS views in the current workspace. Neither needs a login, reads pilot data, calls a model or sends email.

**Maya’s demo** opens at `/demo`. Student setup starts with Maya’s details, the roles she wants and up to three kinds of work she wants to do more of. Add five sample items and choose which sources Patron can read. One switch covers both pages on Maya’s site. Check the quotes behind her profile before publishing it to the demo. Open her profile to check the quotes, pin up to three projects and preview her anonymous card. Omar has his own recorded profile under “Viewing as”. Only Maya can receive an intro in this demo.

Startup setup opens with the sample company and its job post. Review the requirements Patron found and what it left out. Choose “Find people” to apply your changes to the same role the shortlist shortcut opens. The Roles tab also links back to setup. The startup can edit the requirements, weights and day-to-day work on the role. The typed job description gives context. Shared activities help order people who already qualify. The founder sees only the overlap. Maya’s priorities and dealbreakers stay private. She can compare the company card with her priorities before answering. A dealbreaker rules out a startup only if it says it already follows that practice.

**Jane’s sample** opens from the sample accounts on the sign-in pages. Jane is Candidate A. Adding the prepared resume shows the exact lines Patron kept and what changed for each searched role. The startup can turn description lines into qualities and edit them on “What Patron learned”. “Must have” needs at least “Solid” evidence. “Required” needs at least “Some sign”. “Nice to have” affects the score. “Not required” leaves the quality out. New claims start without evidence.

**Introductions** belong to one role and one candidate. A founder in the demo can save a private reason without changing the ranking. In the sample, “Approve for interview” and “Pass” stay private. The founder can request an intro to any shortlisted candidate. Maya and Jane stay anonymous until they approve. Approval lets that role’s founder see a name, email and quotes from work the student still shares. Unpublishing hides them again. A decline keeps the student anonymous. The other sample candidates keep their aliases even after approval.

After approval the founder can propose an interview time and the student can accept it. Maya can also suggest another time for the founder to accept. The demo offers conversation starters based on work Maya shares.

**OCS** starts with 13 fictional requests and 9 approvals in the demo. The sample starts with zero of each. Both update as the visitor tries introductions. The sample counts accepted times as scheduled interviews. Booking a time never counts as attending one.

## What Patron is

Patron matches Yale students with early-stage startups based on what students have actually built, not what their resume says. To a founder, each intro should feel as trustworthy as a referral. To a student, it gets them in front of someone who is hiring, which a job list can't do.

- Students link their work once and use Patron free.
- Startups verify, post roles free, and pay $1,000 only when a hire happens (about 5% of a typical $20,000 agency fee).
- Yale OCS (Office of Career Strategy) pays a $5,000 annual license and gets a dashboard showing impact.

No payments are built. Show the pricing in copy only.

## Who uses it

- **Students:** Yale juniors and seniors recruiting for startup roles in the next 12 months. They have real skills or projects but a weak network. Not only CS majors: the team's own examples include a physics major, a designer, a writer with a Substack and someone whose best work was at an endowment office and can't be linked.
- **Startups:** seed to Series A/B tech companies with fewer than 50 employees and recurring early-career hiring. They make 5 to 10 hires a year, so one great hire matters. Doc examples: Phinity Labs, Sapien (a Series A enterprise finance startup), Ledgerline (a 12-person fintech).
- **OCS:** the paying customer. Wants more startup employers for students without more staff work.

## Pain points (P1-P9)

1. Students can't get in front of the people hiring. Recruiting is a networking game.
2. Students don't know which early-stage startups exist.
3. Resumes are a weak signal: 3 to 6 lines per role, embellished, often AI-written. Keyword filters miss the same skill in different words.
4. Finding talent costs startups time and money (agency fees 15 to 25% of first-year salary).
5. Startups can't build a presence on campus.
6. OCS can't maintain a relationship with every small startup.
7. Students won't share their portfolio or GitHub with companies they didn't choose.
8. Too many matches. Startups don't want 20 candidates, students don't want a flood of poor-fit requests.
9. OCS and startups will only pay for results they can see.

## Core flow

1. **Student links work once**: coursework, projects, work experience, GitHub, Substack, design portfolio, papers, and can add private repos they pick on GitHub. Patron opens each link and reads the individual pages. The student chooses which sources Patron may read (read permissions) and can turn individual projects on or off. If a long source comes back with almost nothing, Patron reads it once more.
   The student can rename a source, fix a public link, change a note or replace a PDF. Renaming keeps the quotes. Replacing the content takes its old quotes off the profile. The student can then ask Patron to read just that source again. Private repos stay in their own panel.
2. **Student states preferences (optional)**: kinds of startups and roles they want, and up to three kinds of work they want to do more of (see "What they want to do"). They can limit which startups see even an anonymized summary (by stage or industry), block specific companies, and privately say what matters to them and what they rule out (see "What it's like there").
3. **Student previews the anonymized summary** founders will see.
4. **Startup verifies** (email domain), **posts a role free** by pasting a job link or text, answers up to three "what great looks like" questions, and **sets shortlist size** (1 to 3, default 3).
5. **Patron matches in both directions.** The student's work must fit the role. If the student stated preferences, the role must fit them too.
6. **Startup gets an anonymized shortlist**: up to three candidates, each with a "why this person" summary where every line is tied to a specific piece of work. Fewer than three is fine and expected when fewer clear the bar. Before someone is left out over one or two requirements, Patron gives those a second read, and a level only goes up when it can quote the work that shows it.
7. **Founder reacts**: "Request intro", or "Not a fit" with a reason. Patron turns a reason about the work into a note the founder sees, and uses it in every search for that company.
8. **Student gets a notification** like "Sapien, a Series A enterprise finance startup, wants to meet you." They see the role, which of their work caught the founder's eye, what the startup says working there is like and how that sits with what they want, then approve or decline. A student has at most **five active introductions**.
9. **Only approval releases** the student's name, Yale email and full profile (graph and links). The founder gets an outreach button.
10. **After the first conversation** both sides answer "Was it worth continuing?". Outcome check-ins follow: interviewed, offer and hired, or that it didn't go further and why. The student sees where it ended, never the reason.
11. **OCS dashboard**: active startups, roles, intros, approvals, interviews, offers, hires.

Founders can edit their company name, one-line description and stage, and what it's like to work there. The work email domain stays fixed. A student who blocked the company under an earlier name still has that block.

A founder can close a role and keep its last finished shortlist. Closing stops searches and withdraws unanswered intro requests. The student sees who closed the role. Approved intros continue. Reopening restores the role to draft, open or matched without sending another request.

## What they want to do

What someone can do and what they want to do next are different things. Both sides pick from one short list of kinds of work (`src/core/activities.ts`): building products, building infrastructure, talking to customers, analyzing data, research, design, writing, selling and coordinating people.

- A student picks up to three they want to do more of, in preferences. It can differ from what their work shows.
- A founder picks up to three the hire will spend most of their time on, in the role editor. Patron offers a guess from the posting's outcomes with "Use these", and saves nothing until the founder picks.
- The overlap joins mutual fit, so it only changes the order of people who already clear the bar, never who clears it. A side that picked nothing counts as neutral.
- The founder's card names the student's picks the role involves ("This role involves work they want to do more of: talking to customers and analyzing data."). It never says there are others or how many, and with nothing shared there is no line.
- The line is set by the search. Changing the role's kinds of work later, or searching again, never shows a founder more of the same student's picks for that role. A pick the student drops goes at once, and the line goes with the reasons when the student can't be shown.

## What it's like there

Most founders would say yes to "do you value mentorship?", so Patron asks what is true and when it last happened. Both sides pick from one list of practices (`src/core/practices.ts`) under six topics with three short answers each. Work environment is In person, Hybrid or Virtual. The others are questions with a dropdown: mentoring, projects, hours, how often priorities change, and customer contact. Neither side of a topic is worded as the good one.

- **The founder** fills in "What it's like here" once, on the startup's home: up to three practices, each true now or intended. One that's true now can have a short example of the last time it happened. One more answer, from a short list or in their own words, says what isn't for everyone.
- What a founder writes is checked before a student can read it. Anything about who a person is ("not for people with kids") is refused, and a line Patron couldn't check isn't saved. The student sees it as what the founder says, not as something Patron checked.
- **The student** picks up to three that matter most and up to three dealbreakers, and can name industries they won't work in. These are private. No founder sees them, before or after an intro, and they never score or order anyone.
- A dealbreaker leaves a company out of the student's matches when the company says it's true now. If it's only intended, or the company hasn't said, the student can still be matched and is told so on the request. The founder's counts put it with everyone else "not available right now".
- A dealbreaker applies when a search runs. A startup that already has the student on a shortlist can still ask, and the request shows the clash. Otherwise a founder could edit their answers, watch a card disappear and learn what that student rules out.
- **The request** shows the company's side next to why the student might be interested, what might not suit them and what's still unknown. There is no score.

Not built: reading a company's website into a cited profile, and asking hires at 30 and 90 days whether it was true. At a company this small an answer could point at one person, so those answers would never be shown.

## Leading the card

A student can lead their anonymous card with up to three pieces of work they include in matching ("Lead your card with this"). Pinned work comes first in what the card is written from and in the evidence it previews. The choice survives rebuilds. Hidden work gets its pin back when it's shown again, unless three others are pinned by then. Maya can pin work in the browser demo. Stored fixtures stay unchanged.

## Before the first conversation

On an approved intro, "Before you talk" offers three questions about the work on request: whether it was theirs, how they decide, and whether it would carry over to this role, each with what to listen for. They're written only from the role and the reasons the intro already shows, so they can't tell the founder anything new about the student, and never ask about who someone is.

## Giving a reason

On the shortlist, when an intro ends and after a hire, the founder picks a reason from a short dropdown. "Other" opens a text box. Then they can say which part of the role it was about, which is what lets Patron learn from a picked reason.

## Design principles (judge every screen and every output by these)

- **A real person, not another list.** Students rejected "another list of jobs". There is no job feed and no apply button on the student side. Startups come to students.
- **Evidence over self-report.** Show the work: projects, pages, specific contributions. Self-described experience is allowed (not everything can be linked) but is labeled and counts for less.
- **Feel like a referral.** The "why this person" summary is the product. Short, specific, tied to real work. A good referrer also says what they don't know, so each candidate lists what Patron couldn't verify.
- **Consent first.** Startups see an anonymized candidate. Nothing identifying is shared before approval.
- **Fewer, better.** Never pad a shortlist. Never flood students.
- **Low effort on both sides.** Metric: time per completed intro. Linking work takes minutes; posting a role takes minutes.
- **Make results visible.** Outcomes are easy to see for OCS and startups.
- **Mutual fit is the most important criterion.** Measure it (the "worth continuing?" answers) and show it.
- On team projects, credit only the student's own commits and sections. If a source says who did what, Patron goes by that.

## Logos and photos

A startup or a person is easier to place with a face next to the name. Each sample startup shows its logo wherever its name is a label: on the chooser, in the "Viewing as" picker, at the top of its own pages, on a role page, in a student's intros and "Who has your summary", on the career office's table and on the admin page. The logos come from each company's own website, and `public/logos/CREDITS.md` says where each one came from. A visitor's copy of a sample shows the sample's logo. A startup with no logo file, including any startup someone adds, shows its first letter on a plain tile instead.

A student's photo goes wherever their name already shows, and nowhere else. That's the student chooser, the picker, the top of their own pages, the "after you approve" side of their preview, and the admin page. A founder sees the photo only once the student approves an intro, next to the name on the shortlist, the intro and the full profile, and it goes away with the name if the student withdraws or blocks them. The anonymous card, a shortlist before an intro, the career office page, the home page and the Live tab never show one. A student with no photo shows their initials.

The sample students are made up, so each one carries a placeholder photo of a well-known tech founder, like Mark Zuckerberg or Alexandr Wang, taken from Wikimedia Commons under a free licence. The founders have nothing to do with Patron, and `public/people/CREDITS.md` names each photo's author and licence. Felix's photo is listed by hand. Every other real student shows their initials until they add a photo from Edit details.

## What Patron learns from founders

- Patron learns from the reasons a founder gives about someone's work, on the shortlist (either way), when an intro doesn't go further, and when they hire someone. It never learns from counts of interviews, offers or hires.
- Each reason becomes a note in plain words, like "This founder doesn't count a class project as shipped unless people outside the class used it." The founder sees it right under what they wrote and can edit it or stop Patron using it.
- A note about how a founder reads work applies to every search for that company and to no other company. What one company says about a student never changes how Patron reads that student for anyone else.
- A note that would change a role, like a requirement the role doesn't list yet, is a suggestion. Nothing changes until the founder adds it, right under their reason or in the role editor.
- Every note is on the "What Patron learned" tab, where the founder can edit it, switch it off or delete it. A search says how many notes it used, and when a note is part of why nobody cleared the bar, the founder can switch it off and search again in one step.
- Reasons about who someone is, like age, school, grades or "culture fit", are saved for the founder and not used. A reason with no detail teaches nothing, and Patron asks what was missing.
- Patron learns from what made someone stand out too, so a company's searches don't only get stricter.

## Roadmap items marked MVP in the team doc (all must exist)

- Student previews the anonymized summary and turns individual projects on or off.
- Each line of "why this student" links the relevant file, commit or post (locked until approval).
- Shortlist feedback ("would interview" or "not a fit") with reasons, which Patron turns into notes the founder can see and edit.

Also built now because they are cheap and make the product whole: limit which startups see the summary, block companies, see every startup that saw your summary, three founder questions, paste-a-job-link posting, outcome check-ins, OCS dashboard.

## Decisions for the original class build (Felix, 8 Dec)

The class build had a “Viewing as” menu. The Yale pilot above supersedes its sign-in and access rules.

- Both portals, polished. Real AI through Gemini. Backend logic and AI quality come first.
- One real student: Felix Lee (Wei Lun), with his real public work. All other students are invented and labeled as samples in the data (`isSample: true`).
- Startups: real small startups with real public postings, labeled as samples (they have not joined Patron). Mix in a couple of well-known names.
- On the shared online copy (9 Dec), opening a sample startup gives the visitor their own copy of it, and everything they do there stays theirs: searches, requirement edits, feedback and intro requests. A request from a copy to a sample student is part of that sandbox too, so only that visitor sees it, can answer it as the student, and has it count toward the student's five. How it ended, and what Patron learned from the visitor's reasons, stay in the copy too. Start over gives them a fresh copy.
- Some of the owner's projects are private. Their names live in `PATRON_PRIVATE_TERMS` in `.env.local` (never in the repo). Patron skips anything with those names at ingestion and never surfaces, names or links it.
- Students can add private repos they pick on GitHub (Felix, 9 Dec). Patron pulls out general skills and ways of working, the student checks every line before it's used, and founders never see the code, a quote, a file, the repo's name or a link, even after an intro. Personal-account repos only for now, and only on a paid Gemini key.
- Calendar and Granola appear only as "planned" sources in the UI. Not built.
- No login: a persona switcher (student / startup / OCS). No payments. No deploy tonight.
- Anonymity vs evidence links: before approval the founder sees each piece of evidence described, with identifying names and the link locked. After approval the links open.
- "Continuously checks sources" is a re-check that produces suggestions the student accepts or dismisses, with an auto-apply setting.
- No personality scoring. Signals are capabilities with evidence (for example "shipped to real users", "customer-facing").

## Your details

A student can change their name, email, class year and major from Edit details, next to their name at the top of their own pages. The new name shows wherever the old one did: their own pages, the "Viewing as" picker, and intros they've approved. The anonymous headline keeps its words, and only its opening ("Senior, engineering.") follows a new year or major.

The same panel adds, changes or removes their photo. The browser takes the middle square and shrinks it to 256 px before sending it, and it has to be a JPEG, PNG or WebP. A founder sees it only where they'd see the name.

Delete my profile sits at the bottom, set apart. Online, only the browser that made the profile can use it, and only after typing the name. It deletes the profile, its sources and uploads, the photo and the edit link. An intro still waiting on the student is withdrawn and an approved one is closed, and the founder sees "They left Patron." on it, with no name, photo or email. The browser demo and sample controls never edit or delete a database fixture.

## The admin page

Felix runs Patron, so he needs a way to take someone off it. `/admin` lists every student and every startup, newest first, with how much each has added. A row opens to the fuller picture: a student's sources, profile builds, shortlists and intros, or a startup's roles, searches and intros.

Removing is the everyday action, and it can be undone. A removed student or startup leaves every list, picker, search and shortlist, and the career office numbers stop counting it. Put back returns it as it was.

Deleting is separate and only possible after removing. It wipes the profile or startup with its sources, uploaded files, evidence, shortlist cards and intros, and Felix has to type the name first, because it can't be undone.

The Activity tab lists what happened on Patron, newest first: new profiles and sources, profile builds, startups and roles, searches, intros and what came of them, founder feedback, and everything Felix did on the admin page. It can be narrowed to one kind of event or one person or startup. It never shows what a student wrote or uploaded.

The Live tab shows Patron at work. When a student is building a profile or a startup is running a search, it plays that run as it happens: the steps in plain words down the side, and a picture of the real evidence coming together. A profile build shows each source being read, its real quotes settling into dots, and threads running from each quote to the piece of work it backs, then on to the strengths and skills that work shows. A search shows the role's requirements on one side and the people judged on the other, a thread lighting up each time the judge cites real evidence, the quote itself for a moment, and the shortlist at the end. When nothing is running, it replays the latest run in about a minute. It can go full screen, pause, change speed and be scrubbed, and it hides students' names by default. Searches stay on the admin page, because they show evidence about people who weren't shortlisted, and words from a private repo never appear.

The same player can play a saved profile build anywhere, with no database, so a recording of a profile Felix chooses can become a band on the homepage. That one shows the name, by the student's choice.

On Felix's laptop the admin page is open. Online it only exists when he sets an admin passcode on Vercel, and it asks for that passcode once per browser.

Online, Felix can open any profile or startup with edit rights from its admin page, to fix something for someone. Each time is logged, and it lasts two hours.

Local development can capture verification links in a development inbox
for testing. This mode sends no email and is unavailable in production.
