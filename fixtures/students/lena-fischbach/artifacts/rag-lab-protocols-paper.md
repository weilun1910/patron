---
kind: document
title: Retrieved but Not Used - Where RAG Fails on Laboratory Protocol QA
url: null
trust: document
meta: { "venue": "Workshop on Evaluating Retrieval-Augmented Systems (ERAS 2026)", "published": "2026-07-18", "pages": 6, "authors": 4, "format": "PDF" }
---

Retrieved but Not Used: Where RAG Fails on Laboratory Protocol QA

Lena Fischbach, Tomas Varga, Ifeoma Adeyemi, Harriet Lindqvist
Department of Computer Science, Yale University

Abstract

Retrieval-augmented generation (RAG) is usually evaluated end to end, which hides whether an error comes from retrieval or from generation. We introduce LabProtoQA, 1,240 questions over 312 wet-lab protocols with annotated gold passages, and an evaluation harness that attributes each wrong answer to a failure stage. Across three retrievers and three open generators, hybrid retrieval reaches 0.91 recall@5, yet the best system answers only 66% of questions correctly. In 47% of wrong answers the gold passage was in the model's context. Failures concentrate on numeric questions and on tables split across chunk boundaries. Table-aware chunking improves numeric accuracy by 7.9 points, and a quote-then-answer prompt adds 4.2 points for the largest model but little for the smallest.

1 Introduction

Labs increasingly ask whether an assistant can answer questions like "how long is the second wash in this ChIP protocol?" from their own documents. Retrieval quality is easy to measure and usually improves first. We ask how much of the remaining error is retrieval at all.

2 Dataset

LabProtoQA contains 312 protocols: 188 from the internal wikis of four Yale research groups (used with permission) and 124 public protocols. Two annotators wrote 1,240 questions and marked the minimal gold span for each. Question types are numeric values with units (38%), step order (27%), reagent identity (22%) and safety (13%). A third annotator validated a 20% sample; 96% of gold spans were accepted unchanged.

3 Method

Retrieval. We compare BM25, a dense retriever (e5-large-v2) and a hybrid using reciprocal rank fusion. Protocols are split into 512-token chunks with 64-token overlap. The top 5 chunks go into the prompt.

Generation. Llama 3.1 8B Instruct, Qwen2.5 32B Instruct and Llama 3.1 70B Instruct, greedy decoding, one shared prompt template.

Scoring. Numeric answers are scored by exact match after unit normalization. Other answers are scored by an LLM judge, validated against 300 human labels (Cohen's kappa 0.82).

Error attribution. Each wrong answer is labeled automatically and then checked by hand: retrieval miss (no gold span in context), boundary split (gold span only partly in context), present but ignored (gold span in context, answer unrelated to it), misread (answer drawn from the gold passage but wrong, typically a number or unit), or other.

4 Results

Table 1. Recall@5 and answer accuracy.

| Retriever | Recall@5 | 8B | 32B | 70B |
|---|---|---|---|---|
| BM25 | 0.78 | 0.49 | 0.58 | 0.61 |
| Dense | 0.84 | 0.51 | 0.60 | 0.63 |
| Hybrid | 0.91 | 0.53 | 0.62 | 0.66 |
| Oracle (gold passage only) | 1.00 | 0.61 | 0.71 | 0.74 |

Even with only the gold passage in context, the 70B model reaches 0.74. Raising recall from 0.78 to 0.91 is worth 5 points; the gap from hybrid to oracle is 8 more, and the gap from oracle to perfect is 26.

Table 2. Error attribution, hybrid retriever with 70B (n = 422 wrong answers).

| Failure stage | Share |
|---|---|
| Retrieval miss | 24% |
| Boundary split | 18% |
| Present but ignored | 26% |
| Misread | 21% |
| Other | 11% |

Boundary splits are almost all tables and numbered step lists cut across chunks. Misreads are mostly numeric: the model copies a concentration from the neighboring row or drops a unit.

Interventions. Table-aware chunking, which keeps tables and numbered step lists inside one chunk, raises numeric accuracy from 0.52 to 0.60 (+7.9 points) and overall accuracy by 3.1 points with the 70B model. A quote-then-answer prompt, which asks the model to copy the supporting sentence before answering, adds 4.2 points for 70B and 1.0 for 8B. As a reference, putting the whole protocol into a 32k context with 70B scores 0.69, above hybrid RAG but at roughly 9x the prompt tokens.

5 Limitations

The benchmark covers one domain and English only, and 61% of protocols come from four groups whose writing conventions may not generalize. The LLM judge agrees well with humans overall but may favor longer answers on safety questions, where agreement was lowest (kappa 0.71). We test three open generators and do not evaluate retrievers fine-tuned on protocol text. Automatic error labels were corrected by hand on 18% of cases, so Table 2 carries some annotator judgment.

6 Conclusion

On this task, better retrieval is no longer the main lever. Most remaining errors happen after the right text is already in context, so evaluations should report stage-level attribution and not just end-to-end accuracy.

Author contributions

L.F. designed and built the evaluation harness (retrieval, generation, judging and error-attribution pipeline), ran all experiments, performed the error analysis, and wrote Sections 3 to 5. T.V. and I.A. wrote the questions, marked the gold spans and validated the judge labels. H.L. supervised the project and edited the paper. The harness and the public portion of LabProtoQA will be released with the camera-ready version.
