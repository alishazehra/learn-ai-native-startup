# Step 18 cost report (50 made-up jobs, Neon dev, real door)

Date: 2026-12-30. Run: door-direct (real `NativeNeonDsorAdapter` + DSOR door) against Neon **dev** branch, app role `ledger_app` (NOBYPASSRLS) with RLS forced. Fixed seed (42). No paid API. No real customer data.

## What was measured (actual)

- 50 jobs total (fixed seed, counts per kind sum 50).
- Per-job wall time (ms) measured with `performance.now()` around each job.
- Neon rows written measured as delta of `decisions/intents/entries` counts (before/after each job) in company `company-cost-run` (test company; rows cleaned after run, numbers kept).
- DO requests: **0** (door-direct run; no Cloudflare Durable Object invoked). Measured as 0 in this run.

## What was NOT measured (estimated only)

- **Model cost is ESTIMATE ONLY (not measured).** No paid API / no model call in this run. Estimate uses Step 13 token-price assumption (local `qwen2.5:3b` = Rs 0/token, Step 6 local measured $0; treated here as estimate per instruction) x assumed tokens per kind. Never claimed as measured model cost.
- Assumed tokens per kind (estimate): `suggest_category` 120 in / 30 out; `list_transactions` 200 in / 80 out; `record_expense_below_threshold` 300 in / 80 out; `post_above_threshold_approval` 250 in / 60 out; `unclear_ask_owner` 250 in / 80 out; `duplicate_flagged` 350 in / 100 out (two checks in one job).

## Results by kind (50 jobs)

| Kind | Count | Wall ms total | Wall ms avg/job | Decisions rows written | Intents rows written | Entries rows written | DO requests (measured) | Model cost (ESTIMATE) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| list_transactions (read) | 10 | 10296.29 | 1029.63 | 0 | 0 | 0 | 0 | Rs 0.00 (est.) |
| suggest_category (read/rule) | 10 | 3016.81 | 301.68 | 0 | 0 | 0 | 0 | Rs 0.00 (est.) |
| record_expense below threshold | 10 | 18938.88 | 1893.89 | 10 | 10 | 10 | 0 | Rs 0.00 (est.) |
| post above threshold (approval required) | 8 | 7301.14 | 912.64 | 8 | 0 | 0 | 0 | Rs 0.00 (est.) |
| unclear -> ask_owner (pending) | 7 | 13038.80 | 1862.69 | 7 | 7 | 7 | 0 | Rs 0.00 (est.) |
| duplicate flagged (replay) | 5 | 12279.15 | 2455.83 | 10 | 5 | 5 | 0 | Rs 0.00 (est.) |
| **Total** | **50** | **64871.07** | **1297.42** | **35** | **22** | **22** | **0** | **Rs 0.00 (est.)** |

Notes:
- "Duplicate flagged" runs 2 door calls per job (create + same-idempotency replay) => 2 decisions but 1 intent/1 entry per job (idempotency holds). Row counts reflect that.
- "Above threshold" refused before intent side effect => decisions written, no intent/entry.
- "Unclear -> ask_owner" wrote **pending** entries (not posted). Proof rerun (7 jobs, same door path, cleaned): results `["pending","pending","pending","pending","pending","pending","pending"]`, Neon status counts `[{"status":"pending","n":7}]`.
- Read kinds (list/suggest) wrote no Neon rows.

## Comparison to Step 13 cost model

Step 13 (`venture/toolkit/cost-model/`) modelled one **month-close job** (one shop, 300 categorizations + 100 bank matches + 20 exceptions + 4 reports) with guessed runtime Rs 100/job, guessed review 60 min @ Rs 1500/hr, and model Rs 0 (local). Total Rs 1,600/job, contribution at Rs 5,000 = Rs 3,400.

| Item | Step 13 model (guessed unless noted) | Step 18 measured/observed (this run) | Difference / explanation |
|---|---|---|---|
| Job shape | 1 month-close job (424 items) | 50 micro-jobs (list/suggest/record/post/unclear/duplicate) | Different unit of work; not directly comparable. Step 18 measures door operations, not a full month close. |
| Wall time | not modelled as ms; runtime cost Rs 100/job guessed | 64.9s total for 50 door jobs (avg 1.30s/job; range ~0.30s suggest to ~2.46s duplicate) | Measured wall time is real Neon dev HTTP round-trip time (door-direct). Not the same as runtime cost Rs. |
| DB rows written | not modelled | 35 decisions, 22 intents, 22 entries (50 jobs) | Measured. Shows audit/intent/entry writes per kind. |
| DO requests | not modelled | 0 (door-direct; no DO invoked) | Measured for this run only; real DO invocation would add requests/latency. |
| Model cost | Rs 0/token (Step 6 local measured $0; Step 13 labelled measured local) | Rs 0.00 total (**ESTIMATE ONLY**, no model call) | Same numeric result but Step 18 does not claim measurement; treated as estimate per instruction. |
| Review/runtime Rs | runtime Rs 100 guessed; review Rs 1500 guessed | not measured in Rs | Still guessed in cost model; not converted from wall time. |

## Bottom line

- Measured: wall time and Neon row writes per kind (door-direct, Neon dev, 50 jobs). 
- Not measured: model cost (estimate only), DO requests in real DO runtime (0 in this run), rupee runtime/review costs.
- The 50-job run confirms the real door records decisions/intents/entries as expected and idempotency prevents duplicate intent/entry rows.
