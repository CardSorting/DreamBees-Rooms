import { NextResponse } from 'next/server';
import { drainUnsettledBattles } from '@/services/judging/judge-worker';

function isAuthorized(request: Request): boolean {
  const secretHeader = request.headers.get('x-admin-secret') || request.headers.get('x-cron-secret');
  const authHeader = request.headers.get('authorization');
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
  const cronSecret = process.env.CRON_SECRET || process.env.ADMIN_SECRET;
  const serviceKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (cronSecret && (secretHeader === cronSecret || token === cronSecret)) return true;
  if (serviceKey && (secretHeader === serviceKey || token === serviceKey)) return true;

  if (process.env.NODE_ENV !== 'production') {
    const host = request.headers.get('host') || '';
    if (host.includes('localhost') || host.includes('127.0.0.1')) return true;
  }
  return false;
}

export async function POST(request: Request) {
  const headers = { 'Cache-Control': 'private, no-store' };
  const reply = (error: string, status: number) => NextResponse.json({ error }, { status, headers });

  if (!isAuthorized(request)) {
    return reply('Unauthorized: cron secret or service key required.', 401);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !secretKey) {
    return reply('Service configuration unavailable.', 503);
  }

  try {
    const drainResult = await drainUnsettledBattles({
      supabaseUrl,
      secretKey,
      limit: 25,
    });

    return NextResponse.json(
      {
        success: true,
        timestamp: new Date().toISOString(),
        ...drainResult,
      },
      { status: 200, headers }
    );
  } catch (error: any) {
    return reply(error?.message || 'Failed to execute autonomous judge sweep.', 500);
  }
}

export async function GET(request: Request) {
  return POST(request);
}
