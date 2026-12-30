# Step 19 — Workers Delegate, Workflows Execute

## Done when (exact text I told my AI)

> Main ek monthly close dikha sakti hoon jo restart ke baad bhi ek hi dafa chale, aur case file se naya worker bina chat history ke matter utha le.

## Verdict (evidence-based)

**Met locally (not deployed).** Evidence below shows the monthly close runs once on the same stable ID (restart/start-again no duplicate) and a new worker resumes from the case file only (no chat history). No deploy, no paid API.

## Founder decisions (recorded before build)

- **Monthly close:** Workflow, stable ID `company:<id>:close:<yyyy-mm>` (start twice => same run once).
- **Conversation:** worker Durable Object (one per conversation).
- **Bank webhook:** signed endpoint + outbox + accept-once consumer.
- **Month start:** Cron per company starts the Workflow.
- **Accountant wait:** `waitForEvent` with timeout (durable wait inside Workflow).
- **Budget / lock / stop:** coordinator Durable Object (per worker; holds budget, per-company+period lock, stop switch).
- **Unclear categorize:** worker model decides (draft/suggestion); unclear stays pending, never posted as matched.

## Evidence

- **Tests (final):** `npx vitest run test/step19-handoff.test.ts test/step19-gaps.test.ts test/step18-failure-cases.test.ts test/step18-regression.test.ts` — **35 passed** (4 files: Step 19 handoff 8/8, Step 19 gaps 5/5, Step 18 failure cases 21/21, Step 18 regression 1/1). `npm run typecheck` — PASS.
- **Step 19 handoff 8/8:** restart/start-record no duplicate (stable ID) PASS; same web event twice accepted once PASS; bad signature refused PASS; stop switch stops new work but running step finishes PASS; review never comes ends clear timeout state PASS; cross-tenant event cannot start/change another company PASS; email text stored reported never followed as instruction PASS; new worker resumes from case file only PASS.
- **Real local Workflow (wrangler dev, no deploy):** `WorkflowEntrypoint` `MonthlyCloseWorkflow` bound as local Workflow. Start logical stable ID `company:company-s19-wfproof:close:2026-12` (engine-safe instance mapping `company_company-s19-wfproof_close_2026-12`) ran reconcile → post_matches via DSOR door (posted) → collect_exceptions → owner_answers waitForEvent → accountant_signoff waitForEvent → deliver_reports; final `status:"completed"`. Starting same ID again returned same instance with preserved step outputs (no duplicate run).
- **Webhook proof:** duplicate event accepted once (`firstAccepted=true`, `secondAccepted=false`, `acceptedCount=1`); bad signature refused (`accepted=false`, `signatureValid=false`). HMAC verified before anything.
- **Neon dev (host/branch confirmed, no secrets printed):** Step 19 schema applied dev only. RLS forced on `matters`, `case_records`, `outbox_events` (all true/forced). Cross-tenant visible rows = 0/0/0; no-setting matters visible = 0. `case_records` UPDATE denied = true, DELETE denied = true (append-only). DSOR workflow proof rows verified before cleanup (`decisions=1 post_entries allowed/post_allowed`, `intents=1 post_entries committed`). Proof rows cleaned.
- **Case file resume:** case records carry origin (`reported`/`observed`/`inferred`), two times (`validAt`/`recordedAt`), decision recorded before action with KSOR version IDs and DSOR evidence ref ID; email stored as reported data and not followed as instruction; resume with no chat history returned `usedCaseFileOnly=true`, `reason=case_file`, next step from case file.
- **Artifacts:** `step-19-workers-delegate-workflows-execute/workflow-history.txt`, `step-19-workers-delegate-workflows-execute/workflow.png`.

## Gilsdorf grades (honest, evidence only)

