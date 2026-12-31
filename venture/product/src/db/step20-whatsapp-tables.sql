-- Step 20 WhatsApp durable tables (dev). RLS by company_id where applicable.
create table if not exists whatsapp_links (
  phone text primary key,
  company_id text not null,
  user_id text not null,
  role text not null,
  active boolean not null default true,
  linked_at timestamptz not null default now()
);
create table if not exists whatsapp_link_codes (
  id text primary key,
  phone text not null,
  company_id text not null,
  user_id text not null,
  role text not null,
  code_hash text not null,
  expires_at timestamptz not null,
  used boolean not null default false,
  attempts int not null default 0,
  locked boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists whatsapp_processed_messages (
  message_id text primary key,
  phone text not null,
  company_id text,
  processed_at timestamptz not null default now()
);
create table if not exists whatsapp_last_inbound (
  phone text primary key,
  company_id text,
  last_inbound_at timestamptz not null
);

alter table whatsapp_links enable row level security;
alter table whatsapp_links force row level security;
drop policy if exists whatsapp_links_company on whatsapp_links;
create policy whatsapp_links_company on whatsapp_links
  using (company_id = current_setting('app.company_id', true))
  with check (company_id = current_setting('app.company_id', true));

alter table whatsapp_link_codes enable row level security;
alter table whatsapp_link_codes force row level security;
drop policy if exists whatsapp_link_codes_company on whatsapp_link_codes;
create policy whatsapp_link_codes_company on whatsapp_link_codes
  using (company_id = current_setting('app.company_id', true))
  with check (company_id = current_setting('app.company_id', true));

-- processed_messages/last_inbound are phone-keyed inbound records; keep RLS but allow by company when set.
alter table whatsapp_processed_messages enable row level security;
alter table whatsapp_processed_messages force row level security;
drop policy if exists whatsapp_processed_messages_company on whatsapp_processed_messages;
create policy whatsapp_processed_messages_company on whatsapp_processed_messages
  using (company_id is null or company_id = current_setting('app.company_id', true))
  with check (company_id is null or company_id = current_setting('app.company_id', true));

alter table whatsapp_last_inbound enable row level security;
alter table whatsapp_last_inbound force row level security;
drop policy if exists whatsapp_last_inbound_company on whatsapp_last_inbound;
create policy whatsapp_last_inbound_company on whatsapp_last_inbound
  using (company_id is null or company_id = current_setting('app.company_id', true))
  with check (company_id is null or company_id = current_setting('app.company_id', true));

grant select, insert, update, delete on whatsapp_links to ledger_app;
grant select, insert, update, delete on whatsapp_link_codes to ledger_app;
grant select, insert, update, delete on whatsapp_processed_messages to ledger_app;
grant select, insert, update, delete on whatsapp_last_inbound to ledger_app;
