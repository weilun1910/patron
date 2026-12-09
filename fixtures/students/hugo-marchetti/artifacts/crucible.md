---
kind: repo
title: crucible
url: null
trust: verified
meta: { "languages": { "Python": 71, "Rust": 21, "TypeScript": 7, "Shell": 1 }, "stars": 2104, "contributors": 14, "studentCommits": 74, "totalCommits": 1241, "commitShare": 0.06, "studentCommitKinds": { "docs": 51, "config": 19, "code": 4 } }
---

# crucible

Fast, reproducible evaluation for large language models. Built and maintained by Elm City ML, a student research group at Yale.

2.1k stars | 14 contributors | Apache-2.0 | latest: v1.3.0

## Why crucible

Most eval harnesses rerun everything every time and report a single number with no error bars. crucible caches every model call by content hash, schedules requests across providers with a Rust scheduler, and reports bootstrap confidence intervals on every metric by default. Adding one new model to a 20-model leaderboard only calls the new model.

## Features

- 140+ built-in tasks: multiple choice, grade-school math, code with sandboxed execution, long-context retrieval
- LLM-as-judge with rubric files and a judge-agreement report
- Content-addressed result cache (SQLite index plus blob store)
- Rust scheduler with per-provider rate limits, retries and adaptive concurrency
- Bootstrap 95% confidence intervals on all metrics
- Web dashboard for side-by-side run comparison

## Install

```bash
pip install crucible-eval
```

From source you need Rust 1.78+ and maturin. On Apple Silicon, see `docs/install.md#apple-silicon` if the wheel build fails.

## Quickstart

```bash
crucible run --suite core-v2 --model openai:<model> --model local:./my-checkpoint
crucible report runs/latest --format md
crucible dashboard
```

## Architecture

```
crucible/
  engine/     task registry, run planner, metric aggregation   (Python)
  scheduler/  async request scheduler, rate limits, retries    (Rust, PyO3)
  judges/     LLM-as-judge, rubric parsing, agreement stats    (Python)
  cache/      content-addressed store                          (Python)
  loaders/    HF Hub, local JSONL and CSV loaders              (Python)
  dashboard/  run comparison UI                                (TypeScript)
```

The planner expands a suite into units of (task, example, model, sampling params) and hashes each one. Units already in the cache are skipped. The rest go to the Rust scheduler, which batches them by provider and adjusts concurrency from observed 429 rates. Open-ended answers go through the judge module. The aggregator computes metrics and bootstrap intervals with streaming updates, so memory stays flat on large suites.

## Benchmarks

On the core-v2 suite (12 tasks, 18,400 examples), single provider, same rate limits:

| | v0.4 (asyncio runner) | v1.3 |
|---|---|---|
| full run, wall clock | 3h 12m | 41m |
| rerun after adding one model | 100% recomputed | 7% recomputed |
| peak memory, 100k-example suite | 11.2 GB | 4.4 GB |

Judge agreement on 1,200 human-labeled open-ended answers: Cohen's kappa 0.71 with a single judge, 0.78 with the 3-judge panel.

crucible was used for "Seeds of Variance: How Much Do Sampling Seeds Move LLM Leaderboards?" (P. Raman, D. Osei, J. Feld, S. Haddad), accepted at a 2026 NeurIPS workshop.

## Contributing

Good first issues are labeled `good-first-issue`. Docs PRs are very welcome, see `CONTRIBUTING.md`. Thanks to @hmarchetti for keeping the install guide and CI config current.

## Contributors

Commit counts from `git shortlog -sn`, 30 November 2026.

| contributor | commits | main areas |
|---|---|---|
| Priya Raman (@praman) | 412 | core evaluation engine, task registry, run planner, aggregation |
| Daniel Osei (@dosei) | 268 | Rust scheduler, PyO3 bindings, adaptive concurrency |
| Jonah Feld (@jfeld) | 141 | judges module, rubric format, agreement stats |
| Ana Ruiz (@aruiz) | 97 | result cache, blob compaction |
| Hugo Marchetti (@hmarchetti) | 74 | docs, install guide, CI and lint config |
| Tobias Lindqvist (@tlindqvist) | 61 | dashboard |
| Grace Okafor (@gokafor) | 48 | dataset loaders |
| Samir Haddad (@shaddad) | 39 | metrics, bootstrap intervals |
| Wren Callahan (@wcallahan) | 31 | HF Hub integration |
| Ines Duarte (@iduarte) | 24 | multilingual tasks |
| Marcus Bell (@mbell) | 18 | benchmark scripts |
| Yuki Sato (@ysato) | 12 | Windows support |
| Elena Petrova (@epetrova) | 9 | examples |
| Kofi Mensah (@kmensah) | 7 | bug fixes |

Maintainers: @praman (engine), @dosei (scheduler), @jfeld (judges).

## Changelog (selected)

**v1.3.0** (2026-11-12)
- feat(scheduler): adaptive concurrency per provider (@dosei)
- feat(judges): 3-judge panel with agreement report (@jfeld)
- docs: rewrite install guide for Apple Silicon (@hmarchetti)
- chore: bump ruff config to 0.7, enable import sorting (@hmarchetti)

**v1.2.0** (2026-08-30)
- feat(engine): streaming aggregation, peak memory down 60% (@praman)
- feat(cache): blob compaction (@aruiz)
- ci: cache pip and cargo in GitHub Actions (@hmarchetti)
- docs: fix typos in task authoring guide (@hmarchetti)

**v1.1.0** (2026-05-18)
- feat(engine): bootstrap confidence intervals on all metrics (@shaddad, @praman)
- feat(dashboard): side-by-side run diff (@tlindqvist)
- fix: off-by-one in progress bar ETA (@hmarchetti)
- docs: fix install steps for Linux without Rust (@hmarchetti)

**v1.0.0** (2026-02-02)
- Rust scheduler replaces the asyncio runner (@dosei)
- Content-addressed cache (@aruiz)
- Task registry v2 (@praman)
- chore: add pre-commit config (@hmarchetti)

**v0.4.0** (2025-10-10)
- First public release (@praman, @dosei, @jfeld)
