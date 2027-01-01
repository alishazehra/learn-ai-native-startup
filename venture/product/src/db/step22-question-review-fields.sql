-- Step 22: store worker suggestion/reason/amount/source on close questions (real data, not UI-faked).
alter table tenant_close_questions
  add column if not exists worker_suggestion text,
  add column if not exists suggestion_reason text,
  add column if not exists amount_pkr numeric(12,2),
  add column if not exists source_label text;