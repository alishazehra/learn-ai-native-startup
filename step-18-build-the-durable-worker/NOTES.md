# Step 18 — Build the Durable Worker (build in parts)

## Done when (exact text I told my AI)

> I can show one conversation with Ledger Desk continuing after a restart or failure, and I can point to where my code checks company, role and approval before each tool that can change money or commitments.

## Decision (made before build)

- **Approval threshold:** Rs 25,000 (posting/commit actions above this amount wait for reviewer approval). Below or equal = allowed by role rules (still recorded).
- **Recorded in:** `venture/docs/decision-log.md` (2026-12-29)

## What was built (uncommitted, no deploy)

- Pi Durable DO wired (`Step18Worker`, `company:<companyId>:conversation:<conversationId>`), exported/routed (`/step18/*`) with `x-do-name` passed by entrypoint; mismatch guard returns `conversation_name_mismatch`.
- Tools (registry, one def each): `list_transactions`, `suggest_category`, `get_supplies_spend` (read-only) + `record_expense`, `post_entries`, `request_approval`, `ask_owner` (DSOR door). Idempotency key saved with `api.memo(...)` before outside call (record_expense/post_entries). `request_approval` parks with Pi Durable sleep shape (`kind:"sleep"`, checkpoint, until) + signed expiring HMAC link (secret from env).
- DSOR door (`src/dsor/`): tenant from verified caller token (never tool input), decision before answer/refusal, intent before side effect, idempotency replay, `OUTCOME_UNKNOWN` handling, exact-decimal money (PKR string/cents), approval threshold (> Rs 25,000 => approval required) verified against approved approval record.
- Native Neon adapter (same port) + schema design (`src/db/schema.sql`, tenant column every table, exact decimal money NUMERIC(14,2), unique idempotency per company, unique duplicate fingerprint per company). Schema applied to Neon **dev** branch only (confirmed by host match before apply); fixed test company seeded (`company-fixed-test`). Runtime proof rows cleaned.
- Proof routes gated behind `PROOF_ROUTES=1` (default off => 404).

## Evidence (commands/results)

- `npm run typecheck` — PASS.
- `npx vitest run test/step18-failure-cases.test.ts test/step18-regression.test.ts` — **21 passed** (20 failure-case + 1 regression: above-threshold replay after approval => idempotent_replay, no duplicate intent). (Later added test "one-time approval link cannot be reused" in `test/step18-failure-cases.test.ts` — **1 passed** when run by name; full file count increases by 1.)
- `npx vitest run test/contract/dsor-contract.test.ts` — **7 passed** (fake adapter).
- `npm run test:contract:native` (loads `.dev.vars` safely, verifies branch=dev by host match, stops otherwise; runs checked-in vitest, no temp runner) — **PASS, 4 passed** (Neon dev native contract). Test rows cleaned.
- Local wrangler dev runtime proof (no deploy, no paid API, recorded/stub): below-threshold post committed (`intents=1 decisions=1`); above-threshold refused `approval_required` then approval parked (`pending`, park sleep shape); killed/restarted wrangler mid-wait — approval row still `pending` in Neon (durable); approved via signed link after restart => posted once (`intents=2 approvals=2 decisions=4`); retry same approve link => 400 `already_used_or_not_pending`, counts unchanged; restart after post + replay same idempotency => `idempotent_replay`, no new intent (Neon intents exactly 2 committed: `proof-below-1`, `post-apr-proof-park-2`); two parallel same-conversation posts both committed (no lost update, counts +2 intents); cross-tenant: company-b action left company-proof-runtime counts unchanged (`4/8/2` before and after) while company-proof-b got `1/1/0`. Proof routes default off => 404; on with `PROOF_ROUTES=1` => 200. Mismatch check refused in runtime (`400 conversation_name_mismatch`, got route/DO name vs body expected).

## Audit gap closure (part 6)

- **Spoofed x-do-name:** entrypoint overwrites `x-do-name` with authoritative route name (`idFromName`). Runtime proof: spoofed header sent => `400 conversation_name_mismatch` (got route name, not spoofed name).
- **Forced RLS (Neon dev only):** enabled+forced RLS on all 12 tenant tables; policy `company_id = current_setting('app.company_id', true)` (companies uses `id`). App role `ledger_app` (NOBYPASSRLS) vs owner `neondb_owner` (BYPASSRLS, migrations only). Proof (dev): cross-tenant rows as app = 0, no-setting rows as app = 0, own rows as app = 1; UPDATE decisions denied for app role, DELETE decisions denied for app role. Intents keep UPDATE for app (status transitions) but decisions are append-only for app.
- **Cross-tenant contract:** fake contract includes cross-tenant isolation test; native contract includes cross-tenant isolation test (Neon dev, RLS on). Both pass.
- **Adapter selection:** `selectDsorAdapter()` chooses adapter from company settings (never tool input); tested.
- **No direct DB in tools:** grep `neon|DATABASE_URL|pg|postgres|sql` in `src/tools/*.ts` => no matches.

## Cost run (Step 18 instruction 5)

- 50 made-up jobs on Neon dev through real door (fixed seed, no paid API, stub model). Cleaned after; numbers kept in `venture/product/docs/cost-report.md`.
- Measured: wall time, Neon row deltas (decisions/intents/entries), DO requests = 0 (door-direct). Model cost = **estimate only** (no model call; Step 13 token/price assumption, not measured).
- Unclear jobs proof: 7/7 returned `pending`; Neon entries status counts `[{"status":"pending","n":7}]` (not posted).

## Practice (from Step 18 README)

- Score: **11/11**. No misses.
- Answers: 1D, 2C, 3B, 4A,D, 5B, 6C, 7A, 8D, 9C, 10B, 11C.

