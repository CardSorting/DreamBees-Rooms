import { createHash } from 'node:crypto';

export type ActionType = 'move' | 'score' | 'submission' | 'timeout';

export interface PlayerAction {
  userId: string;
  sequenceNum: number;
  actionType: ActionType;
  points?: number;
  penalties?: number;
  targetSide?: 'A' | 'B';
  multiplier?: number;
  metadata?: string;
  payload?: Record<string, unknown>;
  clientTimestamp: number;
  serverTimestamp: number;
}

export interface EntrantScore {
  userId: string;
  points: number;
  penalties: number;
  completedAt: number;
  isDnf: boolean;
}

export interface RankedOutcome {
  rank: number;
  userId: string;
  score: number;
  tieBreakerApplied: 'none' | 'completion_time' | 'fewest_penalties' | 'seed_hash';
}

export interface MatchEvidenceBundle {
  battleId: string;
  rulesVersion: string;
  seed: string;
  actionsDigest: string;
  rankedUsers: string[];
  outcomes: RankedOutcome[];
  certifiedAt: string;
}

export interface RelationalMatchOutcomesBundle {
  battleId: string;
  rulesVersion: string;
  seed: string;
  actionsDigest: string;
  evidenceDigest: string;
  rankedUsers: string[];
  scores: number[];
  penalties: number[];
  tieBreakers: string[];
}

/**
 * Transforms an evaluated match evidence bundle into strongly typed relational arrays
 * suitable for PostgreSQL finance.match_outcomes and certify_relational_match_evidence RPC.
 */
export function toRelationalMatchOutcomes(
  bundle: MatchEvidenceBundle,
  evidenceDigest: string
): RelationalMatchOutcomesBundle {
  return {
    battleId: bundle.battleId,
    rulesVersion: bundle.rulesVersion,
    seed: bundle.seed,
    actionsDigest: bundle.actionsDigest,
    evidenceDigest,
    rankedUsers: bundle.outcomes.map(o => o.userId),
    scores: bundle.outcomes.map(o => o.score),
    penalties: bundle.outcomes.map(() => 0),
    tieBreakers: bundle.outcomes.map(o => o.tieBreakerApplied),
  };
}

/**
 * Deterministic, canonical JSON stringifier that sorts all object keys recursively.
 * Guarantees identical byte output across all environments and engines.
 */
export function canonicalJsonStringify(obj: unknown): string {
  if (obj === null || typeof obj !== 'object') {
    return JSON.stringify(obj);
  }
  if (Array.isArray(obj)) {
    return `[${obj.map(canonicalJsonStringify).join(',')}]`;
  }
  const keys = Object.keys(obj as Record<string, unknown>).sort();
  const pairs = keys.map(k => `${JSON.stringify(k)}:${canonicalJsonStringify((obj as Record<string, unknown>)[k])}`);
  return `{${pairs.join(',')}}`;
}

/**
 * Compute SHA-256 digest of canonical data
 */
export function computeSha256(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}
