---
kind: page
title: Open-source contributions to Kestrel
url: null
trust: verified
meta: { "platform": "personal site", "published": "2026-11-02", "mergedPRs": 5, "closedPRs": 1 }
---

# Contributions to Kestrel

Kestrel is an open-source runtime for serving small and mid-size language models on one or two consumer GPUs. It has about 6k GitHub stars and around 40 regular contributors. I started contributing in July 2026, after hitting a bug while benchmarking pagoda against it. Five PRs merged, one closed. Oldest first.

**#1482 Fix stale CUDA graph replay when the batch size bucket changes mid-step** (merged 2026-07-21)

Under bursty load, Kestrel would sometimes replay a graph captured for batch 16 on a batch of 12, because the bucket lookup used the batch size from before finished sequences were removed. Outputs for the 4 phantom slots were discarded, but those slots still read freed KV blocks, which produced garbage tokens in roughly 1 of 3,000 requests in my repro. The fix computes the bucket after eviction and asserts the padded size in debug builds. I also added a stress test that randomizes arrivals and completions; it runs 20k steps in the nightly CI job.

**#1519 Sliding-window attention in the paged decode kernel** (merged 2026-08-14)

Models with a 4,096-token attention window were falling back to the slow unpaged path. I added window masking at the block level: skip blocks that sit entirely outside the window, mask inside the one boundary block. Decode for a 7B model at 16k context on an RTX 4090 went from 31 to 52 tokens/s. The reviewer asked whether out-of-window blocks could also be freed early. That is a separate PR I haven't finished.

**#1577 Off-by-one in RoPE frequency scaling for extended context** (merged 2026-09-03)

For models using NTK-aware scaling past 8k tokens, the scaling factor was applied to `dim/2 + 1` frequencies instead of `dim/2`. After the fix, perplexity on a 32k-token excerpt dropped from 9.8 to 7.4, matching the reference implementation. The diff is three lines. Finding it took a week: I dumped the rotary tables from both implementations at every position and diffed them until one column was wrong.

**#1603 Vectorize block allocation in the scheduler** (merged 2026-09-29)

Profiling showed that 18% of host time per step at batch 128 went to a Python loop allocating KV blocks one at a time. I replaced it with a NumPy free list and batched allocation. Step overhead at batch 128 went from 2.3 ms to 1.4 ms, and end-to-end throughput rose 6% on the maintainers' benchmark.

**#1650 Benchmark script reports latency percentiles and KV high-water mark** (merged 2026-10-17)

The existing script reported mean throughput only. Mine adds p50, p90 and p99 for time to first token and time per output token, plus peak allocated KV blocks. The CI performance dashboard runs it now.

**#1688 Chunked prefill** (closed, not merged)

I opened a draft implementing chunked prefill. The maintainers already had a different design in progress that fits their scheduler rewrite, so we closed mine and I reviewed theirs instead. I left 14 comments and 3 led to changes, including a fix for how partial prefills were counted against the token budget. I learned more from that review thread than from writing my own version.

What I took away: most of these wins came from measurement, not cleverness. Three of the five merged fixes started with a benchmark or a tensor diff showing a number that should not have been there.
