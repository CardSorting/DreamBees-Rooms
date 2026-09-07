import { createHash } from 'node:crypto';
import { canonicalJsonStringify } from './rules-contract.ts';

export interface RawMatchAction {
  userId: string;
  sequenceNum: number;
  actionType?: string;
  targetSide?: string | null;
  points?: number | string | null;
  multiplier?: number | string | null;
  serverTimestamp?: number | string | null;
}

export interface ActionChainResult {
  chainHash: string;
  totalActions: number;
  tallyA: number;
  tallyB: number;
  actionsDigest: string;
}

export interface SettlementAttestation {
  battleId: string;
  winningSide: 'A' | 'B' | 'TIE';
  resolutionType: string;
  actionChainHash: string;
  scorecardDigest: string;
  settlementDigest: string;
  attestedAt: string;
}

/**
 * Computes a deterministic, cryptographic chained SHA-256 hash across all recorded match actions.
 * Chained hashing ensures that any omitted, injected, or re-ordered action changes the final hash.
 */
export function computeActionChainHash(battleId: string, actions: RawMatchAction[]): ActionChainResult {
  // Sort actions canonically: server timestamp ascending, sequence number ascending
  const sorted = [...actions].sort((a, b) => {
    const tsA = Number(a.serverTimestamp) || 0;
    const tsB = Number(b.serverTimestamp) || 0;
    if (tsA !== tsB) return tsA - tsB;
    return (Number(a.sequenceNum) || 0) - (Number(b.sequenceNum) || 0);
  });

  let currentHash = createHash('sha256').update(`genesis:${battleId}`).digest('hex');
  let tallyA = 0;
  let tallyB = 0;

  for (const act of sorted) {
    const pts = typeof act.points === 'number' ? act.points : (Number(act.points) || 1);
    const side = act.targetSide || 'NONE';
    if (side === 'A') tallyA += pts;
    if (side === 'B') tallyB += pts;

    const actionPayload = `${currentHash}:${act.userId}:${act.sequenceNum}:${side}:${pts}:${act.serverTimestamp || 0}`;
    currentHash = createHash('sha256').update(actionPayload).digest('hex');
  }

  const actionsDigest = createHash('sha256')
    .update(sorted.map(a => `${a.sequenceNum}:${a.targetSide || 'NONE'}:${a.points || 1}`).join(','))
    .digest('hex');

  return {
    chainHash: currentHash,
    totalActions: sorted.length,
    tallyA,
    tallyB,
    actionsDigest,
  };
}

/**
 * Verifies that a given action history matches the expected cryptographic chain hash.
 */
export function verifyActionChainIntegrity(battleId: string, actions: RawMatchAction[], expectedChainHash: string): boolean {
  if (!expectedChainHash || expectedChainHash.length !== 64) return false;
  const result = computeActionChainHash(battleId, actions);
  return result.chainHash === expectedChainHash;
}

/**
 * Computes a canonical SHA-256 hash of the 10-Point Must 3-judge panel scorecards.
 */
export function computeScorecardDigest(scorecard: unknown): string {
  if (!scorecard || typeof scorecard !== 'object') {
    return createHash('sha256').update('empty_scorecard').digest('hex');
  }
  return createHash('sha256').update(canonicalJsonStringify(scorecard)).digest('hex');
}

/**
 * Generates the authoritative cryptographic settlement attestation tying the match evidence,
 * 3-judge scorecards, and ledger settlement together.
 */
export function generateSettlementAttestation(
  battleId: string,
  winningSide: 'A' | 'B' | 'TIE',
  resolutionType: string,
  actionChainHash: string,
  scorecardDigest: string,
  timestamp: string = new Date().toISOString()
): SettlementAttestation {
  const attestationPayload = [
    'DREAMBEES_MATCH_ATTESTATION_V1',
    battleId,
    winningSide,
    resolutionType,
    actionChainHash,
    scorecardDigest,
    timestamp,
  ].join(':');

  const settlementDigest = createHash('sha256').update(attestationPayload).digest('hex');

  return {
    battleId,
    winningSide,
    resolutionType,
    actionChainHash,
    scorecardDigest,
    settlementDigest,
    attestedAt: timestamp,
  };
}

