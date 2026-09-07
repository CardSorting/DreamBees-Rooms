import { NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/server';
import { cookies } from 'next/headers';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const probeType = searchParams.get('type') || 'live';

  const baseHeaders = {
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'Content-Type': 'application/json',
  };

  if (probeType === 'live') {
    return NextResponse.json(
      {
        status: 'healthy',
        timestamp: new Date().toISOString(),
        uptime_seconds: Math.floor(process.uptime()),
      },
      { status: 200, headers: baseHeaders }
    );
  }

  if (probeType === 'ready') {
    try {
      const cookieStore = await cookies();
      const supabase = createClient(cookieStore);

      // Check the actual public API contract. Any query error makes readiness fail.
      const { data, error } = await supabase.from('studio_room_cards').select('id').eq('slug', 'mainstream').limit(1);
      const isDbReachable = !error && data?.length === 1;

      return NextResponse.json(
        {
          status: isDbReachable ? 'ready' : 'degraded',
          timestamp: new Date().toISOString(),
          checks: {
            database: isDbReachable ? 'reachable' : 'unreachable',
          },
        },
        { status: isDbReachable ? 200 : 503, headers: baseHeaders }
      );
    } catch {
      return NextResponse.json(
        {
          status: 'unready',
          timestamp: new Date().toISOString(),
          checks: {
            database: 'connection_failed',
          },
        },
        { status: 503, headers: baseHeaders }
      );
    }
  }

  return NextResponse.json({ error: 'invalid_probe_type' }, { status: 400, headers: baseHeaders });
}
