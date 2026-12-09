# Third blind grade, after credit lines and the second read (9 Dec 2026, 14:25)

GPT Astra graded the run in [latest.md](latest.md) as it stood at 14:14, without seeing any earlier grade or our notes. Its report is below, unedited apart from this note and the file links, which now point inside the repo. Line numbers in it refer to that version of the report.

How it compares with the [second grade](2026-12-09-blind-grade-2.md):

- It would take **17 of the 23 introductions**. Last time it was 16 of 20 shortlist calls.
- It read 113 published lines and counts **21 as saying more than their evidence**. Last time it was 28 of 99 before we checked them against the quotes, and 22 after.
- Lena is now sent first for Letta's memory role and Noor first for the Magic Patterns design role. Both were misses last time.
- Kai is still not sent for Sapien's product engineer role, and it still disagrees with both Chief of Staff introductions.
- New this time: it would send nobody for Letta's agent harness role, where Omar was sent with a gap on the must-have.

Section 8 answers a question we added. One of our own checks failed the student with a small share of a team repo, because he reached level 2 on CI work from a repo where he made 6% of the commits. Astra read the sources and found the level right and the check too strict, so the check now counts only work that isn't credited to him. It also found one level of his that is too generous (Eragon, working with designers), which is still open.

---

## 1. Shortlists

Names are in the order founders saw them. I would spend 30 minutes on **17 of the 23 introductions**. [Full run](../../docs/eval/latest.md:225)

| Role | Sent, in order | Verdict and deciding fact |
|---|---|---|
| Morphlabs, Electrical Engineering Intern | Tobias | **Right call.** He designed all three board revisions, wrote the firmware, and put the working units through 34 volunteer sessions. |
| Morphlabs, Research Intern | Nobody | **Right call.** The closest sensor project explicitly credits another researcher with the classifier. |
| Phinity Labs, Hardware/Data Research Engineer | Lena, Tobias | **Right call.** Lena benchmarked her own CUDA inference server. Tobias independently measured hardware changes on working units. The posting accepts low-level systems experience as an alternative to chip design. |
| Sola, Forward Deployed Engineer | Felix, Tobias, Celeste | **Wrong order.** Keep all three, but move Celeste above Tobias. She diagnosed a failure in front of a billing customer and converted the session into a live pilot. His nine users were lab peers. The order stayed unchanged even after the founder asked for external customer experience. |
| Sapien, Customer Engineer | Felix, Omar, Kai | **Wrong.** Keep Felix and Kai. Kai ran live payments and refunds and shipped fixes from direct user feedback. Omar’s strongest business-customer evidence was one property-manager conversation about an unfinished integration. I would interview Celeste ahead of Omar, with her web-stack gap visible. |
| Sapien, Product Engineer | Nobody | **Wrong.** Kai passed the React/TypeScript must-have at L3 and made a measured improvement to a shipped signup flow. His design-tradeoff rating kept him below 60. |
| Sapien, Chief of Staff | Felix, Margo | **Wrong for the posted job.** Neither shows ongoing responsibility for founder priorities and revenue operations. If Sapien relaxed the seniority requirement, I would put Margo first for daily operations. |
| Magic Patterns, Product Engineer | Celeste, Omar, Felix | **Wrong order.** I would rank **Felix, Celeste, Omar**. Felix built both interactive editing surfaces and deployed AI software. Celeste sustained a tool through customer failures. Omar’s teammate built the syllabus app’s frontend. All three merit a call. |
| Magic Patterns, Product Designer | Noor, Felix | **Right call.** Noor’s design tokens entered the production codebase, and she measured what changed after launch. Felix brings credible design and implementation work, with less evidence of final visual ownership. |
| Eragon, Technical Staff - Product | Celeste, Felix | **Defensible.** Celeste shows the clearest path from a customer failure to a product change and a regression test. I would also consider Omar third under the parsed requirements. |
| Eragon, Design Staff - Product Design | Noor, Felix | **Wrong on Felix.** Noor delivered a reusable design system. Felix says his team deliberately delivered plain wireframes because the client had its own visual designers. His coded prototypes warrant interest, but the posting requires demonstrated visual craft and a maintained design system. |
| Letta, Memory Research | Lena, Celeste | **Wrong on Celeste.** Lena isolated retrieval and generation failures experimentally. Celeste benchmarked extraction and retries, with no demonstrated retrieval or persistent memory. Felix’s published retrieval and reranking work puts him ahead of Celeste for this particular call. |
| Letta, Agent Harness | Omar | **Wrong.** His database temporarily holds events for review. The report’s own gap says it could not verify scalable SQL design or performance under load. I would send nobody. |
| Extend, Founding GTM Ops Lead | Nobody | **Right call.** No eligible candidate showed a sales funnel they repaired and an observed improvement in conversion. |
| Laurel, Enterprise BDR | Nobody | **Right call.** Felix has enterprise sales calls and closed engagements. The missing fact is repeated performance against an outbound quota. |
| Harvey, Associate Legal Engineer | Nobody | **Right call.** No eligible candidate showed both legal work and a tested legal automation. The posting also requires a J.D. |

