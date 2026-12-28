Done when: ledger-desk-toolkit Worker has /hello, /count/<company> with a Durable Object per company, and /rows reading a Neon notes table with RLS forced, proven by 3 tests, deployed once, screenshot taken, then every resource deleted and recorded in CLEANUP.md, billing notification set before first deploy.

## 1. What we deployed

- **Cloudflare Worker:** `ledger-desk-toolkit`, deployed with `npx cf deploy --secrets-file .dev.vars`.
- **URL:** its workers.dev address (deleted)
- **Deployed version ID at cleanup-list time:** `9125e052-0153-4390-94bd-d860b8c1dc02`
- **Routes:** `/hello`, `/count/<company>`, `/rows`.
- **CompanyCounter Durable Object:** class `CompanyCounter`, declared in `cloudflare.config.ts` with `exports.durableObject({ storage: "sqlite" })`. The Worker gets one object per company using the name `company:<company>`. Local checks showed `/count/shop-a` returning counts 1 and 2 while `/count/shop-b` returned 1; the deployed `/count/shop-a` call returned `{"company":"shop-a","count":1}`.
- **Neon:** the project created for Step 5, database `neondb`, table `notes (company_id text NOT NULL, body text NOT NULL)` in schema `public`. Seeded rows: `shop-a` / `First note for Shop A` and `shop-b` / `First note for Shop B`, each seeded in its own transaction with `set_config('app.company_id', ..., true)`.
- **RLS policy:** row-level security is enabled and forced on `notes`; policy `notes_tenant_isolation` uses `company_id = nullif(current_setting('app.company_id', true), '')` in both `USING` and `WITH CHECK`.
- **Role:** `ledger_desk_app` is a login role with `NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS` (checked: `rolcanlogin=true`, `rolsuper=false`, `rolbypassrls=false`). It owns `notes` and was granted `CONNECT` on `neondb`, `USAGE` on `public`, and `SELECT` on `notes`.
- **Migration file:** `migrations/001_notes_rls.sql` creates the table, policy and role setup.

## 2. The proof

The three wall tests in `test/index.test.ts`:

1. Query as `shop-a` returns only Shop A's row:

```json
[{"company_id":"shop-a","body":"First note for Shop A"}]
```

2. Query as `shop-a` filtering for `shop-b` (`/rows?company_id=shop-b` with `x-company-id: shop-a`) returns:

```json
[]
```

3. Query with no company set returns:

```json
[]
```

Running against the deployed Worker gave the same results:

```text
x-company-id: shop-a -> 200 [{"company_id":"shop-a","body":"First note for Shop A"}]
x-company-id: shop-b -> 200 [{"company_id":"shop-b","body":"First note for Shop B"}]
no header             -> 200 []
```

**Failing first:** temporarily ran `ALTER TABLE notes NO FORCE ROW LEVEL SECURITY;`. All 3 wall tests failed: as `shop-a` returned both shops' rows; as `shop-a` filtering for `shop-b` returned the `shop-b` row; with no header returned both rows. Then restored `ALTER TABLE notes FORCE ROW LEVEL SECURITY;` and confirmed the table state had `relrowsecurity: true` and `relforcerowsecurity: true`; all 5 tests passed (`2` existing route tests plus the `3` wall tests).

**Screenshot:** `cloud.png` is in the step folder. It is a screenshot of terminal output because a browser cannot send the `x-company-id` header.

## 3. How isolation works

- The request carries the toolkit-only test header `x-company-id` (a comment in `src/index.ts` records that from Step 20 on, the company always comes from the signed-in user, never from a header).
- The Worker reads the header (empty string when absent) and uses `@neondatabase/serverless` to run one transaction with `sql.transaction([...])`: first `SELECT set_config('app.company_id', ${companyId}, true)`, then `SELECT company_id, body FROM notes ...`. The `true` makes the setting transaction-local.
- The RLS policy compares each row's `company_id` to `current_setting('app.company_id', true)`. With no header, `nullif(..., '')` is null, so no row matches and the result is `[]`.
- The Worker connects as `ledger_desk_app`, which has `NOBYPASSRLS`. `FORCE ROW LEVEL SECURITY` makes the policy apply even to the table owner, and `ledger_desk_app` is the owner of `notes`. The app role cannot bypass RLS. (`neondb_owner`, the project owner role, has `rolbypassrls=true`, but the Worker does not connect as it.)

## 4. Secrets