export interface AttestationVerificationResult {
  verified: boolean;
  chainMatches: boolean;
  scorecardMatches: boolean;
  digestMatches: boolean;
  actionCount: number;
  reasons: string[];
}

/**
 * End-to-end cryptographic verification of match attestation, action chain, and scorecard.
 * Used by external dispute oracles and clients to mathematically prove outcome validity.
 */
export function verifySettlementAttestation(
  attestation: SettlementAttestation,
  actions: RawMatchAction[],
  scorecard: unknown
): AttestationVerificationResult {
  const reasons: string[] = [];
  const chainResult = computeActionChainHash(attestation.battleId, actions);
  const chainMatches = chainResult.chainHash === attestation.actionChainHash;
  if (!chainMatches) {
    reasons.push(`Action chain hash mismatch: expected ${attestation.actionChainHash}, computed ${chainResult.chainHash}`);
  }

  const computedScorecardDigest = computeScorecardDigest(scorecard);
  const scorecardMatches = computedScorecardDigest === attestation.scorecardDigest;
  if (!scorecardMatches) {
    reasons.push(`Scorecard digest mismatch: expected ${attestation.scorecardDigest}, computed ${computedScorecardDigest}`);
  }

  const expectedAttestation = generateSettlementAttestation(
    attestation.battleId,
    attestation.winningSide,
    attestation.resolutionType,
    attestation.actionChainHash,
    attestation.scorecardDigest,
    attestation.attestedAt
  );
  const digestMatches = expectedAttestation.settlementDigest === attestation.settlementDigest;
  if (!digestMatches) {
    reasons.push(`Settlement digest mismatch: expected ${attestation.settlementDigest}, computed ${expectedAttestation.settlementDigest}`);
  }

  const verified = chainMatches && scorecardMatches && digestMatches;

  return {
    verified,
    chainMatches,
    scorecardMatches,
    digestMatches,
    actionCount: actions.length,
    reasons,
  };
}

export interface AnomalyDetectionResult {
  anomalyDetected: boolean;
  maxActionsPerSecond: number;
  reasons: string[];
}

/**
 * Anti-Cheat & Bot Telemetry:
 * Analyzes action timestamps and rates to flag impossible APM or malicious macro autoclickers.
 */
export function detectActionAnomalies(actions: RawMatchAction[]): AnomalyDetectionResult {
  const reasons: string[] = [];
  let maxAps = 0;

  if (actions.length === 0) {
    return { anomalyDetected: false, maxActionsPerSecond: 0, reasons: [] };
  }

  // Group actions by user
  const byUser = new Map<string, number[]>();
  for (const act of actions) {
    const ts = Number(act.serverTimestamp) || 0;
    if (!byUser.has(act.userId)) byUser.set(act.userId, []);
    byUser.get(act.userId)!.push(ts);
  }

  for (const [userId, timestamps] of byUser.entries()) {
    timestamps.sort((a, b) => a - b);
    // Sliding 1-second (1000ms) window
    let left = 0;
    for (let right = 0; right < timestamps.length; right++) {
      while (timestamps[right] - timestamps[left] > 1000) {
        left++;
      }
      const windowCount = right - left + 1;
      if (windowCount > maxAps) maxAps = windowCount;
      if (windowCount > 25) { // 25 actions/second = 1500 APM (impossible human tap rate)
        if (!reasons.includes(`EXCESSIVE_TAP_VELOCITY_USER_${userId}`)) {
          reasons.push(`EXCESSIVE_TAP_VELOCITY_USER_${userId}`);
        }
      }
    }
  }

  return {
    anomalyDetected: reasons.length > 0,
    maxActionsPerSecond: maxAps,
    reasons,
  };
}