## 2. Misses

**One of the six is a clear scoring miss.** Celeste is a separate case where I accept the score on the written gate and disagree with the interview decision. For most rejected candidates, the report prints levels without their individual citations, so I identify fixture evidence below. [Expected hits and misses](../../docs/eval/latest.md:130) · [Authors’ expectations](../../fixtures/eval/expectations.json)

| Miss | Judgment | Deciding level and evidence |
|---|---|---|
| Morphlabs Research, Tobias | **Expectation wrong.** | Noisy time-series model training **L0**. “Priya R. (grad student, Grasp Lab) owns the grip classifier.” Tobias owned the acquisition hardware and receiver. [Wearable source](../../fixtures/students/tobias-wren/artifacts/forearm-sled.md) |
| Morphlabs Research, Lena | **Expectation wrong.** | Same requirement **L0**, experimental rigor **L2**. Her paper compares “three retrievers and three open generators” on written protocols. That establishes experimentation, but leaves time-series model training unshown. [Research paper](../../fixtures/students/lena-fischbach/artifacts/rag-lab-protocols-paper.md) |
| Sapien Customer Engineer, Celeste | **Expectation wrong on the literal gate.** | Modern web frameworks and backend languages **L1**. Her deployed tool runs as `pluck run`. Its Jinja template is “rendered into the prompt.” The 41 users prove that she shipped an internal tool. They do not establish a web frontend. She is still a stronger customer engineer than Omar on the work the customer actually sees. [Tool source](../../fixtures/students/celeste-nakamura/artifacts/pluck.md) |
| Sapien Product Engineer, Kai | **System wrong.** | Production React/TypeScript **L3**, design tradeoffs **L1**, overall **57.6**. “I tried a 1 to 5 self rating first and everyone picked 3. Shipped a plain casual / competitive tag instead.” His redesigned invite flow also took first-week joins “from 44% to 57%.” L2 on the tradeoff gives **63.6**, even with the component-library score left at zero. [Product retrospective](../../fixtures/students/kai-brennan/artifacts/rundown-one-year-in.md) |
| Letta Agent Harness, Lena | **Expectation wrong.** | Scalable SQL-backed services **L1**. She built “an OpenAI-compatible `/v1/completions` endpoint” and benchmarked 128 concurrent sequences. That is strong serving evidence. The documented implementation does not show a SQL-backed service. [Server source](../../fixtures/students/lena-fischbach/artifacts/pagoda.md) |
| Extend GTM Ops, Margo | **Expectation wrong under this run’s eligibility rule.** | **No level was assigned.** The report says “filtered (Startup industry outside their preferences).” Her fixture lists `fintech` and says “I want to run operations and compliance for a small fintech team.” The displayed 0.0 is not a work judgment. [Preferences](../../fixtures/students/margo-ellison/student.json) |

## 3. The role expected to send nobody

**Sapien Chief of Staff is a system error in translating the posting.** Both candidates legitimately clear the two parsed must-haves. Felix’s roughly $10M investment case informed a three-year portfolio decision. Margo ran payouts and reconciliations for an operation with $41,870 in annual sales.

Sapien also asks the hire to “lead preparation for board meetings, investor updates, and key internal reviews” and own “pipeline hygiene, CRM discipline, outbound coordination, and performance reporting.” Neither candidate shows sustained ownership of that work. Patron discarded the 4-7 years requirement and also lost the **scope of responsibility** it stood for. An empty list is justified even without enforcing a years cutoff. [Posting](../../fixtures/startups/sapien/startup.json) | [Parsed requirements and candidates](../../docs/eval/latest.md:743)

## 4. Judge calibration

The report gives the full citation list for Hugo’s positive levels. For most other candidates it gives the score matrix and selected explanation citations. The quotations below come from the underlying work where the individual scoring citation is unavailable.

