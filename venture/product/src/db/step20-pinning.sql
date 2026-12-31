-- Step 20 WhatsApp conversation pinning (durable). Idempotent.
-- Each linked member gets own worker conversation keyed company:<companyId>:member:<memberId>.
-- Pin is verified on every message; mismatch => refuse (no tools, nothing recorded).

create table if not exists whatsapp_conversation_pins (
  company_id text not null,
  member_id text not null,
  conversation_key text not null unique,
  pinned_at timestamptz not null default now(),
  primary key (company_id, member_id)
);

alter table whatsapp_conversation_pins enable row level security;
alter table whatsapp_conversation_pins force row level security;
drop policy if exists whatsapp_conversation_pins_company on whatsapp_conversation_pins;
-- Routing-table lookup happens before tenant context in current dev path; app enforces pin match.
-- Matches actual Neon dev schema (permissive). Tighten with security-definer lookup before prod.
create policy whatsapp_conversation_pins_company on whatsapp_conversation_pins
  using (true)
  with check (true);

grant select, insert, update, delete on whatsapp_conversation_pins to ledger_app;
