# Cleanup: Step 5 cloud resources

Everything created for the Step 5 practice in Cloudflare and Neon, and how to delete each one yourself, in safe order. The Cloudflare commands are kept as the record of how to delete them.

**Cleanup done by the learner on 2026-12-28:** the Cloudflare Worker `ledger-desk-toolkit` was deleted from the Cloudflare dashboard, the Neon project was deleted from the Neon Console (removing its database, table and role), and the local `.dev.vars` file was deleted. The billing alert policy was kept.

Safe order: cut the Worker's database access first, then remove the Worker (which removes its Durable Object), then remove the Neon data objects, role, database and project. Keep the billing alert.

| # | Resource | Lives in | Status |
| --- | --- | --- | --- |
| 1 | Worker secret `DATABASE_URL` | Cloudflare, on Worker `ledger-desk-toolkit` | **Deleted** (with the Worker) |
| 2 | Worker `ledger-desk-toolkit` | Cloudflare | **Deleted** by me from the Cloudflare dashboard, 2026-12-28 |
| 2a | Durable Object namespace `CompanyCounter` and its SQLite storage | Cloudflare, owned by Worker `ledger-desk-toolkit` | **Deleted** (with the Worker) |
| 3 | Table `public.notes` (rows and policy `notes_tenant_isolation`) | Neon, database `neondb` | **Deleted** (with the Neon project) |
| 4 | Role `ledger_desk_app` | Neon, project branch | **Deleted** (with the Neon project) |
| 5 | Database `neondb` | Neon, project default branch | **Deleted** (with the Neon project) |
| 6 | Neon project (default branch and its compute) | Neon | **Deleted** by me from the Neon Console, 2026-12-28 |
| — | Billing alert policy `Ledger Desk worker usage alert` | Cloudflare account | **Kept** |

## Cloudflare

### 1. Worker secret `DATABASE_URL`

- **Status:** Deleted with Worker `ledger-desk-toolkit` on 2026-12-28.
- **Where:** Cloudflare dashboard → Workers & Pages → `ledger-desk-toolkit` → Settings → Variables and Secrets. It is a Secret binding to the `ledger_desk_app` connection string; the value is not recorded in this repo.
- **Delete yourself:**

```powershell
npx cf workers secrets delete DATABASE_URL --worker ledger-desk-toolkit --force
```

This creates a new Worker version without the secret, cutting the Worker's access to Neon.

- **Confirm gone:** `npx cf workers secrets list --worker ledger-desk-toolkit` should not list `DATABASE_URL`.
- Doing this before deleting the Worker means the database credential stops working before the Worker disappears.

### 2. Worker `ledger-desk-toolkit`

- **Status:** Deleted by me from the Cloudflare dashboard on 2026-12-28.
- **Where:** Cloudflare dashboard → Workers & Pages → `ledger-desk-toolkit`; deployed at its workers.dev address (deleted); deployed version at cleanup time: `9125e052-0153-4390-94bd-d860b8c1dc02`.
- **Delete yourself:**

```powershell
npx cf workers delete ledger-desk-toolkit --force
```

This deletes the Worker, all its versions and deployments, its `workers.dev` trigger, and the Durable Object namespace it implements. No other Worker references it, so do not pass `--delete-with-references`.

- **Confirm gone:** `npx cf workers list` should not show `ledger-desk-toolkit`; opening the workers.dev URL should fail; `npx cf durable-objects namespaces list` should not show a namespace for this Worker.

### 2a. Durable Object namespace `CompanyCounter`

- **Status:** Deleted with Worker `ledger-desk-toolkit` on 2026-12-28.
- **Where:** Cloudflare, created by deploying `ledger-desk-toolkit`; SQLite-backed; holds the counter objects named `company:<company>`. There is no separate namespace resource or separate delete command — Cloudflare deletes the namespace and its stored state when the Worker that implements it is deleted.
- **Delete yourself:** complete step 2.
- **Confirm gone:** run `npx cf durable-objects namespaces list` after step 2; no `CompanyCounter` namespace owned by `ledger-desk-toolkit` remains.

## Neon

All four Neon items live in the Neon project you created for Step 5 (its default branch and database `neondb`). Steps 3–6 remove them one by one; deleting the project in step 6 also removes anything still left in steps 3–5, because a Neon project owns its branches, computes, databases and roles. Deleted projects can be recovered in the Neon Console for 7 days, then are permanently gone — do not recover it.

