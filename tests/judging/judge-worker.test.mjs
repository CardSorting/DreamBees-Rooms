import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeActionChainHash,
  verifyActionChainIntegrity,
  computeScorecardDigest,
  generateSettlementAttestation
} from '../../src/lib/judging/evidence-attestation.ts';

test('computeActionChainHash produces deterministic cryptographic hash for action sequence', () => {
  const battleId = '10000000-0000-4000-8000-000000000001';
  const actions = [
    { userId: 'u1', sequenceNum: 1, targetSide: 'A', points: 10, serverTimestamp: 1000 },
    { userId: 'u2', sequenceNum: 2, targetSide: 'B', points: 5, serverTimestamp: 2000 },
    { userId: 'u1', sequenceNum: 3, targetSide: 'A', points: 15, serverTimestamp: 3000 }
  ];

  const res1 = computeActionChainHash(battleId, actions);
  const res2 = computeActionChainHash(battleId, actions);

  assert.equal(res1.chainHash, res2.chainHash);
  assert.equal(res1.totalActions, 3);
  assert.equal(res1.tallyA, 25);
  assert.equal(res1.tallyB, 5);
  assert.equal(typeof res1.chainHash, 'string');
  assert.equal(res1.chainHash.length, 64);
});

test('computeActionChainHash exhibits cryptographic avalanche effect if any action is modified or re-ordered', () => {
  const battleId = '10000000-0000-4000-8000-000000000001';
  const baseActions = [
    { userId: 'u1', sequenceNum: 1, targetSide: 'A', points: 10, serverTimestamp: 1000 },
    { userId: 'u2', sequenceNum: 2, targetSide: 'B', points: 5, serverTimestamp: 2000 }
  ];

  const alteredPoints = [
    { userId: 'u1', sequenceNum: 1, targetSide: 'A', points: 11, serverTimestamp: 1000 },
    { userId: 'u2', sequenceNum: 2, targetSide: 'B', points: 5, serverTimestamp: 2000 }
  ];

  const baseHash = computeActionChainHash(battleId, baseActions).chainHash;
  const alteredHash = computeActionChainHash(battleId, alteredPoints).chainHash;

  assert.notEqual(baseHash, alteredHash, 'Modifying points must drastically alter cryptographic chain hash');
});

test('verifyActionChainIntegrity validates authentic chains and rejects spoofed records', () => {
  const battleId = '10000000-0000-4000-8000-000000000001';
  const actions = [
    { userId: 'u1', sequenceNum: 1, targetSide: 'A', points: 20, serverTimestamp: 1000 }
  ];

  const { chainHash } = computeActionChainHash(battleId, actions);

  assert.equal(verifyActionChainIntegrity(battleId, actions, chainHash), true);
  assert.equal(verifyActionChainIntegrity(battleId, actions, 'f'.repeat(64)), false);
  assert.equal(verifyActionChainIntegrity(battleId, [], chainHash), false);
});

test('generateSettlementAttestation binds battleId, winningSide, and digests into verifiable attestation', () => {
  const battleId = '10000000-0000-4000-8000-000000000001';
  const scorecard = {
    judgeApex: { winnerSide: 'A', scoreA: 10, scoreB: 9 },
    judgeNova: { winnerSide: 'A', scoreA: 10, scoreB: 9 },
    judgePulse: { winnerSide: 'A', scoreA: 10, scoreB: 9 }
  };

  const scorecardDigest = computeScorecardDigest(scorecard);
  assert.equal(scorecardDigest.length, 64);

  const attestation = generateSettlementAttestation(
    battleId,
    'A',
    'unanimous',
    'a'.repeat(64),
    scorecardDigest,
    '2026-09-07T00:00:00.000Z'
  );

  assert.equal(attestation.battleId, battleId);
  assert.equal(attestation.winningSide, 'A');
  assert.equal(attestation.resolutionType, 'unanimous');
  assert.equal(attestation.settlementDigest.length, 64);

  // Determinism check
  const attestation2 = generateSettlementAttestation(
    battleId,
    'A',
    'unanimous',
    'a'.repeat(64),
    scorecardDigest,
    '2026-09-07T00:00:00.000Z'
  );
  assert.equal(attestation.settlementDigest, attestation2.settlementDigest);
});

