-- Step 18 schema design (no cloud creation). Apply to Neon dev only with explicit go-ahead.
-- Tenant column every table. Exact decimal money. Unique idempotency key per company. Unique duplicate fingerprint per company.

CREATE TABLE IF NOT EXISTS companies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  email TEXT,
  display_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS users_company_idx ON users(company_id);

CREATE TABLE IF NOT EXISTS memberships (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  role TEXT NOT NULL CHECK (role IN ('owner','accountant','reviewer')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (company_id, user_id)
);

CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  channel TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS conversations_company_idx ON conversations(company_id);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  conversation_id TEXT NOT NULL REFERENCES conversations(id),
  role TEXT NOT NULL,
  content_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS messages_company_conv_idx ON messages(company_id, conversation_id);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  shop_id TEXT NOT NULL,
  month TEXT NOT NULL,
  txn_date DATE,
  kind TEXT NOT NULL,
  amount_pkr NUMERIC(14,2) NOT NULL, -- exact decimal money
  currency TEXT NOT NULL DEFAULT 'PKR' CHECK (currency = 'PKR'),
  description TEXT,
  receipt_ref TEXT,
  duplicate_fingerprint TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (company_id, duplicate_fingerprint)
);
CREATE INDEX IF NOT EXISTS transactions_company_idx ON transactions(company_id);

CREATE TABLE IF NOT EXISTS entries (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  transaction_id TEXT REFERENCES transactions(id),
  status TEXT NOT NULL CHECK (status IN ('draft','pending','posted','rejected')),
  amount_pkr NUMERIC(14,2), -- exact decimal money
  currency TEXT NOT NULL DEFAULT 'PKR' CHECK (currency = 'PKR'),
  category TEXT,
  rule_document TEXT,
  rule_version TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (company_id, id)
);
CREATE INDEX IF NOT EXISTS entries_company_idx ON entries(company_id);

CREATE TABLE IF NOT EXISTS decisions (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  actor_user_id TEXT NOT NULL,
  action TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('allowed','refused')),
  reason TEXT NOT NULL,
  rule_refs_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  evidence_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS decisions_company_idx ON decisions(company_id);

CREATE TABLE IF NOT EXISTS intents (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  action TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  payload_json JSONB NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('intent','committed','outcome_unknown')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (company_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS intents_company_idx ON intents(company_id);

CREATE TABLE IF NOT EXISTS approvals (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  action TEXT NOT NULL,
  amount_pkr NUMERIC(14,2) NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending','approved','rejected','expired')),
  token_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS approvals_company_idx ON approvals(company_id);

CREATE TABLE IF NOT EXISTS evidence (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  r2_key TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  content_type TEXT,
  size_bytes BIGINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (company_id, r2_key)
);
CREATE INDEX IF NOT EXISTS evidence_company_idx ON evidence(company_id);

CREATE TABLE IF NOT EXISTS idempotency (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  idempotency_key TEXT NOT NULL,
  action TEXT NOT NULL,
  result_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (company_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idempotency_company_idx ON idempotency(company_id);

-- RLS (to apply with Neon; not executed now): enable + force RLS on tenant tables,
-- set app.company_id per transaction, and policy USING/WITH CHECK company_id = current_setting('app.company_id', true).
