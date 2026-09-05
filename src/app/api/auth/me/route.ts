import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';

export async function GET() {
  const headers = { 'Cache-Control': 'private, no-store' };
  try {
    const supabase = createClient(await cookies());
    const { data, error } = await supabase.auth.getUser();
    if (error && (error.status === 0 || (error.status ?? 0) >= 500)) {
      return Response.json({ error: 'Account service unavailable. Try again.' }, { status: 503, headers });
    }
    if (error || !data.user) {
      return Response.json({ user: null }, { status: 401, headers });
    }
    const walletAddresses = (data.user.identities || []).flatMap(identity => {
      const subject = identity.identity_data?.sub;
      if (identity.provider !== 'web3' || typeof subject !== 'string') return [];
      const match = subject.match(/^web3:solana:([1-9A-HJ-NP-Za-km-z]{32,44})$/);
      return match ? [match[1]] : [];
    });
    return Response.json({ user: { id: data.user.id, email: data.user.email, walletAddresses } }, { headers });
  } catch {
    return Response.json({ error: 'Account service unavailable. Try again.' }, { status: 503, headers });
  }
}
