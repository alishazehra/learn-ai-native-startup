CREATE TABLE IF NOT EXISTS notes (
  company_id text NOT NULL,
  body text NOT NULL
);

ALTER TABLE notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE notes FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS notes_tenant_isolation ON notes;
CREATE POLICY notes_tenant_isolation ON notes
  USING (
    company_id = nullif(current_setting('app.company_id', true), '')
  )
  WITH CHECK (
    company_id = nullif(current_setting('app.company_id', true), '')
  );

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ledger_desk_app') THEN
    CREATE ROLE ledger_desk_app LOGIN
      NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  ELSE
    ALTER ROLE ledger_desk_app
      NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
$$;

GRANT ledger_desk_app TO neondb_owner;
GRANT CREATE ON SCHEMA public TO ledger_desk_app;
ALTER TABLE notes OWNER TO ledger_desk_app;
REVOKE CREATE ON SCHEMA public FROM ledger_desk_app;

GRANT CONNECT ON DATABASE neondb TO ledger_desk_app;
GRANT USAGE ON SCHEMA public TO ledger_desk_app;
GRANT SELECT ON TABLE notes TO ledger_desk_app;
