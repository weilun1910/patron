# Gemini or OpenAI for Patron: prices, limits and what a switch would take

9 Dec 2026. Research only. No model was called to write this. Ledger numbers come from read-only queries on `llm_calls`, `match_runs` and `profile_runs`.

## The answer

The table ChatGPT quoted matches Artificial Analysis cell for cell, but its "USD per task" is the cost of running Artificial Analysis's own nine benchmarks, which are mostly long agent, coding and science tasks where re-reading cached context is most of the bill, so it says little about Patron's short single calls. Per token, GPT-6.2 Sol costs more than Gemini 4 Hydrogen ($2 and $10 per million input and output tokens against $1.50 and $7.50), so Sol only comes out cheaper if it thinks much less on the same prompt, and nobody has measured that on Patron's prompts. Re-pricing today's ledger, a judge call that costs 6.7 cents on Hydrogen would cost an estimated 3.7 to 9.4 cents on Sol and 15 to 38 cents on Astra, a search that cost 49 cents would cost 28 to 70 cents on Sol and $1.07 to $2.70 on Astra, and a profile build that cost 45 cents would cost 25 to 62 cents on Sol and $1.00 to $2.46 on Astra. Gemini's own Flex and Batch tiers charge half of Hydrogen's standard price, which puts a judge call at 3.4 cents, but Flex targets 1 to 15 minutes per request and is in preview. Switching means a second adapter behind the existing `Ai` interface (an estimated 300 to 500 lines) and, because the answer cache is not keyed by model, a full `npm run seed:fresh` plus the judge and support evals, which cost about $31 at Gemini prices today. Neither provider trains on paid API traffic by default, both keep prompts for abuse monitoring (Google says 55 days, OpenAI says up to 30 days), and neither gives an ordinary account zero retention without approval.

## The estimate at a glance

These are per-unit costs at standard list prices. "Low" and "high" bracket how much OpenAI's models would think and how much of each prompt gets the cached rate. The method is under "Inferred" below.

| Option | One judge call | One search, as run today | One search, nothing cached | One profile build |
|---|---|---|---|---|
| Gemini today: 4 Hydrogen high, 3.8 Flash for fast calls (measured) | $0.067 | $0.49 | $0.77 | $0.45 |
| Same Gemini models on Flex or Batch (half price) | $0.034 | $0.24 | $0.38 | $0.23 |
| GPT-6.2 Sol, GPT-6.1 Terra for fast calls (estimate) | $0.037 to $0.094 | $0.28 to $0.70 | $0.43 to $1.09 | $0.25 to $0.62 |
| GPT-6.2 Astra, GPT-6.1 Terra for fast calls (estimate) | $0.15 to $0.38 | $1.07 to $2.70 | $1.68 to $4.26 | $1.00 to $2.46 |

"As run today" is the 15 searches seeded at 12:29 to 12:42 ET, where 57 of the 130 judge answers came from the cache. "Nothing cached" is what a fresh search with the same mix of calls costs. The profile figure is the average of the 12 builds seeded at 12:09 to 12:17 ET. The 11 sample students averaged 35 cents on Gemini and Felix's larger profile cost $1.65, and the OpenAI figures scale in the same proportion. Using GPT-6 Luna instead of Terra for the fast calls lowers the Sol rows by 3 cents at most.

## Documented

### The Artificial Analysis table is accurate

I read each model's page on artificialanalysis.ai. The per-effort costs are not in the visible page text, which only shows the top effort, but they are in the data the pages ship to the browser. Every cell in ChatGPT's table matches after rounding.

| Effort | GPT-6.2 Sol | Gemini 4 Hydrogen | GPT-6.2 Astra | Gemini 4 Neon |
|---|---|---|---|---|
| Low | 40.6 / $0.184 | 26.9 / $0.367 | 45.7 / $0.662 | 44.1 / $0.882 |
| Medium | 52.4 / $0.406 | 41.1 / $0.798 | 57.0 / $1.618 | 54.9 / $1.905 |
| High | 54.8 / $0.564 | 51.0 / $1.873 | 60.3 / $2.074 | 59.8 / $3.743 |
| Xhigh | 55.6 / $0.648 | 54.1 / $3.160 | 61.8 / $2.521 | 61.5 / $6.445 |
| Max | 57.3 / $1.014 | not offered | 62.2 / $3.998 | not offered |

