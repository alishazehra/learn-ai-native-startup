# Step 23 notes

Done when: Owner Claude mein "October close start karo" bole to foran task handle mile aur close background mein chale, jab questions ready hon ya close approve ke liye ready ho to event se pata chale, aur accountant ChatGPT mein approve kare to pehle saaf confirmation poocha jaye ke month lock ho jayega, bina us yes ke kuch lock na ho. Jis app mein Tasks ya Events na hon, wahan status tool aur screen se wahi kaam ho jaye.

## What I did

- `start_close` now returns a task handle at once (tenant-scoped, stable handle) and starts the real Step 19 monthly-close Workflow in the runtime path; it also creates the `tenant_closes` row idempotently in the DB path so status is visible (`ON CONFLICT DO NOTHING`, never resets an approved month).
- `get_job_status` is the fallback in both apps. Status is derived from Workflow/DB (no server-memory task map). It surfaces workflow errored/terminated as `failed` with reason, and running/waiting as `input_required` with next step (not plain "working").
- Both queue events were proven end to end on staging: `close.waiting_for_you` and `close.ready_to_approve` arrived at the temporary queue consumer with IDs/month/count only (no record contents). `close.ready_to_approve` was emitted after the `owner_answers` workflow event.
- `approve_close` uses sealed confirmation state (bound to company/person/tool/args/expiry) and a two-call fallback (`confirmation_required` -> confirm -> approve). The confirmation names the real company and month and states "month lock ho jayega"; nothing locks without confirmation.
- Maker-checker stopped self-approval (submitter cannot approve their own close). The workflow re-checks authority (DB membership/role) before each consequential step and stops with `stopped_for_authority` if removed/demoted.
- Staging demo seed gap fixed in code: native DSOR adapter upserts the legacy `companies` row for the same tenant inside the tenant-scoped RLS transaction (no cross-company/RLS bypass), so the door works for a tenant-only company. Non-retryable FK/constraint workflow errors fail fast (no infinite retry).
- After proof, temporary queue consumer/worker/KV were removed; queue consumer count is back to 0.

## Fallbacks

- Claude and ChatGPT both used `get_job_status` (task fallback) and the two-call confirmation fallback for `approve_close`. Tasks/Elicitation are fallback-only in this stateless `agents` connector (recorded in `venture/product/docs/long-work.md`).

## Evidence

- Live staging proof (Demo Traders, made-up data): Claude owner started close (handle returned at once), status polled via `get_job_status`; queue proof showed `close.waiting_for_you` then `close.ready_to_approve` (count 2, IDs/month/count only). ChatGPT accountant saw confirmation naming company/month and approve completed only after confirmation. Screenshots: `claude.png`, `chatgpt.png` (live proof; add to step folder before submit).
- Workflow (2027-01 demo close): reconcile/post_matches_via_dsor_door/collect_exceptions/emit_close_waiting_for_you succeeded; waited at `wait_for_owner_answers`; after `owner_answers` event, `emit_close_ready_to_approve` succeeded and waited at `wait_for_accountant_signoff`.
- Tests: long-work 14 passed, 0 failed (`test/long-work/step23-long-work.test.ts`). Full suite 140 passed, 1 failed, 3 skipped (pre-existing unrelated `test/survives-kill-mid-run.test.ts` only). Typecheck PASS.

## Practice

Practice: 10/10, no misses.

## Gilsdorf grades

- **A - Tenant isolation / authority:** company/person came from verified session/membership (never tool input). `start_close`/`get_job_status`/approve are tenant-scoped; workflow re-checks DB membership/role before each consequential step; authority loss stops the workflow. DSOR legacy-company upsert is scoped to the same `companyId` inside the tenant RLS transaction (no bypass, no other-company effect).
- **A - Confirmation / maker-checker safety:** `approve_close` refuses without confirmation; sealed `requestState` binds company/person/tool/args/expiry; prompt names real company+month and states month lock. Maker-checker blocks self-approval; blocked/already-approved states refused before confirmation.
- **A- - Long-work correctness:** handle returned at once and backed by real Workflow; status derived from Workflow/DB (restart-safe, no server-memory map); running/waiting mapped to `input_required` with next step; errored workflow surfaced as `failed` with reason. Both events carried IDs/month/count only.
- **B+ - Proof depth:** local tests/typecheck pass and staging live proof covered start/status/events/confirmation. Proof used a temporary queue consumer (removed, consumers back to 0). Remaining gap: screenshots named but not yet saved in the step folder; October 2026-12 instance needed a fresh-month rerun (2027-01) because of earlier staging seed/instance issues now fixed.

## What I would do differently

- I would add a whoami-style role answer so users can see which role/account they are connected with before approving.

## Reflection

- I learned long work needs a handle, an event, and a confirmation.
- The hard part was proving events end to end, solved with a temporary queue consumer.
- Next I will learn security review before real users.