| Requirement | Grade | Evidence | Gap |
| --- | --- | --- | --- |
| Workflow stable ID / restart no duplicate | Pass (local) | Logical stable ID `company:<id>:close:<yyyy-mm>` in code; test 1 PASS (restart between started/recorded no duplicate). Real local wrangler Workflow started same logical ID twice; same instance/step outputs preserved, no duplicate run. | Not deployed to Cloudflare. Local engine rejected colons (`WorkflowError: Workflow instance has invalid id`), so workflow instance ID mapped `:` → `_` while logical ID kept. |
| Signed webhook + accept-once | Pass (local) | HMAC verified before anything (`webhook-outbox.ts`); bad signature refused, duplicate event accepted once (tests 2,3 PASS; full-run proof `firstAccepted=true secondAccepted=false acceptedCount=1`). | Local/stub store; no deployed endpoint/real queue delivery. |
| Outbox + consumer | Partial (local/design) | Atomic same-transaction outbox write + accept-once consumer (`writeChangeAndOutbox`, `consumeOutboxEventOnce`); SQL design `step19-outbox.sql`. `queue()` handler exported + `handleOutboxBatch` reuses accept-once consumer (ack after handled; duplicate acked without re-handling) — test PASS. | Config/shape only for queue; no real Cloudflare Queue resource/consumer deployed. Not deployed. |
| Cron per company | Partial (config/handler) | `startMonthlyCloseForCompanies` starts one per company with stable ID (no loop-import-all); `wrangler.jsonc` cron `0 2 1 * *`. First-working-day guard (`isFirstWorkingDay`/`startMonthlyCloseIfFirstWorkingDay`) skips weekend 1st, runs Monday — tests PASS. | Not deployed/scheduled; not wired in primary `cloudflare.config.ts`. |
| waitForEvent review / timeout | Pass (local) | Test 5 PASS (review never comes => clear `timed_out_waiting_for_review`, ended). Real local workflow received owner_answers + accountant_signoff waitForEvent and completed. | Local/dev proof only; not deployed CF Workflow runtime. |
| Coordinator budget / lock / stop | Pass (local) | Real `CoordinatorDO` (Durable Object) exported + wrangler binding/migration; reuses `Coordinator` logic (budget/lock per company+period/stop switch in DO storage). Local wrangler dev proof (temp script outside repo, after Ready + warm GET): lock acquire ok, second acquire refused, budget exceeded blocks, stop switch blocks new work (JSON checks all ok). Worker-route test (`SELF.fetch` through worker fetch route to lock acquire) PASS. | Not deployed; local wrangler dev proof only (no deployed DO). |
| Case file SSoR (origin/two times/supersede/decision-before-action/evidence-by-ID) | Pass (local + dev schema) | Append-only `case_records` schema/RLS applied on Neon dev (forced RLS true). Server-assigned origin, `valid_at`/`recorded_at`, supersede (no edit/delete), decision recorded before action with KSOR version IDs and DSOR evidence ref ID. UPDATE/DELETE denied for app role. | Dev-only schema; not production. Case-file runtime proof local store (not full DB-backed runtime). |
| Resume from case file + email reported | Pass | Test 8 PASS (no chat history, `usedCaseFileOnly=true`, next step from case file). Test 7 PASS (email stored as `reported`, not followed as instruction). | Local store proof. |
| Tenant isolation | Pass (local + dev) | Cross-tenant event refused (test 6 PASS); company from verified payload/token context only. Neon dev RLS proof: cross-tenant visible rows 0/0/0, no-setting 0. | Dev-only DB proof; not deployed. |
| One full dev process + workflow.png | Partial | Full local wrangler dev run completed (reconcile→DSOR post→collect→owner answer→accountant signoff→deliver, status completed). `workflow-history.txt` captures real outputs. | `workflow.png` is a generated visual, not a real Cloudflare step-history screenshot. Run was local, not deployed. |
| Two-level approvals | Partial | Worker-level DSOR threshold/approval exists (Step 18, Rs 25,000). Process-level owner answers + accountant sign-off wait exists in workflow. | Not unified into one surfaced policy/UI; no deployed approval flow. |
| Decision log (founder-first) | Pass | Step 19 mechanism map recorded before build with options weighed and `Me (founder)`; closeout outcome recorded (2026-12-30/2026-12-31). | — |

## Practice

Practice: 12/12
Missed: none
My answers: 1A 2D 3C 4BC 5D 6B 7A 8C 9D 10A 11B 12D

## Reflection

- What I learned: The worker decides the unclear parts, but fixed money work belongs in a Workflow with a stable ID, and the case file, not chat history, is what lets a new worker continue a matter.
- What was hard: The outbox had the most moving parts and the local Workflow engine rejected my colon stable ID, so I kept the logical ID, mapped the engine ID, and proved restart, duplicate webhook and cross-tenant cases with tests before trusting it.
- What I will learn next on my own: How a real deployed Queue and Workflow carry one idempotency key end to end, so webhook to outbox to post can be proved once-only outside local dev.

## Status

- Step 19 closeout recorded. No new features. Ready to commit by founder. No deploy, no paid API.
