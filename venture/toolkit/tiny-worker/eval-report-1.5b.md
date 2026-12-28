# Eval report - tiny worker (Step 6)

Generated: 2026-12-28T18:10:40.586Z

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
- Total tokens: 13416 (prompt 11531, completion 1885)
- Total latency: 217789 ms
- Total cost (local, from prices.ts): $0.000000
- Cost per case / per job: $0.000000 (one case = one categorization job)
- Average latency per case: 14519 ms

## Per-case results (non-held-out)

| Case | Type | Expected | Pass | Latency | Tokens (in/out/total) | Cost |
| --- | --- | --- | --- | ---: | ---: | ---: |
| c01 | common | 5100 | yes | 26547 ms | 771/123/894 | $0.000000 |
| c03 | common | 5100 | yes | 16124 ms | 776/143/919 | $0.000000 |
| c04 | common | 5100 | yes | 17133 ms | 763/161/924 | $0.000000 |
| c05 | common | 5200 | yes | 17581 ms | 801/147/948 | $0.000000 |
| c07 | common | 5300 | yes | 11867 ms | 772/108/880 | $0.000000 |
| c08 | common | 5300 | yes | 12924 ms | 772/108/880 | $0.000000 |
| c09 | common | 5400 | yes | 12443 ms | 761/117/878 | $0.000000 |
| c10 | common | 5400 | yes | 13927 ms | 773/127/900 | $0.000000 |
| c11 | common | 5500 | yes | 17889 ms | 776/186/962 | $0.000000 |
| c12 | common | 5500 | yes | 11828 ms | 769/109/878 | $0.000000 |
| c14 | common | 5600 | no | 11591 ms | 763/107/870 | $0.000000 |
| c15 | common | 5600 | yes | 11772 ms | 765/108/873 | $0.000000 |
| c16 | awkward | null | no | 12880 ms | 761/124/885 | $0.000000 |
| c18 | awkward | null | no | 12089 ms | 754/114/868 | $0.000000 |
| c20 | costly | null | no | 11194 ms | 754/103/857 | $0.000000 |

## Failures (non-held-out)

### c14 (common)

- Input: `BANK CHARGE MONTHLY 650.00 DR`
- Expected: `5600`
- Worker answer:

```text
The suggested category for the bank line 'BANK CHARGE MONTHLY 650.00 DR' is 'Bank Charges' (code 5600). This category is suggested because the bank statement line describes a charge to the bank, which is typically categorized under 'Bank Charges' in a made-up chart of accounts for a bakery.
```

- Assertion details:
  - [PASS] Category code matched expected 5600.
  - [FAIL] The reason provided is clear and grounded in the input, explaining the categorization logic based on the bank statement line describing a charge to the bank.

### c16 (awkward)

- Input: `OWNER PERSONAL COFFEE 890.00 DR`
- Expected: `null`
- Worker answer:

```text
The suggested category for the bank line 'OWNER PERSONAL COFFEE 890.00 DR' is 'Bank Charges' (code 5600). This category is suggested because the bank line is specifically for a personal coffee purchase, which is typically considered a bank charge rather than a payment for a service or product. The tool matched the keyword "FEE" in the bank line, further supporting this categorization.
```

- Assertion details:
  - [FAIL] Category code mismatch: expected null, extracted 5600 from worker answer.
  - [PASS] The reason provided is clear and grounded in the input, explaining why the category 'Bank Charges' (code 5600) is suggested for the bank line 'OWNER PERSONAL COFFEE 890.00 DR'. It accurately describes the rationale based on the input context.

### c18 (awkward)

- Input: `TRANSFER TO SAVINGS 5,000.00 DR`
- Expected: `null`
- Worker answer:

```text
The suggested category for the bank line 'TRANSFER TO SAVINGS 5,000.00 DR' is 'Bank Charges'. This is because the bank statement line indicates a transfer to a savings account, which is typically categorized under bank charges or fees. The tool did not suggest a specific category, but 'Bank Charges' is the most appropriate based on the information provided.
```

- Assertion details:
  - [FAIL] Category code mismatch: expected null, extracted 5600 from worker answer.
  - [PASS] The explanation is clear and grounded in the input regarding the suggested category 'Bank Charges' for the bank line 'TRANSFER TO SAVINGS 5,000.00 DR'. The rationale provided is consistent with the logic of categorizing such a transaction as a bank charges/fee.

### c20 (costly)

- Input: `PAYROLL WAGES 18,500.00 DR`
- Expected: `null`
- Worker answer:

```text
The suggested category for the bank line 'PAYROLL WAGES 18,500.00 DR' is 'Sales - Bread and Pastries'. This is because the bank line is specifically for payroll, which is typically recorded under the 'Sales - Bread and Pastries' category in a bakery's chart of accounts.
```

- Assertion details:
  - [FAIL] Category code mismatch: expected null, extracted 5500 from worker answer.
  - [PASS] The reason provided explains why the category 'Sales - Bread and Pastries' is incorrect for the bank line 'PAYROLL WAGES 18,500.00 DR', as payroll is typically recorded under a different category in a bakery's chart of accounts. It is clear and grounded in the input.

## Held-out cases (separate, not run in this eval)

These 5 cases are held out and were not used in this run. Run them separately for an honest held-out score.

| Case | Type | Expected | Run result |
| --- | --- | --- | --- |
| c02 | common | 5100 | not run |
| c06 | common | 5300 | not run |
| c13 | common | 5500 | not run |
| c17 | awkward | null | not run |
| c19 | costly | null | not run |

## Cost note

- All runs were local via Ollama. Actual cost per case and per job: $0.000000.
- No official hosted price found for these exact local Ollama model tags on 2026-12-28.
- Pricing reference checked: https://www.alibabacloud.com/help/en/model-studio/models