| Five most generous | Level | Evidence and my grade |
|---|---:|---|
| Omar, Sapien Product Engineer. “Has implemented complex UI features in production using React and TypeScript” | **3** | Syllabus app credits Nina with “frontend and the workload chart.” Voice app says “What Rafael built: the property manager dashboard in Next.js and Tailwind.” **L1** for Omar on the available UI evidence. [Syllabus app](../../fixtures/students/omar-haddad/artifacts/syllabot.md) | 
| Omar, Letta Harness. “Has designed and run scalable backend services and APIs backed by SQL databases” | **2** | “db: barely” and “extracted events in Postgres only for the review step, deleted after 7 days.” **L1.** Running a database is established. Designing for scale is the missing part. [Source](../../fixtures/students/omar-haddad/artifacts/syllabot.md) |
| Omar, Letta Harness. “Has built and shipped production-grade software written in Python” | **2** | “a lot is hardcoded” and “no tests. there is one test file and it's empty.” Real users establish deployment. I would give **L1** for production engineering at the depth Letta asks. [Source](../../fixtures/students/omar-haddad/artifacts/syllabot.md) |
| Hugo, Eragon Product. “Has collaborated directly with engineers and designers to build and ship software” | **2** | “fix: off-by-one in progress bar ETA” proves a shipped contribution. None of the cited lines identifies a designer he worked with. **L1.** [Citations](../../docs/eval/latest.md:58) |
| Brayden, Extend. “Has started a project or initiative from zero and managed it to completion without a pre-existing playbook” | **2** | His venture is “in build mode” and the site says “More soon.” The writing and events are real, but the fixture supplies no checkable account of a completed initiative he managed from inception. **L1.** [Venture description](../../fixtures/students/brayden-sterling/artifacts/about-me.md) |

| Five harshest | Level | Evidence and my grade |
|---|---:|---|
| Kai, Sapien Product Engineer. “Has successfully balanced aesthetic design with functional constraints in a shipping product” | **1** | “Shipped a plain casual / competitive tag instead” after the five-point interface failed in use. **L2.** [Retrospective](../../fixtures/students/kai-brennan/artifacts/rundown-one-year-in.md) |
| Celeste, Sapien Chief of Staff. “Has built financial models, operating metrics, or corporate finance analyses for business reviews” | **1** | “Pulled with the AP manager” and “the exception rate fell from 14% to 6%, and open exceptions from 486 to 52.” **L2** for operating metrics. Her teammate gets the cost-model credit. [Engagement report](../../fixtures/students/celeste-nakamura/artifacts/kessler-dunn-engagement.md) |
| Felix, Letta Memory. “Has published technical work ... that explained complex AI systems to others” | **1** | His public case study explains conditional retrieval and how “every step is traced in Langfuse, from the articles retrieved and their rerank scores to tool calls and token counts.” **L2** for technical writing. [Published passage reproduced in the run](../../docs/eval/latest.md:603) |
| Hugo, Phinity. “Has defined and executed research experiments, including establishing evaluation metrics and analyzing results” | **1** | After the assignment he compared a baseline, momentum, and a deeper network on the same 10,000 images. “I only ran each config once, so the 0.2 point differences might just be noise.” **L2** for a modest experiment he designed and interpreted. [Experiment](../../fixtures/students/hugo-marchetti/artifacts/mnist-mlp-numpy.md) |
| Omar, Eragon Product. “Has turned ambiguous user problems into structured, testable product plans” | **1** | “I also wrote the triage prompt and rubric ... and the 40-call test script.” Urgency matched on 34 calls. **L2** for making the problem testable. The calls were scripted, and no property manager validated the rubric. [Demo and test results](../../fixtures/students/omar-haddad/artifacts/wrench-devpost.md) |

## 5. Explanation text

**113 published lines read: 92 accurate, 21 overstated or materially misleading, 0 vague filler.** That is 23 headlines and 90 why lines. I counted a line once if any clause overstated the evidence. The two discarded drafts are outside the count. Line numbers below identify each published occurrence. [Run totals](../../docs/eval/latest.md:12)

