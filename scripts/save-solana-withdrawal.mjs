import { Readable } from 'node:stream';
import { createClient } from '@supabase/supabase-js';
import { readBoundedJson } from '../src/lib/bounded-json.ts';
import { createSolanaWitnesses } from '../src/lib/solana-rpc.ts';
import { persistVerifiedSolanaWithdrawal } from '../src/lib/solana-withdrawal-persistence.ts';

// Operator-only persistence; never signs, broadcasts or confirms a payout.
// Pass claim token/bytes through stdin, not process arguments or shell history.
// node --env-file=.env.local scripts/save-solana-withdrawal.mjs WITHDRAWAL_ID < payload.json
// payload: {lease_token,signature,signed_transaction,last_valid_block_height}
async function main() {
  const [id]=process.argv.slice(2);
  if(process.argv.length!==3 || id?.length!==36 || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new Error('Expected WITHDRAWAL_ID');
  for(const name of ['NEXT_PUBLIC_SUPABASE_URL','SUPABASE_SECRET_KEY','SOLANA_RPC_URL','SOLANA_WITNESS_RPC_URL']) {
    if(!process.env[name]) throw new Error(`Missing ${name}`);
  }
  const payload=await readBoundedJson({headers:new Headers({'content-type':'application/json'}),body:Readable.toWeb(process.stdin)},4096,AbortSignal.timeout(5000));
  const rpcs=createSolanaWitnesses(process.env.SOLANA_RPC_URL,process.env.SOLANA_WITNESS_RPC_URL);
  const client=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SECRET_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:snapshot,error:readError}=await client.rpc('sol_withdrawal_status',{p_id:id});
  if(readError || !snapshot || snapshot.id!==id.toLowerCase()) throw new Error('Withdrawal unavailable');
  const {data:config,error:configError}=await client.rpc('solana_custody_config',{p_asset:snapshot.asset});
  if(configError || !config) throw new Error('Custody configuration unavailable');
  const result=await persistVerifiedSolanaWithdrawal({snapshot,config,payload,rpcs,save:async command=>{
    const {error}=await client.rpc('save_leased_sol_withdrawal',command);
    if(error) throw new Error('Withdrawal persistence rejected');
  }});
  // No customer identifier, claim token, signed bytes or key material in logs.
  console.log(JSON.stringify(result));
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
