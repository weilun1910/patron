---
kind: repo
title: pagoda
url: null
trust: verified
meta: { "languages": { "C++": 47, "Cuda": 39, "Python": 11, "CMake": 3 }, "studentCommits": 412, "totalCommits": 419, "commitShare": 0.98, "stars": 231 }
---

# pagoda

A small LLM inference server written from scratch in C++17 and CUDA. Paged KV cache, continuous batching, a custom paged-attention decode kernel, and an OpenAI-compatible `/v1/completions` endpoint. Llama-architecture models in fp16 on one NVIDIA GPU.

I wrote this to understand where serving throughput actually comes from. It is not a vLLM replacement. It is about 9k lines and you can read all of it.

## Status

Runs end to end for Llama 3.1 8B and Llama 3.2 3B (fp16). Greedy outputs match HuggingFace `transformers` token for token on 194 of 200 test prompts. The other 6 diverge after token 40 or later because of fp16 accumulation order (max logit abs diff 9e-3). Research code, not production software.

## Build

Requires CUDA 12.4+, sm_80 or newer (A100, L4, RTX 30/40 series), CMake 3.26, a C++17 compiler.

```
cmake -B build -DCMAKE_BUILD_TYPE=Release -DPAGODA_ARCH=80
cmake --build build -j
./build/pagoda --model /models/llama-3.1-8b --port 8000 --kv-blocks auto
```

`--kv-blocks auto` reserves 90% of the GPU memory left after weights for KV blocks.

## Design

**Paged KV cache.** KV memory is split into fixed blocks of 16 tokens. Each sequence owns a block table mapping logical blocks to physical ones. Blocks are allocated on demand as a sequence grows and go back to a free list when it finishes. With contiguous per-request preallocation at max length (4,096), measured KV utilization on the benchmark trace was 38%. With paging it is 96%; the waste is the partly filled last block.

**Continuous batching.** The scheduler works at iteration granularity. After every decode step, finished sequences leave and waiting ones join, subject to a token budget (default 8,192 batched tokens per step) and free blocks. Prefill and decode run as separate steps (no chunked prefill yet). When blocks run out, the newest running sequence is preempted and recomputed later.

**Kernels.**
- `paged_attention_decode.cu`: one thread block per (sequence, head). Walks the block table with an online softmax and fp32 accumulation, and uses `cp.async` to prefetch the next KV block.
- Prefill attention: my own tiled kernel. It is 1.9x slower than FlashAttention-2 at 2k context, so prefill-heavy loads suffer.
- Fused RMSNorm, RoPE and SiLU-mul kernels. GEMMs go to cuBLAS (fp16, tensor cores).
- CUDA graphs for decode at batch sizes 1, 2, 4 ... 256, padded up.

**Other.** safetensors loader (mmap), a minimal byte-level BPE tokenizer that reads `tokenizer.json`, temperature and top-p sampling on the GPU, HTTP through cpp-httplib.

## Benchmarks

Hardware: 1x A100 80GB SXM on the Yale HPC cluster, CUDA 12.4. Model: Llama 3.1 8B fp16. Workload: 1,000 requests sampled from a ShareGPT-style trace (mean prompt 212 tokens, mean output 247). For throughput all requests arrive at t=0; for latency, Poisson arrivals. Each number is the median of 3 runs.

Output tokens/s by max concurrent sequences:

| max concurrency | HF transformers, static batch | pagoda | vLLM 0.6.3 |
|---|---|---|---|
| 1   | 34    | 79    | 92    |
| 8   | 230   | 560   | 640   |
| 32  | 610   | 1,780 | 2,050 |
| 64  | 890   | 2,900 | 3,500 |
| 128 | 1,020 | 3,950 | 5,050 |

At 128 concurrent sequences pagoda reaches 78% of vLLM's throughput. Most of the gap is prefill (see Kernels) and host-side scheduling between steps, which costs about 1.1 ms per step at 128.

Latency at 4 req/s Poisson arrivals:

| | p50 TTFT | p99 TTFT | p50 TPOT |
|---|---|---|---|
| pagoda | 44 ms | 380 ms | 13.1 ms |
| vLLM 0.6.3 | 31 ms | 240 ms | 12.4 ms |

Reproduce with `bench/run_throughput.py` and `bench/run_latency.py`. Raw CSVs are in `bench/results/2026-10/`.

## Limitations

- Single GPU. No tensor or pipeline parallelism.
- fp16 only. No quantization yet (fp8 is next).
- No prefix caching, chunked prefill or speculative decoding.
- Llama architecture only. GQA works; MoE does not.
- `/v1/completions` subset only: no logprobs, no `n > 1`.
- FCFS scheduling with no fairness. Under memory pressure one long request can starve others.

## History

- 2026-10-28 - CUDA graphs for decode. +14% throughput at concurrency 32.
- 2026-09-15 - `cp.async` prefetch in the decode kernel. Decode step 11% faster at batch 64.
- 2026-08-02 - Preemption by recompute. No more OOM crashes under load.
- 2026-06-20 - Continuous batching scheduler replaces static batches.
- 2026-05-11 - Paged KV cache and decode kernel. First correct end-to-end generation.
- 2026-03-30 - Static-batch prototype with contiguous KV.

## Contributors

Written by @lfischbach. Thanks to @dkowal for the CMake fix on Ubuntu 24.04 (7 commits).
