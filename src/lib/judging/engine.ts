import type {
  PlayerAction,
  RankedOutcome,
  MatchEvidenceBundle,
} from './rules-contract.ts';
import {
  canonicalJsonStringify,
  computeSha256,
} from './rules-contract.ts';

export interface EvaluateMatchInput {
  battleId: string;
  seed: string;
  entrants: string[];
  actions: PlayerAction[];
  rulesVersion?: string;
  certifiedAt?: string;
}

export interface MatchEvaluationResult {
  bundle: MatchEvidenceBundle;
  evidenceDigest: string;
  rankedUsers: string[];
}

export class MatchJudgingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MatchJudgingError';
  }
}

/**
 * Deterministic judging engine.
 * Pure function: given the exact same seed, entrants, and actions,
 * produces byte-for-byte identical rankings and evidence digests.
 */
export function evaluateMatch(input: EvaluateMatchInput): MatchEvaluationResult {
  const { battleId, seed, entrants, actions, rulesVersion = 'v1.0.0' } = input;

  if (!battleId || typeof battleId !== 'string' || battleId.length !== 36) {
    throw new MatchJudgingError('invalid_battle_id');
  }

  if (!seed || typeof seed !== 'string' || seed.length < 16) {
    throw new MatchJudgingError('invalid_match_seed');
  }

  if (!Array.isArray(entrants) || entrants.length === 0) {
    throw new MatchJudgingError('empty_entrants_list');
  }

  const entrantSet = new Set(entrants);
  if (entrantSet.size !== entrants.length) {
    throw new MatchJudgingError('duplicate_entrants_detected');
  }

  // 1. Group and validate actions per entrant
  const actionsByUser = new Map<string, PlayerAction[]>();
  for (const entrant of entrants) {
    actionsByUser.set(entrant, []);
  }

  // Actions must belong to registered entrants
  for (const action of actions) {
    if (!entrantSet.has(action.userId)) {
      throw new MatchJudgingError(`unregistered_entrant_action: ${action.userId}`);
    }
    const userActions = actionsByUser.get(action.userId)!;
    // Check monotonic sequence
    if (userActions.length > 0) {
      const lastAction = userActions[userActions.length - 1];
      if (action.sequenceNum <= lastAction.sequenceNum) {
        throw new MatchJudgingError(`non_monotonic_sequence: user ${action.userId}`);
      }
    }
    userActions.push(action);
  }

  // 2. Compute raw scores and metrics per entrant
  interface UserMetric {
    userId: string;
    points: number;
    penalties: number;
    completedAt: number;
    isDnf: boolean;
  }

  const metrics: UserMetric[] = [];

  for (const entrant of entrants) {
    const userActions = actionsByUser.get(entrant) || [];
    if (userActions.length === 0) {
      // Entrant did not submit any actions: marked DNF (Did Not Finish)
      metrics.push({
        userId: entrant,
        points: 0,
        penalties: 9999,
        completedAt: Number.MAX_SAFE_INTEGER,
        isDnf: true,
      });
      continue;
    }

    let points = 0;
    let penalties = 0;
    let lastTimestamp = 0;

    for (const act of userActions) {
      const actPoints = typeof act.points === 'number' && Number.isFinite(act.points)
        ? act.points
        : (typeof act.payload?.points === 'number' && Number.isFinite(act.payload.points) ? act.payload.points : 0);
      points += Math.floor(actPoints);

      const actPenalties = typeof act.penalties === 'number' && Number.isFinite(act.penalties)
        ? act.penalties
        : (typeof act.payload?.penalty === 'number' && Number.isFinite(act.payload.penalty) ? act.payload.penalty : 0);
      penalties += Math.floor(actPenalties);

      lastTimestamp = Math.max(lastTimestamp, act.serverTimestamp);
    }

    metrics.push({
      userId: entrant,
      points,
      penalties,
      completedAt: lastTimestamp,
      isDnf: false,
    });
  }

  // 3. Deterministic total order sorting with explicit tiebreakers
  metrics.sort((a, b) => {
    // Active players outrank DNF players
    if (a.isDnf && !b.isDnf) return 1;
    if (!a.isDnf && b.isDnf) return -1;

    // Higher points outrank lower points
    if (b.points !== a.points) {
      return b.points - a.points;
    }

    // Tiebreaker 1: Earliest completion timestamp
    if (a.completedAt !== b.completedAt) {
      return a.completedAt - b.completedAt;
    }

    // Tiebreaker 2: Fewest penalties
    if (a.penalties !== b.penalties) {
      return a.penalties - b.penalties;
    }

    // Tiebreaker 3: Cryptographic seed hash tiebreaker
    const hashA = computeSha256(`${seed}:${a.userId}`);
    const hashB = computeSha256(`${seed}:${b.userId}`);
    return hashA.localeCompare(hashB);
  });

  // 4. Generate ranked outcomes
  const outcomes: RankedOutcome[] = metrics.map((m, index) => {
    let tieBreakerApplied: RankedOutcome['tieBreakerApplied'] = 'none';
    if (index > 0) {
      const prev = metrics[index - 1];
      if (prev.points === m.points && !prev.isDnf && !m.isDnf) {
        if (prev.completedAt !== m.completedAt) {
          tieBreakerApplied = 'completion_time';
        } else if (prev.penalties !== m.penalties) {
          tieBreakerApplied = 'fewest_penalties';
        } else {
          tieBreakerApplied = 'seed_hash';
        }
      }
    }
    return {
      rank: index + 1,
      userId: m.userId,
      score: m.points,
      tieBreakerApplied,
    };
  });

  const rankedUsers = outcomes.map(o => o.userId);
  const actionsDigest = computeSha256(canonicalJsonStringify(actions));

  const bundle: MatchEvidenceBundle = {
    battleId,
    rulesVersion,
    seed,
    actionsDigest,
    rankedUsers,
    outcomes,
    certifiedAt: input.certifiedAt || '2026-09-05T00:00:00.000Z',
  };

  const evidenceDigest = computeSha256(canonicalJsonStringify(bundle));

  return {
    bundle,
    evidenceDigest,
    rankedUsers,
  };
}
