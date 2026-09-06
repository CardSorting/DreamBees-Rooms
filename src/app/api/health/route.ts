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

      // Verify database reachability via lightweight RPC call or select
      const { error } = await supabase.from('finance.assets').select('code').limit(1);

      // Note: RLS or permission check might return an expected code, but reachability is confirmed if Supabase responds
      const isDbReachable = !error || error.code !== 'PGRST301'; // PGRST301 is JWT missing, which still proves connection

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
