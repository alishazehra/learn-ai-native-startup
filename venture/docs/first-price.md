# First price (Step 13)

Date: 2026-12-29. Currency: PKR (Rs). Every number is labelled **measured**, **quoted**, or **guessed**.

## Job definition

One job = one month of books closed for one small shop (1 shop, independent retailer). (planning definition)

## First price (proposed)

- **First price:** Rs 5,000 per result (one closed month) — **proposed by me** (decision), date 2026-12-29.
- **How set (from interview spend, quoted):**
  - INT-01: paid Rs 5,000 for part-time bookkeeper (quoted).
  - INT-02: paid accountant Rs 4,000 (quoted).
  - INT-04: paid part-time bookkeeper Rs 3,000 (quoted).
  - INT-05: paid bookkeeper Rs 6,000 monthly (quoted).
  - INT-06: paid accountant Rs 7,000 (quoted).
  - INT-03: paid nobody but spent 20 hours doing own books (quoted). 
- **Anchor:** middle of quoted paid range (Rs 3,000-7,000). Rs 5,000 is proposed, not yet accepted by a customer.

## Cost model output (one customer, one month) — from `venture/toolkit/cost-model/model.ts`

| Line | Amount (Rs) | Label |
| --- | ---: | --- |
| Model cost (qwen2.5:3b local Ollama, all work kinds) | 0 | measured (Step 6 eval: $0.000000 actual local cost per case/job; Rs 0/token, 2026-12-29) |
| Runtime cost | 100 | guessed |
| Review cost (60 min x Rs 1,500/hr) | 1,500 | review minutes guessed; hourly cost guessed |
| **Total job cost** | **1,600** | calculated (sum of parts) |
| **Price per closed month** | **5,000** | proposed (anchored on quoted interview spend) |
| **Contribution I (one customer, one month)** | **3,400** | calculated (price - total job cost) |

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
| Review minutes per shop per month | 60 minutes | guessed | planning estimate, not verified |
| Reviewer hourly cost | Rs 1,500/hour | guessed | assumed cost, not verified market data |
| Price | Rs 5,000/month | proposed (quoted anchors) | INT-01 Rs 5000, INT-02 Rs 4000, INT-04 Rs 3000, INT-05 Rs 6000, INT-06 Rs 7000 quoted; INT-03 paid nobody (quoted) |

## Sensitivity (change each assumption by half and by double; others at base)

Base: price Rs 5,000, total cost Rs 1,600, contribution Rs 3,400.

| Assumption changed | Half | Base | Double | Contribution at half (Rs) | Contribution at double (Rs) | Effect on contribution |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Price (Rs) | 2,500 | 5,000 | 10,000 | 900 | 8,400 | Large (moves contribution by -2,500 / +5,000) |
| Review minutes | 30 | 60 | 120 | 4,150 | 1,900 | Large (moves contribution by +750 / -1,500) |
| Reviewer hourly cost (Rs/hr) | 750 | 1,500 | 3,000 | 4,150 | 1,900 | Large (moves contribution by +750 / -1,500) |
| Runtime cost (Rs/job) | 50 | 100 | 200 | 3,450 | 3,300 | Small (+50 / -100) |
| Items per job (all kinds) | 0.5x | 1x | 2x | 3,400 | 3,400 | None now because model cost is Rs 0 (local, measured). Would matter if a paid model is used. |

## Line that matters most

**Review minutes x reviewer hourly cost** is the line that matters most.

Why: model cost is Rs 0 (measured local). Runtime is small (Rs 100 guessed). Review is Rs 1,500 at base (93.75% of total cost) and swings contribution by Rs 1,500 when doubled/halved. Price also matters, but price is anchored to quoted interview spend; review time/cost is an unverified internal guess.

## How to test it

- Time partner review on the first real pilot month (measure actual review minutes per shop).
- In next interviews, ask what owners pay today and how long checking/correction takes (quoted/measured evidence).
- If moving to a paid model later, re-run model with measured token counts and real model prices (model cost line becomes sensitive).

## Honest note

All costs except local model cost are guessed or quoted anchors. Contribution is a planning estimate, not proof of profit. No real customer has accepted Rs 5,000 yet.