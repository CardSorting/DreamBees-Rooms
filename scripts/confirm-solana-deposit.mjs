import { createClient } from '@supabase/supabase-js';
import { verifyWitnessedSolanaTransfer } from '../src/lib/solana-deposit.ts';
import { isSolanaAsset, isSolanaBase58, solanaGenesis, verifiedSolanaAddresses } from '../src/lib/solana-contract.ts';
import { createSolanaWitnesses } from '../src/lib/solana-rpc.ts';

// Trusted operator only. No private signing key is needed to verify a deposit.
// Usage: node --env-file=.env.local scripts/confirm-solana-deposit.mjs USER_ID SENDER SIGNATURE
const [userId, sender, signature] = process.argv.slice(2);
const required = ['NEXT_PUBLIC_SUPABASE_URL','SUPABASE_SECRET_KEY','SOLANA_RPC_URL','SOLANA_WITNESS_RPC_URL','SOLANA_ASSET'];
for (const name of required) if (!process.env[name]) throw new Error(`Missing ${name}`);
const asset = process.env.SOLANA_ASSET;
if (!isSolanaAsset(asset)) throw new Error('SOLANA_ASSET must be SOL or SOL_DEVNET');
if (process.argv.slice(2).length !== 3 || userId?.length !== 36 || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId ?? '')
  || !isSolanaBase58(sender,32) || !isSolanaBase58(signature,64)) throw new Error('Expected USER_ID SENDER SIGNATURE');
const rpcs = createSolanaWitnesses(process.env.SOLANA_RPC_URL,process.env.SOLANA_WITNESS_RPC_URL);
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SECRET_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
let config = null;
const { data: configRows, error: configError } = await supabase.schema('finance').rpc('get_solana_custody_relational', { p_asset: asset });
if (!configError && Array.isArray(configRows) && configRows.length > 0) {
  config = configRows[0];
} else {
  const { data: legacyConfig, error: legacyConfigError } = await supabase.rpc('solana_custody_config', { p_asset: asset });
  if (legacyConfigError || !legacyConfig) throw new Error('Deposit custody is not configured and enabled');
  config = legacyConfig;
}
if (config.asset !== asset || config.genesis_hash !== solanaGenesis[asset]
  || !isSolanaBase58(config.treasury, 32) || config.deposits_enabled !== true) throw new Error('Deposit custody is not configured and enabled');
// Reject stale legacy overrides so operators cannot mistake them for authority.
if ((process.env.SOLANA_EXPECTED_GENESIS_HASH && process.env.SOLANA_EXPECTED_GENESIS_HASH !== config.genesis_hash)
  || (process.env.SOLANA_TREASURY_ADDRESS && process.env.SOLANA_TREASURY_ADDRESS !== config.treasury)) throw new Error('Legacy custody environment differs from database configuration');
const { data, error } = await supabase.auth.admin.getUserById(userId);
if (error || !data.user) throw new Error('User not found');
if (!verifiedSolanaAddresses(data.user).includes(sender)) throw new Error('Sender is not a verified Solana identity for this user');
const receipt = await verifyWitnessedSolanaTransfer({
  asset,sender,signature,treasury:config.treasury,expectedGenesis:config.genesis_hash,
  rpcs,
});
let result=await supabase.schema('finance').rpc('record_sol_deposit',{
  p_signature:signature,p_asset:asset,p_user:userId,p_sender:sender,
  p_treasury:config.treasury,p_amount:receipt.amount,p_slot:receipt.slot,
});
if (result.error) {
  result = await supabase.rpc('record_sol_deposit',{
    p_signature:signature,p_asset:asset,p_user:userId,p_sender:sender,
    p_treasury:config.treasury,p_amount:receipt.amount,p_slot:receipt.slot,
  });
}
if(result.error) throw new Error(`Deposit recording rejected: ${result.error.code}`);
console.log(JSON.stringify({transfer_id:result.data,asset:process.env.SOLANA_ASSET,amount:receipt.amount,slot:receipt.slot}));