test('autonomous judge worker sweep simulation handles active, settled, and dead lobbies', () => {
  function simulateWorkerSweep(battles) {
    const results = [];
    let settled = 0;
    let refunded = 0;

    for (const b of battles) {
      if (b.state === 'settled') {
        results.push({ battleId: b.id, action: 'already_settled' });
        continue;
      }
      if (b.actions.length === 0 && (Date.now() - b.closesAt > 180000)) {
        results.push({ battleId: b.id, action: 'refunded_abandoned' });
        refunded++;
        continue;
      }

      const chain = computeActionChainHash(b.id, b.actions);
      const winningSide = chain.tallyA > chain.tallyB ? 'A' : (chain.tallyB > chain.tallyA ? 'B' : 'TIE');
      results.push({
        battleId: b.id,
        action: 'settled',
        winningSide,
        totalActions: chain.totalActions,
        chainHash: chain.chainHash
      });
      settled++;
    }

    return { settled, refunded, results };
  }

  const mockBattles = [
    {
      id: 'b1',
      state: 'locked',
      closesAt: Date.now() - 5000,
      actions: [{ userId: 'u1', sequenceNum: 1, targetSide: 'A', points: 30 }]
    },
    {
      id: 'b2',
      state: 'settled',
      closesAt: Date.now() - 10000,
      actions: []
    },
    {
      id: 'b3',
      state: 'open',
      closesAt: Date.now() - 300000, // 5m past deadline
      actions: [] // Dead lobby
    }
  ];

  const sweep = simulateWorkerSweep(mockBattles);
  assert.equal(sweep.settled, 1);
  assert.equal(sweep.refunded, 1);
  assert.equal(sweep.results.length, 3);
  assert.equal(sweep.results[0].action, 'settled');
  assert.equal(sweep.results[1].action, 'already_settled');
  assert.equal(sweep.results[2].action, 'refunded_abandoned');
});

test('verifySettlementAttestation validates authentic evidence and detects tampering in chain or scorecard', async () => {
  const { verifySettlementAttestation } = await import('../../src/lib/judging/evidence-attestation.ts');
  const battleId = '10000000-0000-4000-8000-000000000001';
  const actions = [
    { userId: 'u1', sequenceNum: 1, targetSide: 'A', points: 10, serverTimestamp: 1000 },
    { userId: 'u2', sequenceNum: 2, targetSide: 'B', points: 5, serverTimestamp: 2000 }
  ];
  const scorecard = {
    judgeApex: { winnerSide: 'A', scoreA: 10, scoreB: 9 },
    judgeNova: { winnerSide: 'A', scoreA: 10, scoreB: 9 },
    judgePulse: { winnerSide: 'A', scoreA: 10, scoreB: 9 }
  };

  const chainResult = computeActionChainHash(battleId, actions);
  const scorecardDigest = computeScorecardDigest(scorecard);
  const attestation = generateSettlementAttestation(
    battleId,
    'A',
    'unanimous',
    chainResult.chainHash,
    scorecardDigest,
    '2026-09-07T00:00:00.000Z'
  );

  // 1. Authentic evidence must verify cleanly
  const validCheck = verifySettlementAttestation(attestation, actions, scorecard);
  assert.equal(validCheck.verified, true);
  assert.equal(validCheck.chainMatches, true);
  assert.equal(validCheck.scorecardMatches, true);
  assert.equal(validCheck.digestMatches, true);
  assert.equal(validCheck.reasons.length, 0);

  // 2. Tampered actions (e.g. injected action) must fail chainMatches and verified
  const tamperedActions = [
    ...actions,
    { userId: 'u1', sequenceNum: 3, targetSide: 'A', points: 100, serverTimestamp: 3000 }
  ];
  const tamperedActionCheck = verifySettlementAttestation(attestation, tamperedActions, scorecard);
  assert.equal(tamperedActionCheck.verified, false);
  assert.equal(tamperedActionCheck.chainMatches, false);
  assert.match(tamperedActionCheck.reasons[0], /Action chain hash mismatch/);

  // 3. Tampered scorecard must fail scorecardMatches and verified
  const tamperedScorecard = { ...scorecard, judgeApex: { winnerSide: 'B', scoreA: 9, scoreB: 10 } };
  const tamperedScorecardCheck = verifySettlementAttestation(attestation, actions, tamperedScorecard);
  assert.equal(tamperedScorecardCheck.verified, false);
  assert.equal(tamperedScorecardCheck.scorecardMatches, false);
  assert.match(tamperedScorecardCheck.reasons[0], /Scorecard digest mismatch/);
});

