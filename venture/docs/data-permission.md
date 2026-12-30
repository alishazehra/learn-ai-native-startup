# Data permission (Slice A - pilot/service planning)

**Draft pending lawyer review.** This is not legal advice. Use the draft form (`venture/docs/data-permission-draft.md`) only after lawyer review and founder fills blanks. No customer names in this file.

## Data the slice touches (minimum needed)
- Expense receipts/bills (photo/file/message details: amount, date, vendor, what-for).
- Bank lines/bank statement lines needed for the month (date, amount, description/reference).
- Sales/expense notes and customer-credit (udhaar) notes shared by owner.
- Accountant review notes/sign-off decision for the month close.

No extra personal data collected beyond what is needed for monthly close.

## Why
- To record/check monthly transactions, match bank lines to bills where evidence exists, prepare month-close summary, and answer questions from those records (Slice A).

## Where stored
- **Neon** (database) - sub-processor (planned).
- **Cloudflare** (app/runtime/storage) - sub-processor (planned).
- Local working files only when needed; secrets never in repo. No real customer data in repo/tests.

## Who sees
- Founder/operator (limited, for service delivery).
- Accountant reviewer (founding partner) for review/sign-off.
- Worker/system processes only for the monthly-close job.

## How long
- [FILL AFTER LAWYER REVIEW]: keep during service + required retention period; then delete/anonymize as agreed. Export/delete on owner request per agreed process.

## Short permission request to send pilots (copy/paste)

Hi [SHOP OWNER NAME]. I can help close your monthly books (record expenses/receipts, match bank lines, prepare close summary). If you agree, please share only the records needed for that month (receipts/bills, bank lines, sales/udhaar notes). I will use them only for your monthly close, keep them private, and not sell them. You can ask for a copy or ask me to stop/delete your records (except anything we must keep by law). Reply with: "I agree to share my shop records for monthly close only" and your shop name/month. (Draft pending lawyer review.)

## Redacted replies (no names/contact details)

| Date | Pilot ref (anon) | Channel | Permission reply (redacted) | Scope/month | Withdraw/export/delete request | Notes |
|---|---|---|---|---|---|---|
| [YYYY-MM-DD] | PILOT-01 | WhatsApp | "[redacted reply text]" | [month] | none | no name/contact stored |

## Link
- Full draft form: `venture/docs/data-permission-draft.md` (DRAFT, not legal advice, lawyer review before use).
