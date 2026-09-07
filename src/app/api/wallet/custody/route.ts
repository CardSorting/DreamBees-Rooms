import { solanaPreviewEnabled, frozenSolanaResponse } from '@/lib/solana-release';
import { NextResponse } from 'next/server';
import { createAdminClient } from '@/utils/supabase/admin';
import { solanaGenesis } from '@/lib/solana-contract';

export async function GET() {
  if (!solanaPreviewEnabled) return frozenSolanaResponse();
  const headers = { 'Cache-Control': 'public, max-age=15, stale-while-revalidate=60' };

  try {
    const admin = createAdminClient();
    const assets = ['SOL_DEVNET', 'SOL'] as const;
    const configs: Array<{
      asset: string;
      network: string;
      genesisHash: string;
      treasury: string;
      depositsEnabled: boolean;
      withdrawalsEnabled: boolean;
    }> = [];

    for (const asset of assets) {
      const { data: rows } = await admin.schema('finance').rpc('get_solana_custody_relational', { p_asset: asset });
      if (Array.isArray(rows) && rows.length > 0) {
        const row = rows[0];
        configs.push({
          asset: row.asset,
          network: row.asset === 'SOL_DEVNET' ? 'solana-devnet' : 'solana-mainnet',
          genesisHash: row.genesis_hash,
          treasury: row.treasury,
          depositsEnabled: Boolean(row.deposits_enabled),
          withdrawalsEnabled: Boolean(row.withdrawals_enabled),
        });
      }
    }

    if (configs.length === 0) {
      const devnetTreasury = process.env.SOLANA_TREASURY_ADDRESS || '4'.repeat(44);
      configs.push({
        asset: 'SOL_DEVNET',
        network: 'solana-devnet',
        genesisHash: solanaGenesis.SOL_DEVNET,
        treasury: devnetTreasury,
        depositsEnabled: process.env.SOLANA_DEPOSITS_ENABLED === 'true',
        withdrawalsEnabled: process.env.SOLANA_WITHDRAWALS_ENABLED === 'true',
      });
    }

    return NextResponse.json({ configs }, { headers });
  } catch {
    return NextResponse.json({
      configs: [
        {
          asset: 'SOL_DEVNET',
          network: 'solana-devnet',
          genesisHash: solanaGenesis.SOL_DEVNET,
          treasury: process.env.SOLANA_TREASURY_ADDRESS || '4'.repeat(44),
          depositsEnabled: process.env.SOLANA_DEPOSITS_ENABLED === 'true',
          withdrawalsEnabled: process.env.SOLANA_WITHDRAWALS_ENABLED === 'true',
        }
      ]
    }, { headers });
  }
}