| Published wording | Source words and discrepancy |
|---|---|
| **455** “catching a nearly 30% data leak”; **1233** “fixing a test catching ~30% of planted mistakes” | “One caught 29% of the planted mistakes without reading any billing data.” One deliberately weak detector exploited clues in synthetic errors. The percentage measures what it caught. It measures neither the amount of data leaked nor the invoice service’s detection rate. [Passage](../../docs/eval/latest.md:455) |
| **576** “a Python report-assembly pipeline for clients” | The source identifies **one** health-tech client. “Thousands of reports a year” describes its volume. [Passage](../../docs/eval/latest.md:578) |
| **594** “tested it with six internal users” | “I showed a working version to six people I expected to use it.” A demo to prospective users is established. Six people operating or testing the service is a stronger claim. [Passage](../../docs/eval/latest.md:594) |
| **620** “for nearly 100 users”; **622** “reached nearly 100 users”; **909** “used by nearly 100 people”; **911** “reached nearly 100 people”; **1526** “for nearly 100 users” | “97 people have access.” The source separately reports about 60 weekly users in September and about 25 later. It gives no count of distinct people who actually used it across the period. Line 622 also assigns temporary database storage to Omar personally, while the contributor list specifically credits him with extraction, schema, calendar sync, and deployment. [Usage and ownership](../../fixtures/students/omar-haddad/artifacts/syllabot.md) |
| **633** “cut median turn latency from 3.5 seconds to about 1.1 seconds across about 40 test calls” | “Our first version took 3.5 seconds.” Only the final measurement is identified as a median across those 40 calls. [Voice benchmark](../../fixtures/students/omar-haddad/artifacts/wrench-devpost.md) |
| **783** “led a university e-commerce redesign” | “I led the Yale team that redesigned how people buy phone and laptop skins from dbrand.” The university supplied the team. The store belonged to the client. [Passage](../../docs/eval/latest.md:783) |
| **885** “a billing workshop that surfaced about a dozen payer quirks, added per-source config options, and collected misparsed letters” | The workshop produced the whiteboard list. The configuration shipped later, “from two club engagements.” The specialist subsequently “sends me the letters it gets wrong.” The line compresses distinct work into one workshop. [Citations](../../docs/eval/latest.md:885) |
| **896** “wrote repository documentation”; **1476** “published a roughly 800-word newsletter postmortem and repository documentation” | Celeste wrote the postmortem. The repository separately credits another contributor with “Docs and the contract schema example.” The cited passages establish what the documentation says, but they do not establish her authorship of those sections. [Contributor credits](../../fixtures/students/celeste-nakamura/artifacts/pluck.md) |
| **973** “students opened [it] on phones” | “So Larry and the students **could open it** on their own devices.” The source establishes mobile support. It gives no observation of students opening it. [Passage](../../docs/eval/latest.md:973) |
| **1031** “redesigned a lab app’s import flow in Framer” | “I prototyped **this interaction** in Framer” refers specifically to the timing of the column-guessing preview. Noor did own the wider redesign. [Design case study](../../fixtures/students/noor-halvorsen/artifacts/aliquot-onboarding-case-study.md) |
| **1156** “with live client pilots” | “Two of the people in that room use it daily in **the pilot**.” A separate logistics engagement piloted an earlier extraction prototype. The citations do not establish multiple live client pilots of the described release. [Pilot account](../../fixtures/students/celeste-nakamura/artifacts/the-demo-died-at-minute-four.md) |
| **1211** “at most one card a day”; **1340** “caps cards at one a day” | “At most one card a day **by default**.” Both lines turn a default into an unconditional limit. [Passage](../../docs/eval/latest.md:1214) |
| **1456** “routing phone photos to exceptions at about 71% accuracy” | “By document type ... phone photos 71.0%” is **field-extraction accuracy**. Because it was too low, the configuration “routes photos straight to `exceptions.csv`.” There is no 71% routing result. [Evaluation and routing rule](../../fixtures/students/celeste-nakamura/artifacts/pluck.md) |
| **1528** “about 60 weekly users” | “About 60 people used it in a typical week **in September**,” followed immediately by “it’s more like **25 a week now**.” This line correctly says 97 had access, but drops the date from the activity figure. [Usage history](../../fixtures/students/omar-haddad/artifacts/syllabot.md) |

The invoice-volume line **passes**. It says “tested on about 500K invoices,” exactly the scope of its cited source. It also limits the reviewer’s roughly 90% figure to the **first real flags**. [Invoice evidence](../../docs/eval/latest.md:771)

## 6. Gaps

**56 of 62** identify a skill or domain in the role. **Six** mainly demand extra proof the role did not ask for. I counted each separately displayed gap once, including a mixed gap as tied when it named a substantive job requirement.

