import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Never accept a database URL or an existing cluster. Disable TCP entirely.
const root = fileURLToPath(new URL('../', import.meta.url));
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('PG') && key !== 'TEST_PG_SOCKET'));
const bin = name => process.env.TEST_PG_BIN ? join(process.env.TEST_PG_BIN, name) : name;
function run(command, args, extra = {}) {
  const result = spawnSync(command, args, { cwd: root, env, encoding: 'utf8', ...extra });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} failed (${result.status}):\n${result.stdout ?? ''}${result.stderr ?? ''}`);
  return result.stdout;
}
for (const name of ['initdb', 'pg_ctl', 'psql']) run(bin(name), ['--version']);
const directory = mkdtempSync('/tmp/dreambees-ledger.');
const data = join(directory, 'data');
const log = join(directory, 'postgres.log');
let started = false;
function cleanup() {
  if (started) {
    run(bin('pg_ctl'), ['-D', data, '-m', 'immediate', '-w', 'stop']);
    started = false;
  }
  rmSync(directory, { recursive: true, force: true });
}
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => {
  cleanup();
  process.exit(signal === 'SIGINT' ? 130 : 143);
});
try {
  run(bin('initdb'), ['-D', data, '-U', 'postgres', '--auth-local=trust', '--auth-host=reject', '--no-locale', '--encoding=UTF8']);
  run(bin('pg_ctl'), ['-D', data, '-l', log, '-o', `-h '' -k ${directory} -p 55439`, '-w', 'start']);
  started = true;
  const psql = ['-X', '-h', directory, '-p', '55439', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'];
  run(bin('psql'), [...psql, '-f', 'supabase/tests/bootstrap.sql']);
  for (const migration of readdirSync(join(root, 'supabase/migrations')).filter(name => name.endsWith('.sql')).sort()) {
    run(bin('psql'), [...psql, '-f', `supabase/migrations/${migration}`]);
  }
  for (const test of ['ledger.sql', 'authorization.sql', 'invalid-intents.sql']) {
    run(bin('psql'), [...psql, '-f', `supabase/tests/${test}`]);
    console.log(`PASS ${test}`);
  }
  run(process.execPath, ['scripts/test-ledger-concurrency.mjs'], {
    env: { ...env, TEST_PG_SOCKET: directory, TEST_PG_BIN: process.env.TEST_PG_BIN ?? '' }, stdio: 'inherit',
  });
} finally {
  cleanup();
}
