import { createClient } from '@supabase/supabase-js';
import { isSolanaAsset } from '../src/lib/solana-contract.ts';

/**
 * Automated Protocol Fee Sweeper & Crank Daemon
 * Runs on a recurring schedule or event trigger:
 * 1. Executes waterfall fee distribution for any unallocated fees in 'platform'.
 * 2. Compares available operator profit against the auto-sweep threshold.
 * 3. Dispatches authoritative fee sweeps to the pre-configured cold multi-sig vault.
 *
 * Usage:
 * node --env-file=.env.local scripts/sweep-protocol-fees.mjs [ASSET] [--dry-run]
 */
async function main() {
  const args = process.argv.slice(2);
  const asset = args.find(a => !a.startsWith('--')) || 'SOL_DEVNET';
  const dryRun = args.includes('--dry-run');

  if (!isSolanaAsset(asset)) {
    throw new Error(`Invalid asset "${asset}". Must be SOL or SOL_DEVNET.`);
  }

  for (const name of ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SECRET_KEY']) {
    if (!process.env[name]) throw new Error(`Missing environment variable ${name}`);
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SECRET_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );

  console.log(JSON.stringify({ step: 'init', asset, dryRun, time: new Date().toISOString() }));

  // 1. Reclaim any expired or dropped fee sweeps before proceeding
  const { data: reclaimResult, error: reclaimError } = await supabase
    .schema('finance')
    .rpc('reclaim_expired_fee_sweeps', { p_asset: asset, p_timeout_seconds: 300 });

  if (reclaimError) {
    console.warn(JSON.stringify({ step: 'reclaim_warning', error: reclaimError.message }));
  } else if (reclaimResult && Number(reclaimResult.reclaimed_count || 0) > 0) {
    console.log(JSON.stringify({ step: 'expired_sweeps_reclaimed', result: reclaimResult }));
  }

  // 2. Trigger waterfall distribution of any unallocated fees
  const { data: distResult, error: distError } = await supabase
    .schema('finance')
    .rpc('distribute_platform_fees', { p_asset: asset });

  if (distError) {
    console.error(JSON.stringify({ step: 'distribute_failed', error: distError.message }));
  } else {
    console.log(JSON.stringify({ step: 'waterfall_distribution', result: distResult }));
  }

  // 3. Fetch protocol fee metrics & active threshold
  const { data: metrics, error: metricsError } = await supabase
    .schema('finance')
    .rpc('get_protocol_fee_metrics', { p_asset: asset });

  if (metricsError || !metrics) {
    throw new Error(`Failed to fetch fee metrics: ${metricsError?.message}`);
  }

  const sweepAll = args.includes('--all');
  const force = args.includes('--force');
  const poolArg = args.find(a => a.startsWith('--pool='));
  const targetPool = sweepAll ? 'all' : poolArg ? poolArg.split('=')[1] : 'operator_profit';

  const operatorBalance = BigInt(metrics.operator_profit_balance || '0');
  const creatorBalance = BigInt(metrics.creator_royalties_balance || '0');
  const computeBalance = BigInt(metrics.compute_gas_reserve || '0');
  const insuranceBalance = BigInt(metrics.insurance_reserve || '0');
  const totalSubpools = operatorBalance + creatorBalance + computeBalance + insuranceBalance;
  const threshold = BigInt(metrics.auto_sweep_threshold || '100000000');

  const poolBalances = {
    operator_profit: operatorBalance,
    creator_royalties: creatorBalance,
    compute_gas: computeBalance,
    insurance_reserve: insuranceBalance,
  };

  const poolWallets = {
    operator_profit: metrics.wallets?.operator || '2NbbF4Ybhub1gDa1zHcGr3jbq4mhE4vg9gh6bhroosCb',
    creator_royalties: metrics.wallets?.creator || '5SZjvCVDvLASGJCgc7EiK7KinEsJ9vsPwPU3j9bukhZ9',
    compute_gas: metrics.wallets?.compute || 'HnkjwrUBdVjaXRAUJyh6L2k2KNPiYFJy5BRh5Kov3pVS',
    insurance_reserve: metrics.wallets?.insurance || 'FiDUzjq8fUBfx3QKebgYXiDdYaovsPxeVawEpSK5iGPb',
  };

  console.log(JSON.stringify({
    step: 'metrics_evaluated',
    asset,
    subpools: {
      operator_profit: { balanceLamports: operatorBalance.toString(), wallet: poolWallets.operator_profit },
      creator_royalties: { balanceLamports: creatorBalance.toString(), wallet: poolWallets.creator_royalties },
      compute_gas: { balanceLamports: computeBalance.toString(), wallet: poolWallets.compute_gas },
      insurance_reserve: { balanceLamports: insuranceBalance.toString(), wallet: poolWallets.insurance_reserve },
    },
    totalSubpoolLamports: totalSubpools.toString(),
    autoSweepThresholdLamports: threshold.toString(),
    targetPool,
    force,
  }));

  const targetAmount = targetPool === 'all' ? totalSubpools : (poolBalances[targetPool] || 0n);
  const eligible = force ? targetAmount > 0n : (targetPool === 'all' ? totalSubpools >= threshold : targetAmount >= threshold);

  if (!eligible) {
    console.log(JSON.stringify({
      status: 'skipped',
      reason: targetAmount <= 0n ? 'zero_balance' : 'below_sweep_threshold',
      targetPool,
      balanceLamports: targetAmount.toString(),
      neededLamports: targetAmount < threshold ? (threshold - targetAmount).toString() : '0',
    }));
    return;
  }

  if (dryRun) {
    console.log(JSON.stringify({
      status: 'dry_run_complete',
      targetPool,
      wouldSweepLamports: targetAmount.toString(),
      destinations: targetPool === 'all' ? poolWallets : { [targetPool]: poolWallets[targetPool] },
    }));
    return;
  }

  // 4. Request authoritative protocol fee sweep across designated Phantom hot wallet(s)
  const { data: sweepResult, error: sweepError } = await supabase
    .schema('finance')
    .rpc('request_protocol_fee_sweep', {
      p_asset: asset,
      p_target_pool: targetPool,
      p_amount: targetPool === 'all' ? null : targetAmount.toString(),
      p_destination: null,
      p_force: force,
    });

  if (sweepError) {
    throw new Error(`Protocol fee sweep failed: ${sweepError.message}`);
  }

  console.log(JSON.stringify({
    status: 'sweep_enqueued',
    targetPool,
    result: sweepResult,
    time: new Date().toISOString(),
  }));
}

if (process.argv[1] && (process.argv[1].endsWith('sweep-protocol-fees.mjs') || process.argv[1].endsWith('sweep-protocol-fees'))) {
  main().catch(err => {
    console.error(JSON.stringify({ error: err.message, stack: err.stack }));
    process.exitCode = 1;
  });
}