## Five mistakes self-check (book 33.8, founder checked)

1. **Invented Pi API — no.** Pi APIs used (and where they appear in installed README/types): `BACKGROUND_CONTEXT` (`@earendil-works/chord/context`, README) — `src/pi-worker.ts:1`, `src/step18-worker.ts:1`; `createModels`/`createProvider`/`openAICompletionsApi`/faux helpers (`@earendil-works/pi-ai/*`, Step 16 comparison; local type shim) — `src/pi-worker.ts:2-10`, `src/step18-worker.ts:2-3`; `Harness.open` (README) — `src/pi-worker.ts:294/305`, `src/step18-worker.ts:50`; `openDurableObjectSqliteStorage` (README) — `src/pi-worker.ts:17/275`, `src/step18-worker.ts:5/44`; `defineTool` (README) — `src/pi-worker.ts:15/35`, `src/tools/*.ts`; `createRegistry`/`defineExtension` (README) — `src/tools/index.ts:1`; `api.memo(key,value,context)` (README) — `src/tools/post_entries.ts:30`, `src/tools/record_expense.ts:30`, `src/tools/request_approval.ts:31,36`; park return `{kind:"sleep",...,checkpoint?,until?}` (README "Tools that park") — `src/tools/request_approval.ts:44`. Comment fixed to "Tools that park" and removed stale `readSignal` claim (code does not call `readSignal`).
2. **Side effect replay-safe — yes.** Idempotency key saved with `api.memo(...)` before outside call: `src/tools/post_entries.ts:29-30`, `src/tools/record_expense.ts:29-30`. Evidence: crash-after-post test `test/step18-failure-cases.test.ts` "case 15: crash right after post_entries never posts twice" (passes) and "case 1: kill mid-run resumes (no lost/duplicate state)" (passes).
3. **Keeps object awake — Step 18 src only: no setTimeout/setInterval/while; Step 16 comparison workers contain test-delay sleep().** Grep `setTimeout|setInterval|while(` in `src/`: no matches in `src/step18-worker.ts`, `src/tools/*`, or `src/dsor/*`; Step 16 comparison workers contain test-delay `sleep()` using `setTimeout` (`src/pi-worker.ts:96-97,135,374`, `src/sdk-worker.ts:23-24,49,175,184`, `src/sdk-worker.handbuilt.ts:30-31,104,232,243`), not Step 18 durable wait.
4. **Trusting signal — no.** HMAC verify + expiry + one-time/use-state check: `src/dsor/approval.ts` HMAC SHA-256 sign/verify and expiry (`expired`); `src/step18-worker.ts` proof approve path verifies link then refuses non-pending with `already_used_or_not_pending` and marks approved before executing. Evidence: "expired approval link refused" (`test/step18-failure-cases.test.ts:37`, passes) and "one-time approval link cannot be reused" (`test/step18-failure-cases.test.ts`, passes: first accepted, second refused `already_used_or_not_pending`, `postCount=1`); runtime proof retry approve => 400 `already_used_or_not_pending`.
5. **Shared state — no.** Grep for module-scope mutable state (`let/var`/top-level mutable containers) in `src/`: no module-scope mutable declarations found; `let` matches are function/method-local only (`src/pi-worker.ts:180,277,278`, `src/sdk-worker.ts:107`, `src/step18-worker.ts:91` inside `deps()`).

## Gilsdorf grades (evidence, honest)

- **G1 Tests-first:** Pass — failure cases written before full wiring; 20 failure-case + 1 regression pass; contract tests added (fake+native).
- **G2 Boundary/DSOR:** Pass (partial) — tool calls door only; decision before answer/refusal; intent before side effect; idempotency; `OUTCOME_UNKNOWN`; approval gate; tenant from token. Native adapter covers exercised paths, not every table/flow.
- **G3 Durability/resume:** Partial — crash-after-post idempotent (test); kill/restart mid-wait kept approval pending in Neon and signed-link resume posted once (runtime proof); Pi Durable sleep-park shape returned but full signal-wake parked-agent runtime not fully end-to-end proven.
- **G4 Isolation/security:** Pass (dev evidence) — forced RLS on all tenant tables; `ledger_app` NOBYPASSRLS; cross-tenant 0 rows/no-setting 0 rows; decisions append-only for app (UPDATE/DELETE denied); spoofed `x-do-name` overwritten by entrypoint; no tool imports DB.
- **G5 Honesty/evidence:** Pass — measured vs estimated labeled (model cost estimate only); R2 deferred stated; limits recorded.

## Honest limits / deferred

- R2 evidence store **deferred** (R2 not enabled on Cloudflare account; API returned code 10042 “Please enable R2 through the Cloudflare Dashboard”). Binding `EVIDENCE` added to wrangler config only; no bucket created, no deploy. Receipt upload to R2 not implemented.
- Native Neon adapter/contract covers the exercised door paths; full prod schema/RLS hardening and all table flows not complete.
- Approval “wait survives kill” proven as durable Neon approval state + signed-link resume (and Pi Durable sleep-park shape returned by tool). Full Pi Durable signal-wake parked-agent runtime path not fully end-to-end proven.
- DO `ctx.id.name` was not populated in local miniflare for the mismatch case (guard skipped when empty); fixed by passing authoritative `x-do-name` from entrypoint (idFromName) and falling back in DO. Runtime mismatch now refused (evidence above).
- Proof endpoints are dev/test-only, gated by `PROOF_ROUTES=1` (default off). No secrets printed. No commit/push/tag.

## Reflection (3 lines, as given by founder)

1. (Founder to paste line 1)
2. (Founder to paste line 2)
3. (Founder to paste line 3)
