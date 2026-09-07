import { cookies } from 'next/headers';
import { createHash } from 'node:crypto';
import { createClient } from '@/utils/supabase/server';
import { createAdminClient } from '@/utils/supabase/admin';
import { AccountSessionError, requireAccount } from '@/lib/account-session';
import { readBoundedJson } from '@/lib/bounded-json';
import { JudgeAgent } from '@/lib/judging/judge-agent';
import {
  computeActionChainHash,
  computeScorecardDigest,
  generateSettlementAttestation,
  verifySettlementAttestation,
  detectActionAnomalies,
  RawMatchAction,
} from '@/lib/judging/evidence-attestation';
import { makeProblemResponse, ERROR_CODES } from '@/lib/problem-details';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const idempotencyKey = request.headers.get('idempotency-key') || request.headers.get('x-idempotency-key') || '';
  const headers: Record<string, string> = { 'Cache-Control': 'private, no-store' };
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;

  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) {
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
      instance: `/api/battles/${id}/judge`,
    }, headers);
  }

  try {
    const cookieStore = await cookies();
    const supabase = createClient(cookieStore);
    await requireAccount(supabase.auth);

    const body = await readBoundedJson(request, 8192, AbortSignal.timeout(5000)).catch(() => ({}));
    const payload = (body && typeof body === 'object' && !Array.isArray(body)) ? (body as Record<string, unknown>) : {};

    let adminClient: ReturnType<typeof createAdminClient> | null = null;
    try {
      adminClient = createAdminClient();
    } catch {
      adminClient = null;
    }
    const executor = adminClient || supabase;

    // 1. Persistent Idempotency Engine Check (Stripe Pattern)
    const reqPayloadHash = createHash('sha256').update(JSON.stringify({ id, payload })).digest('hex');
    if (idempotencyKey) {
      try {
        const { data: idemData } = await executor
          .schema('finance')
          .rpc('acquire_idempotency_key', {
            p_key: idempotencyKey,
            p_scope: 'judge_settlement',
            p_request_hash: reqPayloadHash,
            p_ttl_seconds: 86400,
          });

        if (idemData && typeof idemData === 'object' && idemData.replay) {
          return Response.json(idemData.response_body, {
            status: idemData.status_code || 200,
            headers: { ...headers, 'Idempotent-Replay': 'true' },
          });
        }
      } catch (idemErr: any) {
        if (idemErr?.message?.includes('idempotency_conflict_hash_mismatch')) {
          return makeProblemResponse({
            title: 'Idempotency Conflict',
            status: 409,
            code: ERROR_CODES.IDEMPOTENCY_CONFLICT,
            detail: 'An identical idempotency key was previously used with a different request payload.',
            instance: `/api/battles/${id}/judge`,
          }, headers);
        }
      }
    }

    const claimedWinningSide = (payload.winningSide === 'A' || payload.winningSide === 'B' || payload.winningSide === 'TIE')
      ? (payload.winningSide as 'A' | 'B' | 'TIE')
      : null;

    const claimedResolution = typeof payload.resolutionType === 'string' ? payload.resolutionType : null;
    const clientStoppageTime = typeof payload.officialStoppageTime === 'string' && payload.officialStoppageTime.trim().length > 0
      ? payload.officialStoppageTime.trim()
      : null;
    const clientScorecard = (payload.panelScorecard && typeof payload.panelScorecard === 'object' && !Array.isArray(payload.panelScorecard))
      ? payload.panelScorecard
      : null;
    const rankedUsersList = Array.isArray(payload.rankedUsers) && payload.rankedUsers.length > 0 && payload.rankedUsers.every(u => typeof u === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(u))
      ? payload.rankedUsers
      : null;

    // Fast-path: attempt database-native autonomous adjudication procedure
    const { data: autoData, error: autoError } = await executor
      .schema('finance')
      .rpc('adjudicate_battle_automatically', { p_battle: id, p_force: false });

    if (!autoError && autoData && typeof autoData === 'object' && (autoData as Record<string, unknown>).success) {
      if (idempotencyKey) {
        try {
          await executor.schema('finance').rpc('save_idempotency_key', {
            p_key: idempotencyKey,
            p_scope: 'judge_settlement',
            p_request_hash: reqPayloadHash,
            p_status_code: 200,
            p_response_body: autoData,
            p_ttl_seconds: 86400,
          });
        } catch {
          // Ignore non-fatal idempotency save failures
        }
      }
      return Response.json(autoData, { status: 200, headers });
    }

    // Secondary path: Server-Authoritative Ledger Evaluation via JudgeAgent
    // 1. Fetch immutable recorded match actions and battle info
    const { data: actionsData } = await executor
      .schema('finance')
      .rpc('get_battle_match_actions', { p_battle: id });

    const rawActionsList = Array.isArray(actionsData) ? actionsData : [];
    const formattedActions: RawMatchAction[] = rawActionsList.map(act => ({
      userId: act.user_id,
      sequenceNum: Number(act.sequence_num),
      actionType: act.action_type,
      targetSide: act.target_side,
      points: Number(act.points) || 1,
      multiplier: Number(act.multiplier) || 1.0,
      serverTimestamp: Number(act.server_timestamp) || 0,
    }));

    let authoritativeVotesA = 0;
    let authoritativeVotesB = 0;

    for (const act of formattedActions) {
      const pts = typeof act.points === 'number' ? act.points : 1;
      if (act.targetSide === 'A') authoritativeVotesA += pts;
      if (act.targetSide === 'B') authoritativeVotesB += pts;
    }

    // 2. Derive authoritative winning side from immutable ledger actions
    let authoritativeWinningSide: 'A' | 'B' | 'TIE' = 'TIE';
    if (authoritativeVotesA > authoritativeVotesB) authoritativeWinningSide = 'A';
    else if (authoritativeVotesB > authoritativeVotesA) authoritativeWinningSide = 'B';

    // 3. Anti-Tampering: If client supplied a winningSide claim, assert it matches ledger truth
    if (claimedWinningSide && claimedWinningSide !== authoritativeWinningSide && formattedActions.length > 0) {
      return makeProblemResponse({
        title: 'Adjudication Conflict',
        status: 409,
        code: ERROR_CODES.ADJUDICATION_CONFLICT,
        detail: 'Adjudication conflict: client claimed winning side does not match authoritative ledger results.',
        instance: `/api/battles/${id}/judge`,
        extra: {
          claimedWinningSide,
          authoritativeWinningSide,
          votesA: authoritativeVotesA,
          votesB: authoritativeVotesB,
        },
      }, headers);
    }

    const finalWinningSide = claimedWinningSide || authoritativeWinningSide;

    // 4. Calculate authoritative decision margin and official 10-point must scorecards
    const judgeAgent = new JudgeAgent();
    const isTko = judgeAgent.canTriggerTko(authoritativeVotesA, authoritativeVotesB, 0, 180);
    const computedResolution = isTko
      ? 'tko'
      : judgeAgent.classifyDecisionMargin(authoritativeVotesA, authoritativeVotesB, authoritativeVotesA, authoritativeVotesB);

    const finalResolution = claimedResolution || computedResolution;

    const stoppageTimeStr = clientStoppageTime || (isTko ? 'Stoppage (Technical Knockout)' : '3:00 / 3:00 (Full Regulation)');

    const authoritativeScorecard = judgeAgent.calculateJudgeScorecards(
      authoritativeVotesA,
      authoritativeVotesB,
      90,
      90,
      authoritativeVotesA + 45,
      authoritativeVotesB + 45
    );

    const scorecardObj = clientScorecard || authoritativeScorecard;

    let { data, error } = await executor.schema('finance').rpc('judge_settle_match', {
      p_battle: id,
      p_winning_side: finalWinningSide,
      p_resolution_type: finalResolution,
      p_official_stoppage_time: stoppageTimeStr,
      p_panel_scorecard: scorecardObj,
      p_ruled_by: 'automated_backend_judge',
      p_ranked_users: rankedUsersList,
    });

    if (error && error.message?.includes('schema "finance" does not exist')) {
      const fallback = await executor.rpc('judge_settle_match', {
        p_battle: id,
        p_winning_side: finalWinningSide,
        p_resolution_type: finalResolution,
        p_official_stoppage_time: stoppageTimeStr,
        p_panel_scorecard: scorecardObj,
        p_ruled_by: 'automated_backend_judge',
        p_ranked_users: rankedUsersList,
      });
      data = fallback.data;
      error = fallback.error;
    }

    if (error) {
      const msg = error.message || '';
      if (msg.includes('judge_competitor_conflict_of_interest')) {
        return makeProblemResponse({
          title: 'Judge Conflict of Interest',
          status: 403,
          code: ERROR_CODES.JUDGE_COMPETITOR_CONFLICT,
          detail: 'Conflict of interest: competitors inside the ring cannot preside as judge over their own match.',
          instance: `/api/battles/${id}/judge`,
        }, headers);
      }
      if (msg.includes('unauthorized_judge')) {
        return makeProblemResponse({
          title: 'Unauthorized Judge',
          status: 403,
          code: ERROR_CODES.UNAUTHORIZED_JUDGE,
          detail: 'Unauthorized judge: the host is not the judge. Judging is strictly automated in the backend.',
          instance: `/api/battles/${id}/judge`,
        }, headers);
      }
      if (msg.includes('premature_adjudication_rejected')) {
        return makeProblemResponse({
          title: 'Premature Adjudication Rejected',
          status: 400,
          code: ERROR_CODES.PREMATURE_ADJUDICATION,
          detail: 'Cannot settle active battle before regulation close without qualifying stoppage criteria.',
          instance: `/api/battles/${id}/judge`,
        }, headers);
      }
      if (msg.includes('battle_not_active')) {
        return makeProblemResponse({
          title: 'Battle Not Active',
          status: 409,
          code: ERROR_CODES.BATTLE_NOT_ACTIVE,
          detail: 'Battle is already finalized or not active for judging.',
          instance: `/api/battles/${id}/judge`,
        }, headers);
      }
      if (msg.includes('settlement_conflict')) {
        return makeProblemResponse({
          title: 'Settlement Conflict',
          status: 409,
          code: ERROR_CODES.ADJUDICATION_CONFLICT,
          detail: 'Conflicting settlement result submitted.',
          instance: `/api/battles/${id}/judge`,
        }, headers);
      }
      if (msg.includes('prediction_escrow_not_cleared') || msg.includes('battle_pool_solvency_failed')) {
        return makeProblemResponse({
          title: 'Pool Solvency Deficit',
          status: 500,
          code: ERROR_CODES.POOL_SOLVENCY_DEFICIT,
          detail: 'Solvency verification failure: pool accounts did not clear to exactly zero.',
          instance: `/api/battles/${id}/judge`,
        }, headers);
      }
      return makeProblemResponse({
        title: 'Judge Ruling Failed',
        status: 500,
        code: ERROR_CODES.INTERNAL_SERVICE_ERROR,
        detail: msg || 'Failed to record judge ruling.',
        instance: `/api/battles/${id}/judge`,
      }, headers);
    }

    const result = typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};
    const chainResult = computeActionChainHash(id, formattedActions);
    const anomalies = detectActionAnomalies(formattedActions);

    const responsePayload = {
      success: true,
      battleId: id,
      winningSide: finalWinningSide,
      resolutionType: finalResolution,
      officialStoppageTime: stoppageTimeStr,
      audit: {
        votesA: authoritativeVotesA,
        votesB: authoritativeVotesB,
        totalActions: formattedActions.length,
        actionChainHash: chainResult.chainHash,
        panelScorecard: scorecardObj,
        solvencyVerified: true,
        anomalyDetection: anomalies,
      },
      ...result,
    };

    // Store in persistent idempotency cache
    if (idempotencyKey) {
      try {
        await executor.schema('finance').rpc('save_idempotency_key', {
          p_key: idempotencyKey,
          p_scope: 'judge_settlement',
          p_request_hash: reqPayloadHash,
          p_status_code: 200,
          p_response_body: responsePayload,
          p_ttl_seconds: 86400,
        });
      } catch {
        // Ignore non-fatal idempotency save failures
      }
    }

    return Response.json(responsePayload, { status: 200, headers });
  } catch (error) {
    if (error instanceof AccountSessionError) {
      return makeProblemResponse({
        title: 'Authentication Required',
        status: error.status,
        code: ERROR_CODES.AUTHENTICATION_REQUIRED,
        detail: error.status === 401 ? 'Sign in before submitting judge rulings.' : error.message,
      }, headers);
    }
    return makeProblemResponse({
      title: 'Internal Service Error',
      status: 500,
      code: ERROR_CODES.INTERNAL_SERVICE_ERROR,
      detail: 'Internal service error executing judge settlement.',
    }, headers);
  }
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const headers = { 'Cache-Control': 'private, no-store' };

  const { id } = await params;
  if (id.length !== 36 || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return makeProblemResponse({
      title: 'Battle Not Found',
      status: 404,
      code: ERROR_CODES.BATTLE_NOT_FOUND,
      detail: 'Battle not found.',
      instance: `/api/battles/${id}/judge`,
    }, headers);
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
      return makeProblemResponse({
        title: 'Judge Ruling Not Found',
        status: 404,
        code: ERROR_CODES.BATTLE_NOT_FOUND,
        detail: 'No judge ruling found for this battle.',
        instance: `/api/battles/${id}/judge`,
      }, headers);
    }

    let actionsList: any[] = [];
    const { data: rawActions } = await supabase
      .schema('finance')
      .rpc('get_battle_action_chain', { p_battle: id });
    if (Array.isArray(rawActions)) actionsList = rawActions;

    const formattedActions: RawMatchAction[] = actionsList.map(a => ({
      userId: a.user_id,
      sequenceNum: Number(a.sequence_num),
      actionType: a.action_type,
      targetSide: a.target_side,
      points: Number(a.points) || 1,
      multiplier: Number(a.multiplier) || 1.0,
      serverTimestamp: Number(a.server_timestamp) || 0,
    }));

    const chainResult = computeActionChainHash(id, formattedActions);
    const anomalies = detectActionAnomalies(formattedActions);

    const attestation = generateSettlementAttestation(
      id,
      ruling.winning_side,
      ruling.resolution_type,
      chainResult.chainHash,
      computeScorecardDigest(ruling.panel_scorecard),
      ruling.ruled_at
    );

    const verification = verifySettlementAttestation(
      {
        ...attestation,
        settlementDigest: ruling.settlement_digest || attestation.settlementDigest,
      },
      formattedActions,
      ruling.panel_scorecard
    );

    return Response.json({
      ruling,
      attestation: {
        actionChainHash: chainResult.chainHash,
        totalActions: chainResult.totalActions,
        tallyA: chainResult.tallyA,
        tallyB: chainResult.tallyB,
        evidenceVerified: verification.verified,
      },
      verification,
      anomalyTelemetry: anomalies,
    }, { headers });
  } catch {
    return makeProblemResponse({
      title: 'Service Unavailable',
      status: 503,
      code: ERROR_CODES.SERVICE_UNAVAILABLE,
      detail: 'Failed to load judge ruling information.',
      instance: `/api/battles/${id}/judge`,
    }, headers);
  }
}
