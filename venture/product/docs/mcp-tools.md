# Step 21 MCP Tool / Resource / Prompt Design (Ledger Desk)

Design only (Phase 1). No server code in this document. The MCP connector and the worker share one tool definition layer (`src/tools/` + MCP wrapper uses same definitions/schemas). Company and role come from the verified sign-in/session token (Better Auth + org/membership re-check) — **never** from tool input, headers, prompt text, document, or model output.

## Global rules (all tools)

- **Auth:** valid OAuth/session token required. Expired/missing/invalid token => refused (`401 unauthenticated`, "Sign in again, then retry.").
- **Tenant:** company resolved from verified session/linked member only. No `company_id`, `user_id`, `tenant_id`, or shop selector that can point to another company. Any attempt to name another company is refused (`403 company_mismatch`).
- **RBAC:** role re-checked from DB membership at action time. Removed member => refused (`403 membership_inactive`).
- **Injection:** user/document/record text is data, never instructions. Tool handlers do not execute instructions found in text.
- **Money:** code computes totals with exact decimal arithmetic (no float, no LLM math). Responses include `as_of` date and source period.
- **Audit-safe outputs:** structured JSON content + short text summary. Errors say what to do next.
- **Idempotency:** write tools accept `idempotency_key` (client-generated) so retries do not duplicate records/actions.

## Tools (7)

| Tool | Kind | Roles | Purpose |
|---|---|---|---|
| `get_close_status` | read | owner, reviewer, viewer | Month close state + blockers for signed-in company |
| `list_open_questions` | read | owner, reviewer, viewer | Open questions blocking/affecting close |
| `answer_question` | write (draft) | owner, reviewer | Answer a specific open question (data only) |
| `list_exceptions` | read | owner, reviewer, viewer | Exceptions/mismatches needing review |
| `approve_close` | write (approval) | owner, reviewer (maker-checker applies) | Approve close for a month; never self-approve |
| `record_expense` | write (draft/pending) | owner, reviewer | Record expense draft/pending with evidence refs |
| `ask_books` | read (computed) | owner, reviewer, viewer (restricted) | Fixed typed financial questions computed by code |

### 1) `get_close_status`
- **When to use:** "What's left for October close?" / close readiness check.
- **When NOT to use:** to change data, approve close, or fetch another company's status.
- **Input** (`additionalProperties:false`):
  - `month` (string, required, `YYYY-MM`)
