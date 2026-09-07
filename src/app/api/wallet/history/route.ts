import { solanaPreviewEnabled, frozenSolanaResponse } from '@/lib/solana-release';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/server';
import { AccountSessionError, requireAccount } from '@/lib/account-session';

export async function GET() {
  if (!solanaPreviewEnabled) return frozenSolanaResponse();
  const headers = { 'Cache-Control': 'private, no-store' };
  const reply = (error: string, status: number) => NextResponse.json({ error }, { status, headers });

  try {
    const supabase = createClient(await cookies());
    const user = await requireAccount(supabase.auth);

    // Fetch user's on-chain deposits
    let deposits: unknown[] = [];
    const { data: depData, error: depError } = await supabase.schema('finance').rpc('my_deposits', { p_limit: 50 });
    if (!depError && Array.isArray(depData)) {
      deposits = depData;
    } else {
      // Fallback query to solana_deposits view or table if direct rpc is scoped
      const { data: fallbackDep } = await supabase
        .schema('finance')
        .from('v_solana_deposits')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(50);
      deposits = fallbackDep || [];
    }

    // Fetch user's on-chain withdrawals
    let withdrawals: unknown[] = [];
    const { data: withData, error: withError } = await supabase.schema('finance').rpc('my_withdrawals', { p_limit: 50 });
    if (!withError && Array.isArray(withData)) {
      withdrawals = withData;
    } else {
      const { data: fallbackWith } = await supabase
        .schema('finance')
        .from('withdrawals')
        .select('id, asset, address, amount, state, signature, signed_transaction_hash, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(50);
      withdrawals = fallbackWith || [];
    }

    return NextResponse.json({ deposits, withdrawals }, { headers });
  } catch (error) {
    if (error instanceof AccountSessionError) {
      return reply(error.status === 401 ? 'Sign in to view transaction history.' : error.message, error.status);
    }
    return reply('Unable to load history. Please try again.', 503);
  }
}
