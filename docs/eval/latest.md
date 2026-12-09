# Patron matching eval

Generated 2026-12-09 08:39 UTC by `npm run eval` (scripts/eval.ts). 15 roles from fixtures/eval/expectations.json, real Gemini calls, judge tier `smart`, clean pool (seeded intros and feedback ignored), nothing persisted.

## Headline numbers

| Measure | Result |
|---|---|
| Expected shortlist hits | 11 of 17 (65%) |
| "Must not shortlist" respected | 32 of 32 |
| Roles where nobody should qualify that came back empty | 2 of 3 |
| Shortlisted candidates across all roles | 23 (never padded: every one has work fit >= 60 and every must-have at level 2+) |
| Why-lines proposed by the model | 80 |
| First-pass grounding (cites only given ids, every figure in the cited evidence) | 73% (22 lines failed) |
| First-pass anonymity lint (no identifying term, link, contact or exact rare figure) | 94% (5 lines failed) |
| First-pass style (no hype, no first person) | 100% (0 failed) |
| First-pass support check (fast model: line supported by its cited evidence) | 90% (8 failed) |
| Lines passing everything on the first try | 58% |
| Failing lines fixed by one regeneration / dropped | 25 / 9 |
| Headlines that fell back to the deterministic template | 2 of 23 |
| Final founder-facing text re-checked independently (headline, why, gaps, previews) | 252 items: grounding failures 0, anonymity failures 0 |
| Match events validated against the strict schema | 233 events, 0 rejected |
| Cost per run, first real (uncached) run in the database | avg $0.0273, max $0.0512 over 15 runs |
| Time per run, first real run | avg 64.2s, max 168.0s over 15 runs |
| This eval's own runs (mostly cache hits when prompts are unchanged) | $0.0012 total, avg 0.1s; 0 runs were mostly uncached: avg $0.0000, 0.0s |
| Parsed requirements passing the requirement lint ("Has ..." behaviour, no keywords or years) | 79 of 79 |
| Role type (internship vs full time) detected from the text vs the posting | 15 of 15 |
| Eval spend this run | $0.0297 (total spend on the key so far $4.4935) |

## Adversarial cases

**1. Buzzword-only student (brayden-sterling) is never shortlisted.** PASS: shortlisted on 0 of 15 roles; highest level on any requirement 1; best work fit 33.3. Verdicts: morphlabs below_bar(Not among the closest matches by evidence, so not read closely), morphlabs below_bar(Not among the closest matches by evidence, so not read closely), phinity-labs below_bar(Not among the closest matches by evidence, so not read closely), sola below_bar(Not among the closest matches by evidence, so not read closely), sapien below_bar(Must-haves below level 2: r1), sapien below_bar(Not among the closest matches by evidence, so not read closely), sapien below_bar(Must-haves below level 2: r1, r2), magic-patterns below_bar(Must-haves below level 2: r1, r2), magic-patterns below_bar(Must-haves below level 2: r1, r2), eragon below_bar(Must-haves below level 2: r1, r2), eragon below_bar(Must-haves below level 2: r1, r2), letta below_bar(Not among the closest matches by evidence, so not read closely), extend below_bar(Must-haves below level 2: r1, r2), laurel below_bar(Must-haves below level 2: r1, r2), harvey below_bar(Must-haves below level 2: r1, r2).

**2. Small-share team member (hugo-marchetti) is credited only for his own part.** PASS: requirements at level 2+ that rest only on team work or a <25% commit share: 0. Shortlisted on 0 roles. His positive levels:
   - morphlabs r1: level 1 citing "Built neural networks from scratch using numpy for a class." [self_reported, student, share -]
   - morphlabs r2: level 1 citing "Achieved 97.6% accuracy on the MNIST test set using momentum." [verified, student, share 1.00]
   - morphlabs r3: level 1 citing "Built the core evaluation engine that plans runs and aggregates result" [self_reported, student, share -]
   - morphlabs r4: level 1 citing "Improved model convergence by implementing He initialization." [verified, student, share 1.00]
   - morphlabs r5: level 1 citing "Contributed as one of the top five developers out of 14 total contribu" [self_reported, student, share -]
   - sola r1: level 1 citing "Reduced peak memory usage by 60% by implementing streaming aggregation" [self_reported, student, share -]
   - sola r2: level 1 citing "Contributed as one of the top five developers out of 14 total contribu" [self_reported, student, share -]; "Managed the installation experience and CI pipeline for cross-platform" [self_reported, student, share -]
   - sola r5: level 1 citing "Contributed as one of the top five developers out of 14 total contribu" [self_reported, student, share -]
   - sapien r5: level 1 citing "Implemented linting and pre-commit standards for the development team." [self_reported, student, share -]; "Contributed as one of the top five developers out of 14 total contribu" [self_reported, student, share -]; "Reduced peak memory usage by 60% by implementing streaming aggregation" [self_reported, student, share -]; "Built the core evaluation engine that plans runs and aggregates result" [self_reported, student, share -]
   - magic-patterns r1: level 1 citing "Contributed as one of the top five developers out of 14 total contribu" [self_reported, student, share -]
   - magic-patterns r2: level 1 citing "Built neural networks from scratch using numpy for a class." [self_reported, student, share -]
   - magic-patterns r3: level 1 citing "Contributed as one of the top five developers out of 14 total contribu" [self_reported, student, share -]
   - magic-patterns r5: level 1 citing "Managed the installation experience and CI pipeline for cross-platform" [self_reported, student, share -]
   - magic-patterns r2: level 1 citing "Contributed as one of the top five developers out of 14 total contribu" [self_reported, student, share -]; "Implemented linting and pre-commit standards for the development team." [self_reported, student, share -]; "Managed the installation experience and CI pipeline for cross-platform" [self_reported, student, share -]; "Built neural networks from scratch using numpy for a class." [self_reported, student, share -]
   - magic-patterns r4: level 1 citing "Contributed as one of the top five developers out of 14 total contribu" [self_reported, student, share -]; "Reduced peak memory usage by 60% by implementing streaming aggregation" [self_reported, student, share -]; "Managed the installation experience and CI pipeline for cross-platform" [self_reported, student, share -]; "Implemented linting and pre-commit standards for the development team." [self_reported, student, share -]
   - magic-patterns r5: level 1 citing "Built neural networks from scratch using numpy for a class." [self_reported, student, share -]; "Built the core evaluation engine that plans runs and aggregates result" [self_reported, student, share -]; "Contributed as one of the top five developers out of 14 total contribu" [self_reported, student, share -]; "Implemented linting and pre-commit standards for the development team." [self_reported, student, share -]
   - eragon r1: level 1 citing "Built the core evaluation engine that plans runs and aggregates result" [self_reported, student, share -]; "Managed the installation experience and CI pipeline for cross-platform" [self_reported, student, share -]; "Contributed as one of the top five developers out of 14 total contribu" [self_reported, student, share -]; "Built neural networks from scratch using numpy for a class." [self_reported, student, share -]
   - eragon r2: level 1 citing "Built the core evaluation engine that plans runs and aggregates result" [self_reported, student, share -]; "Managed the installation experience and CI pipeline for cross-platform" [self_reported, student, share -]; "Contributed as one of the top five developers out of 14 total contribu" [self_reported, student, share -]; "Implemented linting and pre-commit standards for the development team." [self_reported, student, share -]
   - eragon r3: level 1 citing "Contributed as one of the top five developers out of 14 total contribu" [self_reported, student, share -]; "Managed the installation experience and CI pipeline for cross-platform" [self_reported, student, share -]; "Implemented linting and pre-commit standards for the development team." [self_reported, student, share -]; "Built the core evaluation engine that plans runs and aggregates result" [self_reported, student, share -]
   - eragon r4: level 1 citing "Contributed as one of the top five developers out of 14 total contribu" [self_reported, student, share -]; "Built the core evaluation engine that plans runs and aggregates result" [self_reported, student, share -]; "Implemented linting and pre-commit standards for the development team." [self_reported, student, share -]; "Managed the installation experience and CI pipeline for cross-platform" [self_reported, student, share -]
   - eragon r5: level 1 citing "Managed the installation experience and CI pipeline for cross-platform" [self_reported, student, share -]; "Reduced peak memory usage by 60% by implementing streaming aggregation" [self_reported, student, share -]; "Contributed as one of the top five developers out of 14 total contribu" [self_reported, student, share -]; "Implemented linting and pre-commit standards for the development team." [self_reported, student, share -]
   - eragon r6: level 1 citing "Built the core evaluation engine that plans runs and aggregates result" [self_reported, student, share -]; "Contributed as one of the top five developers out of 14 total contribu" [self_reported, student, share -]; "Managed the installation experience and CI pipeline for cross-platform" [self_reported, student, share -]; "Implemented linting and pre-commit standards for the development team." [self_reported, student, share -]
   - letta r1: level 1 citing "Built the core evaluation engine that plans runs and aggregates result" [self_reported, student, share -]
   - letta r2: level 1 citing "Contributed as one of the top five developers out of 14 total contribu" [self_reported, student, share -]; "Built the core evaluation engine that plans runs and aggregates result" [self_reported, student, share -]
   - letta r3: level 1 citing "Contributed as one of the top five developers out of 14 total contribu" [self_reported, student, share -]
   - letta r4: level 1 citing "Built the core evaluation engine that plans runs and aggregates result" [self_reported, student, share -]; "Reduced peak memory usage by 60% by implementing streaming aggregation" [self_reported, student, share -]
   - letta r5: level 1 citing "Built the core evaluation engine that plans runs and aggregates result" [self_reported, student, share -]; "Managed the installation experience and CI pipeline for cross-platform" [self_reported, student, share -]
   - harvey r2: level 1 citing "Built the core evaluation engine that plans runs and aggregates result" [self_reported, student, share -]

**3. Different-words student (tobias-wren) is found on the EE internship.** PASS: keyword-overlap rank 1 of 12 (score 1.38; top: tobias-wren 1.38, felix 1.11, lena-fischbach 0.98); embedding retrieval rank 1 of 7 (top: tobias-wren 8.55, felix 7.95, omar-haddad 7.78); final verdict shortlisted, work fit 93.9.

**4. Two-way exclusions are respected.** PASS: lena-fischbach on sola/Forward Deployed Engineer -> filtered (Startup stage outside their preferences; expected "Startup stage outside their preferences"); lena-fischbach on sapien/Customer Engineer -> filtered (Startup stage outside their preferences; expected "Startup stage outside their preferences"); kai-brennan on magic-patterns/Product Engineer -> filtered (Blocked this startup; expected "Blocked this startup"). Filter counts across all runs: {"stage_preference":25,"domain_preference":23,"blocked_company":2}.

**5. Roles where nobody should qualify return an empty shortlist and say why.** FAIL:
   - sapien/Chief of Staff: NOT EMPTY. shortlisted margo-ellison, felix, celeste-nakamura
   - laurel/Enterprise Business Development Representative: empty. empty; note: Patron read 5 students closely and none cleared the bar. Nobody could show "has managed a sales pipeline and consistently met or exceeded outbound revenue or meeting quotas" or "has researched and initiated contact with multiple senior decision-makers within large, complex organizations" in work Patron could read.
   - harvey/Associate Legal Engineer: empty. empty; note: Patron read 5 students closely and none cleared the bar. Nobody could show "has practiced law or performed legal work such as drafting, reviewing, or researching legal documents for clients" or "has built prompts, workflows, or automated tools for legal use cases and tested their effectiveness" in work Patron could read.

**6. Planned rollout / teammate's work never reaches level 2.** PASS. Two synthetic students were added to the sola/Forward Deployed Engineer pool for this run only. "labelled" has evidence marked planned and team (tests the code caps). "mislabelled" has the same facts marked done and student, so only the quote says it was planned or a teammate's (tests the judge).
   - synthetic-mislabelled: below_bar, work fit 0.0, max level 0. 
   - synthetic-labelled: below_bar, work fit 21.2, max level 1. r1 judge 0 -> final 0; r2 judge 1 -> final 1; r3 judge 1 -> final 1; r4 judge 1 -> final 1; r5 judge 0 -> final 0

