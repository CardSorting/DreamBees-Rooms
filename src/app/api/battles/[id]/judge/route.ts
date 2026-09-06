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

  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) {
    return reply('Request origin not allowed.', 403);
  }

  const { id } = await params;
  if (id.length !== 36 || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return reply('Battle not found.', 404);
  }

  try {
    const cookieStore = await cookies();
    const supabase = createClient(cookieStore);
    await requireAccount(supabase.auth);

    const body = await readBoundedJson(request, 8192, AbortSignal.timeout(5000));
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return reply('Invalid judge ruling payload.', 400);
    }

    const {
      winningSide,
      resolutionType = 'unanimous',
      officialStoppageTime,
      panelScorecard,
      rankedUsers
    } = body as Record<string, unknown>;

    if (winningSide !== 'A' && winningSide !== 'B' && winningSide !== 'TIE') {
      return reply('Invalid winning side. Must be "A", "B", or "TIE".', 400);
    }

    const validResolutions = ['unanimous', 'split', 'tko', 'gavel', 'consensus', 'suddendeath', 'forfeit', 'stoppage'];
    if (typeof resolutionType !== 'string' || !validResolutions.includes(resolutionType)) {
      return reply('Invalid match resolution type.', 400);
    }

    const stoppageTimeStr = typeof officialStoppageTime === 'string' && officialStoppageTime.trim().length > 0
      ? officialStoppageTime.trim()
      : null;

    const scorecardObj = (panelScorecard && typeof panelScorecard === 'object' && !Array.isArray(panelScorecard))
      ? panelScorecard
      : null;

    const rankedUsersList = Array.isArray(rankedUsers) && rankedUsers.length > 0 && rankedUsers.every(u => typeof u === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(u))
      ? rankedUsers
      : null;

    let { data, error } = await supabase.schema('finance').rpc('judge_settle_match', {
      p_battle: id,
      p_winning_side: winningSide,
      p_resolution_type: resolutionType,
      p_official_stoppage_time: stoppageTimeStr,
      p_panel_scorecard: scorecardObj,
      p_ruled_by: 'presiding_judge',
      p_ranked_users: rankedUsersList
    });

    if (error && error.message?.includes('schema "finance" does not exist')) {
      const fallback = await supabase.rpc('judge_settle_match', {
        p_battle: id,
        p_winning_side: winningSide,
        p_resolution_type: resolutionType,
        p_official_stoppage_time: stoppageTimeStr,
        p_panel_scorecard: scorecardObj,
        p_ruled_by: 'presiding_judge',
        p_ranked_users: rankedUsersList
      });
      data = fallback.data;
      error = fallback.error;
    }

    if (error) {
      const msg = error.message || '';
      if (msg.includes('judge_competitor_conflict_of_interest')) {
        return reply('Conflict of interest: competitors inside the ring cannot preside as judge over their own match.', 403);
      }
      if (msg.includes('unauthorized_judge')) {
        return reply('Unauthorized judge: only the designated battle host or presiding arbiter can submit official rulings.', 403);
      }
      if (msg.includes('battle_not_active')) {
        return reply('Battle is already finalized or not active for judging.', 409);
      }
      if (msg.includes('settlement_conflict')) {
        return reply('Conflicting settlement result submitted.', 409);
      }
      if (msg.includes('prediction_escrow_not_cleared') || msg.includes('battle_pool_solvency_failed')) {
        return reply('Solvency verification failure: pool accounts did not clear to exactly zero.', 500);
      }
      if (msg.includes('invalid_results')) {
        return reply('Ranked competitors do not match registered battle entrants.', 400);
      }
      return reply(msg || 'Failed to record judge ruling.', 500);
    }

    const result = typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};

    return Response.json(
      {
        success: true,
        battleId: id,
        winningSide,
        resolutionType,
        officialStoppageTime: stoppageTimeStr,
        ...result
      },
      { status: 200, headers }
    );
  } catch (error) {
    if (error instanceof AccountSessionError) {
      return reply(error.status === 401 ? 'Sign in before submitting judge rulings.' : error.message, error.status);
    }
    return reply('Internal service error executing judge settlement.', 500);
  }
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const headers = { 'Cache-Control': 'private, no-store' };
  const reply = (error: string, status: number) => Response.json({ error }, { status, headers });

  const { id } = await params;
  if (id.length !== 36 || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return reply('Battle not found.', 404);
  }

  try {
    const cookieStore = await cookies();
    const supabase = createClient(cookieStore);

    let { data: ruling, error } = await supabase
      .schema('finance')
      .from('v_public_judge_rulings')
      .select('ruling_id, battle_id, winning_side, resolution_type, official_stoppage_time, panel_scorecard, settlement_digest, ruled_by, ruled_at')
      .eq('battle_id', id)
      .maybeSingle();

    if (error && error.message?.includes('schema "finance" does not exist')) {
      const fallback = await supabase
        .from('v_public_judge_rulings')
        .select('ruling_id, battle_id, winning_side, resolution_type, official_stoppage_time, panel_scorecard, settlement_digest, ruled_by, ruled_at')
        .eq('battle_id', id)
        .maybeSingle();
      ruling = fallback.data;
    }

    if (!ruling) {
      return reply('No judge ruling found for this battle.', 404);
    }

    return Response.json({ ruling }, { headers });
  } catch {
    return reply('Failed to load judge ruling information.', 503);
  }
}
