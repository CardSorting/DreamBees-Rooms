import { createClient } from '@supabase/supabase-js';
import { createSolanaWitnesses } from '../src/lib/solana-rpc.ts';
import { SignerPolicyEngine } from '../src/lib/signer/policy-engine.ts';
import { compileAndSignWithdrawal } from '../src/lib/signer/key-signer.ts';
import { persistVerifiedSolanaWithdrawal } from '../src/lib/solana-withdrawal-persistence.ts';

export async function loadTreasurySignerKeyPair(expectedTreasury) {
  const secret = process.env.SOLANA_TREASURY_SECRET_KEY || process.env.SIGNER_PRIVATE_KEY;
  const { createKeyPairFromBytes, createKeyPairFromPrivateKeyBytes, generateKeyPair } = await import('@solana/keys');
  const { getAddressFromPublicKey } = await import('@solana/addresses');

  let keyPair = null;

  if (secret) {
    const trimmed = secret.trim();
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      try {
        const bytes = new Uint8Array(JSON.parse(trimmed));
        if (bytes.length === 64) {
          keyPair = await createKeyPairFromBytes(bytes);
        } else if (bytes.length === 32) {
          keyPair = await createKeyPairFromPrivateKeyBytes(bytes);
        }
      } catch (err) {
        throw new Error(`invalid_treasury_secret_json: ${err.message}`);
      }
    } else if (/^[0-9a-fA-F]{64,128}$/.test(trimmed)) {
      const buffer = Buffer.from(trimmed, 'hex');
      if (buffer.length === 64) {
        keyPair = await createKeyPairFromBytes(new Uint8Array(buffer));
      } else if (buffer.length === 32) {
        keyPair = await createKeyPairFromPrivateKeyBytes(new Uint8Array(buffer));
      }
    } else {
      const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
      let number = 0n;
      let zeros = 0;
      for (const char of trimmed) {
        const digit = alphabet.indexOf(char);
        if (digit < 0) break;
        number = number * 58n + BigInt(digit);
      }
      while (trimmed[zeros] === '1') zeros++;
      const bytesArr = [];
      while (number > 0n) {
        bytesArr.unshift(Number(number & 0xffn));
        number >>= 8n;
      }
      for (let i = 0; i < zeros; i++) bytesArr.unshift(0);
      const bytes = new Uint8Array(bytesArr);
      if (bytes.length === 64) {
        keyPair = await createKeyPairFromBytes(bytes);
      } else if (bytes.length === 32) {
        keyPair = await createKeyPairFromPrivateKeyBytes(bytes);
      }
    }
  }

  if (!keyPair) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('missing_solana_treasury_secret_key');
    }
    // In dev / test simulation: generate ephemeral keypair
    keyPair = await generateKeyPair();
  }

  const derivedTreasury = await getAddressFromPublicKey(keyPair.publicKey);
  if (expectedTreasury && derivedTreasury !== expectedTreasury) {
    throw new Error(`treasury_keypair_mismatch: derived signer address ${derivedTreasury} does not match custody config ${expectedTreasury}`);
  }

  return keyPair;
}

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

  if (config.operator_destination) policyEngine.registerOperatorDestination(config.operator_destination);
  if (config.creator_destination) policyEngine.registerOperatorDestination(config.creator_destination);
  if (config.compute_destination) policyEngine.registerOperatorDestination(config.compute_destination);
  if (config.insurance_destination) policyEngine.registerOperatorDestination(config.insurance_destination);

  try {
    const { data: metrics } = await client.schema('finance').rpc('get_protocol_fee_metrics', { p_asset: asset });
    if (metrics?.wallets) {
      if (metrics.wallets.operator) policyEngine.registerOperatorDestination(metrics.wallets.operator);
      if (metrics.wallets.creator) policyEngine.registerOperatorDestination(metrics.wallets.creator);
      if (metrics.wallets.compute) policyEngine.registerOperatorDestination(metrics.wallets.compute);
      if (metrics.wallets.insurance) policyEngine.registerOperatorDestination(metrics.wallets.insurance);
    }
  } catch {}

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
        isSweep: Boolean(claim.is_sweep),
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

      // Load and verify authorized treasury signer keypair
      const keyPair = await loadTreasurySignerKeyPair(config.treasury);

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

if (process.argv[1] && (process.argv[1].endsWith('run-signer-worker.mjs') || process.argv[1].endsWith('run-signer-worker'))) {
  main().catch(err => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
