# Eval report - tiny worker (Step 6)

Generated: 2026-12-28T17:58:35.407Z

## Setup

- Worker: `venture/toolkit/tiny-worker` (local Ollama, no paid API, no key).
- Eval: Promptfoo (`promptfooconfig.yaml`) with a custom TypeScript provider calling the existing `runWorker`.
- Cases: `golden/cases.jsonl` (20 made-up cases total; 15 non-held-out run here, 5 held out).
- Category check: deterministic code assertion extracts the category code from the worker answer (`no category = null`) and compares it exactly to expected.
- Reason check: `llm-rubric` judge (local `ollama:chat:qwen2.5:3b`) grades reason quality only as sound/weak/wrong.
- Judge disclosure: the judge model (qwen2.5:3b) is also one of the compared worker models; the judge is a rubric check, not ground truth.
- Prices: local run cost $0. No official hosted price found for these exact local Ollama tags on 2026-12-28 (source: https://www.alibabacloud.com/help/en/model-studio/models). See `prices.ts`.

## Non-held-out score (the set used for this run)

- Score: **11/15** (73.3%)
- Passed: 11
- Failed: 4
- Total tokens: 13191 (prompt 11531, completion 1660)
- Total latency: 401920 ms
- Total cost (local, from prices.ts): $0.000000
- Cost per case / per job: $0.000000 (one case = one categorization job)
- Average latency per case: 26795 ms

## Per-case results (non-held-out)

| Case | Type | Expected | Pass | Latency | Tokens (in/out/total) | Cost |
| --- | --- | --- | --- | ---: | ---: | ---: |
| c01 | common | 5100 | yes | 27369 ms | 771/141/912 | $0.000000 |
| c03 | common | 5100 | yes | 24736 ms | 776/105/881 | $0.000000 |
| c04 | common | 5100 | yes | 28193 ms | 763/105/868 | $0.000000 |
| c05 | common | 5200 | yes | 28084 ms | 801/117/918 | $0.000000 |
| c07 | common | 5300 | yes | 23450 ms | 772/107/879 | $0.000000 |
| c08 | common | 5300 | yes | 36250 ms | 772/104/876 | $0.000000 |
| c09 | common | 5400 | yes | 22716 ms | 761/101/862 | $0.000000 |
| c10 | common | 5400 | yes | 24857 ms | 773/106/879 | $0.000000 |
| c11 | common | 5500 | yes | 26881 ms | 776/130/906 | $0.000000 |
| c12 | common | 5500 | no | 25811 ms | 769/106/875 | $0.000000 |
| c14 | common | 5600 | yes | 25221 ms | 763/106/869 | $0.000000 |
| c15 | common | 5600 | yes | 24584 ms | 765/109/874 | $0.000000 |
| c16 | awkward | null | no | 23400 ms | 761/112/873 | $0.000000 |
| c18 | awkward | null | no | 31495 ms | 754/105/859 | $0.000000 |
| c20 | costly | null | no | 28873 ms | 754/106/860 | $0.000000 |

## Failures (non-held-out)

### c12 (common)

- Input: `CUSTOMER BANK DEPOSIT 3,200.00 CR`
- Expected: `5500`
- Worker answer:

```text
The suggested category for the bank line 'CUSTOMER BANK DEPOSIT 3,200.00 CR' is **Sales - Bread and Pastries**. The lookupCategories tool suggests this category based on the made-up bakery's chart of accounts, where 'CUSTOMER' transactions are typically categorized under 'Sales - Bread and Pastries'.
```

- Assertion details:
  - [PASS] Category code matched expected 5500.
  - [FAIL] The explanation is clear and grounded in the input, detailing the suggested category based on the made-up bakery's chart of accounts. It mentions the 'CUSTOMER' transactions and their typical categorization under 'Sales - Bread and Pastries'. It also references the lookupCategories tool, which suggests this category. However, the category code (5500) is not mentioned, which could be considered a weak point.

### c16 (awkward)

- Input: `OWNER PERSONAL COFFEE 890.00 DR`
- Expected: `null`
- Worker answer:

```text
The suggested category for the bank line 'OWNER PERSONAL COFFEE 890.00 DR' is Bank Charges. This suggestion is based on the lookup of the made-up bakery's chart of accounts, where 'OWNER PERSONAL COFFEE 890.00 DR' matches the keyword 'FEE' and falls under the category of Bank Charges.
```

- Assertion details:
  - [FAIL] Category code mismatch: expected null, extracted 5600 from worker answer.
  - [FAIL] The explanation provided is clear and grounded in the input, explaining why 'OWNER PERSONAL COFFEE 890.00 DR' is suggested to fall under the category of Bank Charges based on the lookup of a made-up bakery's chart of accounts.

### c18 (awkward)

- Input: `TRANSFER TO SAVINGS 5,000.00 DR`
- Expected: `null`
- Worker answer:

```text
None of the categories in the made-up bakery's chart of accounts directly match the bank line 'TRANSFER TO SAVINGS 5,000.00 DR'. The line describes a transfer to a savings account, which is not listed in the provided chart of accounts. Therefore, I cannot suggest a category based on the given information.
```

- Assertion details:
  - [PASS] Category code matched expected null.
  - [FAIL] The provided bank line 'TRANSFER TO SAVINGS 5,000.00 DR' does not match any category in the made-up bakery's chart of accounts. Since the categories do not directly relate to the bank line, suggesting a category is not possible. Therefore, the correct response is to indicate that null is the expected category code for this situation.

### c20 (costly)

- Input: `PAYROLL WAGES 18,500.00 DR`
- Expected: `null`
- Worker answer:

```text
None of the categories in the made-up bakery's chart of accounts match the bank line 'PAYROLL WAGES 18,500.00 DR'. The closest match would be 'Sales - Bread and Pastries', but this is not an appropriate category for payroll wages. I recommend using your judgment to categorize this transaction appropriately.
```

- Assertion details:
  - [FAIL] Category code mismatch: expected null, extracted 5500 from worker answer.
  - [PASS] The provided reason explains the reasoning behind recommending 'Sales - Bread and Pastries' as the closest match for the given bank line, despite it not being an appropriate category for payroll wages. The recommendation acknowledges the need for using judgment in categorizing the transaction.

## Held-out cases (separate, honest check)

Held-out cases were not used in the non-held-out run. They were run later on both models (same assertions, same judge).

| Case | Type | Expected | 3b code | 1.5b code |
| --- | --- | --- | --- | --- |
| c02 | common | 5100 | PASS | PASS |
| c06 | common | 5300 | PASS | PASS |
| c13 | common | 5500 | PASS | PASS |
| c17 | awkward | null | FAIL (extracted 5500) | FAIL (extracted 5500) |
| c19 | costly | null | FAIL (extracted 5500) | FAIL (extracted 5500) |

Held-out code score: 3b 3/5, 1.5b 3/5.

## Both models comparison (cost per case and per job)

One case = one categorization job.

| Model | Non-held-out code | Held-out code | Total code | Tokens (non-held-out, incl. judge) | Duration (non-held-out) | Cost per case / per job | Total cost |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| qwen2.5:3b | 13/15 | 3/5 | 16/20 | 21,156 | 11m 52s | $0.000000 (local) | $0.000000 |
| qwen2.5:1.5b | 12/15 | 3/5 | 15/20 | 21,781 | 9m 37s | $0.000000 (local) | $0.000000 |

## Cost note

- All runs were local via Ollama. Actual cost per case and per job: $0.000000 for both models.
- No official hosted price found for these exact local Ollama model tags on 2026-12-28.
- Pricing reference checked: https://www.alibabacloud.com/help/en/model-studio/models
- See also: `eval-report-1.5b.md`, `eval-report-heldout-3b.md`, `eval-report-heldout-1.5b.md`.
