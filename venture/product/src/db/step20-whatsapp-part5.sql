-- Step 20 part5 additions (dev)
alter table tenant_expenses add column if not exists media_id text;
alter table tenant_expenses add column if not exists media_pending boolean not null default false;
-- ensure link codes table has code_hash/expiry/used/attempts (already does)
create index if not exists whatsapp_processed_messages_message_id_idx on whatsapp_processed_messages(message_id);
