---
kind: note
title: QA intern at Harborline Mutual, summer 2026
url: null
trust: self_reported
meta: {}
---

Summer 2026 (June 9 to August 15), Software QA intern at Harborline Mutual Insurance in Hartford. It's a regional property and casualty insurer, about 1,800 employees. I was on the claims systems QA team, which was six people plus me.

The main thing I worked on was the claims intake web app. It's an internal tool that adjusters and call center staff use to open a new claim. The backend is Java (Spring) and the front end is an older Angular app. Before I started, most of the regression testing for it was done by hand from a spreadsheet of test cases before each monthly release.

My project was to turn some of those manual test cases into automated tests. I wrote them in Python using Selenium and pytest, following the patterns the team already had for another app. By the end of the summer I had automated about 40 of the test cases, mostly the form validation and the "happy path" for auto and homeowners claims. A few of them were flaky because of page load timing and I spent a lot of the last two weeks adding waits and fixing those. My manager said the tests would be added to the nightly run, but I'm not sure if that happened before I left.

I also fixed a few small bugs in the app itself. One was a date picker that let you choose a loss date in the future. Another was a wrong error message on the policy number field. The third was a missing null check in a Java form handler that caused a 500 error when an optional field was left blank. Those were three small pull requests that a senior developer reviewed before they were merged.

Other things I did: daily standups, tickets in Jira, and sitting in on two release regression cycles to see how manual testing worked. I also went to an intern presentation day at the end of the summer and showed the automated tests.

I learned a lot about how testing works at a big company and about reading an older codebase I didn't write. I didn't track any numbers on the impact of the tests. It was a good first industry experience and the team was nice to work with.
