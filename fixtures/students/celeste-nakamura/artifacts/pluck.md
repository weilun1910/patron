---
kind: repo
title: pluck
url: null
trust: verified
meta: { "languages": { "Python": 91, "Jinja": 5, "Shell": 4 }, "studentCommits": 286, "totalCommits": 318, "commitShare": 0.9, "stars": 61, "liveUsers": 41 }
---

# pluck

Pull structured fields out of messy PDFs (invoices, contracts, bills of lading) with an LLM, a schema and a validator that refuses to guess.

pluck started as a throwaway script for a client engagement on carrier invoices. It's now what our consulting club uses whenever a client hands us a folder of PDFs and wants a spreadsheet. As of October 2026 the shared deployment has 41 distinct users.

It is review-first by design. Every extracted field carries a source page and a validation status, and anything that fails validation goes to an exception CSV for a human instead of being filled in with a confident wrong number.

## Quickstart

```bash
git clone <repo> && cd pluck
python -m venv .venv && source .venv/bin/activate
pip install -e ".[ocr]"          # [ocr] pulls in tesseract bindings for scans
export PLUCK_API_KEY=...          # any OpenAI-compatible or Gemini endpoint
pluck run --schema schemas/carrier_invoice.yaml ./invoices/ --out out.csv
```

Output: `out.csv` (one row per document), `exceptions.csv` (fields that failed validation, with the reason) and `trace.jsonl` (prompt, raw response and page numbers for every call).

## How it works

1. **Text.** `pdfplumber` for text PDFs. If a page has under 40 characters of text, it's treated as a scan and goes through tesseract.
2. **Page selection** (v0.4+). Only pages that match the schema's `anchors` (for example "invoice", "amount due", "remit to") are sent. Continuation pages are kept when a table header repeats or the page says "continued" (v0.5 fix, see changelog).
3. **Extraction.** One call per document with the schema rendered into the prompt (`templates/extract.j2`) and JSON mode on. Each field in the schema has a description, a type and an optional enum.
4. **Validation.** Totals must equal the sum of line items within $0.01, dates must parse and sit within 400 days of today, MC numbers must be 6 to 7 digits. A failure triggers one retry with the validator's message in the prompt. A second failure goes to `exceptions.csv`.

## Evals

`evals/` has 200 hand-labeled documents: 120 carrier invoices, 50 commercial contracts and 30 bills of lading. Two club members and I labeled them in January 2026, with every disagreement settled by a third read. In April I added 25 multi-page documents after a live demo failed on one (see v0.5).

Metric: field-level exact match after normalization (whitespace, currency symbols, date format). Run `pluck eval --set evals/v2` to reproduce.

| version | date | change | field accuracy | cost / doc | median latency |
|---|---|---|---|---|---|
| v0.1 | 2026-01-11 | plain prompt, large model | 79.4% | $0.041 | 9.8s |
| v0.2 | 2026-01-25 | schema with field descriptions and enums | 86.1% | $0.043 | 10.1s |
| v0.3 | 2026-02-08 | validators and one retry | 91.7% | $0.047 | 12.6s |
| v0.4 | 2026-03-01 | page selection, switch to flash-tier model | 92.3% | $0.012 | 4.2s |
| v0.5 | 2026-04-19 | keep continuation pages, eval set v2 (225 docs) | 93.8% | $0.013 | 4.4s |

By document type on v0.5: text PDFs 97.2%, scans 89.5%, phone photos 71.0%.

v0.4 is the change I'm proudest of and also the one that bit me. Sending only the relevant pages cut cost by about 74% and accuracy went up, because the model stopped reading terms and conditions as line items. It also silently dropped page 2 of multi-page tables, which my eval set at the time didn't contain.

## Known failure modes

- **Phone photos** at an angle or in bad light. 71% is not good enough to trust, so the club's default config routes photos straight to `exceptions.csv`.
- **Several invoices in one PDF.** pluck assumes one document per file. Splitting is on the roadmap.
- **Handwritten amounts** on bills of lading. Usually caught by the total check, not always.
- **Contracts with amendments.** It extracts the original term and misses a renewal date changed in an amendment about a third of the time.
- **Currency.** Canadian carriers who write "$" mean CAD. There's a `currency_hint` field per carrier, but you have to set it.

## Changelog

- **2026-10-04** v0.6. Batch mode for folders over 500 files, resumable from `trace.jsonl`.
- **2026-06-14** Per-source config (`currency_hint`, `known_layout`, `continues_on_next_page`) for carriers and insurers, from two club engagements.
- **2026-04-19** v0.5. Keep continuation pages. Added 25 multi-page docs to the eval set.
- **2026-03-22** OCR fallback for scanned pages (@dpereira).
- **2026-03-01** v0.4. Page selection and flash-tier default.
- **2026-02-08** v0.3. Validators, retry, `exceptions.csv`.
- **2026-01-25** v0.2. YAML schemas.
- **2026-01-11** v0.1. First version that wasn't a notebook.

## Contributors

- @cnakamura: 286 commits. Extraction pipeline, validators, eval harness, page selection, batch mode.
- @dpereira: 21 commits. Tesseract fallback and scan detection.
- @mfeldstein: 11 commits. Docs and the contract schema example.

MIT licensed. Don't put client documents in issues. Use the redaction script in `scripts/redact.py` first.
