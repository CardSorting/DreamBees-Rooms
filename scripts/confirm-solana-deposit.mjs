import { createClient } from '@supabase/supabase-js';
import { verifySolanaDeposit } from '../src/lib/solana-deposit.ts';

// Trusted operator only. No private signing key is needed to verify a deposit.
// Usage: node --env-file=.env.local scripts/confirm-solana-deposit.mjs USER_ID SENDER SIGNATURE
const [userId, sender, signature] = process.argv.slice(2);
const required = ['NEXT_PUBLIC_SUPABASE_URL','SUPABASE_SECRET_KEY','SOLANA_RPC_URL','SOLANA_EXPECTED_GENESIS_HASH','SOLANA_TREASURY_ADDRESS','SOLANA_ASSET'];
for (const name of required) if (!process.env[name]) throw new Error(`Missing ${name}`);
if (!['SOL','SOL_DEVNET'].includes(process.env.SOLANA_ASSET)) throw new Error('SOLANA_ASSET must be SOL or SOL_DEVNET');
if (!userId || !sender || !signature) throw new Error('Expected USER_ID SENDER SIGNATURE');
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SECRET_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const { data, error } = await supabase.auth.admin.getUserById(userId);
if (error || !data.user) throw new Error('User not found');
const identity = data.user.identities?.find(item => item.provider === 'web3' && item.identity_data?.sub === `web3:solana:${sender}`);
if (!identity) throw new Error('Sender is not a verified Solana identity for this user');
const receipt = await verifySolanaDeposit({
  sender,signature,treasury:process.env.SOLANA_TREASURY_ADDRESS,expectedGenesis:process.env.SOLANA_EXPECTED_GENESIS_HASH,
  rpc:async(method,params)=>{
    const response=await fetch(process.env.SOLANA_RPC_URL,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(15000)});
    if(!response.ok) throw new Error(`Solana RPC HTTP ${response.status}`);
    const body=await response.json(); if(body.error) throw new Error('Solana RPC rejected the query'); return body.result;
  },
});
const result=await supabase.rpc('record_sol_deposit',{
  p_signature:signature,p_asset:process.env.SOLANA_ASSET,p_user:userId,p_sender:sender,
  p_treasury:process.env.SOLANA_TREASURY_ADDRESS,p_amount:receipt.amount,p_slot:receipt.slot,
});
if(result.error) throw new Error(`Deposit recording rejected: ${result.error.code}`);
console.log(JSON.stringify({transfer_id:result.data,asset:process.env.SOLANA_ASSET,amount:receipt.amount,slot:receipt.slot}));
