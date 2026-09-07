import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSnapshot } from '../src/components/play/contracts.ts';
import { parseWalletSummary } from '../src/lib/wallet-contract.ts';

// Never accept a database URL or an existing cluster. Disable TCP entirely.
const root = fileURLToPath(new URL('../', import.meta.url));
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('PG') && key !== 'TEST_PG_SOCKET'));
const pgBin = process.env.TEST_PG_BIN || ['/opt/homebrew/opt/postgresql@17/bin', '/usr/local/opt/postgresql@17/bin'].find(path => existsSync(join(path, 'initdb')));
const bin = name => pgBin ? join(pgBin, name) : name;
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
    if (migration === '202609050007_validate_financial_receipts.sql') {
      // Exercise the real migration against old data, with ONLY its outer
      // transaction markers replaced so every scenario can be rolled back.
      const fixture = readFileSync(join(root, 'supabase/tests/pre-receipt-migration.sql'), 'utf8');
      const body = readFileSync(join(root, 'supabase/migrations', migration), 'utf8').replace('\nbegin;\n', '\n').replace(/commit;\s*$/, '');
      const badReceipt = `do $$ declare t uuid; begin
        t:=finance.post('entry:90000000-0000-4000-8000-000000000003:90000000-0000-4000-8000-000000000002',
          finance.account('CREDITS','user','90000000-0000-4000-8000-000000000001','90000000-0000-4000-8000-000000000001'),
          finance.account('CREDITS','pool','90000000-0000-4000-8000-000000000003'),100,'entry');
        insert into finance.entries(battle_id,asset,user_id,amount,transfer_id)
          values('90000000-0000-4000-8000-000000000003','CREDITS','90000000-0000-4000-8000-000000000002',100,t);
      end $$;`;
      const badPool = `select finance.post('unrecorded',finance.account('CREDITS','clearing','issuance'),
        finance.account('CREDITS','pool','90000000-0000-4000-8000-000000000003'),1,'credit_grant');`;
      for (const [damage, expected] of [['', null], [badReceipt, 'historical_receipt_mismatch'], [badPool, 'historical_pool_mismatch']]) {
        try {
          run(bin('psql'), psql, { input: `begin;\n${fixture}\n${damage}\n${body}\nrollback;` });
          if (expected) throw new Error(`Migration accepted ${expected}`);
        } catch (error) {
          if (!expected || !error.message.includes(`ERROR:  ${expected}`)) throw error;
        }
      }
      run(bin('psql'), psql, { input: `do $$ begin
        if exists(select 1 from finance.entries) or to_regclass('finance.receipt_mismatches') is not null
          then raise exception 'Upgrade test leaked data or schema'; end if;
      end $$;` });
      console.log('PASS migration 007 accepts valid history, rejects wrong-owner receipts/unrecorded pools, and rolls back cleanly');
    }
    if (migration === '202609050009_bind_signed_transaction_bytes.sql') {
      const fixture = readFileSync(join(root, 'supabase/tests/pre-wire-migration.sql'), 'utf8');
      const body = readFileSync(join(root, 'supabase/migrations', migration), 'utf8').replace('\nbegin;\n', '\n').replace(/commit;\s*$/, '');
      for (const [wire,expected] of [["test_support.wire(repeat('5',88))",null],["'signed-fixture'",'historical_signed_wire_mismatch'],["test_support.wire(repeat('6',88))",'historical_signed_wire_mismatch']]) {
        try {
          run(bin('psql'), psql, { input: `begin;\n${fixture.replace("test_support.wire(repeat('5',88))",wire)}\n${body}\nrollback;` });
          if (expected) throw new Error(`Migration accepted ${expected}`);
        } catch (error) {
          if (!expected || !error.message.includes(`ERROR:  ${expected}`)) throw error;
        }
      }
      run(bin('psql'), psql, { input: `do $$ begin
        if exists(select 1 from finance.withdrawals) or to_regprocedure('finance.solana_wire_matches(text,text)') is not null
          then raise exception 'Wire upgrade leaked data or schema'; end if;
      end $$;` });
      console.log('PASS migration 009 preserves canonical history, refuses opaque/mismatched wire evidence, and rolls back cleanly');
    }
    if (migration === '202609050010_reconcile_battle_allocations.sql') {
      const fixture = readFileSync(join(root, 'supabase/tests/ledger.sql'), 'utf8').replace('\nbegin;\n', '\n').replace(/rollback;\s*$/, '');
      const body = readFileSync(join(root, 'supabase/migrations', migration), 'utf8').replace('\nbegin;\n', '\n').replace(/commit;\s*$/, '');
      const badAward = `alter table finance.awards disable trigger immutable_awards;
        update finance.awards set base_amount=base_amount+1 where asset='CREDITS';
        alter table finance.awards enable trigger immutable_awards;`;
      const badRecipient = `alter table finance.transfers disable trigger immutable_transfers;
        update finance.transfers set credit_account=finance.account('CREDITS','user','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000002')
          where operation_key='prize:20000000-0000-4000-8000-000000000001:00000000-0000-4000-8000-000000000001';
        alter table finance.transfers enable trigger immutable_transfers;
        update finance.accounts set balance=balance-133 where asset='CREDITS' and owner_id='00000000-0000-4000-8000-000000000001';
        update finance.accounts set balance=balance+133 where asset='CREDITS' and owner_id='00000000-0000-4000-8000-000000000002';`;
      const badRanking = `alter table finance.settlements disable trigger immutable_settlements;
        update finance.settlements set results='[]';
        alter table finance.settlements enable trigger immutable_settlements;`;
      const badRefund = `alter table finance.transfers disable trigger immutable_transfers;
        update finance.transfers set kind='prize' where kind='refund';
        alter table finance.transfers enable trigger immutable_transfers;`;
      const extraOutflow = `select finance.post('unexpected-pool-in',finance.account('CREDITS','clearing','issuance'),
          finance.account('CREDITS','pool','20000000-0000-4000-8000-000000000001'),1,'credit_grant');
        select finance.post('unexpected-pool-out',finance.account('CREDITS','pool','20000000-0000-4000-8000-000000000001'),
          finance.account('CREDITS','user','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000002'),1,'prize');`;
      for (const damage of ['',badAward,badRecipient,badRanking,badRefund,extraOutflow]) {
        try {
          run(bin('psql'), psql, { input: `begin;\n${fixture}\n${damage}\n
            select pg_temp.assert((public.ledger_reconciliation()->>'receipt_mismatches')::int=0,'old receipts miss allocation damage');
            select pg_temp.assert((public.ledger_reconciliation()->>'pool_mismatches')::int=0,'old pools miss allocation damage');
            select pg_temp.assert((public.ledger_reconciliation()->>'account_mismatches')::int=0,'old balances miss allocation damage');
            ${body}\nrollback;` });
          if (damage) throw new Error('Migration accepted damaged allocation');
        } catch (error) {
          if (!damage || !error.message.includes('ERROR:  historical_battle_allocation_mismatch')) throw error;
        }
      }
      run(bin('psql'), psql, { input: `do $$ begin
        if exists(select 1 from finance.entries) or to_regprocedure('finance.battle_allocation_valid(uuid)') is not null
          then raise exception 'Allocation upgrade leaked data or schema'; end if;
      end $$;` });
      console.log('PASS migration 010 preserves mixed-asset payouts/refunds, rejects five previously invisible allocation defects, and rolls back cleanly');
    }
    run(bin('psql'), [...psql, '-f', `supabase/migrations/${migration}`]);
  }
  run(bin('psql'), [...psql, '-f', 'supabase/verification/finance-postflight.sql']);
  console.log('PASS operator postflight in a PostgreSQL read-only transaction');
  for (const test of ['ledger.sql', 'authorization.sql', 'invalid-intents.sql', 'custody-contracts.sql', 'pool-contracts.sql', 'admission-deadline.sql', 'receipt-integrity.sql', 'withdrawal-leases.sql', 'signed-wire.sql', 'battle-allocations.sql', 'treasury-snapshot.sql', 'judge-contract.sql', 'studio.sql', 'play.sql', 'credit-drip.sql']) {
    const testOutput=run(bin('psql'), [...psql, '-f', `supabase/tests/${test}`]);
    for(const line of testOutput.split('\n').filter(s=>s.startsWith('PLAY_SNAPSHOT:'))){const value=JSON.parse(line.slice(14));parseSnapshot(value,value.kind)}
    console.log(`PASS ${test}`);
  }
  const walletFixture = readFileSync(join(root, 'supabase/tests/ledger.sql'), 'utf8').replace('\nbegin;\n', '\n').replace(/rollback;\s*$/, '');
  const walletOutput = run(bin('psql'), [...psql, '-tA'], { input: `begin;\n${walletFixture}
    select 'WALLET_JSON:'||public.wallet_summary()::text;
    select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
    select 'WALLET_JSON:'||public.wallet_summary()::text; rollback;` });
  const summaries = walletOutput.split('\n').filter(line => line.startsWith('WALLET_JSON:'));
  if (summaries.length !== 2) throw new Error('Missing SQL wallet contract evidence');
  summaries.forEach(line => parseWalletSummary(JSON.parse(line.slice('WALLET_JSON:'.length))));
  console.log('PASS actual SQL wallet responses satisfy the API/browser receipt contract');
  run(process.execPath, ['scripts/test-ledger-concurrency.mjs'], {
    env: { ...env, TEST_PG_SOCKET: directory, TEST_PG_BIN: process.env.TEST_PG_BIN ?? '' }, stdio: 'inherit',
  });
} finally {
  cleanup();
}
