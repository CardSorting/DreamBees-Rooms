import { solanaPreviewEnabled, frozenSolanaResponse } from '@/lib/solana-release';
import { NextResponse } from 'next/server';
import { createAdminClient } from '@/utils/supabase/admin';
import { isSolanaAsset, type SolanaAsset } from '@/lib/solana-contract';

function isAuthorizedAdmin(request: Request): boolean {
  const secretHeader = request.headers.get('x-admin-secret');
  const authHeader = request.headers.get('authorization');
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
  const adminSecret = process.env.ADMIN_SECRET;
  const serviceKey = process.env.SUPABASE_SECRET_KEY;

  if (adminSecret && (secretHeader === adminSecret || token === adminSecret)) return true;
  if (serviceKey && (secretHeader === serviceKey || token === serviceKey)) return true;

  if (process.env.NODE_ENV !== 'production') {
    const host = request.headers.get('host') || '';
    if (host.includes('localhost') || host.includes('127.0.0.1')) return true;
  }
  return false;
}

export async function GET(request: Request) {
  if (!solanaPreviewEnabled) return frozenSolanaResponse();
  const headers = { 'Cache-Control': 'private, no-store' };
  const reply = (error: string, status: number) => NextResponse.json({ error }, { status, headers });

  if (!isAuthorizedAdmin(request)) {
    return reply('Unauthorized: administrative privileges required.', 401);
  }

  const { searchParams } = new URL(request.url);
  const requestedAsset = searchParams.get('asset') || 'SOL_DEVNET';

  if (!isSolanaAsset(requestedAsset)) {
    return reply('Invalid asset specified', 400);
  }

  try {
    const admin = createAdminClient();
    const assets = ['SOL_DEVNET', 'SOL'] as const;
    const metrics: Record<string, unknown> = {};

    for (const a of assets) {
      const { data, error } = await admin.schema('finance').rpc('get_protocol_fee_metrics', { p_asset: a });
      if (!error && data) {
        metrics[a] = data;
      }
    }

    // Also fetch active fee distribution policies
    const { data: policies } = await admin
      .schema('finance')
      .from('fee_distribution_policies')
      .select('*');

    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      activeAsset: requestedAsset,
      metrics,
      policies: policies || [],
    }, { headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return reply(`Failed to fetch protocol fee metrics: ${message}`, 500);
  }
}

export async function POST(request: Request) {
  if (!solanaPreviewEnabled) return frozenSolanaResponse();
  const headers = { 'Cache-Control': 'private, no-store' };
  const reply = (error: string, status: number) => NextResponse.json({ error }, { status, headers });

  if (!isAuthorizedAdmin(request)) {
    return reply('Unauthorized: administrative privileges required.', 401);
  }

  if (request.headers.get('origin') && request.headers.get('origin') !== new URL(request.url).origin) {
    return reply('Request origin not allowed.', 403);
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return reply('Invalid request body.', 400);
  }

  const action = body.action;
  const asset = (typeof body.asset === 'string' && isSolanaAsset(body.asset)) ? body.asset as SolanaAsset : 'SOL_DEVNET';

  try {
    const admin = createAdminClient();

    if (action === 'distribute') {
      const battleId = typeof body.battleId === 'string' ? body.battleId : null;
      const { data, error } = await admin.schema('finance').rpc('distribute_platform_fees', {
        p_asset: asset,
        p_battle: battleId,
      });

      if (error) throw error;
      return NextResponse.json({ success: true, action: 'distribute', result: data }, { headers });
    }

    if (action === 'sweep') {
      const amount = typeof body.amount === 'string' ? body.amount : null;
      const destination = typeof body.destination === 'string' ? body.destination : null;
      const targetPool = typeof body.targetPool === 'string' ? body.targetPool : 'operator_profit';
      const force = Boolean(body.force);

      const { data, error } = await admin.schema('finance').rpc('request_protocol_fee_sweep', {
        p_asset: asset,
        p_target_pool: targetPool,
        p_amount: amount,
        p_destination: destination,
        p_force: force,
      });

      if (error) throw error;
      return NextResponse.json({ success: true, action: 'sweep', targetPool, result: data }, { headers });
    }

    if (action === 'reclaim') {
      const timeoutSeconds = typeof body.timeoutSeconds === 'number' ? body.timeoutSeconds : 300;
      const { data, error } = await admin.schema('finance').rpc('reclaim_expired_fee_sweeps', {
        p_asset: asset,
        p_timeout_seconds: timeoutSeconds,
      });

      if (error) throw error;
      return NextResponse.json({ success: true, action: 'reclaim', result: data }, { headers });
    }

    if (action === 'configure_wallets') {
      const operator = typeof body.operator === 'string' ? body.operator : null;
      const creator = typeof body.creator === 'string' ? body.creator : null;
      const compute = typeof body.compute === 'string' ? body.compute : null;
      const insurance = typeof body.insurance === 'string' ? body.insurance : null;

      const { data, error } = await admin.schema('finance').rpc('configure_phantom_fee_wallets', {
        p_asset: asset,
        p_operator: operator,
        p_creator: creator,
        p_compute: compute,
        p_insurance: insurance,
      });

      if (error) throw error;
      return NextResponse.json({ success: true, action: 'configure_wallets', result: data }, { headers });
    }

    return reply('Unknown action. Supported actions: distribute, sweep, configure_wallets.', 400);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return reply(`Protocol fee operation failed: ${message}`, 500);
  }
}
