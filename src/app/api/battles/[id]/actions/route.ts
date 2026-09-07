import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
import { AccountSessionError, requireAccount } from '@/lib/account-session';
import { readBoundedJson } from '@/lib/bounded-json';
import { makeProblemResponse, ERROR_CODES } from '@/lib/problem-details';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const headers = { 'Cache-Control': 'private, no-store' };

  if (request.headers.get('origin') !== new URL(request.url).origin) {
    return makeProblemResponse({
      title: 'Forbidden Origin',
      status: 403,
      code: ERROR_CODES.REQUEST_ORIGIN_FORBIDDEN,
      detail: 'Request origin not allowed.',
    }, headers);
  }

  const { id } = await params;
  if (id.length !== 36 || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return makeProblemResponse({
      title: 'Battle Not Found',
      status: 404,
      code: ERROR_CODES.BATTLE_NOT_FOUND,
      detail: 'Battle not found.',
      instance: `/api/battles/${id}/actions`,
    }, headers);
  }

  try {
    const cookieStore = await cookies();
    const supabase = createClient(cookieStore);
    await requireAccount(supabase.auth);

    // Limit payload to 4 KiB with 5 second timeout
    const body = await readBoundedJson(request, 4096, AbortSignal.timeout(5000));
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return makeProblemResponse({
        title: 'Invalid Action Payload',
        status: 400,
        code: 'INVALID_PAYLOAD',
        detail: 'Invalid action payload.',
        instance: `/api/battles/${id}/actions`,
      }, headers);
    }

    const { sequenceNum, actionType, payload, clientTimestamp } = body as Record<string, unknown>;

    if (typeof sequenceNum !== 'number' || !Number.isInteger(sequenceNum) || sequenceNum < 1) {
      return makeProblemResponse({
        title: 'Invalid Sequence Number',
        status: 400,
        code: 'INVALID_SEQUENCE_NUMBER',
        detail: 'Sequence number must be a positive integer.',
        instance: `/api/battles/${id}/actions`,
      }, headers);
    }

    if (typeof actionType !== 'string' || !['move', 'score', 'submission', 'timeout'].includes(actionType)) {
      return makeProblemResponse({
        title: 'Invalid Action Type',
        status: 400,
        code: 'INVALID_ACTION_TYPE',
        detail: 'Invalid action type.',
        instance: `/api/battles/${id}/actions`,
      }, headers);
    }

    const rawPayload = (body as Record<string, unknown>).payload;
    if (rawPayload !== undefined && (typeof rawPayload !== 'object' || Array.isArray(rawPayload) || rawPayload === null)) {
      return makeProblemResponse({
        title: 'Invalid Payload Structure',
        status: 400,
        code: 'INVALID_PAYLOAD_STRUCTURE',
        detail: 'Invalid action payload structure.',
        instance: `/api/battles/${id}/actions`,
      }, headers);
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
      const msg = rpcError.message || '';
      if (msg.includes('not_entered_in_battle')) {
        return makeProblemResponse({
          title: 'Not Entered In Battle',
          status: 403,
          code: 'NOT_ENTERED_IN_BATTLE',
          detail: 'You are not registered in this battle.',
          instance: `/api/battles/${id}/actions`,
        }, headers);
      }
      if (msg.includes('battle_not_open_for_actions') || msg.includes('battle_deadline_expired')) {
        return makeProblemResponse({
          title: 'Action Ingestion Closed',
          status: 422,
          code: ERROR_CODES.ACTION_INGESTION_CLOSED,
          detail: 'Battle is locked, closed, or expired. Action ingestion has closed.',
          instance: `/api/battles/${id}/actions`,
        }, headers);
      }
      return makeProblemResponse({
        title: 'Action Ingestion Failed',
        status: 500,
        code: ERROR_CODES.INTERNAL_SERVICE_ERROR,
        detail: 'Failed to record match action.',
        instance: `/api/battles/${id}/actions`,
      }, headers);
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
      return makeProblemResponse({
        title: 'Authentication Required',
        status: error.status,
        code: ERROR_CODES.AUTHENTICATION_REQUIRED,
        detail: error.status === 401 ? 'Sign in before submitting actions.' : error.message,
      }, headers);
    }
    return makeProblemResponse({
      title: 'Service Unavailable',
      status: 503,
      code: ERROR_CODES.SERVICE_UNAVAILABLE,
      detail: 'Connection error. Please try again.',
    }, headers);
  }
}
