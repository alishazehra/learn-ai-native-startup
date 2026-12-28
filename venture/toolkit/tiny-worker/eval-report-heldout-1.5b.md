# Eval report - tiny worker held-out (Step 6)

Model: qwen2.5:1.5b (local Ollama, ). Judge: ollama:chat:qwen2.5:3b (reason only).
Cases: 5 held-out only (c02,c06,c13,c17,c19). Same assertions as non-held-out runs.

## Scores (separated)
- Code-assertion (category): 3/5 pass, 2 fail
- Judge (reason, qwen2.5:3b): 5/5 pass, 0 fail
- Overall (both must pass): 3/5

## Per-case
| Case | Type | Expected | Code | Judge |
|---|---|---:|:---:|:---:|
| c02 | common | 5100 | PASS | PASS |
| c06 | common | 5300 | PASS | PASS |
| c13 | common | 5500 | PASS | PASS |
| c17 | awkward | null | FAIL | PASS |
| c19 | costly | null | FAIL | PASS |

## Code failures

### c17 (awkward) expected null
- Code reason: Category code mismatch: expected null, extracted 5500 from worker answer.
- Worker answer:
`
The suggested category for the bank line 'CUSTOMER REFUND SOURDOUGH 350.00 DR' is "Sales - Bread and Pastries" (code 5500). This category is matched by the keyword "CUSTOMER" and is a subcategory of "Sales - Bread and Pastries" in the made-up chart of accounts for a bakery. The reason is that the bank line is related to a customer refund for sour dough, which falls under the category of sales revenue from bread and pastries.
`

### c19 (costly) expected null
- Code reason: Category code mismatch: expected null, extracted 5500 from worker answer.
- Worker answer:
`
The suggested category for the bank line 'CITY TAX AUTHORITY SALES TAX 24,000.00 DR' is "Sales - Bread and Pastries" (code 5500). This category is matched by the keyword "SALE" and is the most appropriate for a sales tax related to bread and pastries.
`
