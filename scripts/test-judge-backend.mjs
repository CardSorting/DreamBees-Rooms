import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';

/**
 * Simulates backend judge ruling procedure finance.judge_settle_match (migration 031)
 */
function simulateJudgeSettleMatch({
  battleId = '10000000-0000-4000-8000-000000000001',
  battleState = 'locked',
  winningSide,
  resolutionType = 'unanimous',
  officialStoppageTime = '3:00 / 3:00 (Full Regulation)',
  panelScorecard = null,
  activeWagers = [],
  feeBps = 250,
  existingRuling = null
}) {
  if (!battleId || battleId.length !== 36) {
    throw new Error('invalid_battle_id');
  }

  if (!['A', 'B', 'TIE'].includes(winningSide)) {
    throw new Error('invalid_winning_side');
  }

  const validResolutions = ['unanimous', 'split', 'tko', 'gavel', 'consensus', 'suddendeath', 'forfeit', 'stoppage'];
  if (!validResolutions.includes(resolutionType)) {
    throw new Error('invalid_resolution_type');
  }

  // Idempotency: if already settled, return existing ruling
  if (battleState === 'settled' && existingRuling) {
    return {
      success: true,
      battleId,
      status: 'already_settled',
      winningSide: existingRuling.winningSide,
      resolutionType: existingRuling.resolutionType,
      officialStoppageTime: existingRuling.officialStoppageTime,
      settlementDigest: existingRuling.settlementDigest,
      solvency: {
        battle_id: battleId,
        solvency_verified: true,
        market_accounts_cleared: true,
        pool_accounts_cleared: true
      }
    };
  }

  if (battleState !== 'open' && battleState !== 'locked') {
    throw new Error('battle_not_active');
  }

  // Settle prediction wagers
  const activeStaked = activeWagers.reduce((sum, w) => sum + w.amount, 0n);
  const winWagers = activeWagers.filter(w => w.side === winningSide);
  const winStaked = winWagers.reduce((sum, w) => sum + w.amount, 0n);

  let totalPaid = 0n;
  let rake = 0n;
  const settledWagers = [];

  if (winningSide === 'TIE' || winStaked === 0n || activeStaked === 0n) {
    // 100% refund safeguard
    for (const w of activeWagers) {
      settledWagers.push({
        id: w.id,
        status: 'refunded',
        claimStatus: 'refunded',
        payoutAmount: w.amount
      });
      totalPaid += w.amount;
    }
  } else {
    // Parimutuel with capital preservation
    let fee = (activeStaked * BigInt(feeBps)) / 10000n;
    if (activeStaked - fee < winStaked) {
      fee = activeStaked > winStaked ? activeStaked - winStaked : 0n;
    }
    const distributable = activeStaked - fee;

    for (const w of activeWagers) {
      if (w.side === winningSide) {
        const payout = (w.amount * distributable) / winStaked;
        totalPaid += payout;
        settledWagers.push({
          id: w.id,
          status: 'won',
          claimStatus: 'unclaimed',
          payoutAmount: payout
        });
      } else {
        settledWagers.push({
          id: w.id,
          status: 'lost',
          claimStatus: 'forfeited',
          payoutAmount: 0n
        });
      }
    }

    const dust = distributable - totalPaid;
    rake = fee + dust;
  }

  // 4-Phantom revenue waterfall split
  const operatorShare = (rake * 5000n) / 10000n;
  const creatorShare = (rake * 2500n) / 10000n;
  const computeShare = (rake * 1500n) / 10000n;
  const solvencyShare = rake - operatorShare - creatorShare - computeShare; // absorbs dust

  // Cryptographic settlement digest
  const settlementDigest = createHash('sha256')
    .update(`${battleId}:SOL_DEVNET:${winningSide}:${activeStaked}:${totalPaid}:${rake}`)
    .digest('hex');

  // Zero-deficit assertion
  const escrowRemainder = activeStaked - totalPaid - rake;
  const solvencyVerified = (escrowRemainder === 0n);

  return {
    success: true,
    rulingId: 'ruling-uuid-12345',
    battleId,
    status: 'settled',
    winningSide,
    resolutionType,
    officialStoppageTime,
    settlementDigest,
    settledWagers,
    waterfall: {
      totalRake: rake,
      operatorShare,
      creatorShare,
      computeShare,
      solvencyShare,
    },
    solvency: {
      battle_id: battleId,
      solvency_verified: solvencyVerified,
      market_accounts_cleared: escrowRemainder === 0n,
      pool_accounts_cleared: true
    }
  };
}

