import { solanaPreviewEnabled, frozenSolanaResponse } from '@/lib/solana-release';
import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
import { AccountSessionError, requireAccount } from '@/lib/account-session';
import { parseWalletSummary } from '@/lib/wallet-contract';
export async function GET() {
  if (!solanaPreviewEnabled) return frozenSolanaResponse();
  const headers = { 'Cache-Control': 'private, no-store' };
  try {
    const supabase = createClient(await cookies());
    await requireAccount(supabase.auth);
    const { data, error } = await supabase.rpc('wallet_summary');
    if (error) throw error;
    return Response.json(parseWalletSummary(data), { headers });
  } catch (error) {
    if (error instanceof AccountSessionError && error.status === 401) {
      return Response.json({ error: 'Sign in to view your wallet.' }, { status: 401, headers });
    }
    return Response.json({ error: 'Your wallet couldn’t load. Please try again.' }, { status: 503, headers });
  }
}
