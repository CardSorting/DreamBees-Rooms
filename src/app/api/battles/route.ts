import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
export async function GET() {
  const headers = { 'Cache-Control': 'private, no-store' };
  try {
    const supabase = createClient(await cookies());
    const { data, error } = await supabase.rpc('battle_catalog');
    if (error) throw error;
    return Response.json({ battles: data }, { headers });
  } catch {
    return Response.json({ error: 'Battles couldn’t load. Please try again.' }, { status: 503, headers });
  }
}
