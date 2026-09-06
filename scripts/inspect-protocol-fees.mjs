import { createClient } from '@supabase/supabase-js';
import { isSolanaAsset } from '../src/lib/solana-contract.ts';

/**
 * DreamBees FinOps Protocol Fee Inspector CLI
 * Dedicated administrative tool for inspecting the 4 Phantom hot wallets,
 * sub-pool balances, waterfall policies, and recent sweep records.
 *
 * Usage:
 * node --env-file=.env.local scripts/inspect-protocol-fees.mjs [ASSET]
 */
async function main() {
  const [asset = 'SOL_DEVNET'] = process.argv.slice(2);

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

  const { data: metrics, error: metricsErr } = await supabase
    .schema('finance')
    .rpc('get_protocol_fee_metrics', { p_asset: asset });

  if (metricsErr || !metrics) {
    throw new Error(`Failed to fetch protocol fee metrics: ${metricsErr?.message}`);
  }

  const { data: custody } = await supabase
    .schema('finance')
    .rpc('get_solana_custody_relational', { p_asset: asset });

  const custodyRow = Array.isArray(custody) && custody.length > 0 ? custody[0] : null;

  const cluster = asset === 'SOL' ? 'mainnet-beta' : 'devnet';
  const formatSol = (lamports) => (Number(lamports || 0) / 1e9).toFixed(4) + ' SOL';

  console.log('\n========================================================================');
  console.log(`🏛️  DREAMBEES PROTOCOL REVENUE & 4 PHANTOM HOT WALLETS (${asset})`);
  console.log('========================================================================');
  console.log(`Omnibus Treasury (Ingestion) : ${custodyRow?.treasury || 'N/A'}`);
  console.log(`Auto-Sweep Threshold        : ${formatSol(metrics.auto_sweep_threshold)}`);
  console.log(`Min Treasury Gas Buffer     : ${formatSol(custodyRow?.min_treasury_buffer || '50000000')}`);
  console.log(`Unallocated Platform Fees   : ${formatSol(metrics.unallocated_fees)}`);
  console.log(`Total Fees Retained In-Pool : ${formatSol(metrics.total_fees_retained)}`);
  console.log(`Total Fees Swept On-Chain   : ${formatSol(metrics.total_fees_swept_onchain)}`);
  console.log('------------------------------------------------------------------------');
  console.log('THE 4 PHANTOM HOT WALLETS:');
  console.log('------------------------------------------------------------------------');

  const wallets = [
    {
      num: 1,
      name: 'Operator Profit',
      share: '50%',
      balance: metrics.operator_profit_balance,
      address: metrics.wallets?.operator || '2NbbF4Ybhub1gDa1zHcGr3jbq4mhE4vg9gh6bhroosCb',
    },
    {
      num: 2,
      name: 'Creator Royalties',
      share: '25%',
      balance: metrics.creator_royalties_balance,
      address: metrics.wallets?.creator || '5SZjvCVDvLASGJCgc7EiK7KinEsJ9vsPwPU3j9bukhZ9',
    },
    {
      num: 3,
      name: 'AI GPU Gas Reserve',
      share: '15%',
      balance: metrics.compute_gas_reserve,
      address: metrics.wallets?.compute || 'HnkjwrUBdVjaXRAUJyh6L2k2KNPiYFJy5BRh5Kov3pVS',
    },
    {
      num: 4,
      name: 'Solvency Fund',
      share: '10%',
      balance: metrics.insurance_reserve,
      address: metrics.wallets?.insurance || 'FiDUzjq8fUBfx3QKebgYXiDdYaovsPxeVawEpSK5iGPb',
    },
  ];

  for (const w of wallets) {
    console.log(`[Phantom #${w.num}: ${w.name}] (${w.share})`);
    console.log(`  Balance : ${formatSol(w.balance)}`);
    console.log(`  Address : ${w.address}`);
    console.log(`  Explorer: https://explorer.solana.com/address/${w.address}?cluster=${cluster}\n`);
  }

  console.log('------------------------------------------------------------------------');
  console.log('RECENT ON-CHAIN SWEEPS (LATEST 5):');
  console.log('------------------------------------------------------------------------');

  const recent = (metrics.recent_sweeps || []).slice(0, 5);
  if (recent.length === 0) {
    console.log('  No on-chain sweeps recorded yet.');
  } else {
    for (const s of recent) {
      console.log(`  • ID: ${s.id} | Amount: ${formatSol(s.amount)} | Status: ${s.status.toUpperCase()} | Pool: ${s.source_purpose}`);
      if (s.signature) {
        console.log(`    Tx: https://explorer.solana.com/tx/${s.signature}?cluster=${cluster}`);
      }
    }
  }
  console.log('========================================================================\n');
}

main().catch(err => {
  console.error('Error inspecting protocol fees:', err.message);
  process.exitCode = 1;
});