Hydrogen and Neon have four effort levels, low to xhigh, and no max. Gemini 4 Hydrogen was released on 12 Nov 2026, Gemini 4 Neon on 18 Nov and GPT-6.2 Sol and Astra on 17 Nov.

### What the index is made of

The current version is the Artificial Analysis Intelligence Index v5.0.2. It is four equal categories made of nine evaluations.

- **Knowledge work, 25%.** AA-Briefcase (15%) is multi-week professional projects graded by rubric. AutomationBench-AA (5%) is multi-app workflows through REST APIs. GDP.pdf (5%) is answering questions grounded in long professional PDFs, graded by rubric criteria.
- **Coding, 25%.** FrontierCode-AA 2.0 (15%) and Terminal-Bench 4.1 (10%).
- **Science, 25%.** Terminal-Bench-Science (15%) and CritPt v2 hard subset (10%).
- **General, 25%.** AA-Omniscience (15%), which is 3,000 closed-book knowledge questions scored on accuracy and on not guessing, and HLE-Diamond (10%).

GDP.pdf is the only part that looks like Patron's work of reading a document, finding the evidence and scoring it against criteria, and it is 5% of the index. Half the index is coding and science.

### What "USD per task" means

Artificial Analysis defines it as the "Weighted average cost (USD) per Intelligence Index task". Each evaluation's cost comes from input, cache hit, cache write, reasoning and answer tokens at the provider's list price, divided by its number of tasks and weighted by the evaluation's index weight. Token counts come from the provider's API where available, and cache hit rates use their live measurements of each model's typical hit rate.

Most of that cost is re-reading context, which Patron's calls barely do. For Sol at high, cache reads and writes are $0.345 of the $0.564, reasoning is $0.081 and the answer is $0.120. For Hydrogen at high, cache reads and writes are $1.22 of the $1.87, reasoning is $0.36 and the answer is $0.28. Running the whole index costs $553 for Sol at high and $1,768 for Hydrogen at high.

The useful number on those pages is how many tokens each model generates per task, because that is what drives Patron's bill.

| Effort | Sol | Hydrogen | Astra | Neon |
|---|---|---|---|---|
| Low | 5.98k | 14.1k | 5.22k | 21.7k |
| Medium | 13.7k | 39.4k | 13.2k | 50k |
| High | 20.2k | 85k | 17.8k | 90.2k |
| Xhigh | 24.3k | 154k | 22.2k | 142k |
| Max | 40.4k | none | 41k | none |

On these benchmarks Sol at high generates about a quarter of what Hydrogen at high does. Speed runs the other way: Artificial Analysis measures Sol at about 59 to 63 output tokens a second, Astra at 37 to 39, Hydrogen at 169 to 184 and Neon at 97 to 107.

### API prices per million tokens

Prices are the standard paid tier on 9 Dec 2026. OpenAI's prices are for prompts up to 272K tokens, and longer prompts cost more. None of Patron's prompts come near that.

| Model | Input | Cached input | Cache write | Output (includes thinking) |
|---|---|---|---|---|
| GPT-6.2 Sol | $2.00 | $0.10 | $2.50 (30 min), $5.00 (12 h) | $10.00 |
| GPT-6.2 Astra | $8.00 | $0.40 | $10.00 (30 min), $20.00 (12 h) | $40.00 |
| GPT-6.1 Terra | $1.00 | $0.05 | $1.25 (30 min), $2.50 (12 h) | $5.00 |
| GPT-6 Luna | $0.10 | $0.01 | $0.125 (30 min), $0.25 (12 h) | $0.50 |
| Gemini 4 Hydrogen | $1.50 | $0.075 | none | $7.50 |
| Gemini 4 Neon | $3.00 | $0.15 | none | $15.00 |
| Gemini 3.8 Flash | $0.75, then $1.50 from 1 Jan 2027 | $0.075, then $0.15 | none | $3.75, then $7.50 from 1 Jan 2027 |

