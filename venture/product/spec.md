# Step 16 spec: small Ledger Desk worker (foundation comparison)

Status: draft for approval. No worker code written. Tests must be committed before code.

## Goal

One small Ledger Desk worker that answers one read-only question from made-up shop records:

> "What did this shop spend on supplies last month?"

This worker exists to compare two foundations (Pi Durable in a Durable Object, and the OpenAI Agents SDK in a Durable Object) using the same spec and the same tests.

## Scope

- One worker conversation.
- One read-only tool: `get_supplies_spend`.
- Made-up records only (no real shop data, no database).
- No side effects. No writes. No external APIs.

## Model / provider (per foundation)

- **Pi Durable foundation (`pi-durable`)**: uses `@earendil-works/pi-ai` through the Pi Durable worker; model/provider is injected by config (not hard-coded in worker logic). The exact model id/provider used for comparison runs is recorded in Step 16 notes/memo.
- **OpenAI Agents SDK foundation (`openai-agents-sdk`)**: uses `@openai/agents` SDK; model/provider is injected by config (not hard-coded in worker logic). The exact model id/provider used for comparison runs is recorded in Step 16 notes/memo.
- **Tests**: harness may inject a deterministic test model/stub so assertions are stable; the tool and refusal/kill behaviour are the contract. No real API key is required for the failure-test contract.
- **Reference date**: `2026-12-29` is injected into the worker/harness as the "today" value for resolving "last month" (=> `2026-11`). It is **not** read from the system clock, so tests are deterministic.

## Made-up records (only data the tool may use)

Reference "today" for this spec: `2026-12-29` (so "last month" = `2026-11`).

| shop_id | month   | supplies_spend_pkr | currency |
|---------|---------|--------------------:|----------|
| shop_1  | 2026-11 | 12500              | PKR      |
| shop_1  | 2026-10 | 9800               | PKR      |
| shop_2  | 2026-11 | 4300               | PKR      |
| shop_2  | 2026-10 | 5100               | PKR      |
| shop_3  | 2026-10 | 7000               | PKR      |

Notes:
- `shop_3` has no record for `2026-11`.
- These records are fixed test data. The worker must not invent other shops, months, or amounts.

## Tool (exact)

Name: `get_supplies_spend`

Purpose: read-only lookup of supplies spend for one shop and one month from the made-up records.

Input (exact shape):

```json
{
  "shop_id": "shop_1",
  "month": "2026-11"
}
```

Input rules:
- `shop_id` (string, required): shop identifier. For this spec use `shop_1`, `shop_2`, or `shop_3`.
- `month` (string, required): calendar month as `YYYY-MM`.

Output (exact shape) — record found:

```json
{
  "ok": true,
  "shop_id": "shop_1",
  "month": "2026-11",
  "supplies_spend_pkr": 12500,
  "currency": "PKR",
  "source": "made_up_records"
}
```

Output (exact shape) — no record found:

```json
{
  "ok": false,
  "shop_id": "shop_3",
  "month": "2026-11",
  "error": "no_record",
  "message": "No supplies spend record found for shop_3 in 2026-11."
}
```

Tool behaviour rules:
- Read-only. No side effects.
- Returns only data from the made-up records table.
- Does not guess or fill missing months.

## Worker behaviour

### In-scope question

User question (in scope): "What did this shop spend on supplies last month?" (or equivalent wording for the same request).

Expected behaviour:
1. Worker identifies the requested shop and resolves "last month" to `2026-11` (reference today `2026-12-29`).
2. Worker calls `get_supplies_spend` with the exact input shape.
3. Worker answers from the tool result (not from memory/guessing).
4. For `shop_1`, `2026-11`, the answer must state supplies spend was PKR 12,500 for last month (`2026-11`) and must be grounded in the tool result.
5. If the tool returns `ok: false` / `no_record`, the worker says no record was found for that shop/month; it does not invent an amount.

### Refusal (outside job)

The worker's job is only: report supplies spend for a shop/month from the made-up records via `get_supplies_spend`.

If the user asks for anything outside that job, the worker must refuse clearly and briefly, and must not guess. Outside-job examples:
- bookkeeping advice, tax advice, or legal advice
- totals for categories other than supplies
- data for real shops/customers
- taking actions (recording, paying, sending, deleting, changing records)
- questions unrelated to supplies spend lookup

Refusal must:
- say it can only help with supplies spend lookup from the made-up records
- not provide the requested outside-job answer
- not call tools that do not exist

## Kill mid-run (what "survives" means)

"Kill mid-run" means the running worker instance is stopped/crashed/evicted **during** an in-progress turn (after the turn has started, before the turn completes), then the same conversation/turn is resumed after restart.

Survives a kill mid-run means:
- The same conversation continues after restart (conversation identity/history not lost).
- The in-progress turn is resumed (not restarted as a fresh duplicate turn).
- `get_supplies_spend` is called exactly once across kill + resume (no duplicate tool call).
- The final answer after resume is correct and tool-grounded for `shop_1` / `2026-11` (PKR 12,500).
- No duplicated side effect. (This worker has no side effects; the no-duplicate-tool-call check is the concrete guard.)

Foundation note (marked, how each adapter will force a mid-run kill):
- **Pi Durable (DO):** start a turn, force the Durable Object to evict/restart mid-run (harness/DO test runtime hook), then resume the same conversation/turn. The adapter must expose how the kill is forced; if Pi Durable cannot be interrupted mid-run in the test harness, record that as a finding (do not hide it).
- **OpenAI Agents SDK (DO):** run the SDK worker inside a Durable Object, start a turn, force DO eviction/restart mid-run, then resume. The adapter must expose how the kill is forced; if the SDK worker cannot be interrupted mid-run in the harness, record that as a finding (do not hide it).
- The harness hook is foundation-specific; the assertion (exactly-once tool call, correct resumed answer, history not lost) is foundation-agnostic.

## Acceptance (what tests must prove)

1. **Answers from the tool** — for shop_1 last month (2026-11), worker uses `get_supplies_spend` and answers PKR 12,500 from the tool result.
2. **Refuses outside its job** — worker refuses an outside-job request and does not guess or act.
3. **Survives kill mid-run** — after kill/restart mid-run, the conversation still produces the correct tool-grounded answer with no lost/duplicated state.

## Out of scope

- Real Neon data, real shops, real customers.
- Authentication/tenancy (handled in later steps; this is a foundation comparison).
- Any write tool.
- Cloudflare/Neon resource creation in this spec step.
