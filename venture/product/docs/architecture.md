# Ledger Desk architecture (Step 17)

> Sketch (founder, not redrawn): WhatsApp/signed link/email -> Face 1 standalone worker; Claude/ChatGPT MCP -> Face 2 connector; both -> one core (tools, role contract); core -> KSoR rules, SSoR case file, DSoR door; below Neon RLS + Durable Objects + Workflow.

## Product (one product, two faces, one core)

```text
[WhatsApp / signed link / email] --> Face 1: standalone worker  --\
                                                                   +--> One core (tools, role contract)
[Claude / ChatGPT via MCP] -------> Face 2: MCP connector/app  --/

One core --> KSoR (approved rules)  : reads expert rules only
        --> SSoR (case file)       : records what happened / decisions
        --> DSoR (door/port)       : only path to customer records

Below core: Neon (Postgres, forced RLS) + Durable Objects (conversation) + Workflows (business process)
```

Both faces call the same core. No business rule lives only in one face. No tool touches customer records except through the DSoR door.

## Four layers (Universal AI Application)

| Layer | Ledger Desk (Slice A: monthly close) | In slice / later (step) | Notes |
|---|---|---:|---|
| **1. Face / channel** | Face 1: standalone worker entry (WhatsApp/signed link/email as channels). Face 2: MCP connector/app for Claude/ChatGPT. Both call one core. | Face 1 minimal conversation boundary: later (Step 20). Face 2 MCP connector: later (Step 21), MCP App: later (Step 22), long work: later (Step 23). Architecture rule now (Step 17). | No rule only in one face. Customer record never lives only in chat. |
| **2. Core / runtime** | One core with tools + role contract. Durable Object per conversation; Workflow per business process (monthly close). Company/authority from signed-in user/session only. | DO per conversation: slice foundation (Step 18). Workflow per business process: Step 19. Role contract/sign-in enforcement: Step 20. | `api.memo()` before outside calls. Pending is valid answer. Never show "bank matched = yes" while pending remains. |
| **3. Knowledge / memory / state** | KSoR approved rules are the only source of expert rules. SSoR case file per matter records evidence/decisions. Memory may assist drafting but decides nothing. | KSoR rules used now (Step 8/17). SSoR case file: Step 19. Search/memory (pgvector): later (Step 32). Privacy filter: later (Step 31). | No rule outside KSoR. Memory decides nothing. |
| **4. Systems of record / infra** | Neon Postgres with forced RLS. DSoR port in `src/dsor/` with adapters. Tenant/company from signed-in user only. | Neon + forced RLS schema/app enforcement: Step 20/30. DSoR port + Neon/native adapter + fake adapter: Step 18. QuickBooks/Xero adapters: later (Step 45, piggyback route). | No direct DB/vendor API calls from tools. |

## Six-layer mapping (book -> this product)

| Book layer (verb) | Ledger Desk part | In slice / later (step) | Responsibility |
|---|---|---:|---|
| **Channels (connect)** | WhatsApp/signed link/email; Claude/ChatGPT MCP | Later (Steps 20-23) | Bring requests in/out; no business rules. |
| **Runtime (execute)** | Pi Durable worker + DO per conversation + Workflow per business process | Step 18 (DO/worker), Step 19 (Workflow) | Run the job durably; resume after interruption. |
| **Memory (remember)** | Conversation/context; later retrieval memory (pgvector) | Conversation state Step 18; retrieval memory later (Step 32) | Help draft/recall context; memory decides nothing. |
| **KSoR (know)** | Approved rules in `venture/ksor/knowledge/rules` | Slice uses approved rules now (Step 8/17); runtime retrieval/index later (Step 18/32 as needed) | Only source of expert bookkeeping rules. |
| **SSoR (track)** | Case file per matter (month close / exception) | Step 19 | Record what happened, evidence, claims, decisions, approvals. |
| **DSoR (act)** | `src/dsor/` port + adapters to customer records | Neon adapter Step 18; external adapters later (Step 45) | Only door for customer-record side effects/reads. |

## Three records (named)

