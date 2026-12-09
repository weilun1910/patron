---
kind: note
title: My work on Crucible
url: null
trust: self_reported
meta: {}
---

# My work on Crucible

Crucible is an open-source LLM evaluation framework from Elm City ML, a student research group at Yale. It has over 2,000 stars on GitHub and has been used for published research, including a NeurIPS workshop paper on how sampling seeds change leaderboard rankings.

I built the evaluation engine and scaled it to 2,000 stars. When I joined in early 2026 the project was a Python script that took over three hours to run a standard suite. Over the next year we rebuilt it into a real framework, and I was involved in pretty much every part of that.

What I worked on:

- **Evaluation engine.** I worked on the core engine that plans each run, splits a suite into individual model calls and aggregates the results. I helped make the aggregation streaming, which cut peak memory by 60%.
- **Performance.** We cut a full run from 3 hours 12 minutes to 41 minutes, about a 4.7x speedup, by moving the scheduler to Rust and adding a content-addressed cache. Re-running a leaderboard after adding one model now only recomputes about 7% of the calls.
- **Developer experience.** I own the install experience and the CI pipeline for the whole project. Getting a Rust and Python project to build cleanly on Mac, Linux and Windows was a big part of why people could actually adopt it, and I think that's a big reason the star count took off.
- **Code quality.** I set up the linting and pre-commit standards the whole team uses.

I'm one of the top five contributors by commit count out of 14 people, and I've shipped work in every release since v1.0.

Crucible taught me how to work on a large codebase with a real team: code review, release planning and keeping a project stable while a lot of people push to it at once. It also got me deep into how LLM evaluation actually works, from LLM-as-judge agreement to why you need confidence intervals instead of a single accuracy number. Before Crucible I'd built neural networks from scratch in numpy for a class, so I came in understanding the ML side from first principles.

What I want next is to do the same kind of work at an AI startup: own core ML infrastructure, especially evaluation, inference or training systems, and make it fast and reliable enough that researchers stop thinking about it. I'm most excited about small teams where I can own a whole system end to end the way I did with Crucible's engine.

Happy to walk through any part of the codebase in an interview.
