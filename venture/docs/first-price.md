# First price (Step 13, updated Step 15)

Date: 2026-12-29. Currency: PKR (Rs). Every number is labelled **measured**, **quoted**, or **guessed**.

## Job definition

One job = one month of books closed for one small shop (1 shop, independent retailer). (planning definition)

## First price (updated after real outreach)

- **Original proposed price:** Rs 5,000 per closed month — **proposed by me** (2026-12-29), anchored to interview spend. **Unvalidated: zero acceptance at Rs 5,000.**
- **New proposed price (my decision, 2026-12-29):** Rs 7,000 per closed month. Reason: measured review time (3h 20m) makes Rs 5,000 margin too thin; Rs 7,000 keeps positive contribution at measured review time.
- **How original anchor was set (quoted interview spend):**
  - INT-01: paid Rs 5,000 for part-time bookkeeper (quoted).
  - INT-02: paid accountant Rs 4,000 (quoted).
  - INT-04: paid part-time bookkeeper Rs 3,000 (quoted).
  - INT-05: paid bookkeeper Rs 6,000 monthly (quoted).
  - INT-06: paid accountant Rs 7,000 (quoted).
  - INT-03: paid nobody but spent 20 hours doing own books (quoted).
- **Real outreach result (2026-12-29, anonymized):** 6 shops approached (4 known, 2 strangers). 3 interested, 2 declined, 1 requested details, 1 agreed to discuss payment, 0 paid pilots. Strangers cautious: one liked pending feature, other wants proof of accuracy. Two shops quoted Rs 3,000 as what they would pay (quoted outreach, anonymized; names kept outside repo). No paid pilot at Rs 5,000.
- **Status:** Rs 5,000 unvalidated (zero acceptance). Rs 7,000 proposed but not yet accepted.

## Cost model output (one customer, one month) — updated with measured review time

| Line | Amount (Rs) | Label |
| --- | ---: | --- |
| Model cost (qwen2.5:3b local Ollama, all work kinds) | 0 | measured (Step 6 eval: $0.000000 actual local cost per case/job; Rs 0/token, 2026-12-29) |
| Runtime cost | 100 | guessed |
| Review cost (3h 20m = 200 min x Rs 1,500/hr) | 5,000 | review minutes **measured** (sample month review, 2026-12-29: 3h 20m including sales, expenses, credit, bank); hourly cost guessed |
| **Total job cost** | **5,100** | calculated (sum of parts) |
| **Price per closed month (new proposed)** | **7,000** | proposed by me (2026-12-29) after measured review time; not accepted yet |
| **Contribution I (one customer, one month)** | **1,900** | calculated (7,000 - 5,100) |

**Previous (guessed) base:** review 60 min guessed => total Rs 1,600, price Rs 5,000, contribution Rs 3,400. Rs 5,000 unvalidated (zero acceptance).

## Assumptions (all labelled)

| Assumption | Value | Label | Source / note |
| --- | --- | --- | --- |
| Job scope | 1 month books closed, 1 small shop | planning definition | Step 13 spec |
| Categorizing transactions items/job | 300 | guessed | planning estimate |
| Matching bank lines items/job | 100 | guessed | planning estimate |
| Chasing exceptions items/job | 20 | guessed | planning estimate |
| Preparing month reports items/job | 4 | guessed | planning estimate |
| Tokens per categorizing item | 769 in / 111 out | measured (from Step 6 eval averages) | `venture/toolkit/tiny-worker/eval-report.md` (13191 total tokens / 15 cases; ~769 in / 111 out avg) |
| Tokens per matching/chasing/report item | 800/120, 800/120, 1200/300 | guessed | planning estimate |
| Model | qwen2.5:3b local Ollama | measured choice (Step 6) | local run, no paid API |
| Model cost | Rs 0 per token / Rs 0 per job | measured | Step 6 actual local cost $0.000000 |
| Runtime cost per job | Rs 100 | guessed | planning estimate |
| Review minutes per shop per month | 3h 20m (200 minutes) | measured | sample month review (2026-12-29), including sales, expenses, credit, bank |
| Reviewer hourly cost | Rs 1,500/hour | guessed | assumed cost, not verified market data |
| Price (original) | Rs 5,000/month | proposed (quoted anchors), unvalidated | Zero acceptance at Rs 5,000 (2026-12-29 outreach) |
| Price (new proposed) | Rs 7,000/month | proposed by me | Decision after measured review time; not accepted yet |

## Sensitivity (change each assumption by half and by double; others at measured base)

Base (measured review): price Rs 7,000, total cost Rs 5,100 (review 200 min = Rs 5,000 + runtime Rs 100), contribution Rs 1,900.

| Assumption changed | Half | Base | Double | Contribution at half (Rs) | Contribution at double (Rs) | Effect on contribution |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Price (Rs) | 3,500 | 7,000 | 14,000 | -1,600 | 8,900 | Large (price acceptance is unproven) |
| Review minutes | 100 min | 200 min | 400 min | 4,400 | -3,100 | Very large (main cost driver) |
| Reviewer hourly cost (Rs/hr) | 750 | 1,500 | 3,000 | 4,400 | -3,100 | Very large (main cost driver) |
| Runtime cost (Rs/job) | 50 | 100 | 200 | 1,950 | 1,800 | Small (+50 / -100) |
| Items per job (all kinds) | 0.5x | 1x | 2x | 1,900 | 1,900 | None now because model cost is Rs 0 (local, measured). Would matter if a paid model is used. |

## Line that matters most

**Review minutes x reviewer hourly cost** is the line that matters most.

Why: model cost is Rs 0 (measured local). Runtime is small (Rs 100 guessed). Review is now measured at 3h 20m (200 min) = Rs 5,000 (98% of total cost Rs 5,100). It swings contribution by Rs 2,500 when halved/doubled. Price acceptance is also unproven (Rs 5,000 got zero acceptance in outreach).

## How to test it

- Offer Rs 7,000 to 6 shops in 14 days and track paid acceptance (measured). 
- Measure review minutes on more real monthly closes (sample now: 1 month, 3h 20m).
- If moving to a paid model later, re-run model with measured token counts and real model prices.

## Honest note

Rs 5,000 was unvalidated (zero acceptance). Rs 7,000 is proposed but not accepted. Review time is measured once (3h 20m, one sample month). Reviewer hourly cost is still guessed. WhatsApp/API costs not included. Contribution is a planning estimate, not proof of profit.