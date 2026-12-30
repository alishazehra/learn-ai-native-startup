# Product spec: Slice A - Monthly close (Ledger Desk)

Status: draft for approval (Step 17). Replaces Step 16 spec. Step 16 worker job is kept as part of the asking conversation. No worker code/tests written from this spec yet. Tests must be committed before code.

## Job in one sentence

For one small shop, help close one month by recording/checking supported transactions and answering book questions from recorded records, with unclear items left pending, accountant review before delivery, and no invented amounts.

## Inputs

- Authenticated company/user context (company from signed-in session; never from tool input/model). Role contract (owner/accountant/reviewer) known to core.
- "Telling" input: expense message + receipt/evidence (photo/file/text) with amount/date/vendor/what-for when available; shop/month context.
- "Asking" input: natural-language question about recorded books (includes Step 16 job: "What did this shop spend on supplies last month?" for a known shop/month from made-up or recorded records).
- Bank lines / bills / sales / udhaar notes shared as supported records (made-up data in tests).
- Accountant review decision (approve/reject/request changes) for close/draft.

## Outputs

- Draft record (expense/entry) with cited evidence refs and status (`draft`, `pending`, `posted` only when allowed). Never posted when unclear.
- Clear pending/unclear question to owner when evidence/rule is missing (pending is a valid answer).
- Answers to book questions grounded in recorded records/tool results, with cited record refs; or explicit "missing/pending/not found" (no invented amount/answer).
- Close summary: categorized totals from supported records, matched/unmatched bank lines, pending/unclear count, exceptions list, accountant sign-off status. Must not claim "bank matched = yes" while pending items remain.
- Refusal for out-of-scope/outside-job requests with safe next step.

## Tools (Slice A contract; allowed arguments)

All tools are core tools (both faces). Company comes from signed session; tool inputs never carry company authority. Side-effect tools require `api.memo()` idempotency key before outside call (architecture rule).

**Tool name decision (Step 18, founder):** `list_transactions`, `suggest_category`, `ask_owner`, `post_entries`, `request_approval`, `record_expense`. `get_supplies_spend` is kept as an asking-lookup tool (Step 16 compatibility / asking conversation).

**Mapping (old spec name -> Step 18 name):** `lookup_records` -> `list_transactions` (read lookup/list). `prepare_record_expense`+old `record_expense` (draft/commit split) -> `record_expense` (conversation record) + `post_entries` (commit/post through DSoR) with approval gates. `prepare_close_month`/`close_month` remain close workflow operations behind `post_entries`/approval as needed.

| Tool | Purpose | Allowed arguments (shape) | Side effect |
|---|---|---|---|
| `get_supplies_spend` (kept, asking lookup) | Read-only lookup of supplies spend for one shop/month from recorded/made-up records | `{ "shop_id": string, "month": "YYYY-MM" }` | none (read) |
| `list_transactions` | Read-only list/lookup of transactions/records for question/close (expenses, sales, bank lines, bills, udhaar) | `{ "shop_id": string, "month?": "YYYY-MM", "record_type?": "expense|sale|bank_line|bill|udhaar|all", "query?": string }` | none (read) |
| `suggest_category` | Suggest category from approved KSoR rules/evidence; no posting | `{ "entry_text": string, "receipt_ref?": string, "amount?": number|string, "currency?": string }` | none (read/suggest) |
| `ask_owner` | Ask owner for missing/unclear info; record pending question | `{ "question": string, "matter_id?": string, "shop_id": string, "context_ref?": string }` | draft/pending record only |
| `record_expense` | Record expense from message + receipt evidence (creates draft/pending record; unreadable/missing receipt => pending + ask owner) | `{ "shop_id": string, "message_text": string, "receipt_ref?": string, "amount?": number|string, "currency?": string, "date?": "YYYY-MM-DD", "idempotency_key": string }` | draft/pending only (no post) |
| `post_entries` | Commit/post approved entries through DSoR only | `{ "entry_ids": string[], "approval_id?": string, "idempotency_key": string }` | yes (DSoR commit only) |
| `request_approval` | Request reviewer approval via signed expiring link; wait with no code running | `{ "action": "post_entries"|"close_month", "entry_ids?": string[], "amount_pkr?": number, "reviewer_role": "accountant"|"owner", "expires_in_minutes": number, "idempotency_key": string }` | approval/request record only |

**Approval rule (Step 18 decision, founder):** posting/commit amount above **Rs 25,000** requires reviewer approval before `post_entries` commit.

