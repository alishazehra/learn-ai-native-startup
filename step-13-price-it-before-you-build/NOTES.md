Done when: cost model in TypeScript with passing tests, first price from interview spend, Contribution I for one customer, line that matters most named with test, every assumption labelled.

# Step 13 notes

## Status

Done. Date: 2026-12-29. Decisions made by me. No commit.

## My decisions (before research)

- First price: Rs 5,000 per month per shop (proposed). Anchored on interviewees paying Rs 3,000 to Rs 7,000 today (quoted).
- Partner review: 60 minutes per shop per month (guessed planning estimate, not verified).
- Reviewer hourly cost: Rs 1,500 per hour (guessed assumed cost, not verified market data).

## What we did

- Created `venture/toolkit/cost-model/SPEC.md` (my spec): one job = one month of books closed for one small shop. Kinds of work: categorizing transactions, matching bank lines, chasing exceptions, preparing month reports. Each with items per job, tokens in/out per item, model name. Runtime per job. Review minutes and reviewer hourly cost. Prices in one object (date read 2026-12-29). Local Ollama qwen2.5:3b from Step 6, model cost Rs 0 measured local. Tokens per item from Step 6 eval report where available (categorizing ~769 in / 111 out measured avg), else guessed. Items per job guessed (300/100/20/4). Runtime cost guessed Rs 100/job. Three tests specified.
- Wrote `model.test.ts` from SPEC first. Ran tests first: 3 failed (module not found, `./model.js` missing) — failing-first evidence.
- Wrote `model.ts` until tests passed. Used existing vitest setup (same pattern as `venture/toolkit/match-bank-line`), no paid API, no new paid packages.
- Created `venture/docs/first-price.md`: first price Rs 5,000 per result (one closed month), anchored on interview spend (INT-01 Rs 5,000, INT-02 Rs 4,000, INT-04 Rs 3,000, INT-05 Rs 6,000, INT-06 Rs 7,000 quoted; INT-03 paid nobody but 20 hours quoted). Contribution I calculated. Sensitivity table (half/double) for price, review minutes, reviewer hourly cost, runtime, items. Every assumption labelled measured/quoted/guessed.
- Added decision log row (price decision, options Rs 3,500 / Rs 5,000 / Rs 7,000).

## Model result / contribution

- Model cost: Rs 0 (measured local, Step 6).
- Runtime: Rs 100 (guessed).
- Review: 60 min x Rs 1,500/hr = Rs 1,500 (guessed/guessed).
- Total job cost: Rs 1,600.
- Price: Rs 5,000 (proposed, quoted anchors).
- Contribution I (one customer, one month): Rs 3,400.

## Sensitivity finding

Line that matters most: **review minutes x reviewer hourly cost**. It is 93.75% of total cost and swings contribution by Rs 1,500 when doubled/halved. Model cost is Rs 0 local now (items sensitivity has no effect until a paid model is used). Test: time partner review on first real pilot month; ask next interviewees what they pay and how long checking takes.

## Gilsdorf grades

| Dimension | Grade | Evidence |
| --- | ---: | --- |
| Correctness | 8 | SPEC written before code; 3 tests failed first (module missing) then 3/3 passed. Model computes sum-of-parts, negative contribution, and review-only sensitivity. Contribution and sensitivity table match model math. |
| Safety | 9 | No personal details, no secrets, no customer data. No paid API. Interview facts quoted by ID only. |
| Clarity | 8 | Every assumption labelled measured/quoted/guessed. Price anchored to INT IDs. Limitation stated (guesses, no accepted customer yet). |

## What I would do differently

I would measure real review minutes on a sample close before trusting the 60-minute guess.

## Practice

Practice: 10/11
Answers: 1 A, 2 B and D, 3 C, 4 B, 5 A, 6 C, 7 D, 8 B, 9 C, 10 A, 11 B
Missed: Q11, correct A, measured quoted guessed labels.

## Reflection

I learned review time is biggest cost.
Hard part labelling guesses honestly.
Next measure review minutes in pilot.