- **OpenAI's small fast models.** GPT-6.1 Terra is the closest match to Gemini 3.8 Flash on price, and its index score at low effort (29.4) is close to 3.8 Flash at medium (30.1) and high (30.7). GPT-6 Luna scores 27.9 at max effort and costs a tenth of Terra.
- **Reasoning tokens** are billed as output tokens on OpenAI. They show up as `output_tokens_details.reasoning_tokens` and are included in `output_tokens`. Gemini bills thinking at the output price too, and reports it separately from the visible output.
- **Gemini 3.8 Flash doubles in price on 1 Jan 2027**, and the `PRICES` table in `src/ai/gemini.ts` still has the 2026 price.
- **Embeddings.** `gemini-embedding-2` costs $0.20 per million text tokens. OpenAI's current embedding models are still `text-embedding-3-small` at $0.02 and `text-embedding-3-large` at $0.13.
- **Hydrogen's Contributor tier** costs half the standard price, but it is invite-only and Google uses that traffic to improve its products.

### Discounts each provider offers

- **OpenAI Batch** is 50% off with a 24-hour window, and is not eligible for zero data retention.
- **OpenAI background requests** on GPT-6.2 Sol, GPT-6.2 Astra, GPT-6.1 Terra and GPT-6 Luna are 30% off with a 2-hour window and 40% off with an 8-hour window. This is a public beta in the Responses API.
- **OpenAI Flex** is being wound down, and GPT-6.2 Sol and Astra are not on it.
- **Gemini Batch** is 50% off with a 24-hour turnaround and its own rate limits.
- **Gemini Flex** is also 50% off. It uses the same endpoint with `service_tier` set to `flex`, so it needs no files or polling. Its latency target is 1 to 15 minutes, requests can be preempted when standard traffic spikes, and a request is not moved up to standard when Flex is full. It is in preview, and Hydrogen and 3.8 Flash both support it.

### Whether a repeated long system prompt gets the cached rate on its own

- **OpenAI.** Caching is on by default for prompts of at least 1,024 tokens on GPT-5.6 and later. GPT-6.2 cache reads cost 5% of the input price. Since GPT-5.6, a cache write costs 1.25 times the input price for the default 30 minutes and 2.5 times for 12 hours. In the default implicit mode, a breakpoint sits at the end of the latest user message, and on a miss the whole prefix before it is written at the write rate. In explicit mode you place the breakpoints yourself, and content after the last one is billed at the plain input rate with no write charge. On GPT-6.2, top-level `instructions` in the Responses API are appended after the input and billed at the uncached rate even on a hit, so a reusable system prompt has to go in a leading `developer` message. The prefix also includes the model, `text.format` (the JSON schema) and `reasoning.effort`, so a different schema per call type gets its own cache.
- **Gemini.** Gemini 4 models support implicit caching only, which is automatic. Cached input costs 95% less on Gemini 4 and 90% less on Gemini 3.8 Flash, with no write charge and no storage fee. The minimum is 4,096 input tokens for Hydrogen, Neon and 3.8 Flash. Google advises putting shared content first and keeping `thinking_level`, `tools` and `system_instruction` identical.

### Rate limits

OpenAI's usage tiers go up as soon as total credit purchases reach each threshold, and the docs name no waiting period.

| OpenAI tier | How you get it | Monthly usage limit | Sol, Astra, Terra | Luna |
|---|---|---|---|---|
| Free | Be in an allowed country | $100 | not listed | not listed |
| Build | $5 of credit bought | $500 | 5,000 RPM, 1M TPM | 5,000 RPM, 2M TPM |
| Launch | $100 of credit bought | $5,000 | 10,000 RPM, 4M TPM | 10,000 RPM, 10M TPM |
| Grow | $500 of credit bought | $200,000 | 15,000 RPM, 40M TPM | 30,000 RPM, 180M TPM |

OpenAI applies limits at both the organization and the project level. It counts a request against the tokens-per-minute limit as "the maximum of `max_tokens` and the estimated number of tokens", so a large output allowance uses up the limit before any tokens are generated. The GPT-6.2 model pages mention no organization verification. The reasoning guide says reasoning summaries on the latest models may need it, and Patron doesn't use them.

