# Ledger Desk product (venture/product)

Read this file at the start of every session in this folder. This is the product codebase (Step 16+).

## Version pins (do not upgrade without a decision)
- `agents`: `0.35.x` (Cloudflare; 0.35 supports Pi 1.8)
- `@earendil-works/pi-durable`: `1.8.x`
- `@earendil-works/pi-ai`: `1.8.x`
- `@openai/agents`: `0.23.x` (comparison harness only)
- Node: `24`
- TypeScript: strict mode
- Cloudflare CLI: `cf 1.0` (typed `cloudflare.config.ts`; Durable Objects declared with `exports.durableObject`)
- Tests: Vitest with `@cloudflare/vitest-pool-workers` (Workers runtime)

If asked to use a newer version, stop and ask me first. If upgrading Pi, do it on a dev branch/DO first (Pi 1.8 storage migration is one-way).

## Slice (Step 17, chosen by founder)
- **Slice A (now):** monthly close - transactions in, categorize, bank match, exceptions, reports, accountant sign-off. Outcome: month closed by 5th working day on supported records.
- **Out now:** payroll processing and tax filing/advice (tax out of scope). Salary/wages expense recording is in scope when evidence exists; payroll calculation/payslips/deductions are out.
- **Gate:** service-first before MVP build (idea gate). Do not treat planning as permission to build/pilot before 3 paid service-first pilots.

## Architecture patterns (every session follows)
- One Durable Object per conversation - keeps conversation state isolated and resumable.
- One Workflow per business process - makes multi-step close work durable/retry-safe.
- Neon with forced RLS - tenant data isolated at DB layer, not only app code.
- Company always from signed-in user/session - never from tool input, document, or model.
- `api.memo()` before any outside call - prevents duplicate side effects on replay/retry.
- KSoR is the only source of expert rules - worker cites approved `venture/ksor` rules; no invented rules.
- SSoR case file per matter - tracks facts/claims/decisions with origin and time.
- DSoR port in `src/dsor/` with adapters - tools touch customer records only through the door (Neon adapter now; QuickBooks/Xero later). No tool queries DB/vendor API directly.
- Pending is a valid answer; never show "bank matched = yes" while pending items remain. Never post unclear items.

## Trade-offs accepted (Step 17)
- Service-first/manual review before automation - protects customers while evidence/rules are thin.
- Native Neon adapter first, external adapters later - keeps first slice shippable and testable.
- Memory/context helps drafting only; memory decides nothing - avoids silent wrong actions.
- Narrow slice (monthly close) over many half-features - delivers one paid outcome.

## Step 19 mechanism map (founder decided, before build)
- Monthly close = Cloudflare Workflow, stable ID `company:<id>:close:<yyyy-mm>` (start twice => same run once).
- Conversation = worker Durable Object (one per conversation; Step 18).
- Bank webhook = signed endpoint + outbox (same transaction as change) + accept-once consumer.
- Month start = Cron per company starts the close Workflow (one company per run, stable ID).
- Accountant wait = `waitForEvent` with timeout inside the Workflow (durable, no-cost wait).
- Budget / lock / stop = coordinator Durable Object (per worker): budget, per-company+period lock, stop switch (stops new work; running step may finish).
- Unclear categorize = worker model drafts suggestion only; unclear stays pending and is never posted as matched. Company/tenant always from verified context, never tool input.

## Dependencies to avoid
- No new harness/framework without decision - Step 16 chose Pi Durable on local evidence.
- No direct DB/vendor calls from tools - bypasses DSoR checks/audit/idempotency.
- No secret SDKs or keys in files - secrets leak; use `.dev.vars`/host secret store.
- No Python/runtime sidecar unless required - adds ops complexity for Step 17 slice.
- No unpinned major upgrades - breaks reproducibility (Pi storage migration is one-way).

## Commands
- Install: `npm install` (in `venture/product`)
- Typecheck: `npm run typecheck`
- Tests: `npm run test` (or `npx vitest run`)
- Local dev (when configured): `npx cf dev` (ask before creating/running Cloudflare resources)

## Never
- Never commit or push. I review and commit in GitHub Desktop.
- Never put secrets/connection strings in tracked files; commit `.dev.vars.example` only.
- Never use real customer data; made-up data only in tests/demos.
- Never guess Pi Durable APIs - read `node_modules/@earendil-works/pi-durable/README.md` first.
- Never let a tool change customer records except through the DSoR port.
- Never take company/authority from model/tool input; check signed-in role in code.
- Never mark unclear items as posted/matched; ask owner or keep pending.

## Rules (must follow)
- Read `node_modules/@earendil-works/pi-durable/README.md` before using any Pi Durable API. Never guess an API.
- Tools with side effects save their idempotency key with `api.memo()` before the outside call.
- Keys never go in files. Put secrets in `.dev.vars` (git-ignored) or the host secret store. Commit `.dev.vars.example` only.
- Made-up data only in tests and demos. No real customer data.
- Ask me before creating any Cloudflare or Neon resource.
- Write spec and failing tests before worker code. Do not claim tests pass unless they ran.
- Never commit or push. I review and commit in GitHub Desktop.