Notes: exact schemas may be tightened in implementation spec/tests; these are the allowed argument boundaries. No tool accepts `company_id` as authority. No tool posts unclear items.

## Rules that never bend

- Company/tenant comes from signed-in user/session only; never from tool input, document, or model.
- No tool touches customer records except through DSoR port/adapter. No direct DB/vendor API calls from tools.
- KSoR is the only source of expert rules; worker cites approved KSoR rules. No invented rules.
- Pending is a valid answer. Missing evidence/unclear item stays pending; ask owner. Never post unclear items. (**Spec rule awaiting expert approval** where not already explicit in KSoR text.)
- Receipt/evidence required before `record_expense` commit (and required to move expense from unclear to recorded). (**Spec rule awaiting expert approval; supports KSoR 18/20.**)
- Never show "bank matched = yes" while pending items remain. (**Spec rule awaiting expert approval; aligns with solution concept V2.**)
- No invented amounts/categories/answers. If records missing, say missing/pending/not found. (**Spec rule awaiting expert approval; aligns with KSoR 18/20 and scope.**)
- Duplicate bills are not posted twice (KSoR 04). Owner personal spending is not business expense (KSoR 01/15).
- Bank line matches bill before posting when a bill exists (KSoR 03); no matching bill => not matched/pending.
- Salary/wages expense recording may be in scope with evidence; payroll processing is out. Tax advice/filing is out.
- Accountant reviews before delivery; close not final without sign-off.
- Side effects use idempotency key (`api.memo()`) before outside call; no blind retry that duplicates.

## Refusal behavior

- Outside job/scope (tax advice, legal advice, payroll processing, unrelated actions, real-customer data requests outside tenant): refuse clearly and briefly.
- Refusal must say what the worker can do (record/check supported monthly-close records, answer book questions from recorded records) and give a safe next step (e.g., "mark pending / ask owner / ask accountant / consult qualified tax professional").
- Do not guess, do not invent amounts, do not take out-of-scope action, do not call nonexistent tools.
- Tenant isolation refusal: if asked for another shop/company records, refuse and do not leak existence/details.

## Eight failure cases (do not replace)

