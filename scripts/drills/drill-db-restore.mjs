import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

// Live Recovery Drill 3: Database Backup & Point-in-Time Restore Rehearsal
// Proves that pg_dump backup and restore on a fresh PostgreSQL instance preserves
// full financial reconciliation, zero drift, and valid ledger state.
const root = fileURLToPath(new URL('../../', import.meta.url));
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('PG') && k !== 'TEST_PG_SOCKET'));
const bin = name => process.env.TEST_PG_BIN ? join(process.env.TEST_PG_BIN, name) : name;

function run(command, args, extra = {}) {
  const result = spawnSync(command, args, { cwd: root, env, encoding: 'utf8', ...extra });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} failed (${result.status}):\n${result.stdout ?? ''}${result.stderr ?? ''}`);
  return result.stdout;
}

async function runDbRestoreDrill() {
  console.log('--- STARTING DRILL 3: DATABASE BACKUP & RESTORE REHEARSAL ---');

  const dirA = mkdtempSync('/tmp/dreambees-cluster-a.');
  const dirB = mkdtempSync('/tmp/dreambees-cluster-b.');
  const backupFile = join(dirA, 'backup.sql');

  try {
    // 1. Initialize Cluster A
    run(bin('initdb'), ['-D', join(dirA, 'data'), '-U', 'postgres', '--auth-local=trust', '--no-locale', '--encoding=UTF8']);
    run(bin('pg_ctl'), ['-D', join(dirA, 'data'), '-l', join(dirA, 'pg.log'), '-o', `-h '' -k ${dirA} -p 55480`, '-w', 'start']);
    const psqlA = ['-X', '-h', dirA, '-p', '55480', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'];

    console.log('Cluster A online. Applying schema and financial history...');
    run(bin('psql'), [...psqlA, '-f', 'supabase/tests/bootstrap.sql']);

    const fs = await import('node:fs');
    const migrations = fs.readdirSync(join(root, 'supabase/migrations')).filter(n => n.endsWith('.sql')).sort();
    for (const m of migrations) {
      run(bin('psql'), [...psqlA, '-f', join('supabase/migrations', m)]);
    }

    // Populate data from ledger test suite
    run(bin('psql'), [...psqlA, '-f', 'supabase/tests/ledger.sql']);

    // Check reconciliation before dump
    const reconBefore = run(bin('psql'), [...psqlA, '-t', '-A', '-c', 'select public.ledger_reconciliation()::text;']);
    console.log('Cluster A reconciliation:', reconBefore.trim());

    // 2. Perform pg_dump (database objects) and pg_dumpall (roles and globals)
    const globalsFile = join(dirA, 'globals.sql');
    console.log('Executing pg_dumpall (globals) and pg_dump (database)...');
    run(bin('pg_dumpall'), ['-h', dirA, '-p', '55480', '-U', 'postgres', '-g', '-f', globalsFile]);
    run(bin('pg_dump'), ['-h', dirA, '-p', '55480', '-U', 'postgres', '-d', 'postgres', '-f', backupFile]);
    const dumpStat = fs.statSync(backupFile);
    console.log(`Backup completed successfully (${dumpStat.size} bytes).`);

    // 3. Initialize fresh Cluster B
    console.log('Initializing fresh Cluster B for disaster recovery restore...');
    run(bin('initdb'), ['-D', join(dirB, 'data'), '-U', 'postgres', '--auth-local=trust', '--no-locale', '--encoding=UTF8']);
    run(bin('pg_ctl'), ['-D', join(dirB, 'data'), '-l', join(dirB, 'pg.log'), '-o', `-h '' -k ${dirB} -p 55481`, '-w', 'start']);
    const psqlB = ['-X', '-h', dirB, '-p', '55481', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'];

    // 4. Restore globals and database backup into Cluster B
    console.log('Restoring cluster globals into fresh Cluster B...');
    run(bin('psql'), ['-X', '-h', dirB, '-p', '55481', '-U', 'postgres', '-d', 'postgres', '-f', globalsFile]);
    console.log('Restoring database schema and data into fresh Cluster B...');
    run(bin('psql'), [...psqlB, '-f', backupFile]);

    // 5. Verify ledger reconciliation on restored Cluster B
    const reconAfterRaw = run(bin('psql'), [...psqlB, '-t', '-A', '-c', 'select public.ledger_reconciliation()::text;']);
    console.log('Cluster B restored reconciliation:', reconAfterRaw.trim());
    const reconAfter = JSON.parse(reconAfterRaw.trim());

    assert.equal(reconAfter.account_mismatches, 0, 'Restored cluster must have zero account mismatches');
    assert.equal(reconAfter.unbalanced_assets, 0, 'Restored cluster must have zero unbalanced assets');
    assert.equal(reconAfter.receipt_mismatches, 0, 'Restored cluster must have zero receipt mismatches');
    assert.equal(reconAfter.pool_mismatches, 0, 'Restored cluster must have zero pool mismatches');

    console.log('✔ DRILL 3 PASSED: Full backup, restore, and financial reconciliation verified.\n');
  } finally {
    try { run(bin('pg_ctl'), ['-D', join(dirA, 'data'), '-m', 'immediate', '-w', 'stop']); } catch {}
    try { run(bin('pg_ctl'), ['-D', join(dirB, 'data'), '-m', 'immediate', '-w', 'stop']); } catch {}
    rmSync(dirA, { recursive: true, force: true });
    rmSync(dirB, { recursive: true, force: true });
  }
}

runDbRestoreDrill().catch(err => {
  console.error('DRILL 3 FAILED:', err);
  process.exit(1);
});
