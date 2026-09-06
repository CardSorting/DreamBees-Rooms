import { createClient } from '@supabase/supabase-js';
import { createSolanaWitnesses } from '../../lib/solana-rpc.ts';
import { ProviderQuorum } from '../../lib/rpc/provider-quorum.ts';

export interface OutboxDrainResult {
  withdrawalId: string;
  signature: string;
  status: 'broadcasted' | 'confirmed' | 'expired' | 'pending';
}

/**
 * Idempotent outbox drainer and self-healing recovery worker.
 * Operates on signed transactions only. Rebroadcasting identical wire bytes
 * on Solana is 100% idempotent.
 */
export async function drainSignedWithdrawalOutbox(options: {
  asset: string;
  supabaseUrl: string;
  secretKey: string;
  rpcA: string;
  rpcB: string;
}): Promise<OutboxDrainResult[]> {
  const { asset, supabaseUrl, secretKey, rpcA, rpcB } = options;

  const rpcs = createSolanaWitnesses(rpcA, rpcB);
  const quorum = new ProviderQuorum(rpcs);
  const client = createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Fetch custody config
  let config: any = null;
  const { data: configRows, error: configError } = await client.schema('finance').rpc('get_solana_custody_relational', { p_asset: asset });
  if (!configError && Array.isArray(configRows) && configRows.length > 0) {
    config = configRows[0];
  } else {
    const { data: legacyConfig, error: legacyError } = await client.rpc('solana_custody_config', { p_asset: asset });
    if (legacyError || !legacyConfig) {
      throw new Error('Custody configuration unavailable');
    }
    config = legacyConfig;
  }

  await quorum.assertGenesis(config.genesis_hash);

  // 2. Query signed withdrawals via relational procedure
  let signedJobs: any[] = [];
  const { data: relationalJobs, error: jobsError } = await client.schema('finance').rpc('get_withdrawal_jobs_relational', {
    p_limit: 10,
    p_state: 'signed',
  });

  if (!jobsError && relationalJobs) {
    signedJobs = relationalJobs.filter((j: any) => j.asset === asset);
  } else {
    const { data: fallbackJobs } = await client
      .schema('finance')
      .from('withdrawals')
      .select('id, address, amount, signature, signed_transaction, last_valid_block_height, lease_token')
      .eq('asset', asset)
      .eq('state', 'signed')
      .limit(10);
    signedJobs = fallbackJobs || [];
  }

  if (signedJobs.length === 0) {
    return [];
  }

  const results: OutboxDrainResult[] = [];

  for (const job of signedJobs) {
    const { id, signature, signed_transaction, lease_token } = job;
    if (!signature || !signed_transaction) continue;

    // Check consensus on on-chain status
    const consensus = await quorum.verifySignatureConsensus(signature);

    if (consensus.confirmed) {
      // Transaction was finalized on-chain! Confirm terminal state in database
      let confirmError = null;
      const { error: relConfirmErr } = await client.schema('finance').rpc('confirm_leased_sol_withdrawal', {
        p_id: id,
        p_token: lease_token,
        p_signature: signature,
      });
      if (relConfirmErr) {
        const { error: legConfirmErr } = await client.rpc('confirm_leased_sol_withdrawal', {
          p_id: id,
          p_token: lease_token,
          p_signature: signature,
        });
        confirmError = legConfirmErr;
      } else {
        confirmError = relConfirmErr;
      }

      results.push({
        withdrawalId: id,
        signature,
        status: confirmError ? 'pending' : 'confirmed',
      });
      continue;
    }

    // Transaction is not confirmed yet. Check if blockhash is still valid
    const [firstRpc, secondRpc] = rpcs;
    const { blockhash } = await (await import('../../lib/solana-signed-transaction.ts')).verifySignedSolanaWithdrawal({
      signedTransaction: signed_transaction,
      signature,
      treasury: config.treasury,
      destination: job.address,
      amount: job.amount,
    }).then(r => ({ blockhash: r.blockhash })).catch(() => ({ blockhash: null }));

    if (blockhash) {
      const [v1, v2] = await Promise.all([
        firstRpc('isBlockhashValid', [blockhash, { commitment: 'finalized' }]),
        secondRpc('isBlockhashValid', [blockhash, { commitment: 'finalized' }]),
      ]);

      const isValid1 = (v1 as any)?.value === true;
      const isValid2 = (v2 as any)?.value === true;

      if (!isValid1 && !isValid2) {
        // Blockhash is dead on both providers and transaction was never included!
        results.push({
          withdrawalId: id,
          signature,
          status: 'expired',
        });
        continue;
      }
    }

    // Safely broadcast (or rebroadcast) identical wire bytes to both providers
    await Promise.allSettled([
      firstRpc('sendTransaction', [signed_transaction, { encoding: 'base64', preflightCommitment: 'finalized' }]),
      secondRpc('sendTransaction', [signed_transaction, { encoding: 'base64', preflightCommitment: 'finalized' }]),
    ]);

    results.push({
      withdrawalId: id,
      signature,
      status: 'broadcasted',
    });
  }

  return results;
}
