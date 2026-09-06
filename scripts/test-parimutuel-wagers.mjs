import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';

/**
 * Parimutuel Mathematical Distribution Model
 * Mirrors the exact logic in finance.settle_prediction_market (migrations 025 & 026).
 */
function calculateParimutuelSettlement({
  activeWagers,
  winningSide,
  feeBps = 250,
  battleId = '10000000-0000-4000-8000-000000000001',
  asset = 'SOL_DEVNET'
}) {
  if (winningSide === 'TIE') {
    const totalStaked = activeWagers.reduce((sum, w) => sum + w.amount, 0n);
    const digest = createHash('sha256')
      .update(`${battleId}:${asset}:TIE:${totalStaked}:0:0:0`)
      .digest('hex');

    return {
      status: 'refunded',
      payouts: activeWagers.map(w => ({ wagerId: w.id, amount: w.amount, status: 'refunded' })),
      totalPayout: totalStaked,
      rake: 0n,
      dust: 0n,
      settlementDigest: digest,
    };
  }

  const activeStaked = activeWagers.reduce((sum, w) => sum + w.amount, 0n);
  const winWagers = activeWagers.filter(w => w.side === winningSide);
  const winStaked = winWagers.reduce((sum, w) => sum + w.amount, 0n);

  // Edge case: zero winners -> 100% refund safeguard
  if (winStaked === 0n || activeStaked === 0n) {
    const digest = createHash('sha256')
      .update(`${battleId}:${asset}:ZERO_WINNERS:${activeStaked}:0:0:0`)
      .digest('hex');

    return {
      status: 'refunded',
      payouts: activeWagers.map(w => ({ wagerId: w.id, amount: w.amount, status: 'refunded' })),
      totalPayout: activeStaked,
      rake: 0n,
      dust: 0n,
      settlementDigest: digest,
    };
  }

  // Capital preservation bound on fee
  let fee = (activeStaked * BigInt(feeBps)) / 10000n;
  if (activeStaked - fee < winStaked) {
    fee = activeStaked > winStaked ? activeStaked - winStaked : 0n;
  }
  const distributable = activeStaked - fee;

  let totalPaid = 0n;
  const payouts = [];

  for (const w of activeWagers) {
    if (w.side === winningSide) {
      const payout = (w.amount * distributable) / winStaked;
      totalPaid += payout;
      payouts.push({ wagerId: w.id, amount: payout, status: 'won' });
    } else {
      payouts.push({ wagerId: w.id, amount: 0n, status: 'lost' });
    }
  }

  const dust = distributable - totalPaid;
  const totalRakeAndDust = fee + dust;

  const digest = createHash('sha256')
    .update(`${battleId}:${asset}:${winningSide}:${activeStaked}:${totalPaid}:${fee}:${dust}`)
    .digest('hex');

  return {
    status: 'settled',
    payouts,
    totalPayout: totalPaid,
    rake: totalRakeAndDust,
    fee,
    dust,
    activeStaked,
    stakedWinner: winStaked,
    stakedLoser: activeStaked - winStaked,
    settlementDigest: digest,
  };
}

/**
 * Public User Alias Generator
 * Mirrors finance.public_user_alias (migrations 025 & 026)
 */
function publicUserAlias(userUuid, rawProviderId) {
  if (!userUuid) return 'Anonymous';
  if (rawProviderId) {
    const wallet = rawProviderId.replace('web3:solana:', '').replace('solana:', '');
    if (wallet.length >= 8) {
      return `${wallet.slice(0, 4)}...${wallet.slice(-4)}`;
    }
  }
  return `Player #${userUuid.slice(0, 6)}`;
}

