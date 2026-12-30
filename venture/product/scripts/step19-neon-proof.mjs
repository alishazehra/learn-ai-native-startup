import fs from 'node:fs';
import { neon } from '@neondatabase/serverless';
import { spawnSync } from 'node:child_process';

function pick(raw, name) {
  const re = new RegExp(name + '\\s*=\\s*("([^"]+)"|\'([^\']+)\'|(\\S+))');
  const m = raw.match(re);
  return m ? (m[2] || m[3] || m[4] || '').trim() : '';
}
function loadDevVars(path) {
  const raw = fs.readFileSync(path, 'utf8');
  return { DATABASE_URL: pick(raw, 'DATABASE_URL'), DATABASE_URL_OWNER: pick(raw, 'DATABASE_URL_OWNER') };
}
function hostOf(cs) { try { return new URL(cs).host; } catch { return ''; } }
function neonConnString(branch, projectId) {
  const r = spawnSync('npx', ['-y', 'neonctl@latest', 'connection-string', branch, '--project-id', projectId, '--database-name', 'neondb'], {
    encoding: 'utf8', shell: process.platform === 'win32', stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (r.status !== 0) throw new Error(`neonctl connection-string failed for ${branch}`);
  return String(r.stdout || '').trim();
}

const projectId = process.env.NEON_PROJECT_ID || 'ancient-scene-85878273';
const devVarsPath = new URL('../.dev.vars', import.meta.url);
const { DATABASE_URL, DATABASE_URL_OWNER } = loadDevVars(devVarsPath);
const dvHost = hostOf(DATABASE_URL);
const devHost = hostOf(neonConnString('dev', projectId));
const matches = [];
if (dvHost && dvHost === devHost) matches.push('dev');
console.log(`Branch check (name only): .dev.vars DATABASE_URL matches = ${matches.join(',') || 'NONE'}`);
if (!(matches.length === 1 && matches[0] === 'dev')) {
  console.error('STOP: refusing because DATABASE_URL is not confirmed to point to dev branch only.');
  process.exit(2);
}
if (!DATABASE_URL_OWNER) { console.error('STOP: DATABASE_URL_OWNER missing in .dev.vars'); process.exit(2); }
console.log('Verified target branch: dev (host match).');

const owner = neon(DATABASE_URL_OWNER);
const app = neon(DATABASE_URL); // ledger_app / NOBYPASSRLS

async function main() {
  // DDL as owner (one statement at a time)
  for (const stmt of [
    "CREATE TABLE IF NOT EXISTS outbox_events (id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES companies(id), kind TEXT NOT NULL, payload_json JSONB NOT NULL DEFAULT '{}'::jsonb, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), handled_at TIMESTAMPTZ)",
    "CREATE INDEX IF NOT EXISTS outbox_events_company_idx ON outbox_events(company_id)",
    "CREATE TABLE IF NOT EXISTS matters (id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES companies(id), kind TEXT NOT NULL, period TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (company_id, kind, period))",
    "CREATE INDEX IF NOT EXISTS matters_company_idx ON matters(company_id)",
    "CREATE TABLE IF NOT EXISTS case_records (id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES companies(id), matter_id TEXT NOT NULL REFERENCES matters(id), kind TEXT NOT NULL CHECK (kind IN ('episode', 'claim', 'decision')), origin TEXT NOT NULL CHECK (origin IN ('observed', 'confirmed', 'reported', 'inferred')), valid_at TIMESTAMPTZ NOT NULL, recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(), text TEXT NOT NULL, supersedes_id TEXT REFERENCES case_records(id), evidence_ref_id TEXT, ksor_version_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb, actor TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())",
    "CREATE INDEX IF NOT EXISTS case_records_company_idx ON case_records(company_id)",
    "CREATE INDEX IF NOT EXISTS case_records_matter_idx ON case_records(matter_id)",
  ]) { await owner.query(stmt); }

  for (const t of ['outbox_events','matters','case_records']) {
    await owner.query(`ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY`);
    await owner.query(`ALTER TABLE ${t} FORCE ROW LEVEL SECURITY`);
    await owner.query(`DROP POLICY IF EXISTS ${t}_tenant ON ${t}`);
    await owner.query(`CREATE POLICY ${t}_tenant ON ${t} USING (company_id = current_setting('app.company_id', true)) WITH CHECK (company_id = current_setting('app.company_id', true))`);
  }
  await owner.query(`GRANT SELECT, INSERT, UPDATE ON outbox_events TO ledger_app`);
  await owner.query(`GRANT SELECT, INSERT ON matters TO ledger_app`);
  await owner.query(`GRANT SELECT, INSERT ON case_records TO ledger_app`);
  await owner.query(`REVOKE UPDATE, DELETE ON case_records FROM ledger_app`);

  // seed proof companies
  await owner.query(`INSERT INTO companies (id,name) VALUES ($1,$2) ON CONFLICT (id) DO NOTHING`, ['company-s19-proof', 'Step19 Proof (cleanup)']);
  await owner.query(`INSERT INTO companies (id,name) VALUES ($1,$2) ON CONFLICT (id) DO NOTHING`, ['company-s19-other', 'Step19 Other (cleanup)']);
  for (const t of ['case_records','matters','outbox_events']) {
    await owner.query(`DELETE FROM ${t} WHERE company_id IN ($1,$2)`, ['company-s19-proof','company-s19-other']);
  }

  const proof = { schemaApplied: true, rlsForced: [], appendOnly: {}, crossTenant: {}, noSettingMattersVisible: null };

  // insert own rows as app (same tx => set_config applies)
  await app.transaction((tx) => [
    tx`SELECT set_config('app.company_id', ${'company-s19-proof'}, true)`,
    tx`INSERT INTO matters (id,company_id,kind,period,status) VALUES (${'matter-proof-1'},${'company-s19-proof'},'monthly_close','2026-12','open') ON CONFLICT (id) DO NOTHING`,
    tx`INSERT INTO case_records (id,company_id,matter_id,kind,origin,valid_at,recorded_at,text,ksor_version_ids_json,actor) VALUES (${'rec-proof-1'},${'company-s19-proof'},${'matter-proof-1'},'decision','inferred',${'2026-12-30T00:00:00.000Z'},${'2026-12-30T00:00:00.000Z'},${'Decision before action'},${'["rules/04-duplicate-bill.md@v1"]'}::jsonb,'worker')`,
    tx`INSERT INTO outbox_events (id,company_id,kind,payload_json) VALUES (${'evt-proof-1'},${'company-s19-proof'},'bank_feed','{}'::jsonb) ON CONFLICT (id) DO NOTHING`,
  ]);

  // cross-tenant read as app (other company) should see 0
  const crossRows = await app.transaction((tx) => [
    tx`SELECT set_config('app.company_id', ${'company-s19-other'}, true)`,
    tx`SELECT count(*)::int AS n FROM matters WHERE company_id=${'company-s19-proof'}`,
    tx`SELECT count(*)::int AS n FROM case_records WHERE company_id=${'company-s19-proof'}`,
    tx`SELECT count(*)::int AS n FROM outbox_events WHERE company_id=${'company-s19-proof'}`,
  ]);
  proof.crossTenant = { matters: crossRows[1][0].n, case_records: crossRows[2][0].n, outbox_events: crossRows[3][0].n };

  // no-setting as app should see 0
  const noset = await app.transaction((tx) => [
    tx`SELECT set_config('app.company_id', '', true)`,
    tx`SELECT count(*)::int AS n FROM matters`,
  ]);
  proof.noSettingMattersVisible = noset[1][0].n;

  // append-only proof: UPDATE/DELETE denied for app on case_records
  let updateDenied = false; let deleteDenied = false;
  try {
    await app.transaction((tx) => [
      tx`SELECT set_config('app.company_id', ${'company-s19-proof'}, true)`,
      tx`UPDATE case_records SET text='hacked' WHERE id='rec-proof-1'`,
    ]);
  } catch (e) { updateDenied = true; }
  try {
    await app.transaction((tx) => [
      tx`SELECT set_config('app.company_id', ${'company-s19-proof'}, true)`,
      tx`DELETE FROM case_records WHERE id='rec-proof-1'`,
    ]);
  } catch (e) { deleteDenied = true; }
  proof.appendOnly = { case_records_update_denied: updateDenied, case_records_delete_denied: deleteDenied };

  // RLS forced status
  const rls = await owner.query("SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class WHERE relname IN ('matters','case_records','outbox_events') ORDER BY relname");
  const rlsRows = Array.isArray(rls) ? rls : (rls.rows ?? []);
  proof.rlsForced = rlsRows.map(r => ({ table: r.relname, rls: r.relrowsecurity, forced: r.relforcerowsecurity }));

  // cleanup proof rows
  for (const t of ['case_records','matters','outbox_events']) {
    await owner.query(`DELETE FROM ${t} WHERE company_id IN ($1,$2)`, ['company-s19-proof','company-s19-other']);
  }
  await owner.query(`DELETE FROM companies WHERE id IN ($1,$2)`, ['company-s19-proof','company-s19-other']);

  console.log(JSON.stringify(proof));
}

main().catch((e) => { console.error('ERROR:' + (e && e.message ? e.message : String(e))); process.exit(1); });