- `DATABASE_URL` is stored as a Cloudflare Worker secret on `ledger-desk-toolkit`, holding the `ledger_desk_app` connection string. It was supplied at deploy time with `--secrets-file .dev.vars`, and the deploy output displayed the binding as hidden.
- `.dev.vars` was local and git-ignored by `.gitignore` rule `.dev.vars`; it was deleted during cleanup after the Worker and Neon project were removed. `.gitignore` was fixed from `.dev.vars*` to `.dev.vars` plus `!.dev.vars.example`, so the placeholder file `.dev.vars.example` is not ignored; confirmed with `git check-ignore -v`.
- `.dev.vars.example` contains only placeholder values.
- The `ledger_desk_app` password was generated locally and written only to `.dev.vars`; it never appeared in chat, the SQL file, `NOTES.md` or Git. The migration SQL contains no password.
- No secret was printed, and no secret was committed.

## 5. Billing alert

- **Policy:** `Ledger Desk worker usage alert` (`billing_usage_alert`), enabled, threshold 1,000 Workers requests (`worker_requests`), with an email destination configured in Cloudflare (not recorded here). It was set on 2026-12-28 before any deploy. This is an informational usage alert, not a dollar spending limit or a block.
- **Decision: keep it.** It is an account-level notification, not a resource tied to this practice Worker; it costs nothing, holds no data or secret, and will warn about unexpected Worker usage in later steps too.
- **Neon plan:** Free ($0/month). Limits from Neon's official plans page (last updated 2026-12-23): 100 projects; 10 branches per project; 100 CU-hours of compute per project per month; autoscaling up to 2 CU (about 8 GB RAM); scale to zero after 5 minutes of inactivity (cannot be disabled); 1 GB Postgres storage per project, up to 20 GB total across all projects; 5 GB public network transfer per project per month; 6-hour instant restore history, up to 1 GB of changes per project; 1 manual snapshot; 60,000 Managed Better Auth MAU per project; 1 day of monitoring history; community support. Spending notifications are not available on Free.

## 6. Cleanup

Deletion is done. On 2026-12-28 I deleted the Cloudflare Worker `ledger-desk-toolkit` from the Cloudflare dashboard and deleted the Neon project from the Neon Console. The billing alert was kept. The local `.dev.vars` file was also deleted after the resources were gone. See `CLEANUP.md` in `venture/toolkit/cloud-afternoon/` for every Cloudflare and Neon resource, where it lives, and the steps used.

## 7. Instruction 7: where it ran, what it costs, and what breaks first

### Where each piece ran

- **Cloudflare Worker:** `ledger-desk-toolkit` ran on Cloudflare's global network. It is stateless between requests: each request invokes the Worker code, and the Worker stores nothing in its own memory after the response.
- **Durable Object:** `CompanyCounter` ran on Cloudflare as part of the Worker, with SQLite-backed Durable Object storage. The name `company:<company>` selected the object and therefore whose counter was incremented; each object handled its requests one at a time.
- **Secret:** `DATABASE_URL` was stored as a Cloudflare Worker secret on `ledger-desk-toolkit` and injected into the Worker as `env.DATABASE_URL` at runtime. The local copy was in `.dev.vars`, which was git-ignored and later deleted.
- **Neon:** Postgres ran in the Neon project created for Step 5 (default branch, database `neondb`), with the `notes` table and the `ledger_desk_app` role. The Worker reached it over the public network with `@neondatabase/serverless` (HTTP), setting `app.company_id` for one transaction per request.

### Cost at 100 requests/day per shop

Assumptions: a 30-day month; 100 requests/day per shop means **10 shops = 1,000 requests/day = 30,000 requests/month** and **1,000 shops = 100,000 requests/day = 3,000,000 requests/month**. All requests count as Worker requests. For the per-product figures below, I show the case where the requests hit that product's route (`/count` for Durable Objects, `/rows` for Neon); a split across routes lowers the per-product use except the Worker, which sees every request. Amounts are in USD from the official docs checked on 2026-12-28.