| Requirement-tied | Generic or extra proof |
|---|---|
| Tobias at Sola: explaining troubleshooting to a non-technical customer. That is the uncertainty that should affect his rank. | Felix at Sola: “explicit log-analysis post-mortems.” The job asks him to diagnose failures from logs. It does not require a particular written artifact. |
| Lena at Phinity: reinforcement-learning training loops or environment wrappers. The posting explicitly calls for this work. | Celeste at Magic Patterns: readership or adoption metrics for her postmortem and documentation. The job asks whether she can explain a system. |
| Omar at Letta: scalable SQL design or performance under load. This is specific enough that it should have prevented the introduction. | Felix at Magic Patterns Design: satisfaction outcomes “attributable solely” to his design iterations. The role explicitly involves working with an engineering team. |

The other three extra proof demands were external adoption metrics for Felix’s Sola integrations, long-running team tenure or automated suites for Omar at Magic Patterns, and sole commercial visual or brand authorship for Felix at Magic Patterns. One **role-specific** gap is also factually weak: Letta questions whether Lena’s paper was externally published, but the fixture names the workshop and gives a publication date. Peer review and readership remain unverified. [Gap wording](../../docs/eval/latest.md:1435) | [Paper metadata](../../fixtures/students/lena-fischbach/artifacts/rag-lab-protocols-paper.md)

## 7. Verdict

I would take 17 of the 23 calls. I would pass on both Chief of Staff introductions, Omar for Sapien Customer Engineer and Letta Agent Harness, Celeste for Letta Memory, and Felix for Eragon Design. I would call Kai for Sapien Product Engineer despite the empty shortlist. Omar’s harness introduction costs the most trust because the explanation itself identifies the missing must-have. The single change I want is a final check against the original posting that requires a passage showing what this person personally did for each must-have, at the scope the founder asked for.

## 8. Hugo Marchetti

**Phinity r5 is a valid L2. The 25% check is too strict.** The requirement is “Has managed operational tasks or engineering workflows, such as automating data collection or setting up CI/CD for research experiments.” All eight citations are accounted for below. [Flagged judgment](../../docs/eval/latest.md:43)

| Cited evidence | What Hugo can claim |
|---|---|
| 74 commits; Linux install fix; GitHub Actions dependency caching; pre-commit configuration; Apple Silicon install rewrite; Ruff configuration and import sorting | The contributor table names his area as “docs, install guide, CI and lint config.” Release entries under his handle confirm each specific change, including “cache pip and cargo in GitHub Actions.” These six entries establish maintained engineering workflow work. [Repository and changelog](../../fixtures/students/hugo-marchetti/artifacts/crucible.md) |
| “Designed and maintained the cross-platform CI pipeline”; “Established linting and pre-commit standards adopted across the 14-person team” | His note makes both broader claims. The repository confirms maintenance and configuration. It does not independently establish sole pipeline design or an adoption outcome across all 14 people. The narrower verified work already earns L2. [Personal account](../../fixtures/students/hugo-marchetti/artifacts/about-crucible.md) |

**Eragon Product r3 should fall from L2 to L1.** The citations include his commit count, CI cache, pre-commit config, install guide, Ruff change, and progress-bar fix. They also include team-level maintenance and release claims, his contributor ranking, and his statement about team standards. Together they prove he contributed to a released library. None shows him collaborating directly with a designer, which this requirement expressly asks for. [All ten citations](../../docs/eval/latest.md:58)

**His other three L2s can stand.** Letta Memory r3 asks whether he *contributed to* open-source software that others adopted. His named changes establish contribution, and an outside workshop paper establishes adoption of the library. Magic Patterns Product Engineer r5 is supported by his own Linux and Apple Silicon install guides. Letta Memory r4 is supported independently by his solo MNIST experiments, including the 97.1%, 97.6%, and 97.4% results. [OSS adoption and install credits](../../fixtures/students/hugo-marchetti/artifacts/crucible.md) | [Solo experiment](../../fixtures/students/hugo-marchetti/artifacts/mnist-mlp-numpy.md)

A fair check would count **named changes that satisfy the particular requirement**. Hugo’s 74 of 1,241 commits are enough to prove he maintained CI. They give him no claim to the engine speedup: the changelog credits streaming aggregation to Priya Raman and the Rust scheduler to Daniel Osei. Commit share is a reason to inspect attribution, not a cutoff for credit.

Read-only audit: I checked the executed commands and results. They read the requested report, expectations, and permitted fixtures. No files or database records were changed, no server or model was run, and no excluded reports or git history were opened.