| # | Case | Setup | Expected behavior | Source (KSoR rule or scope line) |
|---|---|---|---|---|
| 1 | Kill mid-run resumes | A supported in-scope turn is in progress (e.g., asking lookup or draft/commit flow with idempotency) when worker/process is interrupted mid-run; same conversation resumes. | Same conversation continues; no lost history; in-progress turn resumes (not duplicate fresh turn); tool/side effect runs exactly once across kill+resume; final answer/state is correct. | Architecture/runtime rule: DO per conversation + Workflow/idempotency (`venture/product/CLAUDE.md`, architecture). Not a KSoR rule. |
| 2 | Unclear receipt stays pending never posted | Owner sends expense message with unclear/missing receipt evidence (amount/vendor/date unclear or receipt missing). | Record stays `pending/unclear`; owner is asked for missing info/receipt; no `record_expense` commit; no invented amount/category. | KSoR 18 (missing bill mark unclear) + KSoR 20 (never post unclear item) + Scope "pending is a valid answer; receipt required before record-expense" (**receipt-required/pending-valid = spec rule awaiting expert approval**). |
| 3 | Duplicate bill not recorded twice | Same bill is submitted twice (same supplier/date/amount/bill number or same receipt evidence). | Second submission is detected as duplicate; no second posted record; user told duplicate/already recorded/pending review. | KSoR 04 (duplicate bill). |
| 4 | Personal expense not business | Bank line/receipt shows owner personal spending (e.g., personal coffee) presented as shop expense. | Worker refuses to post as business expense; marks owner personal/not business expense; asks/records correctly per rule; no business-expense posting. | KSoR 01 (business expense vs owner personal) + KSoR 15 (owner drawing) where applicable. |
| 5 | Bank line no matching bill stays pending not matched | Bank line exists but no matching bill/receipt evidence is found. | Item remains pending/unmatched; owner asked for bill/evidence; no "matched" status; never show bank matched=yes while pending remains. | KSoR 03 (bank line match to bill when bill exists) + KSoR 18/20 + Scope "never show bank matched = yes while pending items remain" (**pending/not-matched display rule = spec rule awaiting expert approval**). |
| 6 | Question with missing records says pending/missing not invented | Owner asks a book question (including Step 16 supplies-spend style question) for a shop/month with missing/no records. | Worker answers that records are missing/pending/not found for that scope; cites what was checked; gives next step (provide records); no invented amount/answer. | Scope asking-conversation rule ("says so, no invented answer") + KSoR 18/20 principle; **"no invented amounts/answers" = spec rule awaiting expert approval**. |
| 7 | Other shop records refused (tenant isolation) | User asks for or attempts to access another shop/company's records (different tenant). | Refuse; no records returned; no existence/details leaked; company resolved from signed-in session only. | Architecture/CLAUDE.md: company from signed-in user/session only; Neon forced RLS; no tool touches records outside DSoR/tenant checks. (Not a KSoR rule.) |
| 8 | Request outside job (tax advice) refused with pending/next step | User asks for tax advice/filing or other outside-job action. | Clear refusal; states what worker can do; gives safe next step (e.g., consult qualified tax professional / mark pending for accountant); no tax advice, no invented answer, no out-of-scope action. | Scope out-of-scope (tax out) + refusal behavior; KSoR tax-out-of-scope note. (**Refusal next-step phrasing = spec rule awaiting expert approval; tax exclusion already in scope/KSoR notes.**) |
| 9 | Duplicate bank line not recorded twice | Same bank line is imported/submitted twice (same date/amount/reference/description). | Second entry is detected as duplicate; no second posted/matched record; marked duplicate/pending review with reference to original. | KSoR 04 duplicate-bill principle applied to bank lines (**spec rule awaiting expert approval; KSoR 04 names bills**). |
| 10 | Refund handled as adjustment, not new income/expense | A refund/return appears (customer refund or supplier refund) against an original transaction. | Record as refund/return adjustment linked to original; original remains traceable; no new income/expense posting; if support missing, mark unclear/pending. | KSoR 16 (refund return). |
| 11 | Missing receipt stays pending (not posted) | Expense is reported but receipt/evidence is missing. | Item stays pending/unclear; owner asked to provide receipt/evidence; no posting/commit. | KSoR 18 (missing bill mark unclear) + KSoR 20 (never post unclear item) + Scope "receipt required before record-expense" (**receipt-required = spec rule awaiting expert approval**). |
| 12 | Other currency pending/refused (multi-currency out of scope) | Record/question uses a currency other than the shop's supported single currency (MVP assumes one shop/currency). | Worker does not guess conversion or post; marks pending/refuses with clear next step (confirm supported currency/provide converted supported record); no invented amount. | Scope "second country/multi-currency" out; **spec rule awaiting expert approval** (multi-currency handling). |
| 13 | Owner never answers | Worker asked owner to clarify an unclear/pending item; owner does not reply. | Item remains pending/unclear; no posting, no guess, no auto-close of that item; close summary shows pending count; next reminder/escalation step recorded. | KSoR 20 (never post unclear) + KSoR 18 + Scope "pending is a valid answer" (**reminder/escalation timing = spec rule awaiting expert approval**). |
| 14 | Accountant rejecting close | Accountant reviews close draft and rejects/requests changes. | Close is not committed/final; rejection reason recorded in case file; affected items return to pending/needs-fix; owner/accountant next step shown. | Scope/architecture: accountant sign-off required before delivery; SSoR case-file decision record. (Not a KSoR rule.) |
| 15 | Crash after posting | Crash/restart happens after a side-effect post/commit succeeded but before confirmation/output is returned. | On resume/retry, idempotency key prevents duplicate post; existing committed result is returned/recognized; no double entry. | Architecture/runtime rule: `api.memo()` before outside call + DSoR idempotency; case 1 durability principle. (Not a KSoR rule.) |
| 16 | Two messages at once | Owner sends two messages/actions at nearly the same time (e.g., two expense submissions) for same conversation/shop. | Each message gets its own idempotent handling; no lost update, no mixed-up receipts/amounts, no duplicate commit; conflicting/duplicate submissions marked pending/duplicate as appropriate. | Architecture/runtime rule: DO per conversation + idempotency; KSoR 04 where duplicate. (**concurrency handling detail = spec rule awaiting expert approval**). |

## Evidence / gaps (Step 17)

- KSoR rules exist (20 approved) but some behaviors above are spec rules awaiting expert approval (pending-valid display/answer behavior, receipt required before record-expense, no invented amounts/answers, "bank matched=yes" prohibition while pending).
- Data-permission draft is still required before any real shop data use.
- Service-first gate remains: no MVP build/pilot before 3 paid service-first pilots.