| Piece | 10 shops (1,000 requests/day) | 1,000 shops (100,000 requests/day) |
| --- | --- | --- |
| **Worker — Free** (100,000 requests/day; 10 ms CPU per invocation) | $0; 1,000/day is 1% of the daily request limit. | $0 at exactly 100,000/day, with **zero headroom**: any extra request goes over the daily limit. CPU per invocation was not measured; a tiny Worker doing one query should stay under 10 ms, but that is not verified. |
| **Worker — Paid** (Workers Paid is $5/month minimum for the account and includes Workers and Durable Objects; 10M requests/month included, then $0.30/million; 30M CPU-ms included, then $0.02/million) | $5/month minimum; 30,000 of 10M requests included. | $5/month minimum; 3M of 10M requests included. CPU is not measured: 3M × 10 ms would equal the 30M CPU-ms allowance, and the actual CPU time should be much lower because most time waits on Neon. |
| **Durable Object — Free** (100,000 requests/day; 100,000 rows written/day; 5M rows read/day; 13,000 GB-s/day; 5 GB SQLite storage) | $0 if all requests hit `/count`: 1,000 requests/day and about 1,000 row writes/day, far below the daily limits. | $0 only if all requests hit `/count` at exactly 100,000/day: requests and row writes are each at the daily cap (zero headroom). Exceeding these free limits can fail further operations or stop SQLite-backed objects from starting until the 00:00 UTC reset. Storage and duration are far below the allowances for this counter. |
| **Durable Object — Paid** (part of the $5 Workers Paid minimum; 1M requests/month included, then $0.15/million; 400,000 GB-s/month included, then $12.50/million GB-s; 50M rows written/month and 25B rows read/month included; 5 GB-month storage included, then $0.20/GB-month) | Included in the $5 minimum; DO requests are below 1M/month. | If all 3M requests hit `/count`: 2M over the 1M included × $0.15/million = **$0.30**, so Cloudflare is **$5.30/month**. Fewer `/count` calls reduce that overage, down to $5.00. Duration/storage should stay within included amounts for this small counter, but were not measured. |
| **Neon — Free** (100 CU-hours/project/month; 1 GB storage/project; 5 GB public network transfer/project/month; scale to zero after 5 min; autoscaling up to 2 CU) | $0 if compute active time stays within 100 CU-hours. With `/rows` requests every ~1.4 minutes around the clock, compute never hits the 5-minute idle timeout: 0.25 CU × 720 hours = **180 CU-hours**, so Free would suspend the project after about 400 active hours (~day 17 of a 24/7 month) until the next billing period or upgrade. If traffic is concentrated in roughly 13.3 active hours/day or less with quiet gaps, active time can be ~400 hours or less and fit. Storage and transfer are far below the Free limits for tiny rows. | $0 is not enough if `/rows` traffic continues: ~1.16 requests/second on average keeps compute awake all month, so 0.25 CU × 720 hours = **180 CU-hours** against 100 included; Free would suspend compute after about 400 active hours (~day 17), sooner if autoscaling raises the compute size above 0.25 CU. Storage and transfer are far below the Free limits for this tiny table. |
| **Neon — Launch** (cheapest paid Neon plan: pay as you go, no monthly minimum; $0.106/CU-hour; $0.35/GB-month storage; 500 GB public network transfer/project/month included, then $0.09/GB) | At 0.25 CU running 24/7: 180 CU-hours × $0.106 = **$19.08/month**; if active only ~13.3 hours/day (~100 CU-hours), about **$10.60/month**; with long idle gaps, less. Storage for two tiny rows is under $0.01/month, and transfer is far below 500 GB. | At 0.25 CU running 24/7: 180 CU-hours × $0.106 = **$19.08/month**. If average compute is 0.5 CU, it doubles to $38.16/month; actual CU-hours must be measured. Storage and transfer for tiny rows are far below the included amounts (3M responses at ~100 bytes each is ~0.3 GB vs 500 GB included). |
| **Secret `DATABASE_URL`** | No separate charge; it is a Worker secret binding. | No separate charge; it is a Worker secret binding. |

**Rough paid total at these assumptions:** at 10 shops, Cloudflare is $5/month minimum and Neon Launch is roughly $0–$19/month depending on active hours (about $5–$24/month; if all traffic is `/count`, Neon is idle and the total is $5/month). At 1,000 shops, Cloudflare is $5.00–$5.30/month and Neon Launch starts around $19.08/month at 0.25 CU, so roughly **$24–$24.40/month or more** before any other services. These are estimates, not billed measurements; the Neon compute time and Worker CPU time were never measured. Workers Logs and traces were enabled in `cloudflare.config.ts` and have separate Observability pricing, which is not included above.

### What would break first, in order (Free plans)