Gemini's tiers are per project, not per key.

| Gemini tier | How you get it (prepay) | Spend cap | Spend in any rolling 10 minutes |
|---|---|---|---|
| Free | Active project | none | no limit |
| Tier 1 | Billing set up and $5 added | $250 | $10 |
| Tier 2 | $100 added in total | $2,000 | $200 |
| Tier 3 | $1,000 added in total | $20,000 to $100,000+ | $200 |

Going over the 10-minute spend limit returns `429 RESOURCE_EXHAUSTED`. The docs say per-model RPM, TPM and RPD are only shown in AI Studio, and paid tiers can have per-day limits depending on the model. Batch jobs at Tier 1 can queue 3 million tokens for Hydrogen.

### Features the code relies on, and the OpenAI equivalent

| What `src/ai/gemini.ts` does | Gemini today | OpenAI equivalent | Documented on GPT-6.2? |
|---|---|---|---|
| JSON shaped by a schema | `responseMimeType` plus `responseJsonSchema` from zod. Google says output is valid JSON but not guaranteed to match, and it strips `minLength`, `maxLength` and similar keywords. | `text.format` with `type: "json_schema"` and `strict: true` in the Responses API, or `response_format` in Chat Completions. | Yes. Both model pages list `structured_outputs`. The pages don't mention reasoning effort, but both models reject `reasoning.effort: none`, so every call on them reasons. |
| Strict-mode schema rules | Not needed | Every property in `required`, `additionalProperties: false`, an object at the root, and no `allOf`, `not` or `if`. Nullable fields are written as type arrays. | Yes. See the note below on whether Patron's schemas pass. |
| Thinking level | `thinkingConfig.thinkingLevel`. Hydrogen and Neon take low, medium, high or xhigh, with high as the default. 3.8 Flash takes low, medium or high. Neither takes minimal. A numeric `thinkingBudget` override also exists in the code. | `reasoning.effort`. Values depend on the model and can include none, minimal, low, medium, high, xhigh and max. GPT-6.2 rejects none, and OpenAI suggests starting at medium. | Effort yes. There is no token-budget equivalent, only a cap through `max_output_tokens`. |
| Temperature | Passed on summary calls (0.3 and 0.2) | Not accepted. OpenAI's GPT-6.2 guide says to omit `temperature` and `top_p`. | Yes, it has to be dropped. |
| System prompt | `systemInstruction` | A leading `developer` message, so that it can be cached | Yes |
| Fallback chain | Model names per tier, tried in order | The chain logic is provider-neutral, so OpenAI model names could sit in the same chains. | Not applicable |
| Embeddings | `gemini-embedding-2` at 768 dimensions, normalized in code | `text-embedding-3-small` or `-large` with a `dimensions` parameter. The guide's examples use 256 and 1024 and don't name 768. | 768 is not stated. Vectors from different models can't be compared with each other. |
| Errors and quota | Reads `QuotaFailure.quotaId` (PerDay or PerMinute) and `RetryInfo.retryDelay`. Per-day caps reset at midnight Pacific. | A 429 with `rate_limit_error` (`slow_down`) or a request-limit message, billing errors that come back as `insufficient_quota` and should not be retried, 503 `server_is_overloaded`, a `Retry-After` header, and `x-ratelimit-*` headers. No per-day caps are documented for these models. | Yes |
| Token usage | `promptTokenCount`, `candidatesTokenCount`, `thoughtsTokenCount` | `input_tokens` (including cached), `cached_tokens`, `cache_write_tokens`, `output_tokens` (including reasoning), `reasoning_tokens` | Yes |
| Price table | Input and output rates only | Also needs cached-read and cache-write rates | Not applicable |

### Where the text goes (paid API use)

