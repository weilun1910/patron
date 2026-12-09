# Second blind grade, after the rebuild on the strong models (9 Dec 2026, 12:50)

GPT Astra graded the run in [latest.md](latest.md) as it stood at 12:44, without seeing any earlier grade or our notes. Its report is below, unedited apart from this note. Line numbers in it refer to that version of the report.

What we did with it is in [2026-12-09-judge-models.md](2026-12-09-judge-models.md) and [2026-12-09-support-check.md](2026-12-09-support-check.md). Two things to know when reading it:

- Section 5 counts 28 of 99 lines as saying more than their evidence. The report it read prints Patron's one-line claim for each cited item and leaves out the quote. Six of the 28 are backed by the quote or the text around it (the hours estimate, the 4.5 rating from the educators, the four pages, the 100 ms, the three-year decision). That leaves 22.
- Links in it point at files on the machine it ran on.

---

## 1. Shortlists

Names are in the order the founder saw them. I would take **16 of the 20 calls**. Several of the people I would interview were sent in the wrong order. [Full run](../../docs/eval/latest.md:181)

| Role | Sent, in order | Verdict and deciding fact |
|---|---|---|
| MorphLabs, Electrical Engineering Intern | Tobias | **Right call.** He designed all three board revisions, wrote the firmware, and measured the final hardware on volunteers. |
| MorphLabs, Research Intern | Nobody | **Right call.** Tobias collected the signals, but another researcher owned the classifier. Lena's experiments used text. |
| Phinity Labs, Research Engineer - Hardware, Data | Tobias, Lena | **Defensible. Reverse them.** Phinity wants someone to benchmark models on hardware tasks. Lena has both low-level CUDA work and a research evaluation harness. Tobias has the hardware half. |
| Sola, Forward Deployed Engineer | Felix, Tobias, Celeste | **Defensible. Move Celeste above Tobias.** She diagnosed a failure in front of a billing customer and secured a pilot. Tobias's nine users were members of his own lab. |
| Sapien, Customer Engineer | Felix, Omar, Kai | **Defensible. Move Kai above Omar.** Kai ran live payments, refunds, and production incident fixes. Omar's calendar integration works, but its OAuth setup still caps access at 100 test users. |
| Sapien, Product Engineer | Nobody | **Wrong. Send Kai.** He cleared the only must-have at level 3 and shipped a simpler interaction after seeing his original rating control fail. |
| Sapien, Chief of Staff | Felix, Margo | **Wrong. Withhold both.** Neither shows recurring responsibility for founder reviews, board preparation, or a revenue pipeline. Margo has the stronger evidence of running day-to-day operations. |
| Magic Patterns, Product Engineer | Celeste, Omar, Felix | **Defensible. Put Felix first, then Celeste, then Omar.** Felix is the only one of the three with both a deployed enterprise AI rebuild and substantial editor-like interface work. |
| Magic Patterns, Product Designer | Felix | **Wrong. Send Noor first and keep Felix.** Noor authored design tokens that entered the production codebase and measured what happened after her designs shipped. |
| Eragon, Technical Staff - Product | Celeste, Felix | **Right call.** Celeste can trace one product from a customer failure through a changed evaluation set to daily pilot use. That earns first place. |
| Eragon, Design Staff - Product Design | Noor, Felix | **Wrong. Keep Noor and withhold Felix.** The posting makes visual craft and a maintained design system must-haves. Felix's card itself identifies missing typography and shared-library evidence. |
| Letta, Research Engineer / Scientist, Memory | Celeste | **Wrong. Send Lena instead.** Lena researched what happens when the correct passage is already in an LLM's context. Celeste selected pages for a single extraction call. |
| Extend, Founding GTM Ops Lead | Nobody | **Right call.** No eligible candidate demonstrated finding a stalled sales stage and improving conversion. |
| Laurel, Enterprise Business Development Representative | Nobody | **Right call.** Felix shows senior sales conversations. The missing evidence is a record of hitting outbound pipeline targets. |
| Harvey, Associate Legal Engineer | Nobody | **Right call.** No eligible candidate shows both legal practice and a tested legal workflow. |

## 2. Misses