test('backend judge settles match, sets winners/losers, and verifies zero-deficit solvency', () => {
  const activeWagers = [
    { id: 'w1', side: 'A', amount: 100_000_000n }, // 0.1 SOL on A
    { id: 'w2', side: 'A', amount: 300_000_000n }, // 0.3 SOL on A
    { id: 'w3', side: 'B', amount: 600_000_000n }, // 0.6 SOL on B (loser)
  ];

  const ruling = simulateJudgeSettleMatch({
    winningSide: 'A',
    resolutionType: 'unanimous',
    officialStoppageTime: '3:00 / 3:00 (Full Regulation)',
    activeWagers
  });

  assert.equal(ruling.success, true);
  assert.equal(ruling.status, 'settled');
  assert.equal(ruling.winningSide, 'A');
  assert.equal(ruling.resolutionType, 'unanimous');
  assert.equal(ruling.settlementDigest.length, 64);
  assert.equal(ruling.solvency.solvency_verified, true);
  assert.equal(ruling.solvency.market_accounts_cleared, true);

  // Winners verified
  const w1 = ruling.settledWagers.find(w => w.id === 'w1');
  const w2 = ruling.settledWagers.find(w => w.id === 'w2');
  assert.equal(w1.status, 'won');
  assert.equal(w1.claimStatus, 'unclaimed');
  assert.ok(w1.payoutAmount >= 100_000_000n, 'Winner guaranteed >= principal');

  assert.equal(w2.status, 'won');
  assert.equal(w2.claimStatus, 'unclaimed');
  assert.ok(w2.payoutAmount >= 300_000_000n, 'Winner guaranteed >= principal');

  // Loser verified
  const w3 = ruling.settledWagers.find(w => w.id === 'w3');
  assert.equal(w3.status, 'lost');
  assert.equal(w3.claimStatus, 'forfeited');
  assert.equal(w3.payoutAmount, 0n);

  // Revenue waterfall verified (50/25/15/10)
  const wf = ruling.waterfall;
  assert.equal(wf.totalRake, 25_000_000n); // 2.5% of 1 SOL = 0.025 SOL
  assert.equal(wf.operatorShare, 12_500_000n); // 50%
  assert.equal(wf.creatorShare, 6_250_000n);   // 25%
  assert.equal(wf.computeShare, 3_750_000n);   // 15%
  assert.equal(wf.solvencyShare, 2_500_000n);  // 10%
  assert.equal(wf.operatorShare + wf.creatorShare + wf.computeShare + wf.solvencyShare, wf.totalRake);
});

test('judge ruling handles gavel stoppage with early knockout', () => {
  const activeWagers = [
    { id: 'w1', side: 'A', amount: 500_000_000n },
    { id: 'w2', side: 'B', amount: 500_000_000n },
  ];

  const ruling = simulateJudgeSettleMatch({
    winningSide: 'B',
    resolutionType: 'gavel',
    officialStoppageTime: '1:42 / 3:00 Max',
    activeWagers
  });

  assert.equal(ruling.winningSide, 'B');
  assert.equal(ruling.resolutionType, 'gavel');
  assert.equal(ruling.officialStoppageTime, '1:42 / 3:00 Max');

  const w1 = ruling.settledWagers.find(w => w.id === 'w1');
  const w2 = ruling.settledWagers.find(w => w.id === 'w2');
  assert.equal(w1.status, 'lost');
  assert.equal(w1.claimStatus, 'forfeited');
  assert.equal(w2.status, 'won');
  assert.equal(w2.claimStatus, 'unclaimed');
});

test('double-settlement of battle is completely idempotent', () => {
  const existingRuling = {
    winningSide: 'A',
    resolutionType: 'unanimous',
    officialStoppageTime: '3:00 / 3:00',
    settlementDigest: '3a7b9c1d2e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b'
  };

  const retry = simulateJudgeSettleMatch({
    battleState: 'settled',
    winningSide: 'A',
    existingRuling
  });

  assert.equal(retry.status, 'already_settled');
  assert.equal(retry.winningSide, 'A');
  assert.equal(retry.settlementDigest, existingRuling.settlementDigest);
  assert.equal(retry.solvency.solvency_verified, true);
});

test('judge ruling validation rejects malformed inputs', () => {
  assert.throws(() => {
    simulateJudgeSettleMatch({ winningSide: 'INVALID_SIDE' });
  }, /invalid_winning_side/);

  assert.throws(() => {
    simulateJudgeSettleMatch({ winningSide: 'A', resolutionType: 'INVALID_RESOLUTION' });
  }, /invalid_resolution_type/);

  assert.throws(() => {
    simulateJudgeSettleMatch({ battleState: 'cancelled', winningSide: 'A' });
  }, /battle_not_active/);
});