1. **Neon Free compute allowance (`100 CU-hours/project/month`)** — if there is steady `/rows` traffic, this can run out even at 10 shops because requests keep the compute awake and prevent scale to zero; at 1,000 shops it is certain on a 24/7 month at the 0.25 CU minimum (180 CU-hours, exhausting the allowance around day 17). When it runs out, Neon suspends the project's compute until the next billing period or upgrade.
2. **Cloudflare Workers Free daily request cap (`100,000/day`)** — at 1,000 shops × 100 requests/day the account is at exactly 100,000/day with no headroom; one extra request goes over and fails on Free. If all requests hit `/count`, the Durable Object free limits also reach exactly 100,000 requests/day and 100,000 rows written/day at the same point, so any extra call or write can fail.
3. **Neon Free public network transfer (`5 GB/project/month`) and storage (`1 GB/project`)** — far later for this table. At 3M `/rows` responses of ~100 bytes each, transfer is ~0.3 GB, well under 5 GB, and two tiny rows are far under 1 GB. This would only matter with much larger responses, many more rows, or heavy other Neon services.

On paid plans, nothing fails at these volumes; the first extra charges would be Durable Object requests above 1M/month (up to $0.30/month at 1,000 shops) and Neon Launch compute from the first CU-hour (~$19.08/month for 180 CU-hours at 0.25 CU), with paid storage and transfer allowances still far away.

### Design weakness: one role owned the table

- **What we did:** `ledger_desk_app` owns `notes`. A table owner is not subject to its own row-level security unless `FORCE ROW LEVEL SECURITY` is on, so my failing-first test only became meaningful after `ledger_desk_app` owned the table: with `FORCE` removed, all 3 wall tests leaked rows; with `FORCE` restored, all 3 passed.
- **The risk:** `ledger_desk_app` has `NOBYPASSRLS` for ordinary queries, but as the table owner it can still `ALTER TABLE notes NO FORCE ROW LEVEL SECURITY`, alter or drop the policy, or alter/drop the table if its credentials leaked or the Worker were compromised. `FORCE` is a guard, but the Worker role itself has the power to turn it off.
- **Two-role design instead:** a separate owner/migration role (used only for migrations and administration, not given to the Worker) owns `notes` and defines the RLS policy. The Worker role `ledger_desk_app` has only runtime privileges — for example `CONNECT`, `USAGE` on schema `public`, and `SELECT` on `notes` — with `NOBYPASSRLS` and **no ownership**. Keep `FORCE ROW LEVEL SECURITY` as defense in depth, so even an accidental owner-style grant would still be filtered. If a later feature needs writes, grant `INSERT`, `UPDATE` and `DELETE` on `notes` and rely on the existing `WITH CHECK` policy, without making the Worker role the owner.
- **What to use from Step 20 on:** use the **two-role design**. Keep Step 5's single-role ownership only as the practice record (it was deleted on 2026-12-28). This is recorded in `venture/docs/decision-log.md` on 2026-12-28.

**Official docs used (checked 2026-12-28):**

- Cloudflare Workers pricing: https://developers.cloudflare.com/workers/platform/pricing/ (page updated 2026-12-21)
- Cloudflare Durable Objects pricing: https://developers.cloudflare.com/durable-objects/platform/pricing/ (page updated 2026-12-23)
- Cloudflare Observability pricing: https://developers.cloudflare.com/observability/pricing/ (page updated 2026-12-14)
- Neon plans: https://neon.com/docs/introduction/plans (last updated 2026-12-23)

## 8. What surprised me / what to remember next time

- The first `cf deploy` stopped at the `workers.dev` subdomain check; the subdomain already existed, and the next attempt cleared that check.
- The next deploy attempt failed because `DATABASE_URL` is a required secret in `cloudflare.config.ts` and a brand-new Worker cannot have secrets set with `cf workers secrets update` before it exists. A first deploy with required secrets needs `--secrets-file .dev.vars`.
- `cf init`'s default `.dev.vars*` ignore rule also hid `.dev.vars.example`; changing it to `.dev.vars` + `!.dev.vars.example` fixed that.
- `ALTER TABLE notes OWNER TO ledger_desk_app` first failed with `must be able to SET ROLE "ledger_desk_app"`, then with `permission denied for schema public`. It needed `GRANT ledger_desk_app TO neondb_owner` and a temporary `GRANT CREATE ON SCHEMA public TO ledger_desk_app` (revoked afterward).
- Removing `FORCE ROW LEVEL SECURITY` did not change the Worker's access at first because `ledger_desk_app` was not the table owner then. Making `ledger_desk_app` the owner made the failing-then-passing FORCE test meaningful.
- `neondb_owner` has `rolbypassrls=true`; the Worker has to use the `ledger_desk_app` connection (where `rolbypassrls=false`), not the project owner connection.
- With the HTTP Neon driver, `set_config(..., true)` and the `SELECT` must be in the same transaction, done with `sql.transaction([...])`.
- `psql` and the `neon` CLI were not installed locally, so admin queries used Node with `@neondatabase/serverless`.
- One PowerShell request to deployed `/hello` failed once with error code 1042 and succeeded on retry.
- A browser cannot send `x-company-id`, so the proof screenshot is terminal output.