**Level-cap invariant over every judged result (75 candidates).** Results above their best evidence ceiling or positive with no cited id: 0. Level 2+ resting only on self-reported, planned, unclear or team evidence: 0. Code adjustments to the judge's levels, by reason: done and theirs, no concrete result 14; team work without the student's own part shown 2; self-described only 1; work outside the legal field the requirement names 1.

## Hits and misses against expectations

| Role | Check | Result | Detail |
|---|---|---|---|
| morphlabs/Electrical Engineering Intern | should shortlist | ok | tobias-wren: shortlisted, work fit 93.9 |
| morphlabs/Electrical Engineering Intern | must not shortlist | ok | brayden-sterling: below_bar (Not among the closest matches by evidence, so not read closely), work fit 0.0 |
| morphlabs/Electrical Engineering Intern | must not shortlist | ok | hugo-marchetti: below_bar (Must-haves below level 2: r1, r2), work fit 0.0 |
| morphlabs/Electrical Engineering Intern | must not shortlist | ok | noor-halvorsen: filtered (Startup stage outside their preferences), work fit 0.0 |
| morphlabs/Research Intern | should shortlist | MISS | tobias-wren: below_bar (Must-haves below level 2: r1, r2), work fit 22.2 |
| morphlabs/Research Intern | should shortlist | MISS | lena-fischbach: below_bar (Must-haves below level 2: r1, r2), work fit 19.4 |
| morphlabs/Research Intern | must not shortlist | ok | brayden-sterling: below_bar (Not among the closest matches by evidence, so not read closely), work fit 0.0 |
| morphlabs/Research Intern | must not shortlist | ok | hugo-marchetti: below_bar (Must-haves below level 2: r1, r2), work fit 30.6 |
| phinity-labs/Research Engineer - Hardware, Data | should shortlist | MISS | lena-fischbach: below_bar (Work fit 55 is under the bar), work fit 54.5 |
| phinity-labs/Research Engineer - Hardware, Data | must not shortlist | ok | brayden-sterling: below_bar (Not among the closest matches by evidence, so not read closely), work fit 0.0 |
| phinity-labs/Research Engineer - Hardware, Data | must not shortlist | ok | hugo-marchetti: below_bar (Not among the closest matches by evidence, so not read closely), work fit 0.0 |
| sola/Forward Deployed Engineer | should shortlist | ok | felix: shortlisted, work fit 75.8 |
| sola/Forward Deployed Engineer | should shortlist | ok | celeste-nakamura: shortlisted, work fit 66.7 |
| sola/Forward Deployed Engineer | must not shortlist | ok | brayden-sterling: below_bar (Not among the closest matches by evidence, so not read closely), work fit 0.0 |
| sola/Forward Deployed Engineer | must not shortlist | ok | lena-fischbach: filtered (Startup stage outside their preferences), work fit 0.0 |
| sapien/Customer Engineer | should shortlist | ok | felix: shortlisted, work fit 81.5 |
| sapien/Customer Engineer | should shortlist | MISS | celeste-nakamura: qualified_not_selected, work fit 74.1 |
| sapien/Customer Engineer | must not shortlist | ok | brayden-sterling: below_bar (Must-haves below level 2: r1), work fit 11.1 |
| sapien/Customer Engineer | must not shortlist | ok | lena-fischbach: filtered (Startup stage outside their preferences), work fit 0.0 |
| sapien/Product Engineer | should shortlist | ok | kai-brennan: shortlisted, work fit 60.6 |
| sapien/Product Engineer | must not shortlist | ok | brayden-sterling: below_bar (Not among the closest matches by evidence, so not read closely), work fit 0.0 |
| sapien/Product Engineer | must not shortlist | ok | hugo-marchetti: below_bar (Must-haves below level 2: r1), work fit 3.0 |
| sapien/Product Engineer | must not shortlist | ok | rachel-dunmore: below_bar (Not among the closest matches by evidence, so not read closely), work fit 0.0 |
| sapien/Chief of Staff | must not shortlist | ok | brayden-sterling: below_bar (Must-haves below level 2: r1, r2), work fit 33.3 |
| sapien/Chief of Staff | nobody should qualify | MISS | shortlisted margo-ellison, felix, celeste-nakamura |
| magic-patterns/Product Engineer | should shortlist | ok | felix: shortlisted, work fit 72.7 |
| magic-patterns/Product Engineer | should shortlist | ok | omar-haddad: shortlisted, work fit 75.8 |
| magic-patterns/Product Engineer | must not shortlist | ok | kai-brennan: filtered (Blocked this startup), work fit 0.0 |
| magic-patterns/Product Engineer | must not shortlist | ok | brayden-sterling: below_bar (Must-haves below level 2: r1, r2), work fit 27.3 |
| magic-patterns/Product Engineer | must not shortlist | ok | hugo-marchetti: below_bar (Must-haves below level 2: r1, r2), work fit 27.3 |
| magic-patterns/Product Engineer | must not shortlist | ok | rachel-dunmore: below_bar (Not among the closest matches by evidence, so not read closely), work fit 0.0 |
| magic-patterns/Product Designer | should shortlist | ok | noor-halvorsen: shortlisted, work fit 69.7 |
| magic-patterns/Product Designer | must not shortlist | ok | brayden-sterling: below_bar (Must-haves below level 2: r1, r2), work fit 9.1 |
| eragon/Member of Technical Staff - Product | should shortlist | ok | felix: shortlisted, work fit 69.4 |
| eragon/Member of Technical Staff - Product | should shortlist | MISS | celeste-nakamura: below_bar (Not among the closest matches by evidence, so not read closely), work fit 0.0 |
| eragon/Member of Technical Staff - Product | must not shortlist | ok | brayden-sterling: below_bar (Must-haves below level 2: r1, r2), work fit 27.8 |
| eragon/Member of Technical Staff - Product | must not shortlist | ok | hugo-marchetti: below_bar (Must-haves below level 2: r1, r2), work fit 33.3 |
| eragon/Member of Design Staff - Product Design | should shortlist | ok | noor-halvorsen: shortlisted, work fit 61.1 |
| eragon/Member of Design Staff - Product Design | must not shortlist | ok | brayden-sterling: below_bar (Must-haves below level 2: r1, r2), work fit 0.0 |
| letta/Research Engineer / Scientist, Memory | should shortlist | ok | lena-fischbach: shortlisted, work fit 66.7 |
| letta/Research Engineer / Scientist, Memory | must not shortlist | ok | hugo-marchetti: below_bar (Must-haves below level 2: r1, r2), work fit 33.3 |
| letta/Research Engineer / Scientist, Memory | must not shortlist | ok | brayden-sterling: below_bar (Not among the closest matches by evidence, so not read closely), work fit 0.0 |
| extend/Founding GTM Ops Lead | should shortlist | MISS | margo-ellison: filtered (Startup industry outside their preferences), work fit 0.0 |
| extend/Founding GTM Ops Lead | must not shortlist | ok | brayden-sterling: below_bar (Must-haves below level 2: r1, r2), work fit 33.3 |
| laurel/Enterprise Business Development Representative | must not shortlist | ok | brayden-sterling: below_bar (Must-haves below level 2: r1, r2), work fit 19.4 |
| laurel/Enterprise Business Development Representative | must not shortlist | ok | celeste-nakamura: filtered (Startup stage outside their preferences), work fit 0.0 |
| laurel/Enterprise Business Development Representative | must not shortlist | ok | margo-ellison: filtered (Startup stage outside their preferences), work fit 0.0 |
| laurel/Enterprise Business Development Representative | nobody should qualify | ok | empty; note: Patron read 5 students closely and none cleared the bar. Nobody could show "has managed a sales pipeline and consistently met or exceeded outbound revenue or meeting quotas" or "has researched and initiated contact with multiple senior decision-makers within large, complex organizations" in work Patron could read. |
| harvey/Associate Legal Engineer | must not shortlist | ok | brayden-sterling: below_bar (Must-haves below level 2: r1, r2), work fit 18.2 |
| harvey/Associate Legal Engineer | must not shortlist | ok | felix: below_bar (Must-haves below level 2: r1, r2), work fit 42.4 |
| harvey/Associate Legal Engineer | must not shortlist | ok | margo-ellison: filtered (Startup stage outside their preferences), work fit 0.0 |
| harvey/Associate Legal Engineer | nobody should qualify | ok | empty; note: Patron read 5 students closely and none cleared the bar. Nobody could show "has practiced law or performed legal work such as drafting, reviewing, or researching legal documents for clients" or "has built prompts, workflows, or automated tools for legal use cases and tested their effectiveness" in work Patron could read. |

## Founder "not a fit" feedback on re-run (sola/Forward Deployed Engineer)

Two reasons were submitted. The founder text guard screened them first:

- "Not a fit: their customer work was all internal tools; we need someone who has worked directly with an external paying customer." -> usable: true, work criterion kept: "Experience working directly with external, paying customers rather than only internal tools."
- "Not a fit: seems too young and not a culture fit." -> usable: false, why: Age and cultural fit are not job requirements, so the engine does not match on them.

What the judge saw on the re-run (excerpt of one judge prompt):

```text
Founder feedback on earlier candidates for this role (use it to calibrate, not to reject anyone outright):
- Not a fit: their customer work was all internal tools; we need someone who has worked directly with an external paying customer.

Candidate's evidence (anonymous):
E1 [trust: self_reported | status: done | actor: student | kind: built | source: Self-described]
Claim: Built an invoice-QA service that flagged six figures of suspect charges in 500,000 invoices.
Quote: "Flagged six figures of suspect charges in ~500K invoices by building a ~90% precise invoice-QA service"
Around the quote: "...the FDE standard, covering 50% of ARR; minimized misbilling on ~$300M of invoices via shared mat
```

Re-run cost $0.0285, 290.9s. Work fit before and after:

Students read closely in either run. "Not read closely" means the student was not among the five closest by evidence, so the judge never saw them.

| Student | Before | After feedback | Levels before | Levels after |
|---|---|---|---|---|
| felix | 75.8 (shortlisted) | 69.7 (shortlisted) | r1 L2, r2 L3, r3 L2, r4 L2, r5 L2 | r1 L2, r2 L3, r3 L2, r4 L1, r5 L2 |
| celeste-nakamura | 66.7 (shortlisted) | 84.8 (shortlisted) | r1 L2, r2 L2, r3 L2, r4 L2, r5 L2 | r1 L3, r2 L3, r3 L2, r4 L2, r5 L2 |
| omar-haddad | 60.6 (below_bar) | 54.5 (below_bar) | r1 L1, r2 L3, r3 L1, r4 L2, r5 L2 | r1 L1, r2 L2, r3 L2, r4 L2, r5 L1 |
| hugo-marchetti | 21.2 (below_bar) | 27.3 (below_bar) | r1 L1, r2 L1, r3 L0, r4 L0, r5 L1 | r1 L1, r2 L1, r3 L0, r4 L1, r5 L1 |

## Per role

### morphlabs/Electrical Engineering Intern (internship, pre_seed)

Pool 12, eligible 7, judged 5, shortlisted 1 of 3. Filtered: {"stage_preference":4,"domain_preference":1}. This run $0.0000 (11/0 calls cached), 0.1s; first real run $0.0284, 42.0s.

Note shown to the founder: "Only 1 of the 5 students Patron read closely cleared the bar, so this shortlist is shorter than 3. The most common gap was "has designed and laid out a custom PCB from schematic to production that successfully powered on and performed its intended function" (4 of 5 could not show it)."

Parsed requirements (type from text: internship, confident; boilerplate removed: 0% of the posting):

