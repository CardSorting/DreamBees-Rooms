import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { readBoundedJson } from '../src/lib/bounded-json.ts';

// Read-only Management API, fixed workspace project, aggregate evidence only.
// No database password, write-query fallback, customer rows or token logging.
const project = 'axzraakrkwyhylkswylw';
async function main() {
  if (process.argv.length !== 2) throw new Error('This preflight accepts no arguments');
  let stored;
  try {
    stored = process.env.SUPABASE_ACCESS_TOKEN || execFileSync('/usr/bin/security', [
      'find-generic-password', '-s', 'Supabase CLI', '-a', 'access-token', '-w',
    ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch { throw new Error('Supabase CLI credential unavailable'); }
  const token = stored.startsWith('go-keyring-base64:') ? Buffer.from(stored.slice(18), 'base64').toString()
    : stored.startsWith('go-keyring-encoded:') ? Buffer.from(stored.slice(19), 'hex').toString() : stored;
  async function query(label, query) {
    const signal = AbortSignal.timeout(30000);
    let response;
    try {
      response = await fetch(`https://api.supabase.com/v1/projects/${project}/database/query/read-only`, {
        method: 'POST', redirect: 'error', signal,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query }),
      });
    } catch { throw new Error('Read-only preflight transport failed'); }
    if (!response.ok) {
      const detail = await readBoundedJson(response, 65536, signal).catch(() => null);
      const message = detail && typeof detail === 'object' ? detail.message : '';
      const denied = typeof message === 'string' ? message.match(/permission denied for (?:function|schema|table|view) [a-z_]+/)?.[0] : null;
      throw new Error(`Read-only preflight rejected (${label}): HTTP ${response.status}${denied ? `; ${denied}` : ''}`);
    }
    return readBoundedJson(response, 65536, signal);
  }
  const inventory = await query('inventory',`select
    (select coalesce(jsonb_agg(version order by version),'[]'::jsonb) from supabase_migrations.schema_migrations) as migrations,
    (select coalesce(jsonb_agg(relname order by relname),'[]'::jsonb) from pg_catalog.pg_class c
      join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='finance' and c.relkind in ('r','v')) as relations;`);
  if (!Array.isArray(inventory) || inventory.length !== 1 || !Array.isArray(inventory[0].migrations)
    || !inventory[0].migrations.every(v => typeof v === 'string' && /^\d{12,14}$/.test(v))
    || !Array.isArray(inventory[0].relations)) throw new Error('Invalid preflight inventory');
  const { migrations, relations } = inventory[0];
  const counts = await query('counts',`select jsonb_build_object(
    'accounts',(select count(*) from finance.accounts),'transfers',(select count(*) from finance.transfers),
    'battles',(select count(*) from finance.battles),'pools',(select count(*) from finance.battle_pools),
    'entries',(select count(*) from finance.entries),'deposits',(select count(*) from finance.solana_deposits),
    'withdrawals',(select count(*) from finance.withdrawals),
    'pending_withdrawals',(select count(*) from finance.withdrawals where state in ('queued','signed')),
    'unbalanced_assets',(select count(*) from (select asset from finance.accounts group by asset having sum(balance)<>0) x),
    'account_mismatches',(select count(*) from finance.accounts a where a.balance <>
      coalesce((select sum(amount) from finance.transfers where credit_account=a.id),0)-coalesce((select sum(amount) from finance.transfers where debit_account=a.id),0))
    ) as counters,
    (select jsonb_agg(jsonb_build_object('asset',code,'entry_enabled',entry_enabled) order by code) from finance.assets) as admission;`);
  const controls = relations.includes('solana_custody') ? await query('controls',`select asset,deposits_enabled,withdrawals_enabled,
    coalesce((to_jsonb(c)->>'processing_enabled')::boolean,false) as processing_enabled from finance.solana_custody c order by asset;`) : [];
  // Supabase's read-only role can read finance tables but intentionally cannot
  // execute the private receipt validators used by the reconciliation views.
  // Do not widen grants or switch to a write-query endpoint to make this pass.
  const receipts = relations.includes('receipt_mismatches')
    ? { status: 'requires_operator_read_only_probe', file: 'supabase/verification/finance-postflight.sql' } : null;
  const privileges = await query('privileges',`select
    (select count(*) from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public' and p.proname in ('withdrawal_jobs','save_signed_withdrawal','confirm_sol_withdrawal')
      and pg_catalog.has_function_privilege('service_role',p.oid,'EXECUTE')) as legacy_worker_service_execute,
    (select count(*) from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public' and p.proname in ('claim_sol_withdrawals','save_leased_sol_withdrawal','confirm_leased_sol_withdrawal','release_sol_withdrawal_claim','sol_withdrawal_status')
      and (pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE') or pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE'))) as exposed_worker_rpcs;`);
  const directory = new URL('../supabase/migrations/', import.meta.url);
  const manifest = readdirSync(directory).filter(name => /^\d+_.*\.sql$/.test(name)).sort().map(name => ({
    file: name, sha256: createHash('sha256').update(readFileSync(new URL(name,directory))).digest('hex'),
    recorded_remote: migrations.includes(name.split('_')[0]),
  }));
  console.log(JSON.stringify({ observed_at: new Date().toISOString(), project, mode: 'read_only', inventory: inventory[0],
    counts, controls, receipts, privileges, manifest,
    limitation: 'Separate read-only snapshots, not an upgrade rehearsal, backup verification, or proof of chain solvency.',
  }, null, 2));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
