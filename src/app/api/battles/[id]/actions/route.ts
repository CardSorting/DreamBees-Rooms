import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
import { AccountSessionError, requireAccount } from '@/lib/account-session';
import { readBoundedJson } from '@/lib/bounded-json';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const headers = { 'Cache-Control': 'private, no-store' };
  const reply = (error: string, status: number) => Response.json({ error }, { status, headers });

  if (request.headers.get('origin') !== new URL(request.url).origin) {
    return reply('Request origin not allowed.', 403);
  }

  const { id } = await params;
  if (id.length !== 36 || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return reply('Battle not found.', 404);
  }

  try {
    const cookieStore = await cookies();
    const supabase = createClient(cookieStore);
    const user = await requireAccount(supabase.auth);

    // Limit payload to 4 KiB with 5 second timeout
    const body = await readBoundedJson(request, 4096, AbortSignal.timeout(5000));
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return reply('Invalid action payload.', 400);
    }

    const { sequenceNum, actionType, payload, clientTimestamp } = body as Record<string, unknown>;

    if (typeof sequenceNum !== 'number' || !Number.isInteger(sequenceNum) || sequenceNum < 1) {
      return reply('Invalid sequence number.', 400);
    }

    if (typeof actionType !== 'string' || !['move', 'score', 'submission', 'timeout'].includes(actionType)) {
      return reply('Invalid action type.', 400);
    }

    const rawPayload = (body as Record<string, unknown>).payload;
    if (rawPayload !== undefined && (typeof rawPayload !== 'object' || Array.isArray(rawPayload) || rawPayload === null)) {
      return reply('Invalid action payload structure.', 400);
    }

    // Extract strongly typed relational fields from action request
    const payloadObj = (rawPayload && typeof rawPayload === 'object' && !Array.isArray(rawPayload)) ? rawPayload as Record<string, unknown> : {};
    const points = typeof (body as Record<string, unknown>).points === 'number' ? (body as Record<string, unknown>).points : (typeof payloadObj.points === 'number' ? payloadObj.points : 0);
    const penalties = typeof (body as Record<string, unknown>).penalties === 'number' ? (body as Record<string, unknown>).penalties : (typeof payloadObj.penalty === 'number' ? payloadObj.penalty : 0);
    const targetSide = typeof (body as Record<string, unknown>).targetSide === 'string' ? (body as Record<string, unknown>).targetSide : (typeof payloadObj.targetSide === 'string' ? payloadObj.targetSide : null);
    const multiplier = typeof (body as Record<string, unknown>).multiplier === 'number' ? (body as Record<string, unknown>).multiplier : (typeof payloadObj.multiplier === 'number' ? payloadObj.multiplier : 1.0);
    const metadata = typeof (body as Record<string, unknown>).metadata === 'string' ? (body as Record<string, unknown>).metadata : (typeof payloadObj.metadata === 'string' ? payloadObj.metadata : '');
    const clientTs = typeof clientTimestamp === 'number' ? clientTimestamp : Date.now();

    // Submit durable action via pure relational security definer RPC
    const { error: rpcError } = await supabase.schema('finance').rpc('submit_player_action', {
      p_battle: id,
      p_sequence_num: sequenceNum,
      p_action_type: actionType,
      p_points: points,
      p_penalties: penalties,
      p_target_side: targetSide,
      p_multiplier: multiplier,
      p_metadata: metadata,
      p_client_timestamp: clientTs,
    });

    if (rpcError) {
      if (rpcError.message.includes('not_entered_in_battle')) {
        return reply('You are not registered in this battle.', 403);
      }
      return reply('Failed to record match action.', 500);
    }

    return Response.json(
      {
        status: 'recorded',
        battleId: id,
        sequenceNum,
        serverTimestamp: Date.now(),
      },
      { headers }
    );
  } catch (error) {
    if (error instanceof AccountSessionError) {
      return reply(error.status === 401 ? 'Sign in before submitting actions.' : error.message, error.status);
    }
    return reply('Connection error. Please try again.', 503);
  }
}