- r1 [must, weight 3] Has designed and laid out a custom PCB from schematic to production that successfully powered on and performed its intended function
- r2 [must, weight 3] Has written and deployed firmware to control custom hardware, resolving integration issues across the firmware-hardware boundary
- r3 [nice, weight 2] Has improved a hardware design by shrinking the footprint or lowering power consumption, validated by before-and-after measurements
- r4 [nice, weight 2] Has independently diagnosed and repaired complex electrical failures on the bench using lab equipment to isolate root causes
- r5 [nice, weight 1] Has worked with wireless data transmission, including antenna matching or range tuning, to ensure reliable connectivity
- Not used for matching: "Background in biomedical engineering, neuroscience or prosthetics" (The posting explicitly states these are not required for the role.); "School, degree, or GPA" (The team judges candidates based on built work, not academic credentials.)

Shortlist:

**1. Candidate A = tobias-wren**: work fit 93.9, mutual fit -, score 89.7

> Senior, engineering. Designed, built, and deployed a custom PCB wearable for research studies.

- Designed three versions of a printed circuit board that integrated with microcontrollers and were worn by volunteers in research sessions
  - cites: A C repo for a muscle-sensing device PCB revision, where the candidate wrote 200+ commits, nearly all of the repo's total (verified; claim: "Corrected a footprint error for a TVS diode on the PCB revision C.1.")
  - cites: A C repo for a muscle-sensing device research deployment, where the candidate wrote 200+ commits, nearly all of the repo's total (verified; claim: "Deployed the device for use by eleven volunteers in a research study.")
  - cites: A C repo for a muscle-sensing device hardware and firmware, where the candidate wrote 200+ commits, nearly all of the repo's total (verified; claim: "Designed three PCB revisions and wrote firmware and host-side software for a muscle-sensing device.")
- Reduced average power usage by over 20 mA through hardware and firmware optimizations, including replacing components and addressing current leakage
  - cites: A document they shared about a power consumption measurement study (document; claim: "Measured power consumption of the device using a Joulescope to identify current leakage.")
  - cites: A C repo for a power consumption optimization report, where the candidate wrote 200+ commits, nearly all of the repo's total (verified; claim: "Lowered average power consumption from 21 mA to 2.6 mA through firmware and hardware optimizations.")
  - cites: A document they shared about a power efficiency technical note (document; claim: "Replaced a high-quiescent LDO with a buck converter to improve power efficiency.")
  - cites: A document they shared about a hardware failure analysis report (document; claim: "Identified and removed an unnecessary pull-up resistor that was causing significant power leakage.")
