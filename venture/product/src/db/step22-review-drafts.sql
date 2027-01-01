-- Step 22: server-side review draft per person (cross-host). Exact text per question id.
create table if not exists tenant_review_drafts (
  company_id text not null,
  user_id text not null,
  month text not null,
  drafts jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (company_id, user_id, month)
);
alter table tenant_review_drafts enable row level security;
alter table tenant_review_drafts force row level security;
drop policy if exists tenant_review_drafts_company on tenant_review_drafts;
create policy tenant_review_drafts_company on tenant_review_drafts
  using (company_id = current_setting('app.company_id', true))
  with check (company_id = current_setting('app.company_id', true));
grant select, insert, update, delete on tenant_review_drafts to ledger_app;