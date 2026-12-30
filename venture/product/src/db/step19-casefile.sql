-- Step 19 SSoR case file (design). Apply to Neon dev ONLY after host/branch confirmation.
-- Follows Step 18 RLS pattern (forced RLS, app.company_id). Append-only case_records.

CREATE TABLE IF NOT EXISTS matters (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  kind TEXT NOT NULL, -- e.g. monthly_close
  period TEXT NOT NULL, -- e.g. 2026-12
  status TEXT NOT NULL DEFAULT 'open',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (company_id, kind, period)
);
CREATE INDEX IF NOT EXISTS matters_company_idx ON matters(company_id);

CREATE TABLE IF NOT EXISTS case_records (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  matter_id TEXT NOT NULL REFERENCES matters(id),
  kind TEXT NOT NULL CHECK (kind IN ('episode', 'claim', 'decision')),
  -- origin is SERVER-ASSIGNED only (observed/confirmed/reported/inferred). Never accepted from writer.
  origin TEXT NOT NULL CHECK (origin IN ('observed', 'confirmed', 'reported', 'inferred')),
  valid_at TIMESTAMPTZ NOT NULL,   -- when it was true / happened
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(), -- when we recorded it
  text TEXT NOT NULL,
  supersedes_id TEXT REFERENCES case_records(id), -- correction points to old record; never edit/delete
  evidence_ref_id TEXT, -- DSOR evidence referenced by ID only (never retyped payload)
  ksor_version_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb, -- KSoR doc versions relied on (decisions)
  actor TEXT NOT NULL, -- server/system/worker label; not a trust grant
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS case_records_company_idx ON case_records(company_id);
CREATE INDEX IF NOT EXISTS case_records_matter_idx ON case_records(matter_id);

-- RLS (apply on Neon dev only after host/branch confirmed):
-- ALTER TABLE matters ENABLE ROW LEVEL SECURITY; ALTER TABLE matters FORCE ROW LEVEL SECURITY;
-- ALTER TABLE case_records ENABLE ROW LEVEL SECURITY; ALTER TABLE case_records FORCE ROW LEVEL SECURITY;
-- CREATE POLICY matters_tenant ON matters
--   USING (company_id = current_setting('app.company_id', true))
--   WITH CHECK (company_id = current_setting('app.company_id', true));
-- CREATE POLICY case_records_tenant ON case_records
--   USING (company_id = current_setting('app.company_id', true))
--   WITH CHECK (company_id = current_setting('app.company_id', true));
--
-- Append-only for app role (decisions/records never edited/deleted):
-- REVOKE UPDATE, DELETE ON case_records FROM ledger_app;
-- (matters status may be updated by app if needed; case_records must not be updated/deleted)
--
-- Grants:
-- GRANT SELECT, INSERT ON matters TO ledger_app;
-- GRANT SELECT, INSERT ON case_records TO ledger_app; -- NO UPDATE/DELETE