| | Gemini API, paid | OpenAI API |
|---|---|---|
| Used for training | No. The pricing page says "Used to improve our products: No" for every paid model, and the terms say Google doesn't use paid prompts or responses to improve its products. | No by default. Data is "not used to train or improve OpenAI models" unless you opt in. |
| Kept for abuse monitoring | The terms say "for a limited period of time". The usage policy page says 55 days, for detecting Prohibited Use Policy violations and for legally required disclosures. Authorized Google staff may review prompts and outputs that safety systems flag. | "Up to 30 days", longer if the law requires it. |
| Other storage | Implicit caching on Gemini 4 may store evicted prefixes on SSD for up to 12 hours. Search grounding stores data for 30 days. Data "may be stored transiently or cached in any country" where Google has facilities. | The Responses API keeps application state for 30 days by default or when `store` is true. Chat Completions keeps none by default. Prompt caches last 30 minutes, or 12 hours if asked for. Batches are kept until deleted. |
| Zero retention for an ordinary account | Not self-serve. You avoid certain features, and approved projects can be exempted from durable cache storage. Google says to use Vertex AI for guaranteed zero retention. | Not self-serve. Zero retention and modified abuse monitoring need OpenAI's prior approval through sales. |

The unpaid Gemini terms are different: Google uses free-tier content to improve its products, human reviewers may read it, and it tells users not to submit sensitive or personal information. Patron ran on the free tier until billing was turned on this morning, 9 Dec 2026, so calls made before then were under those terms.

### Evidence that cuts the other way

- **Making things up versus declining.** AA-Omniscience counts how often a model answers a question wrong instead of declining. Hydrogen at high does this on 8.7% of the questions it doesn't get right, and Neon at high on 13.9%. For GPT-6.2 Sol it is 60.0% at high and 61.1% at medium, and for Astra 58.1% at high. Sol gets more of the questions right, though: 61.4% at high against Hydrogen's 48.2%. Artificial Analysis describes the measure as the tendency to guess when a model doesn't know a factual answer. These are closed-book questions, so this is not a test of quoting from a document.
- **Document questions.** On GDP.pdf, the closest benchmark to Patron's work, all four models are within a few points: Hydrogen 30.0% at high and 32.8% at medium, Neon 33.4% at high, Sol 28.8% at high and 29.2% at medium, and Astra 28.6% at high. 3.8 Flash scores 22.8% at medium and Terra 25.6% at low.
- **Reports on Sol.** Artificial Analysis's launch article ties Sol's 3-point drop on its coding agent index to "a higher tendency to omit key facts in responses". An 18 Nov 2026 hand-run test by eesel, which sells a competing support product, found Sol invented no company facts in 10 tries. It did add links the tool never returned in 7 of 14 order replies, where GPT-6.1 Sol added none.
- **Speed.** Sol and Astra generate tokens at about a third and a fifth of Hydrogen's speed on Artificial Analysis's measurements. The "Inferred" section below shows what that means against Patron's timeouts.

## Measured from our ledger

All figures leave out cached calls. Costs are what `costFor` in `src/ai/gemini.ts` charged, which is Google's list price with all input at the full rate. Failed calls are recorded with zero tokens.

### Totals since the first call today

| Model | Calls | Succeeded | Input tokens | Visible output | Thinking | Ledger cost |
|---|---|---|---|---|---|---|
| gemini-4-hydrogen | 459 | 431 | 2,853,427 | 282,365 | 2,821,478 | $27.75 |
| gemini-4-neon | 42 | 42 | 164,696 | 23,879 | 230,437 | $4.31 |
| gemini-3.1-flash-lite | 616 | 588 | 1,606,773 | 270,946 | 594,463 | $2.65 |
| gemini-3.8-flash | 259 | 229 | 1,214,190 | 130,499 | 286,997 | $2.48 |
| gemini-3.5-flash-lite | 616 | 554 | 1,598,710 | 201,436 | 46,773 | $1.10 |

The whole ledger adds up to $39.77 over 2,230 uncached calls. That includes free-tier calls, which are priced as if they had been paid. The default spend stop in the code is $45. I didn't open `.env.local` to see whether it is set differently.

### The current setup, per call

These are the paid-tier seed runs today, with Hydrogen at high thinking for the smart calls and 3.8 Flash for the fast calls.

