import { createClient } from '@supabase/supabase-js';
import { evaluateMatch } from '../src/lib/judging/engine.ts';

// Server-authoritative operator command to evaluate durable actions, certify match evidence,
// and execute financial settlement.
// node --env-file=.env.local scripts/certify-battle-result.mjs BATTLE_ID
async function main() {
  const [battleId] = process.argv.slice(2);
  if (!battleId || battleId.length !== 36 || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(battleId)) {
    throw new Error('Expected valid BATTLE_ID');
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !secretKey) {
    throw new Error('Missing Supabase credentials');
  }

  const client = createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Fetch battle status and entrants using pure relational procedures
  const { data: battleRows, error: battleError } = await client
    .schema('finance')
    .rpc('get_battle_info', { p_battle: battleId });

  const battle = battleRows?.[0];
  if (battleError || !battle) {
    throw new Error(`Battle ${battleId} not found`);
  }

  if (battle.state !== 'locked') {
    throw new Error(`Battle is in state "${battle.state}", must be "locked" for certification`);
  }

  const { data: entries, error: entriesError } = await client
    .schema('finance')
    .rpc('get_battle_entrants', { p_battle: battleId });

  if (entriesError || !entries || entries.length === 0) {
    throw new Error(`No entrants found for battle ${battleId}`);
  }

  const entrants = entries.map(e => e.user_id);

  // 2. Fetch recorded match actions with typed relational procedure
  const { data: actions, error: actionsError } = await client
    .schema('finance')
    .rpc('get_battle_match_actions', { p_battle: battleId });

  if (actionsError) {
    throw new Error(`Failed to read actions: ${actionsError.message}`);
  }

  // 3. Derive deterministic seed from battle ID + server secret
  const seed = (await import('node:crypto')).createHash('sha256')
    .update(`${battleId}:${secretKey}`)
    .digest('hex');

  // Fast path: Database-native autonomous certification and settlement
  if (process.argv.includes('--db-native')) {
    const { data: settleRows, error: dbNativeError } = await client
      .schema('finance')
      .rpc('certify_and_settle_battle', { p_battle: battleId, p_seed: seed });

    if (dbNativeError) {
      throw new Error(`DB-native settlement failed: ${dbNativeError.message}`);
    }

    const res = settleRows?.[0];
    console.log(JSON.stringify({
      battleId,
      status: 'settled',
      evidenceDigest: res?.evidence_digest,
      rankedUsers: res?.ranked_users,
      winner: res?.winner,
      mode: 'db-native',
    }));
    return;
  }

  // 4. Run authoritative judging engine
  const mappedActions = (actions || []).map(a => ({
    userId: a.user_id,
    sequenceNum: a.sequence_num,
    actionType: a.action_type,
    points: a.points !== undefined && a.points !== null ? Number(a.points) : undefined,
    penalties: a.penalties !== undefined && a.penalties !== null ? Number(a.penalties) : undefined,
    targetSide: (a.target_side === 'A' || a.target_side === 'B') ? a.target_side : undefined,
    multiplier: a.multiplier !== undefined && a.multiplier !== null ? Number(a.multiplier) : undefined,
    metadata: a.action_metadata || undefined,
    payload: a.payload || {},
    clientTimestamp: Number(a.client_timestamp),
    serverTimestamp: Number(a.server_timestamp),
  }));

  const evaluation = evaluateMatch({
    battleId,
    seed,
    entrants,
    actions: mappedActions,
  });

  // 5. Record certified evidence using pure relational RPC (zero JSON outcomes!)
  const scores = evaluation.bundle.outcomes.map(o => o.score);
  const penalties = evaluation.bundle.outcomes.map(o => o.penalties);
  const tieBreakers = evaluation.bundle.outcomes.map(o => o.tieBreaker);

  let { error: certError } = await client.schema('finance').rpc('certify_relational_match_evidence', {
    p_battle: battleId,
    p_rules_version: evaluation.bundle.rulesVersion,
    p_seed: evaluation.bundle.seed,
    p_actions_digest: evaluation.bundle.actionsDigest,
    p_evidence_digest: evaluation.evidenceDigest,
    p_ranked_users: evaluation.rankedUsers,
    p_scores: scores,
    p_penalties: penalties,
    p_tie_breakers: tieBreakers,
  });

  if (certError) {
    const fallbackCert = await client.rpc('certify_relational_match_evidence', {
      p_battle: battleId,
      p_rules_version: evaluation.bundle.rulesVersion,
      p_seed: evaluation.bundle.seed,
      p_actions_digest: evaluation.bundle.actionsDigest,
      p_evidence_digest: evaluation.evidenceDigest,
      p_ranked_users: evaluation.rankedUsers,
      p_scores: scores,
      p_penalties: penalties,
      p_tie_breakers: tieBreakers,
    });
    certError = fallbackCert.error;
  }

  if (certError) {
    throw new Error(`Failed to certify match evidence: ${certError.message}`);
  }

  // 6. Execute atomic settlement
  let { error: settleError } = await client.schema('finance').rpc('settle_battle', {
    p_battle: battleId,
    p_ranked_users: evaluation.rankedUsers,
  });

  if (settleError) {
    const fallbackSettle = await client.rpc('settle_battle', {
      p_battle: battleId,
      p_ranked_users: evaluation.rankedUsers,
    });
    settleError = fallbackSettle.error;
  }

  if (settleError) {
    throw new Error(`Failed to settle battle: ${settleError.message}`);
  }

  console.log(JSON.stringify({
    battleId,
    status: 'settled',
    evidenceDigest: evaluation.evidenceDigest,
    rankedUsers: evaluation.rankedUsers,
  }));
}

main().catch(err => {
  console.error(err.message);
  process.exitCode = 1;
});
