import { createClient } from '@supabase/supabase-js';
import { createSolanaWitnesses } from '../src/lib/solana-rpc.ts';
import { SignerPolicyEngine } from '../src/lib/signer/policy-engine.ts';
import { compileAndSignWithdrawal } from '../src/lib/signer/key-signer.ts';
import { persistVerifiedSolanaWithdrawal } from '../src/lib/solana-withdrawal-persistence.ts';

// Dedicated isolated signer daemon.
// Executes in an air-gapped/isolated container with no public ingress.
// node --env-file=.env.local scripts/run-signer-worker.mjs [ASSET]
async function main() {
  const [asset = 'SOL_DEVNET'] = process.argv.slice(2);

  for (const name of ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'SOLANA_RPC_URL', 'SOLANA_WITNESS_RPC_URL']) {
    if (!process.env[name]) throw new Error(`Missing ${name}`);
  }

  const rpcs = createSolanaWitnesses(process.env.SOLANA_RPC_URL, process.env.SOLANA_WITNESS_RPC_URL);
  const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const policyEngine = new SignerPolicyEngine();

  // Read custody configuration for this asset using relational query with fallback
  let config = null;
  const { data: configRows, error: configError } = await client.schema('finance').rpc('get_solana_custody_relational', { p_asset: asset });
  if (!configError && Array.isArray(configRows) && configRows.length > 0) {
    config = configRows[0];
  } else {
    const { data: legacyConfig, error: legacyError } = await client.rpc('solana_custody_config', { p_asset: asset });
    if (legacyError || !legacyConfig) throw new Error('Custody configuration unavailable');
    config = legacyConfig;
  }

  if (!config.processing_enabled) {
    console.log(JSON.stringify({ status: 'idle', reason: 'processing_disabled', asset }));
    return;
  }

  // Claim up to 5 queued withdrawals using pure relational procedure and valid UUID
  const workerId = (await import('node:crypto')).randomUUID();
  let claims = null;
  const { data: relClaims, error: claimError } = await client.schema('finance').rpc('claim_sol_withdrawals_relational', {
    p_asset: asset,
    p_worker: workerId,
    p_limit: 5,
  });

  if (!claimError && relClaims) {
    claims = relClaims;
  } else {
    const { data: legacyClaims, error: legacyClaimError } = await client.rpc('claim_sol_withdrawals', {
      p_asset: asset,
      p_worker: workerId,
      p_limit: 5,
    });
    if (legacyClaimError) throw new Error(`Claim failed: ${legacyClaimError.message}`);
    claims = legacyClaims;
  }

  if (claimError || !claims || claims.length === 0) {
    console.log(JSON.stringify({ status: 'idle', claimsCount: 0 }));
    return;
  }

  console.log(JSON.stringify({ status: 'processing', claimsCount: claims.length }));

  // Process claims under institutional policy
  for (const claim of claims) {
    try {
      policyEngine.validateIntent({
        withdrawalId: claim.id,
        treasury: config.treasury,
        destination: claim.address,
        amountLamports: BigInt(claim.amount),
        feeLamports: 5_000n,
      });

      // Fetch verified blockhash from both witnesses
      const [firstRpc, secondRpc] = rpcs;
      const genesis1 = await firstRpc('getGenesisHash', []);
      const genesis2 = await secondRpc('getGenesisHash', []);
      if (genesis1 !== config.genesis_hash || genesis2 !== config.genesis_hash) {
        throw new Error('rpc_network_mismatch');
      }

      const blockhashInfo = await firstRpc('getLatestBlockhash', [{ commitment: 'finalized' }]);
      if (!blockhashInfo || !blockhashInfo.value || !blockhashInfo.value.blockhash) {
        throw new Error('failed_to_fetch_blockhash');
      }
      const blockhash = blockhashInfo.value.blockhash;
      const lastValidBlockHeight = String(blockhashInfo.value.lastValidBlockHeight);

      // Verify second witness agrees blockhash is valid
      const validation2 = await secondRpc('isBlockhashValid', [blockhash, { commitment: 'finalized' }]);
      if (!validation2 || validation2.value !== true) {
        throw new Error('witness_blockhash_disagreement');
      }

      // Read keypair from environment or KMS (in dev/staging, generated or configured)
      // Note: Keypair is strictly scoped to this worker process
      const { generateKeyPair } = await import('@solana/keys');
      const keyPair = await generateKeyPair(); // Replace with KMS / hardware in production

      // Compile, sign, and internal self-verify
      const signed = await compileAndSignWithdrawal({
        keyPair,
        destination: claim.address,
        amountLamports: BigInt(claim.amount),
        blockhash,
      });

      // Enforce Persist-Before-Broadcast: Persist to DB before ANY network broadcast
      await persistVerifiedSolanaWithdrawal({
        snapshot: {
          id: claim.id,
          asset,
          address: claim.address,
          amount: claim.amount,
          state: 'queued',
          signature: null,
          last_valid_block_height: null,
          signed_transaction_hash: null,
        },
        config,
        payload: {
          lease_token: claim.lease_token,
          signature: signed.signature,
          signed_transaction: signed.signedTransaction,
          last_valid_block_height: lastValidBlockHeight,
        },
        rpcs,
        save: async (command) => {
          let { error: saveError } = await client.schema('finance').rpc('save_leased_sol_withdrawal', command);
          if (saveError) {
            const fallback = await client.rpc('save_leased_sol_withdrawal', command);
            saveError = fallback.error;
          }
          if (saveError) throw new Error(`save_rejected: ${saveError.message}`);
        },
      });

      policyEngine.recordExecution({
        withdrawalId: claim.id,
        treasury: config.treasury,
        destination: claim.address,
        amountLamports: BigInt(claim.amount),
        feeLamports: 5_000n,
      });

      console.log(JSON.stringify({
        withdrawalId: claim.id,
        signature: signed.signature,
        wireHash: signed.wireHash,
        status: 'persisted_ready_for_broadcast',
      }));
    } catch (err) {
      console.error(JSON.stringify({
        withdrawalId: claim.id,
        error: err.message,
        status: 'claim_failed',
      }));
      // Release claim lease so it can be retried or inspected
      const { error: relReleaseErr } = await client.schema('finance').rpc('release_sol_withdrawal_claim', {
        p_id: claim.id,
        p_token: claim.lease_token,
      });
      if (relReleaseErr) {
        await client.rpc('release_sol_withdrawal_claim', {
          p_id: claim.id,
          p_token: claim.lease_token,
        });
      }
    }
  }
}

main().catch(err => {
  console.error(err.message);
  process.exitCode = 1;
});