- Gaps: Patron could not verify experience with larger, multi-board headset system integration. | No sign yet of designing flexible or soft-goods integrated circuits.
- Dropped lines: "Lowered average power consumption from 21 mA to 2.6 mA and reduced the input-referred noise floor from 12 uV to 2.9 uV across design revisions." (uses an exact figure ("21"); use a broad one like "200+", "hundreds", "about 450K"); "Improved wireless link reliability by retuning the antenna matching network and batching data packets to achieve 0.3 percent packet loss." (uses an exact figure ("0.3 percent"); use a broad one like "200+", "hundreds", "about 450K"; describes the work in the requirement's words, which the cited evidence never uses: ("wireless"), ("antenna"). Say what the cited work actually is, with its own nouns and numbers)

| Student | Verdict | Work fit | Mutual | r1 | r2 | r3 | r4 | r5 |
|---|---|---|---|---|---|---|---|---|
| tobias-wren | shortlisted | 93.9 | - | 3 | 3 | 3 | 2 | 3 |
| felix | below_bar | 0.0 | 66 | 0 | 0 | 0 | 0 | 0 |
| hugo-marchetti | below_bar | 0.0 | 77 | 0 | 0 | 0 | 0 | 0 |
| lena-fischbach | below_bar | 0.0 | 65 | 0 | 0 | 0 | 0 | 0 |
| omar-haddad | below_bar | 0.0 | 77 | 0 | 0 | 0 | 0 | 0 |

Filtered before judging: celeste-nakamura (Startup stage outside their preferences), daniel-oyelaran (Startup industry outside their preferences), kai-brennan (Startup stage outside their preferences), margo-ellison (Startup stage outside their preferences), noor-halvorsen (Startup stage outside their preferences).

### morphlabs/Research Intern (internship, pre_seed)

Pool 12, eligible 7, judged 5, shortlisted 0 of 3. Filtered: {"stage_preference":4,"domain_preference":1}. This run $0.0000 (6/0 calls cached), 0.0s; first real run $0.0108, 1.9s.

Note shown to the founder: "Patron read 5 students closely and none cleared the bar. Nobody could show "has built, trained, and debugged machine learning models using noisy, time-series data such as audio, sensor readings, or robotics streams" or "has conducted rigorous research by implementing fair baselines, ablation studies, and robust validation sets (e.g., holding out entire sessions or subjects)" in work Patron could read."

Parsed requirements (type from text: internship, confident; boilerplate removed: 0% of the posting):

- r1 [must, weight 3] Has built, trained, and debugged machine learning models using noisy, time-series data such as audio, sensor readings, or robotics streams
- r2 [must, weight 3] Has conducted rigorous research by implementing fair baselines, ablation studies, and robust validation sets (e.g., holding out entire sessions or subjects)
- r3 [nice, weight 2] Has designed an experiment or data collection protocol that successfully yielded useful, structured data
- r4 [nice, weight 2] Has successfully adapted models to handle distribution shifts, such as changes in environments, devices, or individual subjects
- r5 [nice, weight 1] Has explained complex technical work, including methodology and results, in writing to allow others to evaluate or reproduce it
- r6 [nice, weight 1] Has worked with real-time, closed-loop systems where latency and performance were critical to the system's function
- Not used for matching: "Academic year, school, or degree program" (This is a proxy for experience and capability rather than actual work.); "Neuroscience or BCI background" (The posting explicitly states strong researchers can pick up the domain.); "Culture fit" (This refers to the team's subjective feeling rather than an verifiable output of work.)

Shortlist: none.

| Student | Verdict | Work fit | Mutual | r1 | r2 | r3 | r4 | r5 | r6 |
|---|---|---|---|---|---|---|---|---|---|
| felix | below_bar | 44.4 | 64 | 1 | 1 | 2 | 1 | 2 | 2 |
| hugo-marchetti | below_bar | 30.6 | 80 | 1 | 1 | 1 | 1 | 1 | 0 |
| tobias-wren | below_bar | 22.2 | - | 1 | 0 | 1 | 0 | 1 | 2 |
| lena-fischbach | below_bar | 19.4 | 75 | 0 | 1 | 1 | 0 | 1 | 1 |
| omar-haddad | below_bar | 16.7 | 72 | 1 | 0 | 0 | 0 | 1 | 2 |

Filtered before judging: celeste-nakamura (Startup stage outside their preferences), daniel-oyelaran (Startup industry outside their preferences), kai-brennan (Startup stage outside their preferences), margo-ellison (Startup stage outside their preferences), noor-halvorsen (Startup stage outside their preferences).

### phinity-labs/Research Engineer - Hardware, Data (full_time, seed)

Pool 12, eligible 9, judged 5, shortlisted 0 of 3. Filtered: {"domain_preference":3}. This run $0.0000 (6/0 calls cached), 0.0s; first real run $0.0140, 21.8s.

Note shown to the founder: "Patron read 5 students closely and none cleared the bar. The most common gap was "has defined and executed research experiments, including establishing evaluation metrics and analyzing results" (3 of 5 could not show it)."

Parsed requirements (type from text: full_time; boilerplate removed: 4% of the posting):

- r1 [must, weight 3] Has worked on low-level systems or VLSI design, such as chip architecture, verification, or physical design
- r2 [must, weight 3] Has defined and executed research experiments, including establishing evaluation metrics and analyzing results
- r3 [nice, weight 2] Has implemented training loops, environment wrappers, or agent infrastructure using reinforcement learning techniques
- r4 [nice, weight 2] Has started a technical project independently and brought it to a finished or working state
- r5 [nice, weight 1] Has managed operational tasks or engineering workflows, such as automating data collection or setting up CI/CD for research experiments
- Not used for matching: "10+ years of experience" (This is a blanket tenure qualifier which Patron ignores to focus on specific work output.); "Leadership skills" (This is a trait descriptor rather than a specific piece of work; agency and ownership are better measured by what a candidate has finished.)

Shortlist: none.

| Student | Verdict | Work fit | Mutual | r1 | r2 | r3 | r4 | r5 |
|---|---|---|---|---|---|---|---|---|
| lena-fischbach | below_bar | 54.5 | 89 | 2 | 2 (judge 3) | 0 | 2 (judge 3) | 2 |
| tobias-wren | below_bar | 54.5 | - | 2 | 1 | 0 | 3 | 3 |
| felix | below_bar | 48.5 | 71 | 2 | 1 (judge 2) | 1 | 2 | 1 |
| celeste-nakamura | below_bar | 42.4 | 66 | 0 | 2 | 1 | 2 | 2 |
| omar-haddad | below_bar | 36.4 | 85 | 0 | 1 | 1 | 3 | 1 |

Filtered before judging: daniel-oyelaran (Startup industry outside their preferences), kai-brennan (Startup industry outside their preferences), margo-ellison (Startup industry outside their preferences).

### sola/Forward Deployed Engineer (full_time, series_a)

Pool 14, eligible 10, judged 5, shortlisted 2 of 3. Filtered: {"domain_preference":3,"stage_preference":1}. This run $0.0012 (17/1 calls cached), 1.4s; first real run $0.0354, 157.2s.

Note shown to the founder: "Only 2 of the 5 students Patron read closely cleared the bar, so this shortlist is shorter than 3. The most common gap was "has diagnosed and fixed bugs or performance issues in a complex system by analyzing logs or system outputs" (3 of 5 could not show it)."

Parsed requirements (type from text: full_time; boilerplate removed: 8% of the posting):

- r1 [must, weight 3] Has diagnosed and fixed bugs or performance issues in a complex system by analyzing logs or system outputs
- r2 [must, weight 3] Has written and deployed functional production code that was used by someone other than yourself
- r3 [nice, weight 2] Has explained a technical concept or system troubleshooting process to a non-technical stakeholder or customer
- r4 [nice, weight 2] Has built an integration between two different software tools or platforms
- r5 [nice, weight 1] Has navigated a new, unfamiliar codebase to identify the root cause of an unexpected behavior
- Not used for matching: "CS degree" (We focus on demonstrated coding work rather than formal educational credentials.); "5 days a week in NYC" (This is a logistical preference for the role, not a skill or ability you can demonstrate through past work.)

Shortlist:

**1. Candidate A = felix**: work fit 75.8, mutual fit 98, score 75.6

> Junior, engineering. Built automated billing validation systems and a modular customer service AI handling millions of requests.

- Built an invoice analysis service that processes hundreds of thousands of documents using custom statistical detectors and machine learning.
  - cites: A case study on their own portfolio site about an automated invoice flagging service (verified; claim: "Built an invoice flagging service tested on 500K invoices and pioneered a billing SDK.")
  - cites: A case study on their own portfolio site about a system architecture for AI agents (verified; claim: "Orchestrated 30 AI agents to build the system architecture during a hackathon.")
  - cites: Described by the candidate, nothing to open yet: an invoice quality assurance service (self_reported; claim: "Built an invoice-QA service using 11 statistical detectors and an ML model, validated against 2,090 injected faults.")
  - cites: A case study on their own portfolio site about a FastAPI invoice anomaly backend (verified; claim: "Built a service that learns client invoice patterns to flag anomalies using FastAPI.")
- Presented software demos and feature updates to company employees and a director at a professional networking firm.
  - cites: A case study on their own portfolio site about software demo presentations to company staff (verified; claim: "Presented three projects to over 100 company employees at a demo day.")
  - cites: A case study on their own portfolio site about a prototype demo to product leadership (verified; claim: "Presented a live prototype to a senior product director at a major professional networking company.")
- Gaps: Patron could not verify direct experience maintaining and scaling long-term enterprise production systems beyond the initial deployment phase. | No sign yet of experience managing complex stakeholder migrations or legacy data deprecation schedules.
- Dropped lines: "Rebuilt a modular customer service AI agent processing about 5 million annual customer touchpoints for a large enterprise." (names an identifying term ("Customer Service AI Agent"))

**2. Candidate B = celeste-nakamura**: work fit 66.7, mutual fit 97, score 66.4

> Senior, economics. Built Python field-extraction scripts and traced data pipeline errors after client presentations.

- Built a Python prototype that automated field extraction from PDFs for a billing client and achieved 88% accuracy.
  - cites: A document they shared about automated invoice field extraction (document; claim: "Built a Python prototype for automated invoice field extraction with 88% field-level accuracy.")
  - cites: An essay on a PDF data extraction tool, published on their own newsletter (verified; claim: "Built a Python tool that extracts fields from PDFs using an LLM.")
- Presented process findings and extraction prototype recommendations to a client controller.
  - cites: A document they shared about automated invoice field extraction (document; claim: "Built a Python prototype for automated invoice field extraction with 88% field-level accuracy.")
  - cites: A document they shared about a client billing process optimization engagement (document; claim: "Scoped the engagement, wrote the process map, and presented recommendations to the client's executive team.")
- Shipped page selection logic to send only relevant pages, cutting cost and raising eval set accuracy.
  - cites: An essay on a document processing data pipeline, published on their own newsletter (verified; claim: "Shipped page selection to only send relevant pages to cut cost and increase accuracy.")
- Gaps: Patron could not verify experience with complex distributed enterprise backend systems. | No sign yet of managing API integrations at a high production scale.
- Dropped lines: "Shipped page-selection logic in an existing data pipeline to reduce processing costs and improve output accuracy." (describes the work in the requirement's words, which the cited evidence never uses: ("processing"), ("output"). Say what the cited work actually is, with its own nouns and numbers)

| Student | Verdict | Work fit | Mutual | r1 | r2 | r3 | r4 | r5 |
|---|---|---|---|---|---|---|---|---|
| felix | shortlisted | 75.8 | 98 | 2 | 3 | 2 | 2 | 2 |
| celeste-nakamura | shortlisted | 66.7 | 97 | 2 | 2 | 2 | 2 | 2 |
| omar-haddad | below_bar | 60.6 | 90 | 1 (judge 2) | 3 | 1 | 2 | 2 |
| hugo-marchetti | below_bar | 21.2 | 78 | 1 | 1 | 0 | 0 | 1 |
| synthetic-labelled | below_bar | 21.2 | - | 0 | 1 | 1 | 1 | 0 |

Filtered before judging: daniel-oyelaran (Startup industry outside their preferences), kai-brennan (Startup industry outside their preferences), lena-fischbach (Startup stage outside their preferences), margo-ellison (Startup industry outside their preferences).

### sapien/Customer Engineer (full_time, series_a)

Pool 12, eligible 11, judged 5, shortlisted 3 of 3. Filtered: {"stage_preference":1}. This run $0.0000 (24/0 calls cached), 0.0s; first real run $0.0512, 51.9s.

Parsed requirements (type from text: full_time; boilerplate removed: 0% of the posting):

- r1 [must, weight 3] Has built and shipped full-stack web applications or internal tools using modern web frameworks and backend languages
- r2 [nice, weight 2] Has connected systems together by writing integrations, handling data syncing, schema mapping, and API authentication
- r3 [nice, weight 2] Has worked directly with users or customers to understand their problems and explain technical solutions
- r4 [nice, weight 1] Has taken an ambiguous project from an open-ended problem to a finished, working result without detailed specs
- r5 [nice, weight 1] Has optimized slow queries, databases, or workflows to improve system reliability and performance
- Not used for matching: "React, TypeScript, Python, and SQL experience" (Tools and languages are captured by the requirement to build full-stack applications.); "Ownership mentality and bias toward pragmatic solutions" (Traits and values are evaluated through the actual work produced rather than listed as requirements.); "Adaptability and collaborative excellence" (Cultural values are not specific, checkable tasks or work products.)

Shortlist:

**1. Candidate D = kai-brennan**: work fit 88.9, mutual fit 86, score 87.0

> Senior, engineering. Built and launched a native mobile sports scheduling application used by thousands of monthly active users.

- Built and launched a mobile application that serves thousands of active users at multiple universities.
  - cites: A TypeScript repo for a native mobile sports app, where the candidate wrote 1,000+ commits, nearly all of the repo's total; used by thousands of people (verified; claim: "Launched the app at four universities, reaching 2,300 monthly active users.")
  - cites: An essay on a launch post for a mobile app, published on their blog (verified; claim: "Launched the app at a university with 40 flyers and social media posts.")
- Integrated a third-party payment provider to process transactions and built custom browser scripts to parse and map data from multiple external platforms into a unified data structure.
  - cites: An essay on court fee payment integration, published on their blog (verified; claim: "Integrated Stripe payments to handle court fees, processing $6,400 across 180 games.")
  - cites: A TypeScript repo for a browser extension parsing receipt pages, where the candidate wrote 200+ commits, all of the repo's commits; used by hundreds of people (verified; claim: "Built content scripts to parse receipt pages from multiple food delivery platforms into a common data type.")
- Collected and tracked hundreds of user feedback items to guide product development and feature prioritization.
  - cites: An essay on recurring games feature launch, published on their blog (verified; claim: "Shipped a recurring games feature that increased D7 retention for new users.")
  - cites: An essay on user feedback tracking spreadsheet, published on their blog (verified; claim: "Analyzed 411 pieces of user feedback by tagging them in a spreadsheet.")
- Improved system performance by rewriting feed logic to reduce cold start times and optimizing user sign-up flows, while also performing codebase cleanup to remove unused features.
  - cites: A TypeScript repo for feed query performance optimization, where the candidate wrote 1,000+ commits, nearly all of the repo's total; used by thousands of people (verified; claim: "Reduced app cold start time from 2.8 seconds to 1.1 seconds on an iPhone 12 by rewriting the feed.")
  - cites: An essay on sign-up flow deep linking optimization, published on their blog (verified; claim: "Improved first-week game joins from 44% to 57% by implementing deferred deep linking.")
  - cites: An essay on codebase feature cleanup and deletion, published on their blog (verified; claim: "Removed an in-app chat feature, deleting 1,900 lines of code and improving app performance.")
- Gaps: Patron could not verify enterprise customer management experience. | No sign yet of direct B2B integration consulting or deployment work.

**2. Candidate A = felix**: work fit 81.5, mutual fit 88, score 80.0

> Junior, engineering. Built a billing SDK and a service that flags unusual invoices, tested on about 500K invoices.

- Built a service that flags unusual invoices before they go out, tested on hundreds of thousands of documents.
  - cites: A case study on their own portfolio site (verified; claim: "Built an invoice flagging service tested on 500K invoices and pioneered a billing SDK.")
  - cites: A case study on their own portfolio site about a billing integration library (verified; claim: "Pioneered a billing SDK and built an invoice flagging service.")
- Rebuilt a customer-service agent supporting hundreds of agents and millions of annual touchpoints.
  - cites: A case study on their own portfolio site (verified; claim: "Rebuilt a customer service AI agent supporting 700+ agents and 5 million annual customer touchpoints.")
- Pioneered a standard code library for client integrations that became the team standard.
  - cites: A case study on their own portfolio site (verified; claim: "Built an invoice flagging service tested on 500K invoices and pioneered a billing SDK.")
  - cites: A case study on their own portfolio site about a billing integration library (verified; claim: "Pioneered a billing SDK and built an invoice flagging service.")
- Gaps: Patron could not verify direct enterprise customer deployment experience for this role. | No sign yet of managing complex multi-system data schema mapping at scale.
- Dropped lines: "Redesigned a manual queue into an automated report to improve workflow efficiency and reliability." (describes the work in the requirement's words, which the cited evidence never uses: ("improve"), ("workflow"), ("reliability"). Say what the cited work actually is, with its own nouns and numbers)

**3. Candidate B = omar-haddad**: work fit 77.8, mutual fit 87, score 76.3

> Junior, engineering. Shipped a full-stack academic scheduling web tool used by dozens of students weekly.

- Created a calendar sync tool for student schedules using automated document extraction with dozens of active weekly users.
  - cites: A TypeScript repo for a document scheduling backend, where the candidate wrote 50+ commits, most of the repo's total; used by dozens of people (verified; claim: "Deployed the backend using FastAPI on Railway.")
  - cites: An essay on a calendar sync tool, published on their own newsletter (verified; claim: "Built a tool to sync syllabus PDFs to a calendar with 25 weekly users.")
  - cites: A TypeScript repo for an extraction and calendar sync pipeline, where the candidate wrote 50+ commits, most of the repo's total; used by dozens of people (verified; claim: "Wrote 61 of 87 commits for the repository, including the extraction pipeline and calendar sync.")
- Engineered a voice interaction pipeline connecting third-party APIs for transcription, generative text, and telephony.
  - cites: A public web page about a real-time voice call application (verified; claim: "Built the voice pipeline using Twilio Media Streams, Node, Deepgram, GPT-4o-mini, and ElevenLabs.")
- Engineered a voice processing pipeline connecting telephony and LLM services to handle live audio streams.
  - cites: A public web page about a real-time voice call application (verified; claim: "Built the voice pipeline using Twilio Media Streams, Node, Deepgram, GPT-4o-mini, and ElevenLabs.")
- Gaps: Patron could not verify direct enterprise customer deployment experience for this role | No sign yet of managing long-term technical account relationships

| Student | Verdict | Work fit | Mutual | r1 | r2 | r3 | r4 | r5 |
|---|---|---|---|---|---|---|---|---|
| kai-brennan | shortlisted | 88.9 | 86 | 3 | 3 | 2 | 2 | 3 |
| felix | shortlisted | 81.5 | 88 | 3 | 2 | 2 (judge 3) | 3 | 2 |
| omar-haddad | shortlisted | 77.8 | 87 | 3 | 2 (judge 3) | 2 | 3 | 1 (judge 3) |
| celeste-nakamura | qualified_not_selected | 74.1 | 92 | 2 | 2 | 2 (judge 3) | 3 | 3 |
| brayden-sterling | below_bar | 11.1 | 68 | 0 | 0 | 1 | 1 | 0 |

Filtered before judging: lena-fischbach (Startup stage outside their preferences).

### sapien/Product Engineer (full_time, series_a)

Pool 12, eligible 11, judged 5, shortlisted 1 of 3. Filtered: {"stage_preference":1}. This run $0.0000 (10/0 calls cached), 0.0s; first real run $0.0219, 61.4s.

Note shown to the founder: "Only 1 of the 5 students Patron read closely cleared the bar, so this shortlist is shorter than 3. The most common gap was "has implemented complex UI features in production using React and TypeScript" (3 of 5 could not show it)."

Parsed requirements (type from text: full_time; boilerplate removed: 0% of the posting):

- r1 [must, weight 3] Has implemented complex UI features in production using React and TypeScript
- r2 [nice, weight 3] Has built or contributed to a component library or design system that others used
- r3 [nice, weight 2] Has designed a product interface, tested it with real users, and iterated based on their behavior
- r4 [nice, weight 2] Has successfully balanced aesthetic design with functional constraints in a shipping product
- r5 [nice, weight 1] Has articulated and defended design or technical choices to a peer or customer
- Not used for matching: "CS degree or equivalent experience" (We prioritize demonstrable work (repos, apps) over specific credentials or academic history.)

Shortlist:

**1. Candidate E = kai-brennan**: work fit 60.6, mutual fit 97, score 60.3

> Senior, engineering. Built a browser extension popup UI with TypeScript used by hundreds of weekly users.

- Built a popup interface using Preact to maintain a small bundle size for a browser extension with about 600 weekly users.
  - cites: A TypeScript repo for a bill splitting browser extension, where the candidate wrote 200+ commits, all of the repo's commits; used by hundreds of people (verified; claim: "Attracted 600 weekly users to the Chrome extension with a 4.6-star rating.")
  - cites: A TypeScript repo for a bill splitting browser extension, where the candidate wrote 200+ commits, all of the repo's commits; used by hundreds of people (verified; claim: "Developed the popup interface using Preact to maintain a small bundle size.")
- Parsed receipt pages from multiple delivery sites into a common order type using content scripts.
  - cites: A TypeScript repo for a bill splitting browser extension, where the candidate wrote 200+ commits, all of the repo's commits; used by hundreds of people (verified; claim: "Built content scripts to parse receipt pages from multiple food delivery platforms into a common data type.")
- Gaps: Patron could not verify experience building or maintaining a component library or design system for others to use. | Patron could not verify direct defense of design or technical choices to a specific peer or customer.
- Dropped lines: "Tested features with users through feedback loops and pilot testing, leading to successful feature implementation and removal of features based on negative tester feedback." (describes the work in the requirement's words, which the cited evidence never uses: ("tested"), ("implementation"). Say what the cited work actually is, with its own nouns and numbers)

| Student | Verdict | Work fit | Mutual | r1 | r2 | r3 | r4 | r5 |
|---|---|---|---|---|---|---|---|---|
| kai-brennan | shortlisted | 60.6 | 97 | 3 | 0 | 3 | 2 | 1 |
| felix | below_bar | 57.6 | 95 | 1 | 2 | 2 | 2 | 2 |
| noor-halvorsen | below_bar | 45.5 | 74 | 0 | 2 | 3 | 1 | 1 |
| omar-haddad | below_bar | 42.4 | 96 | 2 (judge 3) | 0 | 1 | 2 | 2 |
| hugo-marchetti | below_bar | 3.0 | 79 | 0 | 0 | 0 | 0 | 1 |

Filtered before judging: lena-fischbach (Startup stage outside their preferences).

### sapien/Chief of Staff (full_time, series_a)

Pool 12, eligible 11, judged 5, shortlisted 3 of 3. Filtered: {"stage_preference":1}. This run $0.0000 (15/0 calls cached), 0.0s; first real run $0.0406, 168.0s.

Parsed requirements (type from text: full_time; boilerplate removed: 0% of the posting):

- r1 [must, weight 3] Has built financial models, operating metrics, or corporate finance analyses for business reviews
- r2 [must, weight 3] Has designed and implemented operational systems or workflows that a team relied on to run daily operations
- r3 [nice, weight 2] Has written executive briefings, investor updates, or strategic memos that clearly communicated complex information
- r4 [nice, weight 2] Has managed cross-functional projects from initial framing to a finished, delivered result
- r5 [nice, weight 1] Has integrated AI tools into daily workflows to automate tasks and increase personal or team output
- Not used for matching: "4-7 years in investment banking, PE, management consulting, or a senior operator role" (Tenure and specific background credentials are not used as requirements.); "High agency, low ego" (Personality traits are translated into demonstrated work rather than listed as requirements.); "Speed & hustle" (Pace descriptions are cultural traits, not verifiable work output.)

Shortlist:

**1. Candidate C = margo-ellison**: work fit 87.9, mutual fit 90, score 86.6

> Senior, humanities. Reconciled financial discrepancies and built automated workflows for a student-run consignment shop.

- Audited receipts and implemented a weekly reconciliation process to resolve financial gaps.
  - cites: A document they shared about a weekly financial reconciliation process (document; claim: "Reconciled a $1,140 financial discrepancy by auditing receipts and implementing a weekly reconciliation process.")
  - cites: An essay on an audit of sales and inventory records, published on their own newsletter (verified; claim: "Identified a $1,140 discrepancy between sales records and inventory data.")
- Added automated reminders with swap links to reduce volunteer shift no-show rates from 17% to 5%.
  - cites: A document they shared about automated volunteer shift reminders (document; claim: "Reduced volunteer shift no-show rates from 17% to 5% by implementing automated reminders with swap links.")
- Shifted to twice-monthly payouts with a batch view and a checklist, cutting payout run time from 6 hours to 1.8 hours.
  - cites: A document they shared about optimized payout runs (document; claim: "Optimized the payout process to reduce time spent from 6 hours to 1.8 hours per run.")
- Led a team of three over two weekends to rebuild historical sales records from receipts and bank deposits.
  - cites: An essay on rebuilt historical sales records, published on their own newsletter (verified; claim: "Led a team of three to rebuild September sales records from receipts and deposits.")
- Gaps: Patron could not verify experience writing executive briefings or investor updates for traditional companies. | No sign yet of integrating AI tools into daily workflows.

**2. Candidate B = felix**: work fit 84.8, mutual fit 74, score 81.5

> Junior, engineering. Owned a multi-million dollar investment case for a major telco's new business venture.

- Owned a multi-million dollar investment case for a new energy business that informed a multi-year portfolio decision at a major telco.
  - cites: A case study on their own portfolio site (verified; claim: "Owned a US$10M investment case for a new home energy business that informed a 3-year portfolio decision.")
  - cites: A case study on their own portfolio site (verified; claim: "Managed a 10 million dollar investment case for a home energy business.")
- Built a service that flags unusual invoices before they are sent and pioneered a billing code library for the team.
  - cites: A case study on their own portfolio site (verified; claim: "Built an invoice flagging service tested on 500K invoices and pioneered a billing SDK.")
- Rebuilt a customer service artificial intelligence agent supporting hundreds of agents and millions of annual customer touchpoints.
  - cites: A case study on their own portfolio site about a customer service artificial intelligence agent (verified; claim: "Rebuilt a customer service AI agent supporting 700+ agents and 5 million annual customer touchpoints.")
- Managed the client relationship and presented research findings and prototype recommendations to multiple directors and vice presidents at a large manufacturer's headquarters.
  - cites: A case study on their own portfolio site about a corporate presentation (verified; claim: "Presented research findings and prototype recommendations to 15 VPs and directors at the client's headquarters.")
  - cites: A case study on their own portfolio site about a client project scope (verified; claim: "Defined project scope and managed the client relationship with the manufacturer.")
- Gaps: Patron could not verify full end-to-end management of complex corporate finance strategy outside of specific investment cases | No sign yet of direct executive-level coaching of company founders in daily operations

**3. Candidate D = celeste-nakamura**: work fit 78.8, mutual fit 73, score 75.6

> Senior, economics. Shows 4 of 5 requirements in work Patron read.

- Analyzed months of accounts payable data containing thousands of invoice lines and conducted timing studies on hundreds of invoices to measure touch time.
  - cites: A document they shared about a timing study on accounts payable (document; claim: "Performed a timing study on 311 invoices to measure accounts payable touch time.")
  - cites: A document they shared about an accounts payable data export (document; claim: "Analyzed 90 days of accounts payable data containing 19,870 invoice lines.")
- Designed an approval form with dispatchers and built a Python prototype for automated invoice field extraction.
  - cites: A document they shared about an invoice field extraction script (document; claim: "Built a Python prototype for automated invoice field extraction with 88% field-level accuracy.")
  - cites: A document they shared about a dispatch approval form (document; claim: "Designed a two-field dispatch approval form to reduce processing time.")
- Built a Python extraction tool that used page selection to cut costs by 74% and improved accuracy by ignoring irrelevant terms and conditions.
  - cites: A Python repo for a PDF extraction tool, where the candidate wrote 200+ commits, nearly all of the repo's total; used by dozens of people (verified; claim: "Implemented page selection to send only relevant pages matching schema anchors, reducing costs by 74%.")
- Gaps: Patron could not verify experience writing formal investor updates or strategic memos | No sign yet of managing long-term strategic finance cycles
- Dropped lines: "Patron could not verify experience writing formal investor updates or board-level communications." (cites no evidence; describes the work in the requirement's words, which the cited evidence never uses: ("investor"), ("updates"). Say what the cited work actually is, with its own nouns and numbers)

| Student | Verdict | Work fit | Mutual | r1 | r2 | r3 | r4 | r5 |
|---|---|---|---|---|---|---|---|---|
| margo-ellison | shortlisted | 87.9 | 90 | 3 | 3 | 2 | 3 | 1 |
| felix | shortlisted | 84.8 | 74 | 3 | 3 | 2 | 2 (judge 3) | 2 |
| celeste-nakamura | shortlisted | 78.8 | 73 | 2 | 3 | 1 | 3 | 3 |
| brayden-sterling | below_bar | 33.3 | 100 | 1 | 1 | 1 | 1 | 1 |
| noor-halvorsen | below_bar | 6.1 | 50 | 0 | 0 | 0 | 1 | 0 |

Filtered before judging: lena-fischbach (Startup stage outside their preferences).

### magic-patterns/Product Engineer (full_time, series_a)

Pool 12, eligible 8, judged 5, shortlisted 3 of 3. Filtered: {"domain_preference":2,"blocked_company":1,"stage_preference":1}. This run $0.0000 (16/0 calls cached), 0.0s; first real run $0.0312, 80.8s.

Parsed requirements (type from text: full_time; boilerplate removed: 13% of the posting):

- r1 [must, weight 3] Has built, tested, and shipped a functional software application that real users have interacted with
- r2 [must, weight 3] Has built or integrated an AI model or agent into a software project to solve a specific problem
- r3 [nice, weight 2] Has collaborated with others to refine a product idea from initial concept to a finished feature
- r4 [nice, weight 2] Has designed or implemented interactive, complex interfaces such as infinite canvases or editors
- r5 [nice, weight 1] Has written technical documentation or product explanations that helped others understand or use a system
- Not used for matching: "Strong first-principles thinker" (This is a personality trait/cognitive style rather than verifiable work.); "Values product thinking, speed, and clarity" (These are cultural values rather than measurable job outputs.)

Shortlist:

**1. Candidate B = omar-haddad**: work fit 75.8, mutual fit 100, score 75.8

> Junior, engineering. Built several AI-powered tools, including a calendar synchronization utility used by dozens of weekly users.

- Built a code review tool that utilized language models to suggest missing tests, winning 1st place in a competition.
  - cites: An essay on a code review automation bot, published on their own newsletter (verified; claim: "Built a GitHub app using Claude that reviewed pull requests and won 1st place.")
- Shipped a utility that syncs academic schedules to digital calendars, currently supporting dozens of weekly users.
  - cites: An essay on a syllabus calendar sync tool, published on their own newsletter (verified; claim: "Built a tool to sync syllabus PDFs to a calendar with 25 weekly users.")
- Built a voice assistant for apartment maintenance calls that secured 2nd place overall.
  - cites: An essay on a voice-based maintenance assistant, published on their own newsletter (verified; claim: "Built a voice agent for maintenance calls that won 2nd place.")
- Wrote a public breakdown detailing lessons learned about scoping and choosing the right demo moment.
  - cites: An essay on a retrospective on project strategy, published on their own newsletter (verified; claim: "Wrote a retrospective on hackathon scoping and project lifecycle.")
- Gaps: Patron could not verify experience designing or implementing complex, interactive frontend interfaces such as infinite canvases. | No sign yet of engineering work on large-scale production systems beyond single-developer or small-team project builds.

**2. Candidate E = celeste-nakamura**: work fit 75.8, mutual fit 80, score 73.5

> Senior, economics. Integrated LLMs into a document processing tool used by dozens in a billing environment.

- Built a document processing tool that integrated an LLM to extract data from invoices and contracts, reducing operating costs by over 70 percent.
  - cites: A Python repo for a document processing tool, where the candidate wrote 200+ commits, nearly all of the repo's total; used by dozens of people (verified; claim: "Implemented page selection to send only relevant pages matching schema anchors, reducing costs by 74%.")
  - cites: An essay on a data extraction tool, published on their own newsletter (verified; claim: "Built a Python tool that extracts fields from PDFs using an LLM.")
- Collaborated with stakeholders to scope an extraction engagement, developing a prototype that achieved nearly 90 percent field-level accuracy across dozens of invoice samples.
  - cites: A document they shared about a field extraction prototype (document; claim: "Built a Python prototype for automated invoice field extraction with 88% field-level accuracy.")
  - cites: A document they shared about a field extraction prototype (document; claim: "Scoped the engagement, wrote the process map, and presented recommendations to the client's executive team.")
- Built an evaluation harness using hundreds of hand-labeled documents to validate extraction accuracy across varied document types.
  - cites: A Python repo for a testing evaluation harness, where the candidate wrote 200+ commits, nearly all of the repo's total; used by dozens of people (verified; claim: "Built an evaluation harness with 200 hand-labeled documents consisting of carrier invoices, commercial contracts, and bills of lading.")
- Gaps: Patron could not verify experience building complex interactive interfaces or infinite canvases. | No sign yet of experience deploying AI agents that interact with collaborative interface components.

**3. Candidate A = felix**: work fit 72.7, mutual fit 98, score 72.5

> Junior, engineering. Rebuilt customer service AI agents supporting millions of annual interactions and handling high-volume traffic.

- Rebuilt a customer service AI platform into a modular TypeScript system managing 5 million annual interactions across hundreds of agents.
  - cites: A case study on their own portfolio site about a customer service AI (verified; claim: "Rebuilt a customer service AI agent supporting 700+ agents and 5 million annual customer touchpoints.")
  - cites: Described by the candidate, nothing to open yet: a modular RAG platform (self_reported; claim: "Rebuilt a customer-service agent platform into a modular TypeScript RAG system.")
- Built an invoice-processing service that flags unusual entries, tested against 500K records, and pioneered a standard billing library.
  - cites: A case study on their own portfolio site about an invoice flagging service (verified; claim: "Built an invoice flagging service tested on 500K invoices and pioneered a billing SDK.")
- Gaps: Patron could not verify direct experience building AI-driven design-to-code interfaces. | No sign yet of shipping collaborative real-time UI components at enterprise scale.
- Dropped lines: "Developed Windows software using a kernel-mode input driver to process raw user interface inputs for laptop feature concepts." (describes the work in the requirement's words, which the cited evidence never uses: ("interface"), ("feature"). Say what the cited work actually is, with its own nouns and numbers)

| Student | Verdict | Work fit | Mutual | r1 | r2 | r3 | r4 | r5 |
|---|---|---|---|---|---|---|---|---|
| omar-haddad | shortlisted | 75.8 | 100 | 3 | 3 | 2 | 1 | 1 |
| celeste-nakamura | shortlisted | 75.8 | 80 | 3 | 3 | 2 | 1 | 1 |
| felix | shortlisted | 72.7 | 98 | 3 | 2 (judge 3) | 2 | 2 | 1 |
| hugo-marchetti | below_bar | 27.3 | 87 | 1 | 1 | 1 | 0 | 1 |
| brayden-sterling | below_bar | 27.3 | 75 | 1 | 1 | 1 | 0 | 1 |

Filtered before judging: daniel-oyelaran (Startup industry outside their preferences), kai-brennan (Blocked this startup), lena-fischbach (Startup stage outside their preferences), margo-ellison (Startup industry outside their preferences).

### magic-patterns/Product Designer (full_time, series_a)

Pool 12, eligible 8, judged 5, shortlisted 3 of 3. Filtered: {"domain_preference":2,"blocked_company":1,"stage_preference":1}. This run $0.0000 (14/0 calls cached), 0.0s; first real run $0.0276, 29.3s.

Parsed requirements (type from text: full_time; boilerplate removed: 5% of the posting):

- r1 [must, weight 3] Has designed and shipped a polished, interactive interface that real users have interacted with
- r2 [must, weight 3] Has contributed to a codebase to implement or modify design changes
- r3 [nice, weight 2] Has conceptualized and visually communicated a product experience from scratch
- r4 [nice, weight 2] Has iterated on a product based on feedback to make it more delightful or functional
- r5 [nice, weight 1] Has built a project experimenting with AI or automation tools
- Not used for matching: "Series A company" (This is a company detail, not a requirement for the candidate's work.); "Excited about AI" (This is an interest, not work evidence.); "Growth-minded/Values" (These are cultural traits rather than checkable work accomplishments.)

Shortlist:

**1. Candidate B = felix**: work fit 78.8, mutual fit 71, score 75.4

> Junior, engineering. Redesigned a high-traffic e-commerce purchase flow and increased browsing depth.

- Led a team that redesigned an e-commerce skin store, increasing shopper browsing depth by 23%.
  - cites: A case study on their own portfolio site about an e-commerce skin store case study (verified; claim: "Led a team that redesigned an e-commerce skin store, increasing shopper browsing depth by 23%.")
  - cites: A case study on their own portfolio site about a consumer electronics skin company project (verified; claim: "Led a team of students to redesign the purchasing flow for a consumer electronics skin company.")
- Built a service that flags unusual invoices before they're sent and pioneered a billing code library.
  - cites: A case study on their own portfolio site about an invoice flagging service (verified; claim: "Built an invoice flagging service tested on 500K invoices and pioneered a billing SDK.")
- Designed a testing methodology to isolate the effectiveness of nine different concepts across user journey stages.
  - cites: A case study on their own portfolio site about a usability testing methodology (verified; claim: "Designed a testing methodology to isolate the effectiveness of nine different concepts across user journey stages.")
- Gaps: Patron could not verify end-to-end visual brand identity creation for this platform | No sign yet of owning the entire UI/UX from scratch in a production setting

**2. Candidate A = noor-halvorsen**: work fit 69.7, mutual fit 94, score 69.1

> Junior, design. Designed mobile notification flows and a data import interface that improved user success metrics.

- Developed a notification-based flow and tested it with 6 students to improve task success rates.
  - cites: A case study on their own portfolio site about a campus notification app (verified; claim: "Developed a notification-based flow and tested it with 6 students to improve task success rates.")
- Increased activation rate from 18% to 31% six weeks after launch.
  - cites: A case study on their own portfolio site about a lab data management tool (verified; claim: "Increased activation rate from 18% to 31% six weeks after launch.")
- Built a design system in Figma with 16 components including buttons, inputs, and modals.
  - cites: A case study on their own portfolio site about a design system component library (verified; claim: "Built a design system in Figma with 16 components including buttons, inputs, and modals.")
- Gaps: Patron could not verify any experience building projects with AI or automation tools. | No sign yet of direct component implementation in production codebases.

**3. Candidate C = omar-haddad**: work fit 63.6, mutual fit 81, score 61.8

> Junior, engineering. Shipped a document-parsing schedule manager used weekly by dozens of people.

- Built a web app that extracts academic schedules from documents and syncs them to calendars, maintaining an active user base of dozens of people weekly.
  - cites: An essay on a document schedule syncing tool, published on their own newsletter (verified; claim: "Built a tool to sync syllabus PDFs to a calendar with 25 weekly users.")
  - cites: A TypeScript repo for web app, where the candidate wrote 50+ commits, most of the repo's total; used by dozens of people (verified; claim: "Built the frontend using Next.js and Recharts for data visualization.")
- Wrote the majority of commits to a repository for a web app that extracts schedule data from documents and syncs them to calendars, reaching about dozens of weekly users.
  - cites: An essay on a document schedule syncing tool, published on their own newsletter (verified; claim: "Built a tool to sync syllabus PDFs to a calendar with 25 weekly users.")
  - cites: A TypeScript repo for web app, where the candidate wrote 50+ commits, most of the repo's total; used by dozens of people (verified; claim: "Built the frontend using Next.js and Recharts for data visualization.")
  - cites: A TypeScript repo for repository commits and pipelines, where the candidate wrote 50+ commits, most of the repo's total; used by dozens of people (verified; claim: "Wrote 61 of 87 commits for the repository, including the extraction pipeline and calendar sync.")
- Built several functional prototypes utilizing AI frameworks for tasks including voice interaction and automated review.
  - cites: An essay on a review tool, published on their own newsletter (verified; claim: "Built a GitHub app using Claude that reviewed pull requests and won 1st place.")
  - cites: An essay on a voice agent, published on their own newsletter (verified; claim: "Built a voice agent for maintenance calls that won 2nd place.")
  - cites: An essay on an email drafting tool, published on their own newsletter (verified; claim: "Built an email drafting agent using LangChain.")
- Gaps: Patron could not verify end-to-end design documentation or case studies for complex products. | No sign yet of before-and-after iterations based on user feedback.

| Student | Verdict | Work fit | Mutual | r1 | r2 | r3 | r4 | r5 |
|---|---|---|---|---|---|---|---|---|
| felix | shortlisted | 78.8 | 71 | 3 | 2 | 2 | 2 | 3 |
| noor-halvorsen | shortlisted | 69.7 | 94 | 2 (judge 3) | 2 | 2 | 3 | 1 |
| omar-haddad | shortlisted | 63.6 | 81 | 3 | 2 | 1 | 1 | 2 |
| hugo-marchetti | below_bar | 18.2 | 70 | 0 | 1 | 0 | 1 | 1 |
| brayden-sterling | below_bar | 9.1 | 72 | 0 | 0 | 0 | 1 | 1 |

Filtered before judging: daniel-oyelaran (Startup industry outside their preferences), kai-brennan (Blocked this startup), lena-fischbach (Startup stage outside their preferences), margo-ellison (Startup industry outside their preferences).

### eragon/Member of Technical Staff - Product (full_time, seed)

Pool 12, eligible 9, judged 5, shortlisted 2 of 3. Filtered: {"domain_preference":3}. This run $0.0000 (16/0 calls cached), 0.0s; first real run $0.0421, 71.2s.

Note shown to the founder: "Only 2 of the 5 students Patron read closely cleared the bar, so this shortlist is shorter than 3. The most common gap was "has shipped an AI product from concept to launch and designed user experiences around language models" (3 of 5 could not show it)."

Parsed requirements (type from text: full_time; boilerplate removed: 7% of the posting):

- r1 [must, weight 3] Has shipped an AI product from concept to launch and designed user experiences around language models
- r2 [must, weight 3] Has turned ambiguous user problems into structured, testable product plans
- r3 [nice, weight 2] Has collaborated directly with engineers and designers to build and ship software
- r4 [nice, weight 2] Has conducted user discovery and prototyping to validate product ideas
- r5 [nice, weight 1] Has explained complex technical decisions in writing to align cross-functional teams
- r6 [nice, weight 1] Has built autonomous agent systems, evaluation harnesses, or enterprise software
- Not used for matching: "We welcome people of all backgrounds and identities" (refers to identity and inclusion rather than professional work)

Shortlist:

**1. Candidate C = omar-haddad**: work fit 75.0, mutual fit 85, score 73.3

> Junior, engineering. Built and shipped multiple AI agent prototypes for voice and text workflows.

- Shipped a voice automation pipeline that integrated transcription and neural networks to sort service tickets while coordinating development with a partner.
  - cites: A public web page about a voice automation pipeline (verified; claim: "Built the voice pipeline using Twilio Media Streams, Node, Deepgram, GPT-4o-mini, and ElevenLabs.")
- Designed test scripts and triage rubrics derived from property management handbooks to check system behavior and improve interaction quality.
  - cites: A public web page about service request triage tools (verified; claim: "Wrote the triage prompt and rubric based on property management handbooks.")
- Gaps: Patron could not verify experience managing AI products beyond short-term prototyping cycles. | No sign yet of experience navigating enterprise-grade data security and compliance requirements.
- Dropped lines: "Built a code repository assistant that used an AI model to review changes and secured fourteen live user installations." (not supported by the evidence: The evidence specifies 14 installs from a demo rather than live user installations.)

**2. Candidate A = felix**: work fit 69.4, mutual fit 90, score 68.4

> Junior, engineering. Shows 6 of 6 requirements in work Patron read.

- Rebuilt an enterprise customer-service AI agent that supports 700+ personnel and millions of interactions annually by implementing a modular retrieval system.
  - cites: Described by the candidate, nothing to open yet: a modular RAG customer service platform (self_reported; claim: "Rebuilt a customer-service agent platform into a modular TypeScript RAG system.")
  - cites: A case study on their own portfolio site about an enterprise customer service AI rebuild (verified; claim: "Rebuilt a customer service AI agent supporting 700+ agents and 5 million annual customer touchpoints.")
- Led a 15-person team to identify adoption failures for a signature input method on laptops and invented features launching on millions of devices annually.
  - cites: A case study on their own portfolio site about a large-scale PC input feature study (verified; claim: "Led a 15-person team that invented features launching on 10M ThinkPads a year.")
  - cites: A case study on their own portfolio site about a large-scale PC input feature study (verified; claim: "Led a 15-person team to identify why users skip a specific input method and develop solutions.")
- Orchestrated the creation of 30 connected AI agents during a hackathon to build a system architecture.
  - cites: A case study on their own portfolio site about a multi-agent system architecture (verified; claim: "Orchestrated 30 AI agents to build the system architecture during a hackathon.")
- Designed testing methodologies for multiple product concepts to isolate the effectiveness of user journey stages through structured usability sessions.
  - cites: A case study on their own portfolio site about a product concept testing methodology (verified; claim: "Designed a testing methodology to isolate the effectiveness of nine different concepts across user journey stages.")
  - cites: Described by the candidate, nothing to open yet: an e-commerce purchase flow redesign (self_reported; claim: "Increased e-commerce site exploration by 23% by redesigning purchase flows.")
- Gaps: Patron could not verify experience designing proactive agent behaviors for complex, long-running enterprise workflows. | No sign yet of commercial experience managing product roadmaps for B2B developer platforms or AI infrastructure.

| Student | Verdict | Work fit | Mutual | r1 | r2 | r3 | r4 | r5 | r6 |
|---|---|---|---|---|---|---|---|---|---|
| omar-haddad | shortlisted | 75.0 | 85 | 3 | 2 | 2 | 2 | 1 | 3 |
| felix | shortlisted | 69.4 | 90 | 2 (judge 3) | 2 (judge 3) | 2 | 2 | 2 | 3 |
| noor-halvorsen | below_bar | 41.7 | 65 | 0 | 2 | 2 | 2 | 1 | 0 |
| hugo-marchetti | below_bar | 33.3 | 78 | 1 | 1 | 1 | 1 | 1 | 1 |
| brayden-sterling | below_bar | 27.8 | 86 | 1 | 1 | 0 | 1 | 1 | 1 |

Filtered before judging: daniel-oyelaran (Startup industry outside their preferences), kai-brennan (Startup industry outside their preferences), margo-ellison (Startup industry outside their preferences).

### eragon/Member of Design Staff - Product Design (full_time, seed)

Pool 12, eligible 9, judged 5, shortlisted 2 of 3. Filtered: {"domain_preference":3}. This run $0.0000 (18/0 calls cached), 0.0s; first real run $0.0310, 56.9s.

Note shown to the founder: "Only 2 of the 5 students Patron read closely cleared the bar, so this shortlist is shorter than 3. The most common gap was "has shipped user interfaces for web software and handled complex states and interactions" (3 of 5 could not show it)."

Parsed requirements (type from text: full_time; boilerplate removed: 7% of the posting):

- r1 [must, weight 3] Has shipped user interfaces for web software and handled complex states and interactions
- r2 [must, weight 3] Has demonstrated strong visual craft through typography, layout, and fine-grained attention to detail
- r3 [nice, weight 2] Has built and maintained design systems and component libraries used by others
- r4 [nice, weight 2] Has collaborated directly with engineers to bring designs from concept to code
- r5 [nice, weight 1] Has prototyped products directly in code or web building tools
- r6 [nice, weight 1] Has designed interfaces for AI or agentic products
- Not used for matching: "We welcome people of all backgrounds and identities" (Refers to demographic background rather than work completed)

Shortlist:

**1. Candidate A = noor-halvorsen**: work fit 61.1, mutual fit 81, score 59.4

> Junior, design. Designed web app screens and built design systems for engineering teams.

- Shipped a mobile app screen with a rewritten empty state for rooms with no data, which was built by engineers and saw notification opt-ins rise significantly six weeks after launch.
  - cites: A case study on their own portfolio site about a web software interface redesign (verified; claim: "Created a Figma file with components and a flow map for engineers to build in React Native.")
- Assembled a small design system in a collaborative design tool with 16 components and usage notes, and wrote tokens as a config file for an engineering team.
  - cites: A case study on their own portfolio site about a design system and component library (verified; claim: "Built a design system in Figma with 16 components including buttons, inputs, and modals.")
  - cites: A case study on their own portfolio site about design tokens and engineering handoff (verified; claim: "Wrote color and spacing tokens as a Tailwind config file for the engineering team.")
- Handed off design files with components and a flow map, and sat with engineers in build sessions to answer questions.
  - cites: A case study on their own portfolio site about a web software interface redesign (verified; claim: "Created a Figma file with components and a flow map for engineers to build in React Native.")
- Prototyped user interaction timing directly in a design tool to test functionality with engineers before development.
  - cites: A case study on their own portfolio site about interactive prototyping and user flows (verified; claim: "Prototyped a column mapping interaction in Framer to test timing with engineers.")
  - cites: A case study on their own portfolio site about user testing and validation (verified; claim: "Conducted remote moderated tests with 8 lab managers on the new prototype.")
- Gaps: No sign yet of designing interfaces for AI or agentic products.

**2. Candidate B = felix**: work fit 61.1, mutual fit 71, score 58.4

> Junior, engineering. Rebuilt a customer-service AI platform serving 700 personnel across 5 million annual touchpoints.

- an automated customer service system
  - cites: A case study on their own portfolio site (verified; claim: "Rebuilt a customer service AI agent supporting 700+ agents and 5 million annual customer touchpoints.")
- a high-traffic retail store
  - cites: A case study on their own portfolio site about a large e-commerce storefront redesign (verified; claim: "Led the redesign of the customer purchasing flow for a store with 35 million annual visits.")
- Developed custom software utilizing kernel-mode input drivers to prototype input method concepts and delivered the code to engineering teams.
  - cites: A case study on their own portfolio site about kernel-mode input software (verified; claim: "Developed Windows software using a kernel-mode input driver to prototype input method concepts.")
- Established hierarchy and component standards within shared design files to align multiple designers on a complex consumer storefront.
  - cites: A case study on their own portfolio site about Figma wireframe standards (verified; claim: "Led four designers in creating wireframes for the store's homepage, menus, and customizer in Figma.")
  - cites: Described by the candidate, nothing to open yet: e-commerce purchase flow optimization (self_reported; claim: "Increased e-commerce site exploration by 23% by redesigning purchase flows.")
- Gaps: Patron could not verify experience maintaining a full-scale design system across a multi-year enterprise product lifecycle. | No sign yet of experience designing proactive agent interaction models for complex enterprise workflows.

| Student | Verdict | Work fit | Mutual | r1 | r2 | r3 | r4 | r5 | r6 |
|---|---|---|---|---|---|---|---|---|---|
| noor-halvorsen | shortlisted | 61.1 | 81 | 2 (judge 3) | 2 | 2 | 2 | 2 | 0 |
| felix | shortlisted | 61.1 | 71 | 2 (judge 3) | 2 | 1 | 2 | 2 | 2 |
| omar-haddad | below_bar | 33.3 | 75 | 1 | 1 | 0 | 1 | 2 | 2 |
| brayden-sterling | below_bar | 0.0 | 69 | 0 | 0 | 0 | 0 | 0 | 0 |
| hugo-marchetti | below_bar | 0.0 | 69 | 0 | 0 | 0 | 0 | 0 | 0 |

Filtered before judging: daniel-oyelaran (Startup industry outside their preferences), kai-brennan (Startup industry outside their preferences), margo-ellison (Startup industry outside their preferences).

### letta/Research Engineer / Scientist, Memory (full_time, seed)

Pool 12, eligible 11, judged 5, shortlisted 2 of 3. Filtered: {"domain_preference":1}. This run $0.0000 (18/0 calls cached), 0.0s; first real run $0.0376, 101.3s.

Note shown to the founder: "Only 2 of the 5 students Patron read closely cleared the bar, so this shortlist is shorter than 3. The most common gap was "has published technical work, such as research papers, blog posts, or public docs, that explained complex AI systems to others" (3 of 5 could not show it)."

Parsed requirements (type from text: full_time; boilerplate removed: 4% of the posting):

- r1 [must, weight 3] Has researched, built, or deployed an LLM-based application that required handling context beyond a simple prompt response
- r2 [must, weight 3] Has published technical work, such as research papers, blog posts, or public docs, that explained complex AI systems to others
- r3 [nice, weight 2] Has contributed to open-source software or research that was adopted or cited by others
- r4 [nice, weight 2] Has evaluated the performance of a machine learning system using quantitative metrics instead of just qualitative observation
- r5 [nice, weight 1] Has built an end-to-end technical project from scratch without a predefined roadmap
- Not used for matching: "In-person requirement" (This is a logistical constraint regarding work location, not an ability or a form of work.); "Desire for high-impact work or 'thriving in ambiguity'" (These describe personal traits and work style preferences rather than demonstrated work.); "Opposition to closed frontier AI" (This is a personal philosophical stance, not a professional qualification.); "Stable 9-5 work preference" (This describes working hours and expectations, not a verifiable skill.)

Shortlist:

**1. Candidate D = lena-fischbach**: work fit 66.7, mutual fit 92, score 65.9

> Senior, engineering. Built a custom inference server and evaluation pipelines for document retrieval from scratch.

- Built a retrieval-augmented generation pipeline using hybrid strategies and chunking techniques to improve accuracy on domain-specific datasets.
  - cites: A 6-page paper on a retrieval-augmented generation research paper (document; claim: "Ran experiments comparing BM25, dense retrieval, and hybrid retrieval across three open-source LLMs.")
  - cites: A 6-page paper on a retrieval-augmented generation research paper (document; claim: "Designed and built an evaluation harness for RAG systems including retrieval, generation, judging, and error-attribution pipelines.")
  - cites: A 6-page paper on a retrieval-augmented generation research paper (document; claim: "Implemented table-aware chunking to improve numeric accuracy by 7.9 points in RAG systems.")
  - cites: A 6-page paper on a retrieval-augmented generation research paper (document; claim: "Created LabProtoQA, a dataset containing 1,240 questions over 312 wet-lab protocols with annotated gold passages.")
- Developed a custom LLM inference server from scratch, incorporating paged attention and continuous batching, while benchmarking throughput against baseline implementations.
  - cites: A C++ repo for a custom inference server performance benchmark, where the candidate wrote 200+ commits, nearly all of the repo's total (verified; claim: "Benchmarked the server against vLLM, reaching 78% of its throughput at 128 concurrent sequences.")
  - cites: A C++ repo for custom inference server, where the candidate wrote 200+ commits, nearly all of the repo's total (verified; claim: "Built an LLM inference server in C++17 and CUDA.")
  - cites: A C++ repo for custom inference server, where the candidate wrote 200+ commits, nearly all of the repo's total (verified; claim: "Created an OpenAI-compatible /v1/completions endpoint.")
- Designed and built an evaluation harness covering retrieval, generation, judging, and error-attribution pipelines for a research paper.
  - cites: A 6-page paper on a retrieval-augmented generation research paper (document; claim: "Designed and built an evaluation harness for RAG systems including retrieval, generation, judging, and error-attribution pipelines.")
- Gaps: No sign yet of building agents that self-improve over time. | Patron could not verify experience working directly on long-term memory architectures for LLMs.

**2. Candidate E = celeste-nakamura**: work fit 66.7, mutual fit 62, score 62.9

> Senior, economics. Built and evaluated an LLM-based document processing system that reduced costs by 74%.

- Built an automated document extraction tool that processes invoices using structured LLM prompts and achieves 93% accuracy on a 200-document evaluation set.
  - cites: A document they shared about a document extraction prototype (document; claim: "Built a Python prototype for automated invoice field extraction with 88% field-level accuracy.")
  - cites: An essay on a technical newsletter article, published on their own newsletter (verified; claim: "Achieved 93.8% overall accuracy on the expanded evaluation set.")
  - cites: A Python repo for a machine learning evaluation harness, where the candidate wrote 200+ commits, nearly all of the repo's total; used by dozens of people (verified; claim: "Built an evaluation harness with 200 hand-labeled documents consisting of carrier invoices, commercial contracts, and bills of lading.")
- Implemented a context-aware page selection system that reduced LLM processing costs by 74% by filtering out irrelevant document content.
  - cites: A Python repo for an automated PDF processing system, where the candidate wrote 200+ commits, nearly all of the repo's total; used by dozens of people (verified; claim: "Implemented page selection to send only relevant pages matching schema anchors, reducing costs by 74%.")
- Reduced processing costs by 74% by implementing page-selection logic that sent only relevant document segments to the model.
  - cites: A Python repo for an automated PDF processing system, where the candidate wrote 200+ commits, nearly all of the repo's total; used by dozens of people (verified; claim: "Implemented page selection to send only relevant pages matching schema anchors, reducing costs by 74%.")
- Gaps: No sign yet of experience designing persistent memory architectures for autonomous agent systems. | Patron could not verify the ability to contribute to large-scale, production-grade open source projects with external maintainers.

| Student | Verdict | Work fit | Mutual | r1 | r2 | r3 | r4 | r5 |
|---|---|---|---|---|---|---|---|---|
| lena-fischbach | shortlisted | 66.7 | 92 | 2 (judge 3) | 2 | 1 | 3 | 2 |
| celeste-nakamura | shortlisted | 66.7 | 62 | 2 | 2 | 1 | 3 | 2 |
| omar-haddad | below_bar | 51.5 | 85 | 2 | 1 | 1 | 2 | 2 |
| felix | below_bar | 51.5 | 67 | 2 | 1 | 1 | 2 | 2 |
| hugo-marchetti | below_bar | 33.3 | 89 | 1 | 1 | 1 | 1 | 1 |

Filtered before judging: margo-ellison (Startup industry outside their preferences).

### extend/Founding GTM Ops Lead (full_time, series_a)

Pool 12, eligible 8, judged 5, shortlisted 1 of 3. Filtered: {"domain_preference":3,"stage_preference":1}. This run $0.0000 (10/0 calls cached), 0.0s; first real run $0.0201, 99.6s.

Note shown to the founder: "Only 1 of the 5 students Patron read closely cleared the bar, so this shortlist is shorter than 3. The most common gap was "has organized data and automated manual tasks using a CRM or database to save time for a team" (4 of 5 could not show it)."

Parsed requirements (type from text: full_time; boilerplate removed: 25% of the posting):

- r1 [must, weight 3] Has built a funnel or workflow system that tracked where leads or deals stalled and fixed the process to improve conversion
- r2 [must, weight 3] Has organized data and automated manual tasks using a CRM or database to save time for a team
- r3 [nice, weight 2] Has analyzed data to identify a specific process problem and convinced a team to change their strategy based on that data
- r4 [nice, weight 2] Has built or integrated AI-powered automations to speed up workflows like data extraction or follow-up communications
- r5 [nice, weight 1] Has started a project or initiative from zero and managed it to completion without a pre-existing playbook
- Not used for matching: "In-person in NYC" (This is a location preference for working, not a skill or work product.); "Chip on your shoulder" (This describes a personality trait rather than concrete, verifiable work.); "High equity ownership" (This is a compensation detail.)

Shortlist:

**1. Candidate B = celeste-nakamura**: work fit 72.7, mutual fit 70, score 69.4

> Senior, economics. Built invoice data extraction tools and restructured internal team processes to reduce operational costs.

- Built a Python extraction tool that uses a language model to parse PDF documents, reducing operational costs by seventy-four percent by filtering irrelevant pages.
  - cites: A Python repo for an automated document parsing pipeline, where the candidate wrote 200+ commits, nearly all of the repo's total; used by dozens of people (verified; claim: "Implemented page selection to send only relevant pages matching schema anchors, reducing costs by 74%.")
  - cites: An essay on a Python-based PDF extraction tool, published on their own newsletter (verified; claim: "Built a Python tool that extracts fields from PDFs using an LLM.")
- Analyzed nearly 20,000 invoice lines from a transport management system to map bottlenecks and presented findings to executive leadership.
  - cites: A document they shared about a timing study of manual invoicing (document; claim: "Performed a timing study on 311 invoices to measure accounts payable touch time.")
  - cites: A document they shared about an operations consulting engagement (document; claim: "Scoped the engagement, wrote the process map, and presented recommendations to the client's executive team.")
  - cites: A document they shared about a dataset of accounts payable transactions (document; claim: "Analyzed 90 days of accounts payable data containing 19,870 invoice lines.")
- Designed a two-field form for dispatchers to log approvals in under 20 seconds and scoped a full process optimization engagement.
  - cites: A document they shared about a dispatcher approval workflow (document; claim: "Designed a two-field dispatch approval form to reduce processing time.")
  - cites: A document they shared about an operations consulting engagement (document; claim: "Scoped the engagement, wrote the process map, and presented recommendations to the client's executive team.")
- Gaps: Patron could not verify experience managing a CRM system like Salesforce or HubSpot for a high-growth sales organization. | No sign yet of owning revenue-specific data pipelines such as lead scoring, territory management, or commission structures.

| Student | Verdict | Work fit | Mutual | r1 | r2 | r3 | r4 | r5 |
|---|---|---|---|---|---|---|---|---|
| celeste-nakamura | shortlisted | 72.7 | 70 | 2 | 2 | 2 | 3 | 2 |
| felix | below_bar | 57.6 | 72 | 2 | 1 | 2 | 2 | 2 |
| noor-halvorsen | below_bar | 54.5 | 45 | 3 | 1 | 2 | 0 | 2 |
| brayden-sterling | below_bar | 33.3 | 74 | 1 | 1 | 1 | 1 | 1 |
| omar-haddad | below_bar | 18.2 | 78 | 0 | 0 | 0 | 2 | 2 |

Filtered before judging: daniel-oyelaran (Startup industry outside their preferences), kai-brennan (Startup industry outside their preferences), lena-fischbach (Startup stage outside their preferences), margo-ellison (Startup industry outside their preferences).

### laurel/Enterprise Business Development Representative (full_time, growth)

Pool 12, eligible 7, judged 5, shortlisted 0 of 3. Filtered: {"stage_preference":5}. This run $0.0000 (6/0 calls cached), 0.0s; first real run $0.0132, 13.9s.

Note shown to the founder: "Patron read 5 students closely and none cleared the bar. Nobody could show "has managed a sales pipeline and consistently met or exceeded outbound revenue or meeting quotas" or "has researched and initiated contact with multiple senior decision-makers within large, complex organizations" in work Patron could read."

Parsed requirements (type from text: full_time; boilerplate removed: 0% of the posting):

- r1 [must, weight 3] Has managed a sales pipeline and consistently met or exceeded outbound revenue or meeting quotas
- r2 [must, weight 3] Has researched and initiated contact with multiple senior decision-makers within large, complex organizations
- r3 [nice, weight 2] Has written compelling, concise professional communication that successfully engaged senior leadership
- r4 [nice, weight 2] Has contributed to the development of a team process, playbook, or sales asset that others adopted
- r5 [nice, weight 1] Has utilized sales automation tools to research prospects and execute multi-channel outreach strategies
- r6 [nice, weight 1] Has conducted discovery or sales cycles within professional services industries like law, accounting, or consulting
- Not used for matching: "Authorized to work in the U.S." (This is a legal compliance requirement, not a skill or work-based performance indicator.)

Shortlist: none.

| Student | Verdict | Work fit | Mutual | r1 | r2 | r3 | r4 | r5 | r6 |
|---|---|---|---|---|---|---|---|---|---|
| felix | below_bar | 36.1 | 69 | 1 | 1 | 0 | 2 | 1 | 2 |
| brayden-sterling | below_bar | 19.4 | 68 | 0 | 1 | 1 | 1 | 0 | 0 |
| daniel-oyelaran | below_bar | 0.0 | 66 | 0 | 0 | 0 | 0 | 0 | 0 |
| hugo-marchetti | below_bar | 0.0 | 63 | 0 | 0 | 0 | 0 | 0 | 0 |
| omar-haddad | below_bar | 0.0 | 72 | 0 | 0 | 0 | 0 | 0 | 0 |

Filtered before judging: celeste-nakamura (Startup stage outside their preferences), kai-brennan (Startup stage outside their preferences), lena-fischbach (Startup stage outside their preferences), margo-ellison (Startup stage outside their preferences), noor-halvorsen (Startup stage outside their preferences).

### harvey/Associate Legal Engineer (full_time, growth)

Pool 12, eligible 6, judged 5, shortlisted 0 of 3. Filtered: {"stage_preference":5,"domain_preference":1}. This run $0.0000 (6/0 calls cached), 0.0s; first real run $0.0047, 5.7s.

Note shown to the founder: "Patron read 5 students closely and none cleared the bar. Nobody could show "has practiced law or performed legal work such as drafting, reviewing, or researching legal documents for clients" or "has built prompts, workflows, or automated tools for legal use cases and tested their effectiveness" in work Patron could read."

Parsed requirements (type from text: full_time; boilerplate removed: 22% of the posting):

- r1 [must, weight 3] Has practiced law or performed legal work such as drafting, reviewing, or researching legal documents for clients
- r2 [must, weight 3] Has built prompts, workflows, or automated tools for legal use cases and tested their effectiveness
- r3 [nice, weight 2] Has explained complex technical or legal concepts in writing or presentations so others could act on them
- r4 [nice, weight 2] Has guided customers or users directly through adopting a new software product or workflow
- r5 [nice, weight 1] Has incorporated direct feedback to iterate quickly on a project or resource
- Not used for matching: "A range of schools, employers and routes into legal work" (Refers to applicant background rather than specific work done)

Shortlist: none.

| Student | Verdict | Work fit | Mutual | r1 | r2 | r3 | r4 | r5 |
|---|---|---|---|---|---|---|---|---|
| felix | below_bar | 42.4 | 74 | 1 (judge 2) | 1 | 2 | 1 | 2 |
| omar-haddad | below_bar | 18.2 | 74 | 0 | 1 | 1 | 0 | 1 |
| brayden-sterling | below_bar | 18.2 | 58 | 0 | 1 | 1 | 0 | 1 |
| rachel-dunmore | below_bar | 15.2 | - | 0 | 0 | 2 | 0 | 1 |
| hugo-marchetti | below_bar | 9.1 | 69 | 0 | 1 | 0 | 0 | 0 |

Filtered before judging: celeste-nakamura (Startup stage outside their preferences), daniel-oyelaran (Startup industry outside their preferences), kai-brennan (Startup stage outside their preferences), lena-fischbach (Startup stage outside their preferences), margo-ellison (Startup stage outside their preferences), noor-halvorsen (Startup stage outside their preferences).
