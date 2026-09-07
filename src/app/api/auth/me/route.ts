import { solanaPreviewEnabled } from '@/lib/solana-release';
import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
import { verifiedSolanaAddresses } from '@/lib/solana-contract';
import { AccountSessionError, requireAccount } from '@/lib/account-session';

export async function GET() {
  const headers = { 'Cache-Control': 'private, no-store' };
  try {
    const supabase = createClient(await cookies());
    const user = await requireAccount(supabase.auth);
    const walletAddresses = verifiedSolanaAddresses(user);
    return Response.json({ user: { id: user.id, email: user.email, ...(solanaPreviewEnabled ? { walletAddresses } : {}) } }, { headers });
  } catch (error) {
    if (error instanceof AccountSessionError && error.status === 401) {
      return Response.json({ user: null }, { status: 401, headers });
    }
    return Response.json({ error: 'Account service unavailable. Try again.' }, { status: 503, headers });
  }
}
