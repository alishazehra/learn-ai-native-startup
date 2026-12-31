-- Step 20 tenant slice tables (dev proof). Company scoping via app.company_id + RLS.
create table if not exists tenant_expenses (
  id text primary key,
  company_id text not null,
  amount_pkr numeric(12,2) not null,
  note text not null default '',
  created_by text not null,
  created_at timestamptz not null default now()
);

create table if not exists tenant_pending_actions (
  id text primary key,
  company_id text not null,
  kind text not null,
  status text not null default 'pending',
  requested_by text not null,
  created_at timestamptz not null default now()
);

create table if not exists tenant_invitations (
  id text primary key,
  company_id text not null,
  email text not null,
  role text not null,
  status text not null default 'pending',
  invited_by text not null,
  created_at timestamptz not null default now()
);

alter table tenant_expenses enable row level security;
alter table tenant_expenses force row level security;
drop policy if exists tenant_expenses_company on tenant_expenses;
create policy tenant_expenses_company on tenant_expenses
  using (company_id = current_setting('app.company_id', true))
  with check (company_id = current_setting('app.company_id', true));

alter table tenant_pending_actions enable row level security;
alter table tenant_pending_actions force row level security;
drop policy if exists tenant_pending_actions_company on tenant_pending_actions;
create policy tenant_pending_actions_company on tenant_pending_actions
  using (company_id = current_setting('app.company_id', true))
  with check (company_id = current_setting('app.company_id', true));

alter table tenant_invitations enable row level security;
alter table tenant_invitations force row level security;
drop policy if exists tenant_invitations_company on tenant_invitations;
create policy tenant_invitations_company on tenant_invitations
  using (company_id = current_setting('app.company_id', true))
  with check (company_id = current_setting('app.company_id', true));

grant select, insert, update, delete on tenant_expenses to ledger_app;
grant select, insert, update, delete on tenant_pending_actions to ledger_app;
grant select, insert, update, delete on tenant_invitations to ledger_app;
