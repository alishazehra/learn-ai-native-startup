# Idea gate (Step 15)

Date: 2026-12-29. Decision owner: me (founder). English only. Anonymized.

## 1. The four gates

| Gate | Result | Evidence for | Evidence against |
| --- | --- | --- | --- |
| **1. Problem is real and specific** | Partly passed | 6 real interviews (INT-01-INT-06) show same pattern: monthly books late and time-heavy. Hours 11-25/month, closed 3-10 days late. 5/6 paid Rs 3,000-7,000 for help (INT-01 Rs 5,000, INT-02 Rs 4,000, INT-04 Rs 3,000, INT-05 Rs 6,000, INT-06 Rs 7,000). INT-03 paid nobody but spent 20 hours / 8 days late. Scattered records in all 6 (registers, receipts, Excel/software, WhatsApp, bags/cartons). See `venture/docs/problem.md`, `venture/evidence/interviews/INT-01.md`-`INT-06.md`, `venture/evidence/interviews/synthesis-1.md`, `venture/evidence/discovery-tracker.csv`. | Small sample (6 interviews, floor 5; 10 not reached). INT-02-INT-06 were known persons (polite-bias risk). No strangers, no 2-3 shop owners, no outside bookkeeper. Synthesis-2 not due. |
| **2. Solution fits the problem you found** | Partly passed (pending more proof) | Solution concept V2 addresses found problems: unclear transactions, missing receipts, unclear customer credit name, need for accountant review (`venture/docs/solution-concept.md`). Prototype changed from watching: pending allowed (never force guess), summary shows pending count / no "bank matched yes" while pending remains, questions closer to transaction date (`venture/evidence/prototype-sessions.md`, `venture/docs/solution-concept.md`). | Prototype showed names forgotten at month end and no-receipt cases cause hesitation; 2-6 minutes not 1 minute. No real pilot proved the full close-by-5th-working-day workflow. Solution still untested on real records. |
| **3. Enough signal to build** | Not passed (yet) | 5 prototype sessions gave time (action): owners spent 2-6 minutes and completed the prop (Sessions 1-5). Real outreach (2026-12-29, anonymized): 6 shops approached (4 known, 2 strangers), 3 interested, 1 requested details, 1 agreed to discuss payment. Strangers cautious: one liked pending feature, other wants proof of accuracy. These are weak/early signals (interest, discussion), not commitments. | Compliments are not signals. 2 declined. 0 paid pilots. 0 LOI. 0 payment. Rs 5,000 price got zero acceptance. No referral commitment recorded. Interest/discussion is weaker than paid pilot/LOI/payment. |
| **4. A first price that could leave a margin** | Partly passed (margin thin, price unvalidated) | New proposed price Rs 7,000/month (my decision, 2026-12-29). Measured sample month review: 3h 20m (200 min) including sales, expenses, credit, bank. Cost at measured review: model Rs 0 (measured) + runtime Rs 100 (guessed) + review Rs 5,000 (200 min x Rs 1,500/hr; minutes measured, rate guessed) = Rs 5,100. Contribution at Rs 7,000 = Rs 1,900. See `venture/docs/first-price.md`. | Rs 5,000 unvalidated (zero acceptance). Rs 7,000 not yet accepted. Two shops quoted Rs 3,000 (anonymized outreach). Reviewer hourly cost still guessed. WhatsApp API cost not included. Only 1 measured review sample. 0 paid pilots. |

## 2. Playbook exit questions (answered from gates)

- **Is the problem real and specific?** Partly. Evidence shows real pain (11-25 hours, 3-10 days late, Rs 3,000-7,000 paid by 5/6) in a specific beachhead (independent retailers, 1 shop, monthly books). But sample is small and mostly known persons.
- **Does the solution address what you found (not what you assumed)?** Partly. V2 changed after prototype sessions: pending allowed, no forced guess, honest summary, earlier questions. But not tested on real records or real month-close delivery.
- **Do you have enough evidence to justify building?** Not enough to build product yet. Outreach (6 shops: 4 known, 2 strangers) gave 3 interested / 1 discuss payment / 1 requested details, but 2 declined and 0 paid pilots. Interest is not commitment.
- **Entry route still right?** Native first remains right. Interviews show register/Excel/WhatsApp/diaries/bags/cartons/POS/software mix; no marketplace/API buying path observed. See `venture/docs/vertical-decision.md`, interview files.

## 3. Decision

**Decision (by me, before this write-up): Start as service first.**

Options weighed: proceed to MVP build / pivot / start as service first / park.

**Reasons (from evidence):**
- Problem is real and specific enough to test further (Gate 1 partly passed).
- Paper margin was positive at guessed review time, but measured review time (3h 20m) makes Rs 5,000 too thin/unaccepted. New proposed price is Rs 7,000 with Rs 1,900 contribution at measured review (Gate 4).
- Signal is too weak to justify MVP build now: 0 paid pilots, 0 LOI, 0 payment. Rs 5,000 got zero acceptance. Outreach gave interest but no commitment (Gate 3 not passed).
- Prototype showed behaviour changes needed (pending, earlier questions, honest summary) (Gate 2).

**What I will do now:** offer Rs 7,000 to 6 shops in 14 days, run service manually with AI help for any paid pilot, measure real review minutes and acceptance.

**What would reverse it (new):**
- Offer Rs 7,000 to 6 shops in 14 days. If zero paid, pivot or park.
- Earlier trigger still applies: if review time is over 3 hours per shop, re-price or pivot/park.
- If 3 paid pilots renew at a margin-positive price, proceed to MVP.

## 4. Final vertical decision

`venture/docs/vertical-decision.md` updated and marked final (2026-12-29). Entry route checked: **native first** remains correct. Interview evidence shows systems buyers run are paper registers, diaries, Excel sheets, billing/POS software, WhatsApp, bank messages, and files/bags/cartons — no marketplace/API path to piggyback on.

## 5. One thing I found I missed

All 6 interviews were in the same narrow context and INT-02-INT-06 were known persons; no strangers, no 2-3 shop owners, and no outside bookkeeper were interviewed. Synthesis-1 flagged this, but I still have no stranger evidence. This means polite answers and easy access may be inflating confidence (evidence: `venture/evidence/interviews/synthesis-1.md`, `venture/evidence/interviews/INT-02.md`-`INT-06.md`, `venture/evidence/discovery-tracker.csv`). I need stranger interviews before trusting the signal.