| Call | Model | Calls | Input per call | Output per call | Thinking per call | Cost per call |
|---|---|---|---|---|---|---|
| Judge (`match:judge`) | Hydrogen | 73 | 9,427 | 379 | 6,691 | $0.067 |
| Why lines (`match:explain`) | Hydrogen | 17 | 8,563 | 715 | 7,584 | $0.075 |
| Fixing a why line (`match:explain-fix`) | Hydrogen | 21 | 8,481 | 189 | 4,159 | $0.045 |
| Support check (`match:support`) | 3.8 Flash | 37 | 6,308 | 104 | 0 | $0.005 |
| Extraction (`extract`) | Hydrogen | 44 | 4,344 | 2,178 | 9,323 | $0.093 |
| Extraction (`extract`) | 3.8 Flash | 7 | 1,774 | 958 | 0 | $0.005 |
| Consolidation (`consolidate`) | Hydrogen | 12 | 5,943 | 1,349 | 7,974 | $0.079 |
| Summary (`summary`) | Hydrogen | 12 | 2,114 | 383 | 3,489 | $0.032 |
| Embeddings | gemini-embedding-2 | 14 | 2,318 | none | none | $0.0005 |

A Hydrogen judge call in the search window took 31.7 seconds on average, 51 seconds at the 90th percentile and 108 seconds at the longest.

### A search and a profile build

- **Searches.** The 15 searches between 12:29 and 12:42 ET cost $7.32, or 49 cents each, which matches the `cost_usd` recorded in `match_runs`. Across them, 130 students were judged (8.7 a search on average, 11 at most). 73 of those judge answers were fresh and 57 came from the cache. The searches also made 20 explain calls (one per shortlisted student), 23 explain-fix calls and 41 support calls.
- **Profile builds.** The 12 builds between 12:09 and 12:17 ET made no cache hits and cost $5.46 in total, which matches the `costUsd` recorded in `profile_runs`. That is 45 cents a build on average. The 11 sample students cost between 20 and 43 cents each, and Felix's profile, with 228 evidence items, cost $1.65.

### Reliability since 11:00 today

Out of 810 calls since 11:00, there were no quota or rate-limit (429) errors. 3.8 Flash had 12 timeouts (504, "Deadline expired") between 11:12 and 11:31. At 12:33 there was a one-minute burst across all models: 27 "fetch failed" errors and 7 Hydrogen calls aborted at the timeout.

### What model testing cost today

The judge bake-off cost $10.54 across all models, of which $6.57 was 95 Hydrogen calls. The support-check replays cost $4.04. Before this morning's runs, `docs/running.md` put a `seed:fresh` on the paid settings at about half an hour and roughly $20.

## Inferred

### How the OpenAI estimate was built

I re-priced the exact token counts above. The only things that change are the prices, how much the model thinks and how much of each prompt gets the cached rate.

- **Visible output.** I assumed the same number of visible output tokens as Hydrogen wrote, since the JSON is the same.
- **Thinking, low case.** OpenAI's model thinks a quarter as much as Hydrogen at high. That is the ratio Artificial Analysis measured between Sol at high and Hydrogen at high (20.2k against 85k tokens per task). Sol at medium, which matches Hydrogen at high on the index (52.4 against 51.0), was lower still at 13.7k.
- **Thinking, high case.** OpenAI's model thinks as much as Hydrogen did. Nothing I found rules out more than that on Patron's prompts.
- **Input, low case.** The system prompt gets the 5% cached rate wherever it reaches OpenAI's 1,024-token minimum. That covers the judge (about 1,320 tokens), explain (about 1,090), support (about 1,260) and extract (about 1,530). Consolidate (about 820) and summary (about 550) are too short. Everything else is billed at the plain input rate, which is what explicit caching with a breakpoint after the system prompt would give.
- **Input, high case.** Every input token is billed at the 1.25 times cache-write rate. That is what the default implicit mode charges on a miss for a prompt that is unique each time, like a judge prompt about one student.
- **Fast calls.** These go to GPT-6.1 Terra, with no reasoning tokens in the low case and 1,000 per call in the high case. They come to 1 to 4 cents of a search, against 1.3 cents on Gemini 3.8 Flash.
- **Embeddings** stay on Gemini in every row.

