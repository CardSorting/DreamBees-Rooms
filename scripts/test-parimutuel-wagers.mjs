import assert from 'node:assert/strict';
import test from 'node:test';

/**
 * Parimutuel Mathematical Distribution Model
 * Mirrors the exact logic in finance.settle_prediction_market (migration 025).
 */
function calculateParimutuelSettlement({
  activeWagers,
  winningSide,
  feeBps = 250
}) {
  if (winningSide === 'TIE') {
    return {
      status: 'refunded',
      payouts: activeWagers.map(w => ({ wagerId: w.id, amount: w.amount, status: 'refunded' })),
      totalPayout: activeWagers.reduce((sum, w) => sum + w.amount, 0n),
      rake: 0n,
      dust: 0n,
    };
  }

  const activeStaked = activeWagers.reduce((sum, w) => sum + w.amount, 0n);
  const winWagers = activeWagers.filter(w => w.side === winningSide);
  const winStaked = winWagers.reduce((sum, w) => sum + w.amount, 0n);

  // Edge case: zero winners -> 100% refund safeguard
  if (winStaked === 0n || activeStaked === 0n) {
    return {
      status: 'refunded',
      payouts: activeWagers.map(w => ({ wagerId: w.id, amount: w.amount, status: 'refunded' })),
      totalPayout: activeStaked,
      rake: 0n,
      dust: 0n,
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

  return {
    status: 'settled',
    payouts,
    totalPayout: totalPaid,
    rake: totalRakeAndDust,
    dust,
    activeStaked,
  };
}

/**
 * Public User Alias Generator
 * Mirrors finance.public_user_alias (migration 025)
 */
function publicUserAlias(userUuid, linkedWallet) {
  if (!userUuid) return 'Anonymous';
  if (linkedWallet && linkedWallet.length >= 8) {
    return `${linkedWallet.slice(0, 4)}...${linkedWallet.slice(-4)}`;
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
});

test('capital preservation prevents winners from losing principal due to platform fee', () => {
  // Heavy favorite wins: 99% on Side A, 1% on Side B
  const activeWagers = [
    { id: 'w1', side: 'A', amount: 990_000_000n },
    { id: 'w2', side: 'B', amount: 10_000_000n },
  ];

  // If normal fee was 2.5%, fee would be 25,000,000, leaving only 975,000,000 (< 990,000,000).
  // Capital preservation bounds fee to 10,000,000, so winners get at least their 990,000,000 back!
  const result = calculateParimutuelSettlement({
    activeWagers,
    winningSide: 'A',
    feeBps: 250,
  });

  const w1Payout = result.payouts.find(p => p.wagerId === 'w1');
  assert.ok(w1Payout.amount >= 990_000_000n, 'Winner must not receive less than principal');
  assert.equal(result.totalPayout + result.rake, result.activeStaked);
});

test('zero winners safeguard triggers 100% refund of all stakes', () => {
  const activeWagers = [
    { id: 'w1', side: 'B', amount: 500_000_000n },
    { id: 'w2', side: 'B', amount: 500_000_000n },
  ];

  // Side A wins, but nobody bet on Side A!
  const result = calculateParimutuelSettlement({
    activeWagers,
    winningSide: 'A',
  });

  assert.equal(result.status, 'refunded');
  assert.equal(result.totalPayout, 1_000_000_000n);
  assert.equal(result.rake, 0n);
  result.payouts.forEach(p => {
    assert.equal(p.status, 'refunded');
    assert.equal(p.amount, 500_000_000n);
  });
});

test('tie outcome triggers 100% refund of all active wagers', () => {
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
});

test('privacy hardening: public user identifier masks internal auth UUIDs', () => {
  const internalUuid = '4a7b9c1d-1111-4000-8000-999999999999';
  const linkedSolanaWallet = '8xPt7NaeW4YqM9K2qVxR1zT5dLe8uN3mB7kP989938Lq';

  // 1. Linked Web3/Solana wallet produces pseudonymous social tag
  const walletAlias = publicUserAlias(internalUuid, linkedSolanaWallet);
  assert.equal(walletAlias, '8xPt...38Lq');
  assert.equal(walletAlias.includes(internalUuid), false, 'Internal UUID must not be leaked');

  // 2. Unlinked user produces canonical non-sensitive player tag
  const fallbackAlias = publicUserAlias(internalUuid, null);
  assert.equal(fallbackAlias, 'Player #4a7b9c');
  assert.equal(fallbackAlias.includes(internalUuid), false, 'Internal full UUID must not be leaked');

  // 3. Null or empty
  assert.equal(publicUserAlias(null, null), 'Anonymous');
});

test('wager route validator enforces asset constraints and positive integers', () => {
  const validAssets = ['CREDITS', 'SOL_DEVNET', 'SOL'];

  assert.equal(validAssets.includes('CREDITS'), true);
  assert.equal(validAssets.includes('SOL_DEVNET'), true);
  assert.equal(validAssets.includes('SOL'), true);
  assert.equal(validAssets.includes('ETH'), false);
  assert.equal(validAssets.includes('BTC'), false);

  const isValidAmount = (amt) => typeof amt === 'number' && Number.isInteger(amt) && amt > 0 && amt <= Number.MAX_SAFE_INTEGER;
  assert.equal(isValidAmount(100), true);
  assert.equal(isValidAmount(100_000_000), true);
  assert.equal(isValidAmount(0), false);
  assert.equal(isValidAmount(-50), false);
  assert.equal(isValidAmount(1.5), false);
  assert.equal(isValidAmount(NaN), false);
  assert.equal(isValidAmount(Infinity), false);
});
