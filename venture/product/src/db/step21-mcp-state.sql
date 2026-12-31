-- Step 21 MCP state (dev proof). Minimal DB-backed tables for ask_books + close/questions/exceptions.
-- Add structured columns to tenant_expenses (additive).
alter table tenant_expenses add column if not exists expense_date date;
alter table tenant_expenses add column if not exists category text;
alter table tenant_expenses add column if not exists supplier text;
alter table tenant_expenses add column if not exists currency text not null default 'PKR';
alter table tenant_expenses add column if not exists receipt_ref text;

create table if not exists tenant_closes (
  company_id text not null,
  month text not null,
  status text not null,
  submitted_by text not null,
  approved_by text,
  approved_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (company_id, month)
);
alter table tenant_closes enable row level security;
alter table tenant_closes force row level security;
drop policy if exists tenant_closes_company on tenant_closes;
create policy tenant_closes_company on tenant_closes
  using (company_id = current_setting('app.company_id', true))
  with check (company_id = current_setting('app.company_id', true));

create table if not exists tenant_close_questions (
  question_id text primary key,
  company_id text not null,
  month text not null,
  status text not null default 'open',
  prompt text not null,
  created_at timestamptz not null default now(),
  created_by_role text not null,
  answer_text text,
  answered_at timestamptz,
  answered_by_role text
);
alter table tenant_close_questions enable row level security;
alter table tenant_close_questions force row level security;
drop policy if exists tenant_close_questions_company on tenant_close_questions;
create policy tenant_close_questions_company on tenant_close_questions
  using (company_id = current_setting('app.company_id', true))
  with check (company_id = current_setting('app.company_id', true));

create table if not exists tenant_close_exceptions (
  exception_id text primary key,
  company_id text not null,
  month text not null,
  severity text not null,
  kind text not null,
  summary text not null,
  related_entry_ids jsonb not null default '[]'::jsonb,
  detected_at timestamptz not null default now(),
  status text not null default 'open'
);
alter table tenant_close_exceptions enable row level security;
alter table tenant_close_exceptions force row level security;
drop policy if exists tenant_close_exceptions_company on tenant_close_exceptions;
create policy tenant_close_exceptions_company on tenant_close_exceptions
  using (company_id = current_setting('app.company_id', true))
  with check (company_id = current_setting('app.company_id', true));

grant select, insert, update, delete on tenant_closes to ledger_app;
grant select, insert, update, delete on tenant_close_questions to ledger_app;
grant select, insert, update, delete on tenant_close_exceptions to ledger_app;
