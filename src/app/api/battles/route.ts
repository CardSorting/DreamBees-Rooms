import { solanaPreviewEnabled } from '@/lib/solana-release';
import type { Battle } from '@/lib/money';
import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
export async function GET() {
  const headers = { 'Cache-Control': 'private, no-store' };
  try {
    const supabase = createClient(await cookies());
    const { data, error } = await supabase.rpc('battle_catalog');
    if (error) throw error;
    const battles = solanaPreviewEnabled ? data : (data || []).filter((battle: Battle) => !battle.entered_asset || battle.entered_asset === 'CREDITS').map((battle: Battle) => ({ ...battle, pools: battle.pools.filter(pool => pool.asset === 'CREDITS') })).filter((battle: Battle) => battle.pools.length > 0);
    return Response.json({ battles }, { headers });
  } catch {
    return Response.json({ error: 'Battles couldn’t load. Please try again.' }, { status: 503, headers });
  }
}
