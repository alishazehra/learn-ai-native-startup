Done when: Slice choose ho gaya, architecture CLAUDE.md aur architecture.md mein likhi hai, scope evidence rule ke saath hai, spec mein 8 failure cases hain, aur data permission draft tayyar hai.

# Step 17 notes

Date: 2026-12-29. Founder: me.

## Candidate slices (recorded by founder; not replaced)

### A - Monthly close (chosen)
- **Outcome a customer pays for:** one month's books closed by the 5th working day with a review-ready close summary (transactions in, categorized, bank lines matched, exceptions/unclear items listed, owner questions resolved, accountant review/sign-off before delivery). This matches the body of work in `venture/CLAUDE.md` and gate evidence (INT-01-INT-06: late close 3-10 days, 11-25 hrs/month).
- **What it really includes:** intake of monthly records (sales/expenses/bank lines/customer-credit notes) from owner-shared channels (WhatsApp/photos/files as stated in solution concept); record/categorize supported transactions using approved KSoR rules; mark unclear/missing-evidence items and ask owner (no guessing); bank-line-to-bill match where bill exists; handle duplicates/udhaar/owner-personal/refund/discount cases per rules; produce month-close summary showing pending count and not claiming bank matched while pending remains; accountant review before delivery; close only on supported records by 5th working day (Rule 19).
- **What it leaves out:** payroll processing (salary calculation, payslips, statutory deductions), tax filing/advice, inventory, multi-business accounting, POS integration, automatic bank feeds/API integrations, payments collection, forecasting, full general-ledger product. (Tax already out of scope in KSoR/idea gate.)
- **Would a pilot pay for it alone?** Likely yes, if delivered as reviewed closed books (service-first/human-reviewed). Evidence: 5/6 interviews paid Rs 3,000-7,000 for help and the pain is monthly close delay (idea gate). But price Rs 5,000 is unvalidated and idea gate requires 3 paid service-first pilots before MVP build; so "pay for it alone" is plausible, not proven.

### B - Receipt recording only
- **Outcome a customer pays for:** owner sends receipt/photo/message and gets a recorded expense entry (or a clear pending/unclear status) with receipt/evidence attached.
- **What it really includes:** capture one expense record at a time; extract/confirm amount/date/vendor/category/note from receipt or message; apply relevant rules (duplicate check, missing bill -> unclear, owner-personal vs business, never post unclear); store receipt/evidence reference; simple confirmation to owner.
- **What it leaves out:** bank matching, month-end close, sales/cash-sale close, udhaar ledger reconciliation, exceptions summary, accountant sign-off workflow, reports/close package, multi-record monthly reconciliation, "closed by 5th working day" outcome.
- **Would a pilot pay for it alone?** Weak/uncertain. Idea gate says "receipt-only is not enough" (Gate 2) because it does not close the month or match bank/missing items. A pilot might pay a small amount for convenience, but it does not deliver the paid outcome found in interviews (monthly books closed).

### C - Ask-the-books only
- **Outcome a customer pays for:** owner asks questions about already-recorded books and gets an answer with cited records.
- **What it really includes:** read-only Q&A over existing records; answer questions like spend by category/month/supplier; cite source records; refuse/mark unknown when records are missing; role-gated access later.
- **What it leaves out:** record intake, receipt capture, categorization workflow, bank matching, exception clearing, owner follow-up questions for unclear items, month close, accountant review/sign-off, creating the books in the first place.
- **Would a pilot pay for it alone?** Unlikely as first offer. Shops in interviews do not yet have clean books; the pain is producing/closing books, not querying finished books. Without slice A/B data, answers would be empty or wrong.

## My decision (slice)

- **Chosen:** A - Monthly close.
- **Decided by:** me (founder).
- **Why (my reason):** It matches the paid outcome in interviews (books closed by 5th working day) and the review-contract/solution concept; B and C do not deliver a complete monthly-close outcome alone.
- **What would change it:** If 3 paid service-first pilots show owners only want receipt capture (B) or only Q&A (C) and will not pay for monthly close, revisit. Also if scope proves too large for first build, cut inside A by workflow stage but keep one paid close outcome (decision to be made later with evidence).

## My architecture sketch (my words, approved by me)

WhatsApp/signed link/email is Face 1. Claude/ChatGPT MCP is Face 2. Both go to one core. Core uses KSoR, SSoR, DSoR. Below that: Neon RLS + Durable Object + Workflow. I approved it.

## Work done

- Updated `venture/product/CLAUDE.md` (68 lines): kept Step 16 pins/read-docs rules; added Slice A, architecture patterns, trade-offs, dependencies to avoid (with why), commands, never list.
- Created `venture/product/docs/architecture.md` from my sketch (not redrawn): four layers, both faces -> one core, six-layer mapping table (channels/runtime/memory/KSoR/SSoR/DSoR) with slice/later + step numbers, three records named (KSoR 20 rules used by Slice A; SSoR case-file contents; DSoR operations/checks/adapters Neon now, QuickBooks/Xero later Step 45).
- Created `venture/docs/scope.md`: MVP does (Slice A, one small shop, both conversations, accountant sign-off), deliberately does not (6 tempting features), evidence rule, service-first gate noted.
- Logged payroll refusal in `venture/docs/decision-log.md`.
- Replaced `venture/product/spec.md` with Slice A spec (kept Step 16 `get_supplies_spend` asking job): job, inputs, outputs, tools+allowed args, rules that never bend, refusal behavior, 8 failure cases. Non-KSoR rules marked "spec rule awaiting expert approval".
- Drafted `venture/docs/data-permission-draft.md` (plain language, DRAFT/not legal advice/lawyer review before use).
- Created `venture/product/docs/sessions/template.md` and `venture/product/docs/sessions/log.md` (this session entry).
- Created `venture/docs/data-permission.md` (data touched, why, stored where, who sees, how long placeholder, short pilot permission request, redacted replies space; no customer names; draft pending lawyer review; links `data-permission-draft.md`).
- Expanded `venture/product/spec.md` to 16 failure cases (kept existing 8; added duplicate bank line, refund, missing receipt, other currency pending/refused multi-currency out of scope, owner never answers, accountant rejecting close, crash after posting, two messages at once).