On those assumptions, Sol is cheaper than Hydrogen for a judge call only if it thinks less than about 60 to 70% as much as Hydrogen does on the same prompt. Astra costs more than Hydrogen even with no reasoning at all, because its input price alone makes a 9,400-token prompt cost 6.5 to 9.4 cents.

### Speed

At Artificial Analysis's measured speeds, generating 2,000 to 7,000 tokens for a judge call would take about 35 to 120 seconds on Sol and 55 to 190 seconds on Astra, before time to first token. Today's Hydrogen judge calls average 32 seconds. Patron times out smart calls at 150 seconds, and an interactive call (one a person waits on) gets 45 seconds in total. This only matters if OpenAI's speed on Patron's prompts matches those benchmark medians.

### Whether the limits would slow a search

A search runs about 9 to 11 judge calls. At today's sizes that is roughly 165,000 tokens if all run at once. OpenAI's Build tier allows 1 million tokens and 5,000 requests a minute for Sol and Astra, so one search fits. If `max_output_tokens` were set to the 25,000 OpenAI suggests for reasoning models, each call could count around 34,000 tokens toward the limit before it starts, and about 29 calls in flight would fill 1 million. The code allows at most 8 model calls at once per process (`GEMINI_MAX_CONCURRENT`, default 8).

On Gemini, the Tier 1 limit of $10 in any rolling 10 minutes would be reached by about 13 to 20 searches in 10 minutes, at today's cost of 49 to 77 cents a search. This morning's profile batch spent $5.46 in about 7 minutes, which stays under that limit.

### What switching would involve

- **Code.** `@google/genai` is imported in `src/ai/gemini.ts` alone. The code under `src` imports only the `Ai` and `ScarceMode` types, `ai`, `trackCost` and the error classes from it. The scripts also use limiter helpers like `quotaStatus`, `CHAINS` and `nextPacificMidnight`, which are built around Gemini's per-day quotas. A second provider means moving the provider-neutral parts (cache, ledger, spend stop, limiter, chain planning, `trackCost`) out of the `createGeminiAi` closure and writing an OpenAI adapter for the generate call, usage mapping, error classification, effort mapping and prices. The `openai` package would also need adding. That is an estimated 300 to 500 lines across 3 to 5 files, plus tests.
- **Ledger.** The ledger would need care on two points. OpenAI's `output_tokens` already includes reasoning, and `record()` adds the thinking column to output, so recording both as they come would count reasoning twice. Cached-read and cache-write tokens have their own prices, and `llm_calls` has no columns for them.
- **Schemas.** I converted the judge, explain, fix, support, second-look, extract, consolidate and summary schemas with `toGeminiSchema` and checked them against OpenAI's documented strict-mode rules. All of them already list every property as required, set `additionalProperties: false` and use only supported keywords. This was a static check, not an API test.
- **The cache.** The brief assumed the cache is keyed by prompt and model. It isn't. `cacheKeys` hashes the purpose, system prompt, prompt, schema and temperature, and the model is stored but left out of the key. So a plain `npm run seed` after a switch would replay Gemini's answers, and getting OpenAI answers needs `npm run seed:fresh`. That costs about $17 at Gemini prices with nothing cached, which is 12 profiles at 45 cents plus 15 searches at 77 cents. On Sol it would be an estimated $9.50 to $24, and on Astra $37 to $93.
- **What to re-run after that.** The judge test set in `docs/eval/2026-12-09-judge-models.md` (15 pairs, run twice to check stability), the support-check replay, `npm run eval` against `fixtures/eval/expectations.json`, and a blind grade. Today's Gemini runs of the first two cost $14.58. The blind grades so far used GPT Astra as the grader, which would then be in the same model family as the judge it grades.
- **Embeddings.** Keeping them on Gemini means no re-embedding. Moving them means re-embedding every evidence item and requirement, and re-checking any similarity cut-offs, because vectors from two models can't be compared.

## Still unsure

