import { createClient } from '@supabase/supabase-js';
import { isSolanaAsset, isSolanaBase58, solanaGenesis } from '../src/lib/solana-contract.ts';
import { createSolanaWitnesses } from '../src/lib/solana-rpc.ts';
import { observeSolanaWithdrawal } from '../src/lib/solana-recovery.ts';

// Read-only operator inspection. No signer, broadcasting, claiming, confirmation
// posting, cancellation or automatic replacement. Requires migration 009.
// node --env-file=.env.local scripts/inspect-solana-withdrawal.mjs WITHDRAWAL_ID
async function main() {
  const [id] = process.argv.slice(2);
  if (process.argv.length !== 3 || id?.length !== 36 || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new Error('Expected WITHDRAWAL_ID');
  for (const name of ['NEXT_PUBLIC_SUPABASE_URL','SUPABASE_SECRET_KEY','SOLANA_RPC_URL','SOLANA_WITNESS_RPC_URL']) {
    if (!process.env[name]) throw new Error(`Missing ${name}`);
  }
  const rpcs = createSolanaWitnesses(process.env.SOLANA_RPC_URL,process.env.SOLANA_WITNESS_RPC_URL);
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SECRET_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:job,error:jobError} = await supabase.rpc('sol_withdrawal_status',{p_id:id});
  if (jobError || !job || job.id !== id.toLowerCase() || !isSolanaAsset(job.asset)
    || !['queued','signed','confirmed','cancelled'].includes(job.state)) throw new Error('Withdrawal unavailable');
  if (job.state === 'queued' || job.state === 'cancelled') {
    console.log(JSON.stringify({id,asset:job.asset,stored_state:job.state,observation:'no_persisted_signature'}));
    return;
  }
  const {data:config,error:configError} = await supabase.rpc('solana_custody_config',{p_asset:job.asset});
  if (configError || !config || config.asset !== job.asset || config.genesis_hash !== solanaGenesis[job.asset]
    || !isSolanaBase58(config.treasury,32)) throw new Error('Custody configuration unavailable');
  const observation = await observeSolanaWithdrawal({rpcs,asset:job.asset,expectedGenesis:config.genesis_hash,
    signature:job.signature,treasury:config.treasury,address:job.address,amount:job.amount,lastValidBlockHeight:job.last_valid_block_height,
    signedTransactionHash:job.signed_transaction_hash});
  console.log(JSON.stringify({id,asset:job.asset,stored_state:job.state,observation}));
}
main().catch(error => { console.error(error.message); process.exitCode=1; });
