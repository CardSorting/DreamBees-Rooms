import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
import { AccountSessionError, requireAccount } from '@/lib/account-session';
import { parseAccountWallet } from '@/lib/account-wallet';
export async function GET() {
 const headers = { 'Cache-Control': 'private, no-store' };
 try {
  const db = createClient(await cookies());
  const user = await requireAccount(db.auth);
  const { data, error } = await db.rpc('account_credits');
  if (error) throw error;
  return Response.json(parseAccountWallet(data, user.id), { headers });
 } catch (error) {
  const status = error instanceof AccountSessionError && error.status === 401 ? 401 : 503;
  return Response.json({ error: status === 401 ? 'Sign in to view Credits.' : 'Your balance could not be confirmed. Try again.' }, { status, headers });
 }
}
