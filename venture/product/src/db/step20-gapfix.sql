-- Step 20 remaining gaps (dev only)
alter table whatsapp_links add column if not exists opt_in_at timestamptz;
alter table whatsapp_links add column if not exists opt_in_source text;
alter table whatsapp_links add column if not exists opted_out_at timestamptz;
alter table tenant_expenses add column if not exists media_type text;

create table if not exists tenant_settings (
  company_id text primary key,
  display_name text,
  approval_threshold_pkr numeric(12,2) not null default 25000,
  updated_by text,
  updated_at timestamptz not null default now()
);
alter table tenant_settings enable row level security;
alter table tenant_settings force row level security;
drop policy if exists tenant_settings_company on tenant_settings;
create policy tenant_settings_company on tenant_settings
  using (company_id = current_setting('app.company_id', true))
  with check (company_id = current_setting('app.company_id', true));
grant select, insert, update, delete on tenant_settings to ledger_app;

create table if not exists tenant_settings_audit (
  id text primary key,
  company_id text not null,
  changed_by text not null,
  changed_at timestamptz not null default now(),
  old_threshold_pkr numeric(12,2),
  new_threshold_pkr numeric(12,2),
  old_display_name text,
  new_display_name text
);
alter table tenant_settings_audit enable row level security;
alter table tenant_settings_audit force row level security;
drop policy if exists tenant_settings_audit_company on tenant_settings_audit;
create policy tenant_settings_audit_company on tenant_settings_audit
  using (company_id = current_setting('app.company_id', true))
  with check (company_id = current_setting('app.company_id', true));
grant select, insert, update, delete on tenant_settings_audit to ledger_app;
