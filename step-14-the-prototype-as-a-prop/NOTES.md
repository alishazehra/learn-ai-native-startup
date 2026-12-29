Done when: solution concept, prop runs with synthetic data, five real sessions recorded as behaviour, one change from watching.

# Step 14 notes

## Status

Done (prop + 5 sessions recorded). Date: 2026-12-29. Decisions made by me. No commit.

## My decision (before build)

Core interaction: owner gets three questions about unclear transactions on phone, answers them in one minute, and sees month close summary. This is riskiest because owners must answer clearly and quickly.

## My predictions (before sessions)

- Most owners will answer supplier payment and customer credit questions easily.
- Most owners will hesitate on cash expense with no receipt.
- Some owners will ask if this is real data.

## What we did

- Created `venture/docs/solution-concept.md` V1: Ledger Desk closes monthly books for 1 to 3 shop independent retailers by 5th working day, accountant reviews before delivery, price Rs 5,000 (proposed). Core interaction named. Prop leaves out on purpose: sign-in, database, real data, payments, full reports, WhatsApp API.
- Built `venture/prototype/index.html` as one single HTML page (offline, no sign-in, no database, no deploy). Synthetic shop month (March 2026, made-up). Three unclear transactions with simple choices: supplier payment Rs 12,500 no receipt; customer credit payment Rs 3,000 name unclear; cash expense Rs 800 no bill. Owner taps answers, then sees month close summary (sales, expenses, customer credit balance, bank matched, ready for accountant review). Big buttons, mobile size, simple English.
- Added `venture/prototype/README.md` with how to run.
- Recorded 5 real prototype sessions in `venture/evidence/prototype-sessions.md` (anonymized, consent yes for all five). Task: sample data, three questions on phone, do what you would normally do, I will watch quietly.
- Updated `venture/docs/solution-concept.md` to V2 with changes from watching.

## Session outcomes (behaviour)

- 3 of 5 used pending at least once (Sessions 1,3,5). Nobody finished in 1 minute (2-6 minutes).
- Customer name unclear (Rs 3,000) and no-receipt payment (Rs 12,500) caused hesitation (Sessions 3,4,5; Session 1 chose pending for all).
- Accountant review wanted before final close (Sessions 1,4,5 said so).
- Predictions vs observed: supplier payment/customer credit were not "easy" for all (hesitation/pending appeared). Cash-expense hesitation happened partly (Session 1 pending, Session 3 pending, Session 5 chose owner personal). Nobody asked if this is real data; prop was labeled synthetic and task stated sample data.

## Change from watching (V2)

- Pending is a valid answer; never force a guess.
- Summary must show pending count and must not say "bank matched yes" while pending items remain.
- Questions should be asked closer to transaction date, not only at month end (names forgotten).

## Gilsdorf grades

| Dimension | Grade | Evidence |
| --- | ---: | --- |
| Correctness | 8 | Prop ran. Five sessions recorded behaviour apart from what they said. V2 change from watching. Times 2 to 6 minutes, not 1. |
| Safety | 9 | Synthetic data only. Anonymized. Consent yes for all five. No sign-in, no database. |
| Clarity | 8 | Patterns and pending change clear. Limitation: sessions small sample. |

## What I would do differently

Ask questions closer to transaction date in next prop and show pending count in summary.

## Practice

Practice: 10/10
Answers: 1 B, 2 C, 3 A, 4 C and D, 5 B, 6 A, 7 D, 8 C, 9 A, 10 B
Missed: none

## Reflection

I learned owners will not guess without proof.
Hard part staying quiet and watching.
Next test pending queue with reminder.