## 9. Practice questions

Practice: 9 of 10

Score 9/10, answered on my own before opening answers.

My answers: 1A 2C 3D 4C,D 5A 6B 7D 8B 9C 10A.

Missed: Q3 only, domain: cloud cost and billing habits (Domain 1 in the step answer key). Correct answer B, billing notification before first deploy, which is what I actually did in this session.

## 10. Dr. Gilsdorf grades

| Area | Grade | Evidence from this session | What is missing |
| --- | --- | --- | --- |
| Correctness | 8/10 | `/hello`, `/count/<company>` and `/rows` worked locally and on the deployed Worker; `/count/shop-a` returned 1 then 2 while `/count/shop-b` returned 1; all 5 tests passed; all 3 wall tests failed after temporarily removing FORCE and passed after restoring it; deployed `/rows` matched local results for `shop-a`, `shop-b` and no header; every resource was deleted and recorded. | No tests for `/count` with a missing or empty company, or for malformed routes; `/count` was checked locally and once deployed, but not with a failing-first test; cost figures are estimates, not billed usage; Worker CPU and Neon active hours were not measured. |
| Safety, tenant isolation and privacy | 7/10 | RLS was enabled and forced; `ledger_desk_app` has `NOBYPASSRLS`; wall tests prove `shop-a` cannot see `shop-b` even when asking for it and no header returns `[]`; failing-first proof; no secret was printed or committed; `.dev.vars` was git-ignored and deleted; personal subdomain URL and billing policy ID were removed from notes and cleanup; resources were deleted; billing alert kept. | `ledger_desk_app` owned `notes`, so the Worker role could in theory alter the table or disable RLS/FORCE; the `x-company-id` header is caller-controlled in this toolkit (must be replaced by the signed-in company from Step 20); Neon Free has no spending notifications, and the Cloudflare alert is informational rather than a spending cap. |
| Clarity | 8/10 | Notes record what was deployed, the proof, how isolation works, secrets handling, billing alert, cleanup, cost estimates with official citations, the two-role comparison, decision log entry, practice record and reflection; `CLEANUP.md` lists each resource with its status. | Cost calculations rest on assumptions (active hours, 0.25 CU, tiny rows, how requests split across routes) that were not measured; `CLEANUP.md` keeps the old commands beside the completed status; the notes do not record route or hours. |

## 11. What I would do differently

- I would use a separate owner/migration role and a Worker role that is not the table owner from the start, instead of making `ledger_desk_app` own `notes` and needing temporary grants.
- I would deploy the first version with `npx cf deploy --secrets-file .dev.vars` on purpose, because a required Worker secret cannot be set before the Worker exists.
- I would check the `.gitignore` created by `cf init` immediately and change `.dev.vars*` to `.dev.vars` with `!.dev.vars.example` before adding files.
- I would plan for terminal output as the `/rows` proof from the start, since a browser cannot send the `x-company-id` header.
- I would write the cost and break-point notes while the deployment is fresh instead of leaving Instruction 7 for the final review.

## Reflection

- What I learned: I learned how a stateless Worker runs per request, how a Durable Object's name decides whose state it holds, and how forced RLS with `set_config(..., true)` limits each transaction to one company. I also learned to keep secrets in a git-ignored `.dev.vars` locally and in Worker secrets when deployed, to set a billing alert before the first deploy, and to delete every resource and record it.
- What was hard, and how I got past it: The first deploy failed because `DATABASE_URL` was a required secret and the Worker did not exist yet; I used `npx cf deploy --secrets-file .dev.vars`. `cf init`'s `.dev.vars*` rule hid `.dev.vars.example`, so I changed it to `.dev.vars` plus `!.dev.vars.example`. Making `ledger_desk_app` the table owner failed with SET ROLE and schema permission errors; I granted the needed permissions temporarily and revoked the schema permission afterward. A browser cannot send `x-company-id`, so the screenshot `cloud.png` is terminal output.
- What I will learn next on my own: I will learn the two-role design where a separate owner holds the schema and the Worker role does not own the table, and I will practise explaining the RLS policy back in my own words.
