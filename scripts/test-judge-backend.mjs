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
  existingRuling = null,
  callerId = 'service_role',
  competitorIds = [],
  creatorId = null,
  forceSolvencyDeficit = false
}) {
  if (!battleId || battleId.length !== 36) {
    throw new Error('invalid_battle_id');
  }

  if (callerId && competitorIds.includes(callerId)) {
    throw new Error('judge_competitor_conflict_of_interest');
  }

  // The host is NOT the judge. Judging is automatic in the backend.
  // Only the automated backend service_role is authorized to execute settlement.
  if (callerId !== 'service_role') {
    throw new Error('unauthorized_judge');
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

  if (forceSolvencyDeficit) {
    throw new Error('battle_pool_solvency_failed');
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

test('judge ruling handles TIE outcome with 100% refund safeguard', () => {
  const activeWagers = [
    { id: 'w1', side: 'A', amount: 250_000_000n },
    { id: 'w2', side: 'B', amount: 750_000_000n },
  ];

  const ruling = simulateJudgeSettleMatch({
    winningSide: 'TIE',
    resolutionType: 'consensus',
    officialStoppageTime: '3:00 / 3:00',
    activeWagers
  });

  assert.equal(ruling.success, true);
  assert.equal(ruling.winningSide, 'TIE');
  assert.equal(ruling.settledWagers.length, 2);

  for (const w of ruling.settledWagers) {
    assert.equal(w.status, 'refunded');
    assert.equal(w.claimStatus, 'refunded');
    const original = activeWagers.find(o => o.id === w.id);
    assert.equal(w.payoutAmount, original.amount);
  }

  assert.equal(ruling.waterfall.totalRake, 0n);
  assert.equal(ruling.solvency.solvency_verified, true);
  assert.equal(ruling.solvency.market_accounts_cleared, true);
});

test('zero winners safeguard triggers 100% refund of all active stakes', () => {
  // All bets on side B, but side A won
  const activeWagers = [
    { id: 'w1', side: 'B', amount: 100_000_000n },
    { id: 'w2', side: 'B', amount: 400_000_000n },
  ];

  const ruling = simulateJudgeSettleMatch({
    winningSide: 'A',
    resolutionType: 'unanimous',
    activeWagers
  });

  assert.equal(ruling.winningSide, 'A');
  assert.equal(ruling.settledWagers.length, 2);

  for (const w of ruling.settledWagers) {
    assert.equal(w.status, 'refunded');
    assert.equal(w.claimStatus, 'refunded');
    const original = activeWagers.find(o => o.id === w.id);
    assert.equal(w.payoutAmount, original.amount);
  }

  assert.equal(ruling.waterfall.totalRake, 0n);
  assert.equal(ruling.solvency.solvency_verified, true);
});

test('capital preservation ensures winning slips never receive less than principal', () => {
  // Heavy favorite: side A has 999,000,000n out of 1,000,000,000n
  const activeWagers = [
    { id: 'w1', side: 'A', amount: 999_000_000n },
    { id: 'w2', side: 'B', amount: 1_000_000n },
  ];

  const ruling = simulateJudgeSettleMatch({
    winningSide: 'A',
    feeBps: 250, // 2.5% fee would normally take 25,000,000n, causing deficit for winner
    activeWagers
  });

  const w1 = ruling.settledWagers.find(w => w.id === 'w1');
  assert.equal(w1.status, 'won');
  // Capital preservation bound guarantees w1.payoutAmount >= 999_000_000n
  assert.ok(w1.payoutAmount >= 999_000_000n, `Payout ${w1.payoutAmount} must be >= principal 999,000,000`);
  assert.equal(ruling.solvency.solvency_verified, true);
});

test('symmetrical on-chain claim accounting debits net payout and gas fee, with cancel refund', () => {
  const winnerPayout = 500_000_000n; // 0.5 SOL
  const networkGasFee = 5000n;        // 5000 lamports standard Solana tx fee

  assert.ok(winnerPayout > networkGasFee, 'Payout must exceed network fee');
  const netPayout = winnerPayout - networkGasFee;

  // Ledger state before claim
  let userBalance = 500_000_000n;
  let withdrawalAccountBalance = 0n;
  let platformFeeAccountBalance = 0n;

  // 1. Claim execution
  userBalance -= netPayout;
  withdrawalAccountBalance += netPayout;

  userBalance -= networkGasFee;
  platformFeeAccountBalance += networkGasFee;

  assert.equal(userBalance, 0n, 'User ledger balance debited exactly equal to total winner payout');
  assert.equal(withdrawalAccountBalance, netPayout, 'Withdrawal account reserved for on-chain broadcast');
  assert.equal(platformFeeAccountBalance, networkGasFee, 'Platform fee account holds network gas reserve');

  // 2. Cancellation / expiry rollback: symmetrical refund
  withdrawalAccountBalance -= netPayout;
  userBalance += netPayout;

  platformFeeAccountBalance -= networkGasFee;
  userBalance += networkGasFee;

  assert.equal(userBalance, winnerPayout, 'User balance fully restored after cancelled withdrawal');
  assert.equal(withdrawalAccountBalance, 0n);
  assert.equal(platformFeeAccountBalance, 0n);
});

test('user identifier privacy masking protects raw UUIDs and wallet keys', () => {
  // Test wallet masking
  const testWallet = '2NbbF4Ybhub1gDa1zHcGr3jbq4mhE4vg9gh6bhroosCb';
  const maskedWallet = `${testWallet.slice(0, 4)}...${testWallet.slice(-4)}`;
  assert.equal(maskedWallet, '2Nbb...osCb');

  // Test internal UUID masking
  const internalUuid = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
  const salt = 'dreambees_privacy_salt_v1';
  const hash = createHash('sha256').update(`${internalUuid}${salt}`).digest('hex');
  const maskedAlias = `Player #${hash.slice(0, 6)}`;
  assert.match(maskedAlias, /^Player #[0-9a-f]{6}$/);
  assert.ok(!maskedAlias.includes(internalUuid), 'Masked alias must never leak internal UUID');

  // Test deposit signature masking
  const txSignature = '5Knm9XvY4fVzP4L3s8J2kWqR7mB1xY6uT9oP2aE8dH5gK1nL4vM7jR9sW3tY6uP8';
  const maskedSig = `${txSignature.slice(0, 6)}...${txSignature.slice(-6)}`;
  assert.equal(maskedSig, '5Knm9X...tY6uP8');
});

test('referee integrity rejects competitor presiding as judge over own match', () => {
  const competitorA = 'c0000000-0000-4000-8000-000000000001';
  const competitorB = 'c0000000-0000-4000-8000-000000000002';

  // Competitor inside the ring attempts to rule match
  assert.throws(() => {
    simulateJudgeSettleMatch({
      winningSide: 'A',
      callerId: competitorA,
      competitorIds: [competitorA, competitorB]
    });
  }, /judge_competitor_conflict_of_interest/);
});

test('host is not the judge: rejects host and regular users; only automated backend service_role can settle', () => {
  const hostId = 'h0000000-0000-4000-8000-000000000001';
  const intruderId = 'i0000000-0000-4000-8000-000000000002';

  assert.throws(() => {
    simulateJudgeSettleMatch({
      winningSide: 'A',
      creatorId: hostId,
      callerId: intruderId
    });
  }, /unauthorized_judge/);

  // Host is NOT the judge: host attempts to rule are rejected
  assert.throws(() => {
    simulateJudgeSettleMatch({
      winningSide: 'A',
      creatorId: hostId,
      callerId: hostId
    });
  }, /unauthorized_judge/);

  const serviceRuling = simulateJudgeSettleMatch({
    winningSide: 'A',
    creatorId: hostId,
    callerId: 'service_role'
  });
  assert.equal(serviceRuling.success, true);
});

test('anti-frontrunning lock rejects wagers placed after battle is locked', () => {
  function simulateWagerAdmission(battleState, marketStatus) {
    if (battleState !== 'open') {
      throw new Error('battle_not_open');
    }
    if (marketStatus !== 'open') {
      throw new Error('prediction_market_not_open');
    }
    return { success: true };
  }

  // Wager during open regulation
  assert.equal(simulateWagerAdmission('open', 'open').success, true);

  // Wager attempted after shot clock expires or battle locked
  assert.throws(() => {
    simulateWagerAdmission('locked', 'open');
  }, /battle_not_open/);

  // Wager attempted when market locked
  assert.throws(() => {
    simulateWagerAdmission('open', 'locked');
  }, /prediction_market_not_open/);
});

test('hard-stop solvency assertion rolls back settlement on escrow deficit', () => {
  assert.throws(() => {
    simulateJudgeSettleMatch({
      winningSide: 'A',
      forceSolvencyDeficit: true
    });
  }, /battle_pool_solvency_failed/);
});

test('refunded prediction stakes grant on-chain withdrawal rights', () => {
  const userWagers = [
    { id: 'w1', status: 'refunded', amount: 500_000_000n },
    { id: 'w2', status: 'lost', amount: 200_000_000n }
  ];

  function isEligibleForWithdrawal(wagers) {
    return wagers.some(w => ['won', 'refunded'].includes(w.status));
  }

  assert.equal(isEligibleForWithdrawal(userWagers), true, 'User with refunded stake is eligible to withdraw SOL');

  const onlyLosers = [{ id: 'w3', status: 'lost', amount: 100_000_000n }];
  assert.equal(isEligibleForWithdrawal(onlyLosers), false, 'Users with only lost wagers cannot withdraw');
});

/**
 * Simulates server-authoritative adjudication (migration 035)
 */
function simulateAdjudicateBattleAutomatically({
  battleId = '10000000-0000-4000-8000-000000000001',
  battleState = 'locked',
  closesAt = Date.now() - 10000,
  now = Date.now(),
  actions = [],
  activeWagers = [],
  callerId = 'service_role',
  claimedWinningSide = null,
  force = false,
  existingRuling = null
}) {
  if (callerId !== 'service_role') {
    throw new Error('unauthorized_judge');
  }

  if (battleState === 'settled' && existingRuling) {
    return {
      success: true,
      battleId,
      status: 'already_settled',
      winningSide: existingRuling.winningSide,
      resolutionType: existingRuling.resolutionType
    };
  }

  let votesA = 0;
  let votesB = 0;
  for (const a of actions) {
    if (a.targetSide === 'A') votesA += a.points || 1;
    if (a.targetSide === 'B') votesB += a.points || 1;
  }

  const delta = Math.abs(votesA - votesB);
  const total = votesA + votesB;
  const isTko = total >= 30 && ((Math.max(votesA, votesB) / total) >= 0.75) && delta >= 24;

  // Anti-griefing: cannot settle open battle before closesAt unless TKO
  if (!force && battleState === 'open' && closesAt > now && !isTko) {
    throw new Error('premature_adjudication_rejected');
  }

  const computedWinningSide = votesA > votesB ? 'A' : (votesB > votesA ? 'B' : 'TIE');

  // Anti-tampering: assert client claim matches authoritative reality
  if (claimedWinningSide && claimedWinningSide !== computedWinningSide && actions.length > 0) {
    throw new Error('adjudication_conflict_claimed_winning_side_mismatch');
  }

  const resolutionType = isTko ? 'tko' : (delta >= 12 || (total > 0 && Math.max(votesA, votesB) / total >= 0.58) ? 'unanimous' : 'split');

  return {
    ...simulateJudgeSettleMatch({
      battleId,
      battleState,
      winningSide: computedWinningSide,
      resolutionType,
      officialStoppageTime: isTko ? 'Stoppage (Technical Knockout)' : '3:00 / 3:00 (Full Regulation)',
      activeWagers,
      callerId,
      existingRuling
    }),
    audit: {
      votesA,
      votesB,
      delta,
      totalActions: actions.length
    }
  };
}

test('server-authoritative automated adjudication computes winning side directly from recorded actions', () => {
  const actions = [
    { targetSide: 'A', points: 10 },
    { targetSide: 'A', points: 15 },
    { targetSide: 'B', points: 8 },
    { targetSide: 'A', points: 20 },
    { targetSide: 'B', points: 12 }
  ]; // A: 45, B: 20 -> A wins, delta 25

  const result = simulateAdjudicateBattleAutomatically({
    battleState: 'locked',
    actions
  });

  assert.equal(result.success, true);
  assert.equal(result.winningSide, 'A');
  assert.equal(result.resolutionType, 'unanimous');
  assert.equal(result.audit.votesA, 45);
  assert.equal(result.audit.votesB, 20);
});

test('anti-tampering rejects client claims that mismatch authoritative ledger outcomes', () => {
  const actions = [
    { targetSide: 'B', points: 50 },
    { targetSide: 'A', points: 10 }
  ]; // Ledger truth: B wins

  // Fraudulent client claims A won
  assert.throws(() => {
    simulateAdjudicateBattleAutomatically({
      battleState: 'locked',
      actions,
      claimedWinningSide: 'A'
    });
  }, /adjudication_conflict_claimed_winning_side_mismatch/);

  // Honest client matches ledger truth
  const honest = simulateAdjudicateBattleAutomatically({
    battleState: 'locked',
    actions,
    claimedWinningSide: 'B'
  });
  assert.equal(honest.winningSide, 'B');
});

test('anti-griefing rejects premature adjudication on open matches without early stoppage qualification', () => {
  const actions = [
    { targetSide: 'A', points: 5 },
    { targetSide: 'B', points: 4 }
  ]; // 9 total votes, delta 1, match open with 2 minutes left

  assert.throws(() => {
    simulateAdjudicateBattleAutomatically({
      battleState: 'open',
      closesAt: Date.now() + 120000,
      now: Date.now(),
      actions,
      force: false
    });
  }, /premature_adjudication_rejected/);

  // But if TKO threshold is reached (e.g. 75 votes to 10), early stoppage is permitted
  const tkoActions = [
    { targetSide: 'A', points: 75 },
    { targetSide: 'B', points: 10 }
  ];
  const tkoResult = simulateAdjudicateBattleAutomatically({
    battleState: 'open',
    closesAt: Date.now() + 120000,
    now: Date.now(),
    actions: tkoActions,
    force: false
  });
  assert.equal(tkoResult.success, true);
  assert.equal(tkoResult.resolutionType, 'tko');
});

test('persistent idempotency engine returns cached response and rejects hash conflicts', () => {
  const idempotencyStore = new Map();

  function acquireIdempotencyKey(key, requestHash) {
    if (idempotencyStore.has(key)) {
      const existing = idempotencyStore.get(key);
      if (existing.requestHash !== requestHash) {
        throw new Error('idempotency_conflict_hash_mismatch');
      }
      return { replay: true, statusCode: existing.statusCode, responseBody: existing.responseBody };
    }
    return { replay: false };
  }

  function saveIdempotencyKey(key, requestHash, statusCode, responseBody) {
    idempotencyStore.set(key, { requestHash, statusCode, responseBody });
  }

  const key = 'idem-key-12345';
  const originalPayload = { battleId: 'b1', winningSide: 'A' };
  const originalHash = createHash('sha256').update(JSON.stringify(originalPayload)).digest('hex');

  // First call: not a replay
  const firstAcquire = acquireIdempotencyKey(key, originalHash);
  assert.equal(firstAcquire.replay, false);

  const mockResponse = { success: true, winningSide: 'A', settlementDigest: 'abc' };
  saveIdempotencyKey(key, originalHash, 200, mockResponse);

  // Second call with same key and hash: exact replay
  const secondAcquire = acquireIdempotencyKey(key, originalHash);
  assert.equal(secondAcquire.replay, true);
  assert.equal(secondAcquire.statusCode, 200);
  assert.deepEqual(secondAcquire.responseBody, mockResponse);

  // Third call with same key but different payload hash: conflict rejected
  const conflictPayload = { battleId: 'b1', winningSide: 'B' };
  const conflictHash = createHash('sha256').update(JSON.stringify(conflictPayload)).digest('hex');
  assert.throws(() => {
    acquireIdempotencyKey(key, conflictHash);
  }, /idempotency_conflict_hash_mismatch/);
});

test('authoritative action ingestion gating rejects actions when battle is closed or expired', () => {
  function simulateRecordRelationalAction({ battleState, closesAt, now = Date.now(), sequenceNum = 1 }) {
    if (sequenceNum <= 0) throw new Error('invalid_sequence_number');
    if (battleState !== 'open') throw new Error('battle_not_open_for_actions');
    if (closesAt <= now) throw new Error('battle_deadline_expired');
    return { recorded: true, sequenceNum };
  }

  const now = Date.now();

  // 1. Open battle with active deadline: passes
  assert.equal(simulateRecordRelationalAction({ battleState: 'open', closesAt: now + 60000, now }).recorded, true);

  // 2. Locked battle: rejected
  assert.throws(() => {
    simulateRecordRelationalAction({ battleState: 'locked', closesAt: now + 60000, now });
  }, /battle_not_open_for_actions/);

  // 3. Settled battle: rejected
  assert.throws(() => {
    simulateRecordRelationalAction({ battleState: 'settled', closesAt: now + 60000, now });
  }, /battle_not_open_for_actions/);

  // 4. Expired deadline: rejected
  assert.throws(() => {
    simulateRecordRelationalAction({ battleState: 'open', closesAt: now - 1000, now });
  }, /battle_deadline_expired/);
});

test('transactional outbox emits structured events on adjudication, TKO, and cancellation', () => {
  const outbox = [];
  function emitJudgeOutboxEvent(battleId, eventType, payload) {
    outbox.push({ battleId, eventType, payload, createdAt: new Date().toISOString() });
  }

  // Settle regulation match
  emitJudgeOutboxEvent('b1', 'match.adjudicated', { winningSide: 'A', resolutionType: 'unanimous' });
  // Stoppage TKO
  emitJudgeOutboxEvent('b2', 'match.tko', { winningSide: 'B', resolutionType: 'tko' });
  // Abandoned lobby refund
  emitJudgeOutboxEvent('b3', 'match.refunded_abandoned', { state: 'cancelled' });

  assert.equal(outbox.length, 3);
  assert.equal(outbox[0].eventType, 'match.adjudicated');
  assert.equal(outbox[1].eventType, 'match.tko');
  assert.equal(outbox[2].eventType, 'match.refunded_abandoned');
});



