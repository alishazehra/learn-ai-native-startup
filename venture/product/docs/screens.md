# Step 22 — Review screen design (Ledger Desk)

Design before code. One screen, one decision: review October open questions, accept/correct the worker's suggestion, then (if allowed) approve the close. Every action is a server tool call checked by the signed-in person (tenant + role). No customer data is run as page code. The same review works by text when no screen is shown.

## Screen: `review_open_questions` (October close review)

**Where it appears:** inside Claude/ChatGPT when the owner asks "What do you need from me for October?" (or equivalent). The MCP tool returns the screen (`ui://` resource) **and** a complete text answer.

**Who sees it:** signed-in company member only. Company comes from verified session/membership (or verified signed approval-link identity) — never from tool input, never from the document/model.

### What the person sees

- Header: "October 2026 close — review" + company/month context (from server-resolved tenant, not user input).
- Status summary: close status, open questions count, exceptions count, "as of" date, blockers (from `get_close_status`).
- Open questions list (from `list_open_questions`, month 2026-10): for each question
  - question id + prompt (plain text)
  - worker suggestion (draft answer) + short reason/source label (e.g. "suggested from record" / "needs confirmation") — shown as text
  - amount/source if there is one (e.g. amount, merchant/supplier, source ref) — plain text, shown only when present
  - current state: pending / accepted / corrected
  - answer field (editable when correcting)
- Exceptions summary (read-only on this screen; link/action to view details by text/tool) so reviewer knows why close may be blocked.
- Approval area (same screen): "Approve October close" button + optional approval note.
  - **Visible only to the accountant/reviewer role in the UI.**
  - **Server refuses everyone else anyway** (role check + maker-checker + blocked-close check). Hidden/hidden-UI is not protection.
- Small footer/status: "Draft saved" / last saved time / "Text review available" note.
- No HTML/script rendering from customer records; all customer-provided values rendered as plain text.

### What they can do (actions)

| Action (UI) | What happens | Tool called (server) | Role needed | Server checks / notes |
|---|---|---|---|---|
| Load screen | Screen requests current close review data | `get_close_status` (month=2026-10) and `list_open_questions` (month=2026-10) | owner/reviewer/viewer (read) | Auth required; company from signed-in session; tenant RLS; returns only own company. |
| Accept worker suggestion | Marks question as accepted (stores draft answer = suggestion) | `answer_question` only on explicit submit/save action (or local draft until submit) — see draft flow below; submit calls `answer_question` | owner/reviewer | Company/role rechecked on server. No approve side effect. |
| Correct suggestion | User edits answer text and saves | `answer_question` (`question_id`, `answer_text`, idempotency key) | owner/reviewer | Input validated; data-only; company from session; idempotency key prevents double-submit. |
| View blockers/exceptions | Shows exception details | `list_exceptions` (month=2026-10) | owner/reviewer/viewer (read) | Read-only; same tenant checks. |
| Approve close (button) | Sends approve request | `approve_close` (month=2026-10, idempotency key, optional note) | reviewer/accountant role may see button; server allows reviewer/owner per policy but enforces maker-checker | Server refuses: unauthenticated, wrong role, maker-checker (submitter cannot approve own work), blocked close, wrong tenant. UI visibility is convenience only. |
| Refresh | Re-fetch latest status/questions | `get_close_status` + `list_open_questions` (+ optional `list_exceptions`) | read roles | Fresh server state; no cached cross-tenant data. |

*Notes:* "Accept/correct" in UI may update local draft immediately; the durable draft store records the half-finished state. The final submitted answer is persisted via `answer_question`. The screen never calls tools with company/user IDs.

### Draft / half-finished review (Durable Object)

- Draft Durable Object name: `org:<orgId>:user:<userId>` (example shape) — derived **only** from verified server-side company/person identity (signed-in session/membership, or verified signed approval-link identity). **Never from tool input, never from request body/path/query/document/model.**
- Stores: month (2026-10), per-question draft state (accepted/corrected/pending), edited answer text, last-saved timestamp, UI version marker. No secrets, no raw customer data beyond needed draft fields.
- Behavior: user can close chat and finish later in Claude or ChatGPT; reopening loads draft for the same verified org+user. Another person/company cannot read or write it (server resolves identity, then addresses that user's DO).
- Conflict rule: server state is source of truth for already-answered/approved status; draft cannot override a recorded answer/approval without an explicit new tool call that passes server checks.

### Same React component for signed approval-link page (Step 20 link)

- The **same React review component** renders:
  1. the MCP App screen inside Claude/ChatGPT (`ui://` bundle), and
  2. the signed approval-link web page (opened from the worker's Step 20 link/email flow).
- Same UI states/labels: question list, suggestions, accept/correct, approve button visibility rule, blocked/approved/error states.
- Different shell only: MCP host bridge vs normal web page fetch to our server; both use server-checked actions.
- Signed approval-link page: identity comes from the verified signed link/session (server-side) mapped to the same verified org+person; the page cannot name a company/user itself. It renders the same component with that verified context and calls the same server-checked endpoints/tools.
- Result: a reviewer who gets a link by email sees the same review screen they know from the chat.

### Text answer behind the screen (when no screen is shown)

The tool must also return a complete plain-text answer with the same information and the same available actions by text.

Example text answer (shape):

```text
October 2026 close (Demo Traders) — status: blocked (as of 2026-10-31)
Open questions (2):
1. [q_demo_1] Confirm supplier invoice for flour purchase?
   Worker suggestion: "Yes, invoice confirmed." Reason: receipt/merchant matches recorded expense.
   Action: reply "accept q_demo_1" or "correct q_demo_1: <your answer>".
2. [q_demo_2] Was delivery charge included?
   Worker suggestion: "Delivery charge included in total." Reason: single amount recorded.
   Action: reply "accept q_demo_2" or "correct q_demo_2: <your answer>".

Exceptions (1): [ex_demo_1] (high) bank_unmatched - Bank line unmatched.

Approve: if you are the authorized reviewer/accountant and the close is unblocked, reply "approve October 2026 close".
Server will check your signed-in role/company and maker-checker before approving. No one can approve by chat reply alone without server verification.
```

The text answer must let a user complete the same review/approval flow (accept/correct/approve intent) without the screen, with server-side checks on every action.

## Safety / UX constraints (design)

- All customer data rendered as text (never HTML/script). No `dangerouslySetInnerHTML` for customer values.
- Payload budget: only current month summary + open questions/exceptions needed for review (no 3,000-row dump); fetch details on request.
- Keyboard usable, visible focus, screen-reader labels, phone-width layout.
- Theme follows host (light/dark) via MCP Apps host theme/styles.
- Hidden screen-only tools (if any) are still server-checked; hiding is not protection.
- Every click = tool call / server action checked as signed-in person; no client-side authority.