**Cleanup done:** the Neon project was deleted from the Neon Console on 2026-12-28, which removed the database, table, role, default branch and compute. The individual steps below are kept as the record of how to remove each item.

### 3. Table `notes` (rows and policy included)

- **Status:** Deleted with the Neon project on 2026-12-28.
- **Where:** Neon Console → project → default branch → **SQL Editor**, in database `neondb`, schema `public`. It contains the `shop-a` and `shop-b` rows, row-level security enabled and forced, policy `notes_tenant_isolation`, and is owned by `ledger_desk_app`.
- **Delete yourself:** in the SQL Editor connected as `neondb_owner`:

```sql
DROP TABLE IF EXISTS public.notes;
```

This drops the table, its rows, its indexes and its RLS policy.

- **Confirm gone:** run `SELECT to_regclass('public.notes');` — it should return null.

### 4. Role `ledger_desk_app`

- **Status:** Deleted with the Neon project on 2026-12-28.
- **Where:** Neon Console → project → default branch → **Roles**. It is a login role without superuser or `BYPASSRLS`; it owned `notes`, had `CONNECT` on `neondb` and `USAGE` on schema `public`, and was granted to `neondb_owner` so ownership of `notes` could be transferred.
- **Delete yourself:** after step 3, in the SQL Editor connected as `neondb_owner`:

```sql
REVOKE CONNECT ON DATABASE neondb FROM ledger_desk_app;
REVOKE USAGE ON SCHEMA public FROM ledger_desk_app;
REVOKE ledger_desk_app FROM neondb_owner;
DROP ROLE ledger_desk_app;
```

Dropping the role also removes its password and its grants. Do not drop it before dropping `notes`, because the role owns that table.

- **Confirm gone:** `SELECT rolname FROM pg_roles WHERE rolname = 'ledger_desk_app';` should return zero rows.

### 5. Database `neondb`

- **Status:** Deleted with the Neon project on 2026-12-28.
- **Where:** Neon Console → project → default branch → **Databases**. It is the project's default database, owned by `neondb_owner`.
- **Delete yourself:** Neon Console → project → default branch → **Databases** → click the delete icon next to `neondb` → **Delete**. (A database cannot be dropped from a connection to itself, so the Console is the simplest exact step. Deleting a database removes all its objects; roles are separate.)
- **Confirm gone:** the Databases list no longer shows `neondb`.

### 6. Neon project (default branch and compute included)

- **Status:** Deleted by me from the Neon Console on 2026-12-28.
- **Where:** Neon Console → Projects → the project created for Step 5. The project owns its default branch and primary compute (and any databases/roles not already removed above).
- **Delete yourself:** Neon Console → open the project → **Settings** → **General** tab → under **Delete project**, select **Delete project** and confirm.
- **Confirm gone:** the Neon Console **Projects** list no longer shows the project. Neon keeps it recoverable for 7 days; after 7 days it is permanently deleted.

## Cloudflare billing alert policy — KEPT

- **Status:** Kept (not deleted).
- **Where:** Cloudflare dashboard → Notifications → `Ledger Desk worker usage alert` (`billing_usage_alert`), enabled, threshold 1,000 Worker requests, with an email destination configured in Cloudflare (not recorded here).
- **Decision: kept.** It is an account-level usage notification, not a resource tied to this practice Worker. It costs nothing, holds no data or secret, and will warn you about unexpected Worker usage in the later steps that also deploy Workers. Deleting it would remove that safety net. It is only an informational alert, not a spending cap or a block.
- If you decide to delete it anyway:

```powershell
npx cf alerting policies list
npx cf alerting policies delete <policy-id> --force
```

Use the policy ID shown by the list command, then confirm with `npx cf alerting policies list`.

## Not created by us (keep)

- **Cloudflare `workers.dev` subdomain:** already existed before this step; it is account-level and is not deleted. Removing the Worker in step 2 removes only its trigger under that subdomain.

## Local file (not a cloud resource)

- `venture/toolkit/cloud-afternoon/.dev.vars` held the `ledger_desk_app` connection string written during this step. It was git-ignored (`.gitignore` rule `.dev.vars`). **Deleted on 2026-12-28** by me after the Worker and Neon project were deleted.