test('detectActionAnomalies correctly differentiates human tap speed from macro autoclicker', async () => {
  const { detectActionAnomalies } = await import('../../src/lib/judging/evidence-attestation.ts');

  // Human player: 5 taps over 2 seconds (2.5 APS)
  const humanActions = [
    { userId: 'human', sequenceNum: 1, targetSide: 'A', points: 1, serverTimestamp: 1000 },
    { userId: 'human', sequenceNum: 2, targetSide: 'A', points: 1, serverTimestamp: 1300 },
    { userId: 'human', sequenceNum: 3, targetSide: 'A', points: 1, serverTimestamp: 1700 },
    { userId: 'human', sequenceNum: 4, targetSide: 'A', points: 1, serverTimestamp: 2100 },
    { userId: 'human', sequenceNum: 5, targetSide: 'A', points: 1, serverTimestamp: 2500 }
  ];
  const humanResult = detectActionAnomalies(humanActions);
  assert.equal(humanResult.anomalyDetected, false);
  assert.equal(humanResult.reasons.length, 0);
  assert.ok(humanResult.maxActionsPerSecond <= 5);

  // Macro bot: 35 taps in 500ms (>25 APS in 1000ms sliding window)
  const botActions = [];
  for (let i = 1; i <= 35; i++) {
    botActions.push({
      userId: 'bot_user',
      sequenceNum: i,
      targetSide: 'A',
      points: 1,
      serverTimestamp: 5000 + i * 10 // 10ms per tap
    });
  }
  const botResult = detectActionAnomalies(botActions);
  assert.equal(botResult.anomalyDetected, true);
  assert.ok(botResult.maxActionsPerSecond >= 35);
  assert.match(botResult.reasons[0], /EXCESSIVE_TAP_VELOCITY_USER_bot_user/);
});

test('makeProblemResponse constructs standard RFC-7807 problem details with backward compatibility', async () => {
  const { makeProblemResponse, ERROR_CODES } = await import('../../src/lib/problem-details.ts');

  const res = makeProblemResponse({
    title: 'Premature Adjudication Rejected',
    status: 400,
    code: ERROR_CODES.PREMATURE_ADJUDICATION,
    detail: 'Cannot settle active battle before regulation close without qualifying stoppage criteria.',
    instance: '/api/battles/test-battle/judge'
  }, { 'X-Custom': 'val' });

  assert.equal(res.status, 400);
  assert.equal(res.headers.get('content-type'), 'application/problem+json');
  assert.equal(res.headers.get('x-custom'), 'val');

  const data = await res.json();
  assert.equal(data.title, 'Premature Adjudication Rejected');
  assert.equal(data.status, 400);
  assert.equal(data.code, 'PREMATURE_ADJUDICATION');
  assert.equal(data.type, 'https://dreambees.io/errors/premature-adjudication');
  assert.equal(data.instance, '/api/battles/test-battle/judge');
  // Backwards compatibility check
  assert.equal(data.error, 'Cannot settle active battle before regulation close without qualifying stoppage criteria.');
});
