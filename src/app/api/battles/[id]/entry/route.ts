import { solanaPreviewEnabled, frozenSolanaResponse } from '@/lib/solana-release';
import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
import { EntryRequestError, readEntryAsset } from '@/lib/entry-request';
import { AccountSessionError, requireAccount } from '@/lib/account-session';
const messages: Record<string, string> = {
  insufficient_funds: 'You don’t have enough of this asset to enter.',
  entry_asset_locked: 'You’ve already entered using a different asset.',
  entry_closed: 'Entry for this battle is closed.', battle_full: 'This battle is full.',
  asset_not_enabled: 'Entries using this asset aren’t available yet.',
};
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const headers = { 'Cache-Control': 'private, no-store' };
  const reply = (error: string, status: number) => Response.json({ error }, { status, headers });
  if (request.headers.get('origin') !== new URL(request.url).origin) return reply('Request origin not allowed.', 403);
  const { id } = await params;
  if (id.length !== 36 || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return reply('Battle not found.', 404);
  try {
    const asset = await readEntryAsset(request);
    if (!solanaPreviewEnabled && asset !== "CREDITS") return frozenSolanaResponse();
    const supabase = createClient(await cookies());
    await requireAccount(supabase.auth);
    const { data, error } = await supabase.rpc('enter_battle', { p_battle: id, p_asset: asset });
    if (error) return reply(messages[error.message] || 'Entry couldn’t be completed. Please refresh and try again.', messages[error.message] ? 409 : 503);
    return Response.json({ entryId: data }, { headers });
  } catch (error) {
    if (error instanceof AccountSessionError) return reply(error.status === 401 ? 'Sign in before entering a battle.' : error.message, error.status);
    if (error instanceof EntryRequestError) return reply(error.message, error.status);
    return reply('Couldn’t connect. Please try again.', 503);
  }
}