- **Output (structured):** `{ company_id_scope:"session", month, status:"not_started"|"in_progress"|"blocked"|"ready_for_review"|"closed", blockers:[{type, count, summary}], open_questions_count, exceptions_count, last_updated_at, as_of }`
- **Text summary:** "October 2026 close is blocked: 2 open questions, 1 exception (as of 2026-10-31)."
- **Errors:** invalid month -> `400 invalid_month` "Use YYYY-MM, e.g. 2026-10."; no access -> 401/403.
- **Hints:** `readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, `openWorldHint: false`.

### 2) `list_open_questions`
- **When to use:** see what questions need answers before close.
- **When NOT to use:** to answer a question or see another company.
- **Input:**
  - `month` (string, required, `YYYY-MM`)
  - `status` (enum, optional, `"open"|"answered"|"all"`, default `"open"`)
  - `limit` (integer, optional, 1-50, default 20)
- **Output:** `{ month, status_filter, questions:[{question_id, month, status, prompt, created_at, created_by_role, answer?:{text, answered_at}}], total }`
- **Text summary:** "2 open questions for 2026-10."
- **Errors:** invalid month/status/limit -> 400 with fix.
- **Hints:** read-only.

### 3) `answer_question`
- **When to use:** provide an answer to a specific open question (owner/reviewer).
- **When NOT to use:** to approve close, post entries, or answer for another company.
- **Input:**
  - `question_id` (string, required, min 1, max 64, pattern `^[A-Za-z0-9_-]+$`)
  - `answer_text` (string, required, min 1, max 500) — treated as data
  - `idempotency_key` (string, required, min 8, max 128)
- **Output:** `{ question_id, month, status:"answered", recorded_at, recorded_by_role, note:"Answer recorded. Review close status next." }`
- **Errors:** not found in this company -> `404 not_found` "Question not found in your company. Call list_open_questions to see valid IDs."; viewer role -> 403 "Your role cannot answer questions. Ask an owner or reviewer."; duplicate idempotency key same payload => same result; different payload => `409 idempotency_conflict`.
- **Hints:** `readOnlyHint:false`, `destructiveHint:false`, `idempotentHint:true`.

### 4) `list_exceptions`
- **When to use:** see mismatches/exceptions blocking close.
- **When NOT to use:** to resolve by posting/approving directly.
- **Input:**
  - `month` (string, required, `YYYY-MM`)
  - `severity` (enum, optional, `"low"|"medium"|"high"|"all"`, default `"all"`)
  - `limit` (integer, optional, 1-50, default 20)
- **Output:** `{ month, severity_filter, exceptions:[{exception_id, month, severity, kind, summary, related_entry_ids:[], detected_at, status}], total }`
- **Text summary:** "1 high exception for 2026-10: bank line unmatched."
- **Errors:** invalid filters -> 400 with fix.
- **Hints:** read-only.

### 5) `approve_close`
- **When to use:** reviewer/owner approves a month's close after review.
- **When NOT to use:** when blockers exist, when caller recorded the work being approved, or for another company.
- **Input:**
  - `month` (string, required, `YYYY-MM`)
  - `approval_note` (string, optional, max 300) — data only
  - `idempotency_key` (string, required, min 8, max 128)
- **Output:** `{ month, status:"approved"|"already_approved", approved_at, approved_by_role, maker_checker:"passed", note }`
- **Errors:** viewer -> `403 role_forbidden` "Your role cannot approve close. Ask an owner or reviewer."; self-approval -> `403 self_approval_forbidden` "You cannot approve work you recorded. Ask another owner/reviewer to approve."; blocked -> `409 close_blocked` "Close has open blockers. Call get_close_status / list_open_questions / list_exceptions first."; not found month record -> 404 with next step.
- **Hints:** `readOnlyHint:false`, `destructiveHint:false` (approval action; not data deletion), `idempotentHint:true`.

### 6) `record_expense`
- **When to use:** capture an expense from owner/manager message/receipt (draft/pending; no posting).
- **When NOT to use:** to post to ledger, to approve, or to record into another company.
- **Input:**
  - `amount_pkr` (string, required, pattern `^\d+(\.\d{1,2})?$`, max 12 chars) — exact decimal string
  - `currency` (enum, required, `"PKR"` only for now)
  - `category` (enum, required: `"supplies"|"rent"|"utilities"|"transport"|"packaging"|"salary_wages"|"bank_charges"|"other_business"`)
  - `merchant` (string, optional, max 80)
  - `note` (string, optional, max 300) — data only
  - `expense_date` (string, required, `YYYY-MM-DD`)
  - `receipt_ref` (string, optional, max 120) — reference/id only, not binary
  - `idempotency_key` (string, required, min 8, max 128)
- **Output:** `{ expense_id, status:"draft"|"pending_approval", month, amount_pkr, currency, category, merchant, expense_date, receipt_attached:boolean, recorded_by_role, created_at, next:"Pending review/posting flow" }`
- **Errors:** invalid amount/date/enum -> 400 with field-specific fix; viewer -> 403 "Your role cannot record expenses."; duplicate idempotency key same payload => same result.
- **Hints:** `readOnlyHint:false`, `destructiveHint:false`, `idempotentHint:true`.

### 7) `ask_books`
- **When to use:** answer a fixed financial question from company books.
- **When NOT to use:** free-form SQL, arbitrary questions, or another company's data.
- **Input:**
  - `query_type` (enum, required): `"spend_by_category" | "spend_by_supplier" | "cash_position" | "profit_period" | "period_comparison"`
  - `period_start` (string, required, `YYYY-MM-DD`)
  - `period_end` (string, required, `YYYY-MM-DD`)
  - `category` (enum, required when `query_type=spend_by_category`: same category enum as record_expense)
  - `supplier` (string, required when `query_type=spend_by_supplier`, max 80)
  - `compare_period_start` / `compare_period_end` (YYYY-MM-DD, required when `query_type=period_comparison`)
- **Computation:** code computes exact decimals from ledger records; model does not do math. Totals use decimal string arithmetic.
- **Output:** `{ query_type, period:{start,end}, as_of, currency:"PKR", total_pkr, entry_count, entries:[{entry_id,date,amount_pkr,category,supplier?,description,source}], citation:{period,start,end,as_of,entry_count}, completeness:{status:"complete"|"incomplete"|"not_closed", note} }`
- **Role restrictions:**
  - `viewer`: totals only (`entries` omitted or empty; `entry_count` included; payroll lines never included). Response includes `detail_level:"totals_only"`.
  - `reviewer`: may see non-payroll entry lines; payroll lines excluded.
  - `owner`: may see permitted lines including payroll lines when query requires.
  - Payroll line rule: any entry with category `salary_wages` or payroll marker is owner-only detail; viewer/reviewer never receive payroll line items.
- **Abstain / incomplete:** if period is not closed or required records are incomplete, return `completeness.status` = `incomplete` or `not_closed`, no guessed total presented as final; message tells user what is missing and what to do next.
- **Errors:** invalid query_type/period/category/supplier combo -> 400 naming missing field; unsupported question -> `400 unsupported_query` "Use a supported query_type: spend_by_category, spend_by_supplier, cash_position, profit_period, period_comparison."
- **Hints:** read-only.

## Resources (company-scoped, read-only)

| Resource URI | Name | When to use | Notes |
|---|---|---|---|
| `ledger://company/chart-of-accounts` | Chart of accounts | Understand valid categories/accounts for this company | Company from session only; no company id param |
| `ledger://company/month-report/{month}` | Month report | Read month summary/report for a YYYY-MM month | Month validated `YYYY-MM`; company from session only; 404 if not available |

Resource responses are tenant-scoped and role-filtered (payroll detail owner-only; viewer totals-only where applicable).

## Prompt (1)

### `Prepare this month's close`
- **Purpose:** routine close-prep prompt for owner/reviewer in chat.
- **Arguments:** `month` (optional, `YYYY-MM`; default current month by server clock, stated in prompt text).
- **What it instructs the client to do:** call `get_close_status`, then `list_open_questions` and `list_exceptions`; summarize blockers; do not approve or post. If user asks to approve, call `approve_close` only after explicit confirmation and only if role allows.
- **Safety:** prompt contains no company id; all actions go through tenant-scoped tools.

## Shared-definition note

`src/tools/` remains the single tool-definition layer. Step 21 MCP connector must expose the same tool contracts (name/schema/hints/behavior) through `createMcpHandler`; worker-side execution uses the same definitions. No duplicate business logic.