test('parimutuel math preserves 100% solvency without deficit or unbacked payouts', () => {
  const activeWagers = [
    { id: 'w1', side: 'A', amount: 100_000_000n }, // 0.1 SOL
    { id: 'w2', side: 'A', amount: 300_000_000n }, // 0.3 SOL
    { id: 'w3', side: 'B', amount: 600_000_000n }, // 0.6 SOL
  ];

  const result = calculateParimutuelSettlement({
    activeWagers,
    winningSide: 'A',
    feeBps: 250, // 2.5% platform fee
  });

  assert.equal(result.status, 'settled');

  // Total pool = 1.0 SOL (1,000,000,000 lamports)
  // Fee = 25,000,000 lamports (2.5%)
  // Distributable = 975,000,000 lamports
  // Winning staked = 400,000,000 lamports
  // w1 (25% of winners) = 243,750,000 lamports
  // w2 (75% of winners) = 731,250,000 lamports
  const w1Payout = result.payouts.find(p => p.wagerId === 'w1');
  const w2Payout = result.payouts.find(p => p.wagerId === 'w2');
  const w3Payout = result.payouts.find(p => p.wagerId === 'w3');

  assert.equal(w1Payout.status, 'won');
  assert.equal(w1Payout.amount, 243_750_000n);
  assert.equal(w2Payout.status, 'won');
  assert.equal(w2Payout.amount, 731_250_000n);
  assert.equal(w3Payout.status, 'lost');
  assert.equal(w3Payout.amount, 0n);

  // Invariant: Total paid + Total rake and dust = Active staked exactly
  assert.equal(result.totalPayout + result.rake, result.activeStaked);
  assert.equal(result.totalPayout + result.rake, 1_000_000_000n);
  assert.equal(result.settlementDigest.length, 64);
});

test('capital preservation prevents winners from losing principal due to platform fee', () => {
  // Heavy favorite wins: 99% on Side A, 1% on Side B
  const activeWagers = [
    { id: 'w1', side: 'A', amount: 990_000_000n },
    { id: 'w2', side: 'B', amount: 10_000_000n },
  ];

  const result = calculateParimutuelSettlement({
    activeWagers,
    winningSide: 'A',
    feeBps: 250,
  });

  const w1Payout = result.payouts.find(p => p.wagerId === 'w1');
  assert.ok(w1Payout.amount >= 990_000_000n, 'Winner must not receive less than principal');
  assert.equal(result.totalPayout + result.rake, result.activeStaked);
});

test('zero winners safeguard triggers 100% refund of all stakes and produces settlement digest', () => {
  const activeWagers = [
    { id: 'w1', side: 'B', amount: 500_000_000n },
    { id: 'w2', side: 'B', amount: 500_000_000n },
  ];

  const result = calculateParimutuelSettlement({
    activeWagers,
    winningSide: 'A',
  });

  assert.equal(result.status, 'refunded');
  assert.equal(result.totalPayout, 1_000_000_000n);
  assert.equal(result.rake, 0n);
  assert.equal(result.settlementDigest.length, 64);
  result.payouts.forEach(p => {
    assert.equal(p.status, 'refunded');
    assert.equal(p.amount, 500_000_000n);
  });
});

test('tie outcome triggers 100% refund of all active wagers and produces valid digest', () => {
  const activeWagers = [
    { id: 'w1', side: 'A', amount: 250_000_000n },
    { id: 'w2', side: 'B', amount: 750_000_000n },
  ];

  const result = calculateParimutuelSettlement({
    activeWagers,
    winningSide: 'TIE',
  });

  assert.equal(result.status, 'refunded');
  assert.equal(result.totalPayout, 1_000_000_000n);
  assert.equal(result.payouts[0].amount, 250_000_000n);
  assert.equal(result.payouts[1].amount, 750_000_000n);
  assert.equal(result.settlementDigest.length, 64);
});

