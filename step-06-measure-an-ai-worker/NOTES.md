Defense Video Link 1: [https://youtu.be/vZYw23W0QyQ?feature=shared] (unlisted video)

Done when: golden/cases.jsonl has 20 made-up bank lines (15 common, 3 awkward, 2 costly to get wrong, 5 held out) with expected categories set by me; Promptfoo runs my tiny worker on both models, category checked in code and reason judged by rubric; eval-report.md shows score, failures, held-out score separately, and cost per case and per job; NOTES.md says which model I choose and why; defence 1 recorded and linked at the top.

## Golden set (Instruction 2)

- Wrote `venture/toolkit/tiny-worker/golden/cases.jsonl` on 2026-12-28: 20 made-up bank lines (15 common, 3 awkward, 2 costly to get wrong), with 5 marked held out (c02, c06, c13, c17, c19). No real customer data.
- Expected answers are the chart-of-accounts codes `5100` to `5600`, or `null` where none of the six categories fits (c16 to c20).
- **Accountant check:** a qualified accountant checked all 20 expected answers today (2026-12-28). All correct, none changed. I set the expected answers with a second AI first, then the accountant confirmed all 20.
- **Money rule for the whole step:** no paid API, no API key, no paid model. Local Ollama only (`qwen2.5:3b` compared with the cheaper `qwen2.5:1.5b`); actual local cost is $0.

## Final results (3b vs 1.5b)

| Model | Non-held-out code (15) | Non-held-out judge (15) | Held-out code (5) | Held-out judge (5) | Total code (20) | Tokens (non-held-out, incl. judge) | Duration (non-held-out) | Cost |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| qwen2.5:3b | 13/15 | 12/15 | 3/5 | 4/5 | 16/20 | 21,156 | 11m 52s | $0 (local) |
| qwen2.5:1.5b | 12/15 | 14/15 | 3/5 | 5/5 | 15/20 | 21,781 | 9m 37s | $0 (local) |

- **Decision:** keep `qwen2.5:3b`. It scored better on the code check (16/20 vs 15/20), which is the check I trust. Both run local at $0, so the smaller model is not cheaper in real money here.
- **Failure pattern:** the hard cases were `null` cases and keyword traps. Both models forced a category when the right answer was `null` (refund, sales tax, payroll/transfer/personal cases). `c16` was a keyword trap (`COFFEE` contains `FEE` and got mapped to Bank Charges). `c17`/`c19` were refund/sales-tax cases that got pulled toward Sales.
- **Judge:** the judge (`qwen2.5:3b`, same family as the worker) was unreliable. It sometimes passed bad category reasons and sometimes failed good ones (including contradictory pass/fail text). I used it only for reason quality, not for category correctness.
- **c20 extractor note:** recorded, not fixed. The worker answer mentioned "Sales - Bread and Pastries" as a "closest match" for a payroll line (expected `null`), so the code extractor picked up `5500`. I did not change the worker, the expected answer, or the assertion after measuring.
- **Limit:** expected answers were set by me with a second AI first, then a qualified accountant checked all 20 on 2026-12-28 (all correct, none changed).

## Gilsdorf grades

| Dimension | Grade | Evidence |
| --- | ---: | --- |
| Correctness | 7 | Eval ran both models on 15 non-held-out + 5 held-out cases; code score 16/20 (3b) vs 15/20 (1.5b); accountant confirmed all 20 expected answers. Loses marks: judge noise, c20 extractor issue, no list-price cost. |
| Safety | 8 | Made-up data, local only, no key, no real customer data. |
| Clarity | 8 | Clear table and decision; no quality bar set before the run. |

## Second AI review

| Finding | My decision |
| --- | --- |
| No human expert checked the expected answers | Done now: qualified accountant checked all 20 on 2026-12-28 (all correct, none changed). |
| Add list-price cost | Accept. I will add list-price cost next. |
| Set a quality bar before next run | Accept. I will set a quality bar before the next run. |
| Judge is only a hint; code is evidence | Accept. |
| Fix the extractor after seeing c20 | Reject. I recorded it and did not change the ruler after measuring. |
| Add defence video link | Accept. I will paste the video link myself. |

## Practice questions

Practice questions score 10/10, no misses. I solved alone before opening answers.

My answers (for checking):
1. B
2. D
3. A, C
4. B
5. D
6. A
7. C
8. D
9. C
10. A

**Q: What is a golden set?**  
A: A small list of test cases with the right answers written down before I run the worker. I use it to measure, not to guess.

**Q: What does "held-out" mean?**  
A: Some cases are kept aside and not used while I am changing things. They show a more honest score.

**Q: Why use a code check and a judge?**  
A: Code is best when the answer can be checked exactly, like a category code. A judge is only for softer things like whether the reason makes sense.

**Q: Why was the small model not cheaper?**  
A: Both models ran on my computer with Ollama, so both cost $0. The smaller one was not better on the real code score either.

**Q: Why were the `null` cases hardest?**  
A: The worker wanted to pick a category even when none fit. It got tricked by keywords like `FEE`, `SALE`, and `CUSTOMER`.

**Q: Who set the expected answers?**  
A: I set them with a second AI first, then a qualified accountant checked all 20 on 2026-12-28. All correct, none changed.

## My reflection

What I learned: measuring is better than feeling, code check is evidence and judge is only hint.
What was hard: null cases, worker forced category by keyword like COFFEE and SALE. I recorded failures and did not change ruler after measuring.
What I will learn next: how to stop keyword traps and make worker say no category when none fits.