- **How much GPT-6.2 Sol or Astra would think on Patron's prompts.** This decides whether Sol is cheaper or dearer than Hydrogen, and only a live test on the judge set would settle it. I made no model calls.
- **Which Gemini tier the project is on, and its real per-model limits.** The docs only show those in AI Studio, which needs a sign-in. `.env.example` records 300 RPM and 2 million TPM for Hydrogen on the paid tier, read from AI Studio by whoever wrote it. I couldn't check that.
- **Whether Gemini's implicit cache ever hits on Patron's calls.** The system prompts are under the 4,096-token minimum, but a long shared role section could push a search's judge prompts over it. The code doesn't record `cachedContentTokenCount`, so the ledger can't show hits, and if there are any it overstates Gemini's input cost.
- **OpenAI's Free tier limits for these models.** The rate-limit guide lists the Free tier's $100 monthly limit but no RPM or TPM for Sol, Astra, Terra or Luna.
- **Whether OpenAI's `dimensions` parameter accepts exactly 768.** The embeddings guide only shows 256 and 1024 as examples.
- **Whether OpenAI counts reasoning tokens toward the per-minute limit**, and whether `max_output_tokens` is reserved up front. The guide only mentions `max_tokens`.
- **Which source has the abuse-log period right.** Google's terms say "a limited period" and its usage policy page says 55 days. I took the policy page's number and didn't find a reconciliation.
- **The OpenAI pricing page on openai.com** (https://openai.com/api/pricing/) shows only ChatGPT plan prices, not per-token rates. Every OpenAI price here comes from the developer docs.

## Sources

Artificial Analysis (read 9 Dec 2026):
- https://artificialanalysis.ai/models/gpt-6-2-sol
- https://artificialanalysis.ai/models/gpt-6-2-astra
- https://artificialanalysis.ai/models/gemini-4-hydrogen
- https://artificialanalysis.ai/models/gemini-4-neon
- https://artificialanalysis.ai/models/gemini-3-8-flash
- https://artificialanalysis.ai/models/gpt-6-1-terra
- https://artificialanalysis.ai/models/gpt-6-luna
- https://artificialanalysis.ai/methodology/intelligence-benchmarking
- https://artificialanalysis.ai/articles/openai-has-the-2-model-in-the-intelligence-index-with-the-release-of-gpt-6-2-astra-and-gpt-6-2-sol

OpenAI developer docs:
- https://developers.openai.com/api/docs/pricing
- https://developers.openai.com/api/docs/models/gpt-6.2-sol
- https://developers.openai.com/api/docs/models/gpt-6.2-astra
- https://developers.openai.com/api/docs/guides/latest-model/gpt-6.2-astra.md
- https://developers.openai.com/api/docs/guides/prompt-caching
- https://developers.openai.com/api/docs/guides/reasoning
- https://developers.openai.com/api/docs/guides/structured-outputs
- https://developers.openai.com/api/docs/guides/rate-limits
- https://developers.openai.com/api/docs/guides/batch
- https://developers.openai.com/api/docs/guides/error-codes
- https://developers.openai.com/api/docs/guides/embeddings
- https://developers.openai.com/api/docs/guides/your-data

Google Gemini API docs (the ai.google.dev/gemini-api/docs pages now redirect to aistudio.google.com/docs):
- https://aistudio.google.com/docs/pricing
- https://aistudio.google.com/docs/rate-limits
- https://aistudio.google.com/docs/caching
- https://aistudio.google.com/docs/flex-inference
- https://aistudio.google.com/docs/structured-output
- https://aistudio.google.com/docs/thinking
- https://aistudio.google.com/docs/terms
- https://aistudio.google.com/docs/usage-policies
- https://aistudio.google.com/docs/zdr

Other:
- https://www.eesel.ai/blog/gpt-6-2-sol-review (vendor-written, small hand-run test)

Patron files read: `src/ai/gemini.ts`, `src/db/schema/core.ts`, `src/db/schema/matching.ts`, `src/db/schema/profile.ts`, `src/match/pipeline.ts`, `src/match/prompts.ts`, the profile modules' schemas, `.env.example`, `docs/running.md`, `docs/architecture.md`, `docs/eval/2026-12-09-judge-models.md`, `docs/eval/2026-12-09-support-check.md`, `docs/eval/2026-12-09-blind-grade-2.md`.
