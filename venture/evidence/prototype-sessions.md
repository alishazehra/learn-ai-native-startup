# Prototype sessions (Step 14)

Date: 2026-12-29. Prop: `venture/prototype/index.html` (synthetic data only). Consent: yes for all five. Notes only, anonymized.

Task given to each person: "Sample data, three questions on phone. Do what you would normally do. I will watch quietly."

## Session 1 (pharmacy owner, independent retailer)

- Task: same as above.
- Time: 5 minutes.
- What they did:
  - Answered Q1 (supplier payment Rs 12,500, no receipt): pending.
  - Answered Q2 (customer credit payment Rs 3,000, name unclear): pending.
  - Answered Q3 (cash expense Rs 800, no bill): pending.
  - Saw summary screen.
- Hesitated or erred: did not select a category for any unclear item; chose pending for all three.
- Tried but prop did not support: no way to attach proof/confirmation; no way to mark "confirm later with accountant" beyond pending.
- What they said (kept apart): "Without receipt or confirmation, guessing an entry is not right, final close only after accountant review."

## Session 2 (grocery owner, independent retailer)

- Task: same as above.
- Time: 2 minutes.
- What they did:
  - Answered Q1: supplier payment.
  - Answered Q2: Customer A.
  - Answered Q3: shop expense.
  - Did not hesitate. Read and tapped.
  - Saw summary screen.
- Hesitated or erred: none observed.
- Tried but prop did not support: nothing observed.
- What they said (kept apart): "ok."

## Session 3 (hardware owner, independent retailer)

- Task: same as above.
- Time: 4 minutes.
- What they did:
  - Answered Q1 (Rs 12,500, no receipt): owner personal.
  - Answered Q2: Customer B.
  - Answered Q3: pending.
  - Hesitated on Rs 12,500 no receipt.
  - Saw summary screen.
- Hesitated or erred: hesitated on Q1 (no receipt).
- Tried but prop did not support: no way to confirm customer name before choosing.
- What they said (kept apart): "Customer name must be confirmed, pending option useful where no proof."

## Session 4 (general grocery owner, independent retailer)

- Task: same as above.
- Time: 5 minutes.
- What they did:
  - Answered Q1: supplier payment.
  - Answered Q2 (Rs 3,000, customer name unclear): Customer A. Hesitated; recalled old credit register.
  - Answered Q3: shop expense.
  - Saw summary screen.
- Hesitated or erred: hesitated on Q2 (customer name unclear); relied on memory/old credit register.
- Tried but prop did not support: no access to saved records/old credit register inside prop.
- What they said (kept apart): "At month end customer names and expenses are hard to match, saved records would help. Accountant should final check."

## Session 5 (garments owner, independent retailer)

- Task: same as above.
- Time: 6 minutes.
- What they did:
  - Answered Q1 (Rs 12,500, no receipt): pending.
  - Answered Q2 (Rs 3,000, customer name unclear): Customer B.
  - Answered Q3: owner personal.
  - Hesitated on Rs 12,500 no receipt and Rs 3,000 customer name.
  - Saw summary screen.
- Hesitated or erred: hesitated on Q1 and Q2.
- Tried but prop did not support: no confirmation step before category/selection; no "ask confirmation first" flow.
- What they said (kept apart): "System should not select category itself without receipt, ask confirmation first. Will not approve final accounts without accountant review."

## Patterns (behaviour)

- 3 of 5 used pending at least once (Session 1, Session 3, Session 5).
- Nobody finished in 1 minute. Times were 2 to 6 minutes (2, 4, 5, 5, 6 minutes).
- Customer name unclear (Rs 3,000) and no-receipt payment (Rs 12,500) caused hesitation (Sessions 3, 4, 5; Session 1 chose pending for all).
- Accountant review was wanted before final close (Sessions 1, 4, 5 said so).

## Changes to solution concept (from watching)

- Pending is a valid answer; never force a guess.
- Summary must show pending count and must not say "bank matched yes" while pending items remain.
- Questions should be asked closer to transaction date, not only at month end, because names are forgotten.