test('privacy hardening: public user identifier cleanly strips web3:solana: prefix', () => {
  const internalUuid = '4a7b9c1d-1111-4000-8000-999999999999';

  // 1. Supabase web3:solana: provider ID produces clean address tag
  const rawProviderId = 'web3:solana:8xPt7NaeW4YqM9K2qVxR1zT5dLe8uN3mB7kP989938Lq';
  const walletAlias = publicUserAlias(internalUuid, rawProviderId);
  assert.equal(walletAlias, '8xPt...38Lq');
  assert.equal(walletAlias.includes('web3'), false, 'web3 prefix must be stripped');
  assert.equal(walletAlias.includes(internalUuid), false, 'Internal UUID must not be leaked');

  // 2. Direct address
  const directAddress = '8xPt7NaeW4YqM9K2qVxR1zT5dLe8uN3mB7kP989938Lq';
  assert.equal(publicUserAlias(internalUuid, directAddress), '8xPt...38Lq');

  // 3. Unlinked user produces canonical non-sensitive player tag
  const fallbackAlias = publicUserAlias(internalUuid, null);
  assert.equal(fallbackAlias, 'Player #4a7b9c');
  assert.equal(fallbackAlias.includes(internalUuid), false, 'Internal full UUID must not be leaked');

  // 4. Null or empty
  assert.equal(publicUserAlias(null, null), 'Anonymous');
});

test('idempotency key prevents duplicate deductions on network retries', () => {
  const store = new Map();
  function executeWagerWithIdempotency(userId, battleId, idempotencyKey, amount) {
    const compoundKey = `${userId}:${battleId}:${idempotencyKey}`;
    if (store.has(compoundKey)) {
      return { id: store.get(compoundKey), duplicated: true };
    }
    const wagerId = `wager-${Math.random().toString(36).slice(2, 10)}`;
    store.set(compoundKey, wagerId);
    return { id: wagerId, duplicated: false };
  }

  const userId = '10000000-0000-4000-8000-000000000001';
  const battleId = '20000000-0000-4000-8000-000000000002';
  const idempotencyKey = 'client_retry_uuid_12345';

  // 1. Initial attempt
  const first = executeWagerWithIdempotency(userId, battleId, idempotencyKey, 100_000_000n);
  assert.equal(first.duplicated, false);

  // 2. Network retry with identical idempotencyKey
  const second = executeWagerWithIdempotency(userId, battleId, idempotencyKey, 100_000_000n);
  assert.equal(second.duplicated, true);
  assert.equal(second.id, first.id, 'Must return same wager ID without new debit');

  // 3. Different idempotencyKey creates new wager
  const third = executeWagerWithIdempotency(userId, battleId, 'new_order_key_67890', 100_000_000n);
  assert.equal(third.duplicated, false);
  assert.notEqual(third.id, first.id);
});

test('tick bounds reject dust attacks, overflows, and out-of-range wagers', () => {
  function validateWagerBounds(asset, amount) {
    if (typeof amount !== 'bigint' || amount <= 0n) return false;
    if (asset === 'CREDITS') {
      return amount >= 10n && amount <= 1_000_000n;
    }
    if (asset === 'SOL_DEVNET' || asset === 'SOL') {
      // 0.01 SOL (10,000,000 lamports) to 100 SOL (100,000,000,000 lamports)
      return amount >= 10_000_000n && amount <= 100_000_000_000n;
    }
    return false;
  }

  // CREDITS
  assert.equal(validateWagerBounds('CREDITS', 100n), true);
  assert.equal(validateWagerBounds('CREDITS', 5n), false); // Below 10 credits
  assert.equal(validateWagerBounds('CREDITS', 2_000_000n), false); // Above 1,000,000 credits

  // SOL
  assert.equal(validateWagerBounds('SOL_DEVNET', 100_000_000n), true); // 0.1 SOL
  assert.equal(validateWagerBounds('SOL_DEVNET', 5_000_000n), false); // 0.005 SOL (dust attack)
  assert.equal(validateWagerBounds('SOL_DEVNET', 200_000_000_000n), false); // 200 SOL (above 100 SOL limit)
});
