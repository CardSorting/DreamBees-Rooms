import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
export async function GET() {
  const headers = { 'Cache-Control': 'private, no-store' };
  try {
    const supabase = createClient(await cookies());
    const { data: identity, error: authError } = await supabase.auth.getUser();
    if (authError || !identity.user) return Response.json({ error: 'Sign in to view your wallet.' }, { status: 401, headers });
    const { data, error } = await supabase.rpc('wallet_summary');
    if (error) throw error;
    return Response.json(data, { headers });
  } catch {
    return Response.json({ error: 'Your wallet couldn’t load. Please try again.' }, { status: 503, headers });
  }
}