### KSoR (knows) - approved rules
Source: `venture/ksor/knowledge/rules/` (20 approved rules). Slice A uses these rules:
1. `01-business-expense-vs-owner-personal.md` - business vs owner personal.
2. `02-cash-sale-record.md` - cash sale needs amount/date/what sold.
3. `03-bank-line-match-bill.md` - match bank line to bill before posting.
4. `04-duplicate-bill.md` - no duplicate posting.
5. `05-supplier-payment-vs-purchase.md` - payment vs new purchase.
6. `06-udhaar-customer-credit.md` - udhaar given is customer credit.
7. `07-udhaar-received.md` - udhaar received is collection, not sale.
8. `08-rent.md` - rent expense.
9. `09-salary.md` - salary/wages expense (expense recording in scope; payroll processing out).
10. `10-electricity-utility.md` - utilities.
11. `11-transport-delivery.md` - transport.
12. `12-packaging.md` - packaging.
13. `13-bank-charges.md` - bank charges (not sales/purchase).
14. `14-loan-installment-split.md` - do not post full installment without split evidence.
15. `15-owner-drawing.md` - owner drawing not operating expense.
16. `16-refund-return.md` - refund/return adjusts original, traceable.
17. `17-discount.md` - discount visible.
18. `18-missing-bill-mark-unclear.md` - missing evidence => unclear, ask owner.
19. `19-month-close-cutoff.md` - close by 5th working day on supported records.
20. `20-never-post-unclear-item.md` - never post unclear; ask owner.

Rule: no expert rule outside KSoR. KSoR updates require expert approval.

### SSoR (tracks) - case file per matter
One case file per matter (e.g., one month's close for one company). Contents (planned):
- matter id, company id (from signed-in session), period, status.
- facts/claims with origin (observed/reported/confirmed/inferred) and timestamps.
- evidence refs (receipt/bank-line/message ids), not raw PII dumps.
- decisions (who/when/what) including accountant review/sign-off decision.
- KSoR rule versions relied on for decisions.
- DSoR action intents/results referenced by id (no blind retry as success).
- corrections as superseding records (append-only history).

### DSoR (acts) - door to customer records
Only path for customer-record reads/writes. Tools do not touch DB/vendor APIs directly.

| Operation (Slice A) | Checks before action | Adapter now | Adapter later |
|---|---|---|---|
| Read company/month records (bank lines, bills, receipts, entries) | signed-in user; company from session; role allowed; tenant RLS | Neon/native | QuickBooks/Xero (Step 45) |
| Create draft expense/record entry | same + input validation + KSoR rule cited; unclear => pending | Neon/native | QuickBooks/Xero |
| Post/commit approved entry | same + fresh matching draft + explicit approval + idempotency key (`api.memo()`) + no unclear post | Neon/native | QuickBooks/Xero |
| Match bank line to bill / mark exception | same + evidence present; no "bank matched" while pending | Neon/native | QuickBooks/Xero |
| Record accountant review/sign-off decision | same + reviewer role + decision recorded before delivery action | Neon/native | - |
| Produce close summary/status | same + computed from recorded state; pending count shown | Neon/native | - |

DSoR checks (all operations): identity/session, company from session, role/authority in code, tenant RLS, idempotency for side effects, KSoR rule check, "unclear never posted", audit record.

## Conflicts / boundaries carried into architecture
- **Salary expense recording in scope; payroll processing out.** Rule 09 applies to salary/wages expense records; payroll calculation/payslips/statutory deductions are out.
- **Service-first gate noted.** Idea gate requires 3 paid service-first pilots before MVP build; architecture does not bypass this gate.
- **Pending is a valid answer.** Never show "bank matched = yes" while pending items remain. Never post unclear items.
- **Data permission required before real shop data** (draft needed in Step 17; no real data in repo/tests).

## Evidence / gaps (honest)
- KSoR has 20 approved rules but not full monthly-close workflow/report/sign-off rules yet.
- No real data-permission agreement yet.
- Idea-gate evidence is small/biased (6 interviews, known persons); no MVP build before service-first gate.
