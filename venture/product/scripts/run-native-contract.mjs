import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

function pick(raw, name) {
  const re = new RegExp(name + '\\s*=\\s*("([^"]+)"|\'([^\']+)\'|(\\S+))');
  const m = raw.match(re);
  return m ? (m[2] || m[3] || m[4] || '').trim() : '';
}

function loadDevVars(path) {
  const raw = fs.readFileSync(path, 'utf8');
  return { raw, DATABASE_URL: pick(raw, 'DATABASE_URL'), DATABASE_URL_OWNER: pick(raw, 'DATABASE_URL_OWNER') };
}

function hostOf(cs) {
  try { return new URL(cs).host; } catch { return ''; }
}

function neonConnString(branch, projectId) {
  const r = spawnSync('npx', ['-y', 'neonctl@latest', 'connection-string', branch, '--project-id', projectId, '--database-name', 'neondb'], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (r.status !== 0) throw new Error(`neonctl connection-string failed for branch ${branch} (no secret details)`);
  return String(r.stdout || '').trim();
}

const projectId = process.env.NEON_PROJECT_ID || 'ancient-scene-85878273';
const devVarsPath = new URL('../.dev.vars', import.meta.url);
const { DATABASE_URL, DATABASE_URL_OWNER } = loadDevVars(devVarsPath);
const dvHost = hostOf(DATABASE_URL);
if (!dvHost) throw new Error('DATABASE_URL in .dev.vars could not be parsed (no value printed)');

const devHost = hostOf(neonConnString('dev', projectId));
const prodHost = hostOf(neonConnString('production', projectId));
const mainHost = hostOf(neonConnString('main', projectId));

const matches = [];
if (dvHost === devHost) matches.push('dev');
if (dvHost === prodHost) matches.push('production');
if (dvHost === mainHost) matches.push('main');

console.log(`Branch check (name only): .dev.vars DATABASE_URL matches = ${matches.join(',') || 'NONE'}`);
if (!(matches.length === 1 && matches[0] === 'dev')) {
  console.error('STOP: refusing to run native contract because DATABASE_URL is not confirmed to point to dev branch only.');
  process.exit(2);
}
console.log('Verified target branch: dev. Running checked-in vitest native contract (no temp runner).');

const r = spawnSync('npx', ['vitest', 'run', '--config', 'vitest.native.config.ts'], {
  cwd: new URL('..', import.meta.url),
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, DATABASE_URL, DATABASE_URL_OWNER, NATIVE_CONTRACT: '1' },
});
process.exit(r.status ?? 1);
