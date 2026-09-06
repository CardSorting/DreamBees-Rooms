import { createClient } from '@supabase/supabase-js';
import { isSolanaAsset } from '../src/lib/solana-contract.ts';
import { createSolanaWitnesses } from '../src/lib/solana-rpc.ts';
import { observeSolanaTreasury } from '../src/lib/solana-treasury.ts';

// Requires migration 011. Uses existing custody configuration and RPC witnesses;
// accepts no treasury override, user identifiers, keys or write callback.
// node --env-file=.env.local scripts/inspect-solana-treasury.mjs SOL_DEVNET
async function main() {
  const [asset] = process.argv.slice(2);
  if (process.argv.length !== 3 || !isSolanaAsset(asset)) throw new Error('Expected SOL or SOL_DEVNET');
  for (const name of ['NEXT_PUBLIC_SUPABASE_URL','SUPABASE_SECRET_KEY','SOLANA_RPC_URL','SOLANA_WITNESS_RPC_URL']) {
    if (!process.env[name]) throw new Error(`Missing ${name}`);
  }
  const rpcs = createSolanaWitnesses(process.env.SOLANA_RPC_URL,process.env.SOLANA_WITNESS_RPC_URL);
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SECRET_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
  const report = await observeSolanaTreasury({ asset,rpcs,readSnapshot: async () => {
    const { data: rows, error: relError } = await supabase.schema('finance').rpc('get_sol_treasury_relational', { p_asset: asset }).abortSignal(AbortSignal.timeout(15000));
    if (!relError && Array.isArray(rows) && rows.length > 0) {
      const r = rows[0];
      return {
        asset: r.asset,
        genesis_hash: r.genesis_hash,
        treasury: r.treasury,
        amounts: {
          available: r.available,
          pools: r.pools,
          bonuses: r.bonuses,
          fees: r.fees,
          reserved: r.reserved,
          total: r.total,
        },
        transfer_count: r.transfer_count,
        queued_count: r.queued_count,
        signed_count: r.signed_count,
        deposit_slot: r.deposit_slot,
        reconciled: r.reconciled,
      };
    }
    const { data, error } = await supabase.rpc('sol_treasury_snapshot', { p_asset: asset }).abortSignal(AbortSignal.timeout(15000));
    if (error) throw new Error('Treasury snapshot unavailable');
    return data;
  } });
  console.log(JSON.stringify({observed_at:new Date().toISOString(),...report}));
  if (report.state !== 'matched_observation') process.exitCode=2;
}
main().catch(() => { console.error('Treasury inspection failed. Check configuration and witness availability; no financial changes were made.'); process.exitCode=1; });