## Scope refusal

- Payroll processing refused. Evidence: 0/3 pilot customers asked unprompted with a real case. Salary/wages expense recording is in; payroll processing is out.

## Conflicts carried (must resolve before build/use)

- Service-first gate: no MVP build/pilot before 3 paid service-first pilots (idea gate).
- Salary/wages expense recording in scope; payroll processing out (boundary must stay explicit).
- KSoR gaps for full monthly close: close summary/sign-off workflow, full bank-reconciliation beyond bill match, multi-shop handling, working-day definition, WhatsApp/photo intake rules, transaction normalization.
- Spec behaviors awaiting expert approval / KSoR promotion: pending-valid display/answer, receipt required before record-expense, no invented amounts/answers, no bank-matched=yes while pending.
- KSoR metadata inconsistency: frontmatter says approved/stable but rule body says "Draft awaiting his approval" (confirm; no new approval).
- Evidence limits: 6 interviews/5 prototype sessions, known-person bias; no stranger/2-3 shop owner/outside bookkeeper evidence.

## Still open

- 3 paid pilots gate.
- Data permission replies pending.
- Lawyer review.
- Expert approval for spec rules.
- KSoR metadata confirm.
- Gilsdorf grades.

## Practice score
- My answers: 1B 2D 3A 4AC 5B 6D 7C 8A 9D 10B 11D
- Score: 11/11. Missed: none. Answered before opening answers.

## Reflection

Q: What did I learn? A: A slice is one outcome, monthly close end to end, not all features at once. If architecture and scope are written in files, every session follows the same decisions.
Q: What was hard and how did I get past it? A: The difference between recording a salary expense and payroll processing, and saying no to a feature. The evidence rule stopped payroll: add it only when 3 pilot customers ask unprompted with a real case.
Q: What will I learn next on my own? A: The durable worker: after a kill, work resumes where it stopped, with no duplicate posting.

## Gilsdorf grades (per Panaversity AI Method: /10 per area, evidence-cited; areas chosen for Step 17)

Criteria source: `docs/panaversity-ai-method.md` (Step 4 - Dr. Gilsdorf method: grade work out of 10 in each area with evidence; improve until 9.5 and checks pass; grades are a guide, not proof). Step 17 README requires "Gilsdorf grades with their evidence" but does not name fixed areas; areas below are Step 17 work areas.

- **Slice choice & decision record: 9/10.** Evidence: `step-17-architecture-scope-and-claude-md/NOTES.md` records A/B/C with includes/leaves-out/pay-alone; decision A by founder; `venture/docs/decision-log.md` logs options and who decided. Weak: pay-alone is plausible but not proven (gate evidence small/biased).
- **Architecture (CLAUDE.md + architecture.md): 9/10.** Evidence: `venture/product/CLAUDE.md` 68 lines with slice/patterns/trade-offs/dependencies/commands/never; `venture/product/docs/architecture.md` has 4 layers, 6-layer table (channels/runtime/memory/KSoR/SSoR/DSoR), three records (20 KSoR rules listed, SSoR case-file contents, DSoR ops/checks/adapters), both faces -> one core. Weak: runtime/index details are planning-level, not implemented/tested.
- **Scope & evidence rule: 9.5/10.** Evidence: `venture/docs/scope.md` defines MVP does/does-not (6 features), evidence rule (3 unprompted pilot asks or accountant blocks), payroll refusal applied and logged in `venture/docs/decision-log.md` (0/3). Weak: service-first gate not met yet.
- **Spec & failure cases: 8.5/10.** Evidence: `venture/product/spec.md` has 16 failure cases (includes prescribed 8 + duplicate bank line/refund/missing receipt/other currency/owner never answers/accountant rejecting close/crash after posting/two messages at once); non-KSoR rules marked "spec rule awaiting expert approval". Weak: several rules await expert approval; spec not yet turned into failing tests/code.
- **Data permission: 7/10.** Evidence: `venture/docs/data-permission-draft.md` (DRAFT, not legal advice, lawyer review, blanks, Neon+Cloudflare subprocessors) and `venture/docs/data-permission.md` (data touched/why/where/who/how-long placeholder/pilot request/redacted replies table). Weak: permission replies pending, no lawyer review, no real pilot permission obtained.
- **Practice & reflection honesty: 8.5/10.** Evidence: practice `11/11`, answers recorded, no misses, answered before opening answers (`NOTES.md`). Reflection present with required 3 Q&A lines. Weak: reflection was drafted with AI help (this session); service-first gate not met; Gilsdorf was not run as iterative improvement rounds to 9.5 in this session.

**Overall honest status:** planning artifacts are in place; weakest areas are unproven real-world evidence (0/3 paid pilots, no permission replies), spec rules awaiting expert approval, and KSoR metadata inconsistency still unconfirmed.