Of the seven expected people who were absent, **three are system misses and four are expectation errors**. The report prints the levels but generally omits the judge's per-requirement evidence for rejected students. Where that happens, the quotation below comes from the student's fixture. [Miss table](../../docs/eval/latest.md:89) | [Authors' expectations](../../fixtures/eval/expectations.json)

| Expected student | Judgment | Deciding level and evidence |
|---|---|---|
| Tobias, MorphLabs Research | **Expectation wrong** | Noisy time-series modeling **0**. His repository explicitly labels the classifier “Priya's grip model (not mine, vendored here for convenience).” The held-out-volunteer result belongs to her. [Hardware repository](../../fixtures/students/tobias-wren/artifacts/forearm-sled.md:14) |
| Lena, MorphLabs Research | **Expectation wrong** | Noisy time-series modeling **1**. Her paper describes “1,240 questions over 312 wet-lab protocols.” She ran the experiments, but none involved training a model on a noisy signal. [Research paper](../../fixtures/students/lena-fischbach/artifacts/rag-lab-protocols-paper.md) |
| Celeste, Sapien Customer Engineer | **Expectation wrong for the posted role** | Full-stack applications or internal tools using modern web frameworks **1**, work fit **63.0**. Her tool is genuinely deployed, but its interface is `pluck run` and its output is “one row per document” in a CSV. That proves internal tooling. The posting also explicitly asks for full-stack engineering, and the fixture shows no web implementation she owned. [Tool](../../fixtures/students/celeste-nakamura/artifacts/pluck.md) | [Posting](../../fixtures/startups/sapien/startup.json) |
| Kai, Sapien Product Engineer | **System wrong** | Production React/TypeScript **3**, user iteration **3**, design versus functional constraints **1**. “I tried a 1 to 5 self rating first and everyone picked 3. Shipped a plain casual / competitive tag instead.” Level 2 on that last requirement takes him from **57.6 to 63.6**, even with zero credit for a design system. [Product retrospective](../../fixtures/students/kai-brennan/artifacts/rundown-one-year-in.md:51) |
| Noor, Magic Patterns Product Designer | **System wrong** | Contributed code implementing a design change **1**, work fit **66.7**. “I also wrote the color and spacing tokens as a Tailwind config file that the engineers dropped into their existing codebase.” That is a modest, shipped code contribution. Level 2 is enough. [Design case study](../../fixtures/students/noor-halvorsen/artifacts/aliquot-onboarding-case-study.md:52) |
| Lena, Letta Memory | **System wrong** | LLM application handling context **1**, work fit **69.7**. “L.F. designed and built the evaluation harness (retrieval, generation, judging and error-attribution pipeline), ran all experiments.” She tested retrieved passages against full-protocol context and measured the effect of changing chunk boundaries. [Paper and author contributions](../../fixtures/students/lena-fischbach/artifacts/rag-lab-protocols-paper.md:61) |
| Margo, Extend GTM Ops | **Expectation wrong** | **No level was assigned.** The report says “Startup industry outside their preferences.” Her profile specifies `fintech`; Extend specifies AI document processing. Her payout automation also gives no evidence of fixing stalled sales deals. [Preferences](../../fixtures/students/margo-ellison/student.json) | [Posting](../../fixtures/startups/extend/startup.json) |

## 3. The role that should have been empty

**Sapien Chief of Staff is a system error.** Both sends make sense under the two requirements Patron retained. Felix earned **3/3** for financial analysis and operational systems. He caught a fivefold error in a $10M investment case. Margo earned **2/3** and ran a weekly reconciliation in which the oldest unresolved discrepancy lasted six days. [Scored shortlist](../../docs/eval/latest.md:603)

The posting asks someone to “lead preparation for board meetings, investor updates, and key internal reviews” and own “pipeline hygiene, CRM discipline, outbound coordination, and performance reporting.” Those are checkable responsibilities even if Patron ignores years of experience. Neither candidate shows that operating scope. The authors' notes allow Margo as a stretch, but I would leave the shortlist empty for this opening. [Original posting](../../fixtures/startups/sapien/startup.json)

## 4. Judge calibration

### Five most generous

| Candidate and requirement | Given | What the evidence supports |
|---|---:|---|
| Brayden, Extend, “managed it to completion” | **2** | His venture says “We're in build mode” and “More to share soon.” The source names no finished deliverable. **At most 1.** [Personal statement](../../fixtures/students/brayden-sterling/artifacts/about-me.md) |
| Hugo, Eragon Product, “collaborated directly with engineers and designers to build and ship software” | **2** | His contribution is “docs, install guide, CI and lint config,” plus a progress-bar fix. Those are legitimate engineering contributions. None establishes collaboration with a designer. **1.** [Contribution record](../../fixtures/students/hugo-marchetti/artifacts/crucible.md) |
| Felix, Eragon Design, “strong visual craft through typography, layout, and fine-grained attention to detail” | **2** | The evidence shows “wireframes in Figma.” His own gap says “No sign yet of typography craft.” The interaction and layout work are checkable, but the full must-have is **1** on this evidence. [Design card](../../docs/eval/latest.md:988) |
| Celeste, Eragon Product, “explained complex technical decisions in writing to align cross-functional teams” | **2** | She “wrote and published a postmortem.” Her billing workshop aligned people in person. The card supplies no instance of the writing aligning a team around a decision. **1.** [Product card](../../docs/eval/latest.md:895) |
| Omar, Sapien Customer Engineer, “built and shipped full-stack web applications or internal tools” | **3** | His team's account assigns him “extraction pipeline, Gemini prompt and schema, calendar sync, deployment.” A teammate owned “frontend and the workload chart.” Shipping and maintaining the app earns **2**. Its user count alone cannot establish his personal full-stack depth. [Repository credits](../../fixtures/students/omar-haddad/artifacts/syllabot.md) |

### Five harshest

| Candidate and requirement | Given | What the evidence supports |
|---|---:|---|
| Tobias, MorphLabs EE, “antenna matching or range tuning” | **1** | “I retuned the pi matching network with the lab's VNA.” Packet loss went from 6% past four metres to 0.3% at six metres. **3.** [Hardware measurements](../../fixtures/students/tobias-wren/artifacts/forearm-sled.md:37) |
| Lena, Letta, “handling context beyond a simple prompt response” | **1** | “Table-aware chunking ... raises numeric accuracy from 0.52 to 0.60.” She built the harness and ran that intervention. **3.** [Research results](../../fixtures/students/lena-fischbach/artifacts/rag-lab-protocols-paper.md:61) |
| Noor, Magic Patterns, “contributed to a codebase to implement or modify design changes” | **1** | She wrote the Tailwind file that engineers “dropped into their existing codebase.” **2.** [Case study](../../fixtures/students/noor-halvorsen/artifacts/aliquot-onboarding-case-study.md:52) |
| Lena, Eragon Product, “built autonomous agent systems, evaluation harnesses, or enterprise software” | **1** | The paper literally says she “designed and built the evaluation harness” and “ran all experiments.” It produced a breakdown of 422 wrong answers. **3.** [Research paper](../../fixtures/students/lena-fischbach/artifacts/rag-lab-protocols-paper.md:49) |
| Kai, Sapien Product, “balanced aesthetic design with functional constraints in a shipping product” | **1** | “Shipped a plain casual / competitive tag instead” documents a deliberate simplification after the five-point control failed. **2.** [Product retrospective](../../fixtures/students/kai-brennan/artifacts/rundown-one-year-in.md:51) |

## 5. Explanation text

**99 lines read: 20 headlines and 79 why lines. I count 71 accurate, 28 that say more than their evidence establishes, and 0 vague filler.** The 28 include unsupported specifics and wording that gives a founder a materially broader reading. Some could be true. Felix's fixture contains links to his portfolio rather than copies of those pages, so the printed evidence is the limit for those claims. Each number below identifies one final line in the [report](../../docs/eval/latest.md:181).

| Lines | Founder wording | Source words and finding |
|---|---|---|
| 208, 407 | Tobias: both lines credit their listed fixes with cutting streaming current to **2.6 mA**. | “21.0 to 9.4 mA on its own” was the interrupt change. Packet batching then took it to “4.1 mA.” Line 208 omits the batching change. Line 407 gives those two changes the final revision's result. [Power report](../../fixtures/students/tobias-wren/artifacts/sleep-current-report.md:25) |
| 213, 412 | Tobias: the pull-up leak cut sleep draw “from 2.1 mA to about 40 uA”; the second line adds “yielding nearly six days.” | The pull-up was “burning 330 uA” at a residual floor of about 400 uA. It explains the last part of the reduction. Battery life was measured after all the changes. [Power report](../../fixtures/students/tobias-wren/artifacts/sleep-current-report.md:35) |
| 302 | Tobias: nightly checks and mocked tests were “cutting measurement lookup times to under a minute.” | “Search, tags, git hash capture” shipped in June. “Nightly checks and Slack posts” followed in September and caught faults. The lookup result belongs to the searchable archive. [Tool history](../../fixtures/students/tobias-wren/artifacts/scopehound.md:45) |
| 395 | Tobias: “used by nine researchers.” | “Nine people in the lab use it now.” Their job titles are unspecified. [Tool description](../../fixtures/students/tobias-wren/artifacts/scopehound.md) |
| 422 | Celeste: “serves about 40 consulting-club users and two billing staff daily in a client pilot.” | The club had “41 distinct users.” Only “two of the people in that room use it daily in the pilot.” The sentence leaves “daily in a client pilot” attached to both groups. [Club deployment](../../fixtures/students/celeste-nakamura/artifacts/pluck.md) | [Pilot](../../fixtures/students/celeste-nakamura/artifacts/the-demo-died-at-minute-four.md:54) |
| 427 | Celeste: “fixed it with header checks, and cut per-document cost by about 75% and latency from roughly 13s to 4s.” | The cheaper, faster version **introduced** the bug. After the continuation fix, cost went from $0.012 to $0.013 and latency from 4.2s to 4.4s. Accuracy improved. [Version benchmarks](../../fixtures/students/celeste-nakamura/artifacts/pluck.md:43) |
| 482, 628 | Felix: “report audited at roughly 90% accuracy”; “tested on about 500K invoices at roughly 90% accuracy.” | The source says “roughly 90% accuracy on the service's **first real invoice flags** when audited manually.” The 500K figure is test volume. Neither a report-wide nor a 500K-invoice accuracy estimate follows. [Printed evidence](../../docs/eval/latest.md:628) |
| 495 | Felix: “rated 4.5 out of 5 by 200+ educators.” | “Trained 200+ educators ... earning a 4.5 out of 5 rating.” Attendance is established. The rating response count is unknown. [Printed evidence](../../docs/eval/latest.md:495) |
| 510, 710 | Omar: “authored about 70% of ... a web app.” Celeste: “writing about 90% of a 300+ commit repository.” | The numbers are correct **commit shares**: 61/87 and 286/318. They establish no percentage of the code or work authored. Line 422's explicit “commits, 90% share” is supportable on this point. [Omar's credits](../../fixtures/students/omar-haddad/artifacts/syllabot.md) | [Celeste's credits](../../fixtures/students/celeste-nakamura/artifacts/pluck.md) |
| 546 | Kai: “tagged over 400 pieces of user feedback and ran beta tests to ... boost first-week joins.” | Kai traced installs to invite links and changed the signup destination. “That second change alone took first-week game joins from 44% to 57%.” The cited beta test was about teammate ratings. [Retrospective](../../fixtures/students/kai-brennan/artifacts/rundown-one-year-in.md:28) |
| 624 | Felix: “modeled in-house servicing to inform a three-year portfolio decision.” | The citation says “modeled shifting installation and servicing to in-house technicians to make the air conditioner subscription profitable.” It supplies neither the decision horizon nor the asserted link to a portfolio decision. [Printed evidence](../../docs/eval/latest.md:624) |
| 718 | Celeste: “turning unwritten payer quirks into per-source configurations and multi-page continuation fixes.” | The workshop quirks “are becoming per-payer config.” The continuation fix addressed the dropped second page. The later config release also drew on “two club engagements.” The line assigns distinct changes to one discovery. [Postmortem](../../fixtures/students/celeste-nakamura/artifacts/the-demo-died-at-minute-four.md:43) | [Changelog](../../fixtures/students/celeste-nakamura/artifacts/pluck.md:65) |
| 770, 925 | Felix: the billing library was “estimated to cut integrations from about 40 hours to 10.” | Both cite “wraps multi-step contract modifications into single self-verifying calls.” Neither citation supplies hours. Line 770 additionally attributes the estimate to a supervisor. The same unsupported figure also appears in line 482, counted above. [Magic Patterns evidence](../../docs/eval/latest.md:770) | [Eragon evidence](../../docs/eval/latest.md:925) |
| 775 | Felix: the single-page customizer was “resulting in about 80% recommendation adoption and 23% deeper browsing.” | The executive pitch secured adoption of “about 80% of recommendations.” Browsing rose “after the team's redesign recommendations went live.” Neither result is isolated to the customizer. [Printed evidence](../../docs/eval/latest.md:775) |
| 825 | Felix: “survey charts for testers.” | The source identifies one “JavaScript chart aggregating how many survey respondents tried each student option.” The walkthrough was for user testing. The chart's audience is unspecified. [Printed evidence](../../docs/eval/latest.md:825) |
| 833 | Felix: “four-page e-commerce customizer.” | The citation says “multi-page customizer.” Four is the documented number of designers. The page count is unverified. [Printed evidence](../../docs/eval/latest.md:833) |
| 889 | Celeste: “200+ documents co-labeled with two peers,” attached to the expanded-set result. | “Two club members and I labeled” the original 200. “In April I added 25 multi-page documents.” The 93.8% result uses all 225. [Evaluation history](../../fixtures/students/celeste-nakamura/artifacts/pluck.md:38) |
| 911, 1003 | Felix: “80% executive adoption”; “about 80% of the team's recommendations went live.” | The source says executives approved “about 80% of recommendations.” The denominator was recommendations. The redesign shipped, but the source does not establish that every approved recommendation went live. The 23% browsing result is supported elsewhere in the report. [Approval evidence](../../docs/eval/latest.md:911) | [Browsing evidence](../../docs/eval/latest.md:639) |
| 917 | Felix: calendar moments become “daily ... cards.” | The source says “limit suggestions to one card per day.” That is a maximum frequency. [Printed evidence](../../docs/eval/latest.md:917) |
| 977, 982 | Noor: notifications and empty states “lifted opt-in”; signup, barcode, and invite changes were “cutting monthly import tickets.” | Both sources report before-and-after results for the **whole redesign**. Neither isolates the named changes. The import redesign also replaced manual mapping of 14 columns with a preview, a particularly relevant omission when explaining import tickets. [Laundry results](../../fixtures/students/noor-halvorsen/artifacts/lint-laundry-case-study.md:60) | [Inventory redesign](../../fixtures/students/noor-halvorsen/artifacts/aliquot-onboarding-case-study.md) |
| 1008 | Felix: sensor display “reacting within 100 ms.” | The citations show a “top-down car and obstacle view to scale” and handling of “missed sensor readings.” None gives a latency measurement. [Printed evidence](../../docs/eval/latest.md:1008) |

I counted Celeste's roughly 800-word postmortem as accurate on both cards. The local article is about that length. I also found **no final line** claiming the invoice service routinely *processes* 500K invoices. The consequential error here is the accuracy denominator. [Postmortem](../../fixtures/students/celeste-nakamura/artifacts/the-demo-died-at-minute-four.md)

## 6. Gaps

I count **54 individual gaps: 51 tied to a requirement or actual job duty, and 3 that ask for an extra form of proof**. A role-specific gap can still be factually wrong.

| Kind | Three examples |
|---|---|
| **Role-specific** | Omar lacks evidence of building an infinite canvas or rich editor for Magic Patterns. Celeste lacks evidence of stateful memory or multi-turn learning for Letta. Margo's rule-based automations leave Sapien's daily AI-use requirement open. [Omar](../../docs/eval/latest.md:752) | [Celeste](../../docs/eval/latest.md:1071) | [Margo](../../docs/eval/latest.md:673) |
| **Generic or extra proof** | Sola asks Felix for “explicit log-analysis post-mortems,” although the requirement is to diagnose a fault. It also asks for “external adoption metrics” for his integrations, although use by another person suffices. Eragon asks Noor for “metrics isolating visual craft,” although the founder asked to see the craft itself. [Sola gaps](../../docs/eval/latest.md:391) | [Eragon gap](../../docs/eval/latest.md:986) |

Two errors matter more than generic wording. Tobias is told Patron could not verify antenna matching despite his documented tuning procedure and packet-loss result. Kai is told Patron could not verify full-stack work immediately above a score of **2 on that same must-have**. [Tobias's gap](../../docs/eval/latest.md:221) | [Kai's gap and score](../../docs/eval/latest.md:552)

*Read-only audit: I checked the executed commands and their results. They only listed, read, searched, or counted the permitted files. No other eval, review, status, temporary file, or git history was read. No files changed, and no server, seed, eval, model, or database operation ran.*

## 7. Verdict

I would spend 30 minutes on 16 of the 20 people sent for those particular roles. I would skip both Chief of Staff calls, Felix for Eragon Design, and Celeste for Letta Memory. The most expensive mistake is at Letta, where the founder gets a document-extraction demo while the candidate who actually studied retrieval failures stays hidden. The single change that would most raise my trust is to require one exact source passage beside every must-have decision, including the decision that excludes a near-miss. I want to see what this person did, at the scope this job asks for, before the score decides whose name I get.