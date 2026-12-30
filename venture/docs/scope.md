# MVP scope (Step 17)

Date: 2026-12-29. Founder decision. Slice A (monthly close). Planning only - service-first gate applies (do not build MVP until 3 paid service-first pilots).

## MVP does (Slice A)

- Monthly close for **one small shop** (independent retailer, 1 shop in MVP; 1-3 shops is the beachhead but MVP proves one first) by the 5th working day, on supported records only.
- **Telling conversation (Face 1 path):** owner sends an expense message + receipt; worker records the expense as a draft/record only when evidence is clear (receipt required before record-expense). Unclear/missing evidence stays pending and owner is asked.
- **Asking conversation (Face 2 path / same core):** owner asks a question about the books; worker answers from recorded books with cited records. If records are missing/unclear, it says so (no invented answer).
- Monthly-close workflow: transactions in, categorize using approved KSoR rules, bank-line match to bill when evidence exists, mark exceptions/unclear items, resolve owner questions, produce close summary.
- **Accountant sign-off:** qualified accountant (founding partner) reviews before delivery; close is not delivered as final without review/sign-off.
- Both conversations use the same core (tools, role contract, KSoR/SSoR/DSoR). No business rule only in one face.
- Boundaries: pending is a valid answer; never post unclear items; never show "bank matched = yes" while pending items remain; no invented amounts/categories.

## Deliberately does not (tempting features that wait)

| Feature (tempting) | Why it waits |
|---|---|
| **Payroll processing** (salary calc, payslips, statutory deductions) | Not the paid monthly-close outcome evidenced by interviews; adds legal/payroll complexity and new rules. **Salary/wages expense recording is in scope** when evidence exists; payroll processing is out. |
| **Tax returns / tax advice** | Out of scope in KSoR/idea gate; requires qualified tax competence and jurisdiction-specific rules we do not have. |
| **Inventory management** | Different job-to-be-done (stock counts/reorder); no interview evidence that it blocks monthly close. |
| **Second country / multi-currency** | Adds FX, locale, tax/legal variation; beachhead evidence is local small shops. |
| **QuickBooks/Xero sync** | Piggyback adapter is later (Step 45); native-first entry route. Adds external API, mapping, and failure modes before core close works. |
| **Owner dashboard app** | Nice-to-have UI; does not prove the core close outcome. Conversations (telling/asking) cover the needed interaction for MVP. |

## Evidence rule (for adding anything)

Add a feature only when **one** of these is true:
1. **3 pilot customers ask for it unprompted**, and each provides a real case (what happened, what they needed, what broke without it).
2. The **accountant blocks close without it** (specific case, recorded).

**Not evidence:** cheap/easy to build, "nice to have", competitor has it, one polite comment, or AI suggestion without a real case.

## Evidence rule applied (refused)

- **Feature idea:** "Add payroll processing now."
- **Decision:** REFUSED (for MVP now).
- **Reason:** No evidence meets the rule. 0/3 pilot customers asked for payroll processing unprompted with a real case. Accountant has not blocked monthly close without payroll processing. Interviews/evidence show monthly close pain (late books, missing records, bank match/unclear items), not payroll processing. Salary/wages expense recording remains in scope; payroll processing stays out.
- **What would change it:** 3 pilot customers ask unprompted with real payroll cases, or accountant blocks monthly close without payroll processing.

## Service-first gate (planning only)

This scope is planning/architecture. **Build waits for 3 paid service-first pilots** (idea gate / decision log). Step 17 does not authorize MVP build or real-data pilot before that gate is met.
